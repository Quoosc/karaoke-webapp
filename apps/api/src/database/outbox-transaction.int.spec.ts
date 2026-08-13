import { Pool } from 'pg';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

describeDatabase('outbox transaction boundary', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  afterAll(async () => {
    await pool.end();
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
