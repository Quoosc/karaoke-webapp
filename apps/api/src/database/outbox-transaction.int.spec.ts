import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

import { OutboxService, type OutboxAppend } from '../common/database/outbox.service';
import { PrismaService } from './prisma.service';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Barrier was not initialized');
  };
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describeDatabase('outbox transaction boundary', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let prisma: PrismaService;
  let outbox: OutboxService;

  beforeAll(() => {
    prisma = new PrismaService(new ConfigService());
    outbox = new OutboxService(prisma);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await pool.end();
  });

  function event(): OutboxAppend {
    return {
      eventId: randomUUID(),
      eventType: 'ROOM_STATE_CHANGED',
      aggregateType: 'Room',
      aggregateId: randomUUID(),
      payload: {},
    };
  }

  it('cannot advance a resume cursor past an uncommitted lower sequence', async () => {
    const start =
      (await prisma.outboxEvent.aggregate({ _max: { sequenceNo: true } }))._max.sequenceNo ?? 0n;
    const firstEvent = event();
    const secondEvent = event();
    const aReady = deferred<number>();
    const bReady = deferred<number>();
    const aRelease = deferred<undefined>();
    const a = prisma.$transaction(
      async (tx) => {
        const [connection] = await tx.$queryRaw<
          Array<{ pid: number }>
        >`SELECT pg_backend_pid() AS pid`;
        if (!connection) throw new Error('Transaction A has no PostgreSQL connection');
        await outbox.append(tx, firstEvent);
        aReady.resolve(connection.pid);
        await aRelease.promise;
      },
      { timeout: 8000 },
    );
    let b: Promise<unknown> | undefined;
    let bCommitted = false;
    try {
      const pidA = await Promise.race([
        aReady.promise,
        a.then(() => {
          throw new Error('A did not reach barrier');
        }),
      ]);
      b = prisma
        .$transaction(
          async (tx) => {
            const [connection] = await tx.$queryRaw<
              Array<{ pid: number }>
            >`SELECT pg_backend_pid() AS pid`;
            if (!connection) throw new Error('Transaction B has no PostgreSQL connection');
            bReady.resolve(connection.pid);
            return outbox.append(tx, secondEvent);
          },
          { timeout: 8000 },
        )
        .then((row) => {
          bCommitted = true;
          return row;
        });
      const pidB = await Promise.race([
        bReady.promise,
        b.then(() => {
          throw new Error('B did not reach barrier');
        }),
      ]);
      let waiting = false;
      const until = Date.now() + 3000;
      while (!bCommitted && Date.now() < until) {
        const result = await pool.query<{ blocked: boolean }>(
          'SELECT $1 = ANY(pg_blocking_pids($2)) AS blocked',
          [pidA, pidB],
        );
        if (result.rows[0]?.blocked) {
          waiting = true;
          break;
        }
        await delay(10);
      }
      expect(waiting || bCommitted).toBe(true);
      const visibleWhileAOpen = await outbox.findAfter(start);
      const observedCursor = visibleWhileAOpen.at(-1)?.sequenceNo ?? start;
      aRelease.resolve(undefined);
      await Promise.all([a, b]);
      const resumed = await outbox.findAfter(observedCursor);
      expect([...visibleWhileAOpen, ...resumed].map((row) => row.eventId)).toEqual([
        firstEvent.eventId,
        secondEvent.eventId,
      ]);
      expect(visibleWhileAOpen).toEqual([]);
      if (!resumed[0]) throw new Error('First committed event is missing');
      expect((await outbox.findAfter(resumed[0].sequenceNo)).map((row) => row.eventId)).toEqual([
        secondEvent.eventId,
      ]);
    } finally {
      aRelease.resolve(undefined);
      await Promise.allSettled(b ? [a, b] : [a]);
    }
  }, 12000);

  it('resumes across a rolled-back identity without waiting for the missing row', async () => {
    const start =
      (await prisma.outboxEvent.aggregate({ _max: { sequenceNo: true } }))._max.sequenceNo ?? 0n;
    const rejected = event();
    const committed = event();
    await expect(
      prisma.$transaction(async (tx) => {
        await outbox.append(tx, rejected);
        throw new Error('forced rollback');
      }),
    ).rejects.toThrow('forced rollback');
    const row = await prisma.$transaction((tx) => outbox.append(tx, committed));
    expect(row.sequenceNo).toBeGreaterThan(start + 1n);
    expect((await outbox.findAfter(start)).map((value) => value.eventId)).toEqual([
      committed.eventId,
    ]);
  });

  it('rolls back an outbox row with the surrounding aggregate transaction', async () => {
    const eventId = '00000000-0000-7000-8000-000000000901';
    const aggregateId = '00000000-0000-7000-8000-000000000902';
    await pool.query('DELETE FROM outbox_events WHERE event_id = $1', [eventId]);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO outbox_events
          (event_id, event_type, aggregate_type, aggregate_id, payload, occurred_at, updated_at)
         VALUES ($1, 'ROOM_STATE_CHANGED', 'room', $2, '{}', now(), now())`,
        [eventId, aggregateId],
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    const result = await pool.query(
      'SELECT count(*)::int AS count FROM outbox_events WHERE event_id = $1',
      [eventId],
    );
    expect(result.rows[0].count).toBe(0);
  });
});
