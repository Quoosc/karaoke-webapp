import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';

import { HttpStatus, ValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';

import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { ExactValuesInterceptor } from './common/serialization/exact-values.interceptor';
import { PrismaClient, Role } from './generated/prisma/client';
import { CleaningReconcilerService } from './modules/rooms/cleaning-reconciler.service';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

type SessionHeaders = { cookie: string; origin: string; 'x-csrf-token': string };

describeDatabase('Phase 3 internal API PostgreSQL flow', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaClient;
  let setup: Client;
  let schema: string;
  let owner: SessionHeaders;
  let cashier: SessionHeaders;
  beforeEach(async () => {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      COUNTER_WEB_ORIGIN: 'http://counter.localhost:8080',
      PUBLIC_WEB_ORIGIN: 'http://localhost:3000',
      VENUE_TIMEZONE: 'Asia/Ho_Chi_Minh',
      SESSION_COOKIE_NAME: 'karaoke_session',
      CSRF_COOKIE_NAME: 'karaoke_csrf',
      CSRF_HEADER_NAME: 'X-CSRF-Token',
      SESSION_COOKIE_SECURE: 'false',
      SESSION_COOKIE_SAME_SITE: 'strict',
      API_PORT: '3001',
    });
    const [{ AppModule }, prismaModule] = await Promise.all([
      import('./app.module.js'),
      import('./database/prisma.service.js'),
    ]);
    schema = 'phase3_' + randomUUID().replaceAll('-', '');
    setup = new Client({ connectionString: process.env.DATABASE_URL });
    await setup.connect();
    await setup.query(`CREATE SCHEMA "${schema}"`);
    await setup.query(`SET search_path TO "${schema}", public`);
    const migrations = join(process.cwd(), 'prisma', 'migrations');
    const dirs = (await readdir(migrations, { withFileTypes: true })).filter((d) =>
      d.isDirectory(),
    );
    for (const dir of dirs.map((d) => d.name).sort()) {
      await setup.query(await readFile(join(migrations, dir, 'migration.sql'), 'utf8'));
    }
    prisma = new PrismaClient({
      adapter: new PrismaPg(
        {
          connectionString: process.env.DATABASE_URL,
          options: `-c search_path=${schema},public`,
        },
        { schema },
      ),
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(prismaModule.PrismaService)
      .useValue(prisma)
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ProblemDetailsFilter());
    app.useGlobalInterceptors(new ExactValuesInterceptor());
    app.useGlobalPipes(
      new ValidationPipe({
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        forbidNonWhitelisted: true,
        transform: true,
        whitelist: true,
      }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    owner = await createPrincipal(Role.OWNER);
    cashier = await createPrincipal(Role.CASHIER);
  }, 30_000);

  afterEach(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await setup.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await setup.end();
  }, 30_000);

  async function createPrincipal(role: Role): Promise<SessionHeaders> {
    const id = randomUUID();
    const token = randomUUID();
    const csrf = randomUUID();
    await prisma.user.create({
      data: {
        id,
        username: `phase3-${role.toLowerCase()}-${id}`,
        displayName: `Phase 3 ${role}`,
        role,
        passwordHash: await argon2.hash(`phase3-password-${id}`, { type: argon2.argon2id }),
        passwordChangedAt: new Date(),
        authSessions: {
          create: {
            id: randomUUID(),
            tokenHash: createHash('sha256').update(token).digest(),
            lastSeenAt: new Date(),
            expiresAt: new Date(Date.now() + 3_600_000),
          },
        },
      },
    });
    return {
      cookie: `karaoke_session=${token}; karaoke_csrf=${csrf}`,
      origin: 'http://counter.localhost:8080',
      'x-csrf-token': csrf,
    };
  }

  function request(
    principal: SessionHeaders,
    options: Omit<InjectOptions, 'headers'> & { headers?: Record<string, string> },
  ) {
    return app.inject({ ...options, headers: { ...principal, ...options.headers } });
  }

  function expectProblem(response: LightMyRequestResponse, status: number, code: string) {
    expect(response.statusCode).toBe(status);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({ status, code });
  }

  function required<T>(value: T | null | undefined, message: string): T {
    if (value === null || value === undefined) throw new Error(message);
    return value;
  }

  it('enforces CSRF and frozen role authority', async () => {
    const missingCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { cookie: cashier.cookie, origin: cashier.origin },
      payload: { openingCashVnd: '0' },
    });
    expectProblem(missingCsrf, 403, 'FORBIDDEN');

    const ownerCannotOpenShift = await request(owner, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '0' },
    });
    expectProblem(ownerCannotOpenShift, 403, 'FORBIDDEN');

    const cashierCannotAdminister = await request(cashier, {
      method: 'POST',
      url: '/api/v1/categories',
      headers: { 'idempotency-key': randomUUID() },
      payload: { name: 'Forbidden category', active: true },
    });
    expectProblem(cashierCannotAdminister, 403, 'FORBIDDEN');
  });

  it('accepts exactly one concurrent opening cash update for the same shift version', async () => {
    const secondCashier = await createPrincipal(Role.CASHIER);
    const opened = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '0' },
    });
    expect(opened.statusCode).toBe(201);
    const { id, version } = opened.json<{ id: string; version: number }>();
    await setup.query('BEGIN');
    await setup.query('SELECT id FROM shifts WHERE id = $1 FOR UPDATE', [id]);
    const pending = Promise.all(
      [cashier, secondCashier].map((principal, index) =>
        request(principal, {
          method: 'PATCH',
          url: '/api/v1/shifts/current/opening-cash',
          headers: { 'idempotency-key': randomUUID(), 'if-match': String(version) },
          payload: { openingCashVnd: index === 0 ? '100000' : '200000' },
        }),
      ),
    );
    try {
      await waitForBlockedCommands(2);
    } finally {
      await setup.query('ROLLBACK');
    }
    const results = await pending;
    expect(results.map((result) => result.statusCode).sort()).toEqual([200, 412]);
    const winner = required(
      results.find((result) => result.statusCode === 200),
      'Missing update',
    );
    const stale = required(
      results.find((result) => result.statusCode === 412),
      'Missing conflict',
    );
    expectProblem(stale, 412, 'VERSION_MISMATCH');
    const shift = await prisma.shift.findUniqueOrThrow({ where: { id } });
    expect(shift.version).toBe(version + 1);
    expect(shift.openingCashVnd.toString()).toBe(
      winner.json<{ openingCashVnd: string }>().openingCashVnd,
    );
    expect(
      await prisma.auditLog.count({
        where: { entityId: id, action: 'SHIFT_OPENING_CASH_UPDATED' },
      }),
    ).toBe(1);
  }, 15000);

  async function waitForBlockedCommands(count: number) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const result = await setup.query<{ count: number }>(`
        WITH RECURSIVE queue(pid) AS (
          SELECT pg_backend_pid()
          UNION
          SELECT l.pid FROM pg_locks l JOIN queue q ON q.pid = ANY(pg_blocking_pids(l.pid))
          WHERE NOT l.granted
        ) SELECT (count(*) - 1)::int AS count FROM queue
      `);
      if ((result.rows[0]?.count ?? 0) >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`Expected ${count} queued database commands`);
  }

  it('blocks close for an in-use room without an active session, as reported by preview', async () => {
    const opened = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '0' },
    });
    expect(opened.statusCode).toBe(201);
    const { id } = opened.json<{ id: string }>();
    const room = await prisma.room.create({
      data: {
        id: randomUUID(),
        name: 'Room under reconciliation',
        state: 'IN_USE',
        roomType: 'STANDARD',
        hourlyRateVnd: 100000n,
      },
    });
    const preview = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/preview-close',
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({
      blockers: [{ code: 'ROOM_IN_USE', roomId: room.id, sessionId: null }],
    });
    const closed = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/close',
      headers: { 'idempotency-key': randomUUID() },
      payload: { actualCashVnd: '0' },
    });
    expectProblem(closed, 409, 'ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE');
    expect(await prisma.shift.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'OPEN',
      closedAt: null,
    });
    expect(await prisma.auditLog.count({ where: { entityId: id, action: 'SHIFT_CLOSED' } })).toBe(
      0,
    );
  });

  it('keeps beer purchases and allocations in sealed cases and returns loose cans exactly once after checkout', async () => {
    const category = await prisma.productCategory.create({
      data: { id: randomUUID(), name: 'Beer' },
    });
    const can = await prisma.unit.create({ data: { id: randomUUID(), code: 'CAN', name: 'Can' } });
    const pack = await prisma.unit.create({
      data: { id: randomUUID(), code: 'CASE', name: 'Case' },
    });
    const productId = randomUUID();
    const canId = randomUUID();
    const packId = randomUUID();
    const invalidProduct = await request(owner, {
      method: 'POST',
      url: '/api/v1/products',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        sku: 'INVALID-CASE',
        name: 'No case configured',
        categoryId: category.id,
        baseUnitId: can.id,
        salePricePerBaseUnitVnd: '15000',
        stockPolicy: 'BEER_SEALED_CASE',
        active: true,
        units: [
          {
            unitId: can.id,
            factorToBase: '1',
            base: true,
            canAllocateToRoom: false,
            sealedPackage: false,
            active: true,
          },
        ],
      },
    });
    expectProblem(invalidProduct, 422, 'INVALID_PRODUCT_UNIT');
    await prisma.product.create({
      data: {
        id: productId,
        sku: 'B24',
        name: 'Case of 24',
        categoryId: category.id,
        baseUnitId: can.id,
        salePricePerBaseUnitVnd: 15000n,
        stockPolicy: 'BEER_SEALED_CASE',
        units: {
          create: [
            { id: canId, unitId: can.id, factorToBase: 1n, isBase: true, canAllocateToRoom: false },
            { id: packId, unitId: pack.id, factorToBase: 24n, isSealedPackage: true },
          ],
        },
      },
    });
    const purchase = (productUnitId: string, quantity: string) =>
      request(owner, {
        method: 'POST',
        url: '/api/v1/inventory/purchases',
        headers: { 'idempotency-key': randomUUID() },
        payload: { productId, productUnitId, quantity, reason: 'Beer delivery' },
      });
    const repack = (newSku = false) =>
      request(owner, {
        method: newSku ? 'POST' : 'PATCH',
        url: newSku ? '/api/v1/products' : '/api/v1/products/' + productId,
        headers: { 'idempotency-key': randomUUID(), ...(newSku ? {} : { 'if-match': '1' }) },
        payload: {
          sku: newSku ? 'B20' : 'B24',
          name: 'Case of 20',
          categoryId: category.id,
          baseUnitId: can.id,
          salePricePerBaseUnitVnd: '15000',
          stockPolicy: 'BEER_SEALED_CASE',
          active: true,
          units: [
            {
              unitId: can.id,
              factorToBase: '1',
              base: true,
              canAllocateToRoom: false,
              sealedPackage: false,
              active: true,
            },
            {
              unitId: pack.id,
              factorToBase: '20',
              base: false,
              canAllocateToRoom: true,
              sealedPackage: true,
              active: true,
            },
          ],
        },
      });
    expect((await purchase(packId, '2')).statusCode).toBe(201);
    expectProblem(await repack(), 422, 'INVALID_PRODUCT_UNIT');
    const parallelProduct = await repack(true);
    expect(parallelProduct.statusCode).toBe(201);
    expect(parallelProduct.json().id).not.toBe(productId);
    expect(parallelProduct.json().units).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorToBase: '20', sealedPackage: true }),
      ]),
    );
    expectProblem(await purchase(canId, '1'), 422, 'INVALID_PRODUCT_UNIT');
    const adjustment = await request(owner, {
      method: 'POST',
      url: '/api/v1/inventory/adjustments',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        productId,
        location: 'MAIN_STOCK',
        movementType: 'DAMAGE',
        quantityBaseUnits: '1',
        reason: 'Damage test',
      },
    });
    expectProblem(adjustment, 422, 'INVALID_PRODUCT_UNIT');
    const invalidDefault = await request(owner, {
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        name: 'Invalid default',
        roomType: 'STANDARD',
        hourlyRateVnd: '100000',
        active: true,
        defaults: [{ productId, productUnitId: canId, quantity: '24' }],
      },
    });
    expectProblem(invalidDefault, 422, 'INVALID_PRODUCT_UNIT');
    const room = await prisma.room.create({
      data: { id: randomUUID(), name: 'Beer flow', roomType: 'STANDARD', hourlyRateVnd: 100000n },
    });
    const shift = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '0' },
    });
    expect(shift.statusCode).toBe(201);
    const defaultRoom = await prisma.room.create({
      data: {
        id: randomUUID(),
        name: 'Old default',
        roomType: 'STANDARD',
        hourlyRateVnd: 100000n,
        defaultProducts: {
          create: { productId, displayProductUnitId: canId, quantityBaseUnits: 24n },
        },
      },
    });
    const invalidOpen = await request(cashier, {
      method: 'POST',
      url: '/api/v1/sessions/open',
      headers: { 'idempotency-key': randomUUID() },
      payload: { roomId: defaultRoom.id },
    });
    expectProblem(invalidOpen, 422, 'INVALID_PRODUCT_UNIT');
    expect(await prisma.room.findUniqueOrThrow({ where: { id: defaultRoom.id } })).toMatchObject({
      state: 'AVAILABLE',
    });
    expect(await prisma.roomSession.count()).toBe(0);
    const opened = await request(cashier, {
      method: 'POST',
      url: '/api/v1/sessions/open',
      headers: { 'idempotency-key': randomUUID() },
      payload: { roomId: room.id },
    });
    expect(opened.statusCode).toBe(201);
    const root = opened.json<{ root: { id: string; version: number } }>().root;
    const url = `/api/v1/sessions/${root.id}`;
    const add = (productUnitId: string, quantity: string) =>
      request(cashier, {
        method: 'POST',
        url: url + '/items',
        headers: { 'if-match': String(root.version), 'idempotency-key': randomUUID() },
        payload: { productId, productUnitId, quantity },
      });
    expectProblem(await add(canId, '24'), 422, 'INVALID_PRODUCT_UNIT');
    const added = await add(packId, '1');
    expect(added.statusCode).toBe(200);
    const item = await prisma.sessionItem.findFirstOrThrow({
      where: { sessionId: root.id, productId },
    });
    const checkout = await request(cashier, {
      method: 'POST',
      url: url + '/checkout',
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(added.json().root.version) },
    });
    expect(checkout.statusCode).toBe(200);
    const otherCashier = await createPrincipal(Role.CASHIER);
    const selected = await request(otherCashier, {
      method: 'PUT',
      url: url + '/payment-method',
      headers: {
        'idempotency-key': randomUUID(),
        'if-match': String(checkout.json().session.version),
      },
      payload: { paymentMethod: 'CASH' },
    });
    expect(selected.statusCode).toBe(200);
    const { session, quote } = selected.json<{
      session: { version: number; checkoutTime: string };
      quote: { finalTotalVnd: string };
    }>();
    const change = (quantityBaseUnits: string, returnDisposition?: string, key = randomUUID()) =>
      request(cashier, {
        method: 'PATCH',
        url: url + '/items/' + item.id,
        headers: { 'if-match': String(session.version), 'idempotency-key': key },
        payload: { quantityBaseUnits, returnDisposition },
      });
    expectProblem(await change('25'), 422, 'INVALID_PRODUCT_UNIT');
    expectProblem(await change('23', 'RETURN_TO_MAIN'), 422, 'INVALID_RETURN_DISPOSITION');
    const returnKey = randomUUID();
    const pay = (version: number, expectedTotalVnd: string, key = randomUUID()) =>
      request(otherCashier, {
        method: 'POST',
        url: url + '/payment',
        headers: { 'idempotency-key': key, 'if-match': String(version) },
        payload: { paymentMethod: 'CASH', confirmation: 'RECEIVED_IN_FULL', expectedTotalVnd },
      });
    await setup.query('BEGIN');
    await setup.query('SELECT id FROM session_items WHERE id=$1 FOR UPDATE', [item.id]);
    const returning = Promise.resolve(change('23', 'RETURN_TO_LOOSE', returnKey));
    let paying;
    try {
      await waitForBlockedCommands(1);
      paying = Promise.resolve(pay(session.version, quote.finalTotalVnd));
      await waitForBlockedCommands(2);
    } finally {
      await setup.query('ROLLBACK');
    }
    const returned = await returning;
    expectProblem(await paying, 412, 'VERSION_MISMATCH');
    expect(await prisma.invoice.count()).toBe(0);
    expect(returned.statusCode).toBe(200);
    const retry = await change('23', 'RETURN_TO_LOOSE', returnKey);
    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toEqual(returned.json());
    expect(
      await prisma.inventoryMovement.count({
        where: { requestId: returnKey, movementType: 'RETURN_TO_LOOSE' },
      }),
    ).toBe(1);
    const balances = await prisma.stockBalance.findMany({ where: { productId } });
    expect(balances).toHaveLength(2);
    expect(balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ location: 'MAIN_STOCK', quantityBaseUnits: 24n }),
        expect.objectContaining({ location: 'LOOSE_STOCK', quantityBaseUnits: 1n }),
      ]),
    );
    expect(
      await prisma.sessionStockBalance.findUniqueOrThrow({
        where: { sessionId_productId: { sessionId: root.id, productId } },
      }),
    ).toMatchObject({ quantityBaseUnits: 23n });
    const estimate = await request(cashier, {
      method: 'POST',
      url: url + '/estimate',
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(estimate.statusCode).toBe(200);
    expect(estimate.json()).toMatchObject({
      cutoffAt: session.checkoutTime,
      finalTotalVnd: (BigInt(quote.finalTotalVnd) - 15000n).toString(),
    });
    const emptyMain = await request(owner, {
      method: 'POST',
      url: '/api/v1/inventory/adjustments',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        productId,
        location: 'MAIN_STOCK',
        movementType: 'STOCKTAKE_ADJUSTMENT',
        quantityBaseUnits: '-24',
        reason: 'Verified empty main stock',
      },
    });
    expect(emptyMain.statusCode).toBe(201);
    expectProblem(await repack(), 422, 'INVALID_PRODUCT_UNIT');
    expect(
      (await prisma.productUnit.findUniqueOrThrow({ where: { id: packId } })).factorToBase,
    ).toBe(24n);
    const paymentKey = randomUUID();
    const version = returned.json().root.version;
    const total = estimate.json().finalTotalVnd;
    await setup.query('BEGIN');
    await setup.query(
      'SELECT session_id FROM session_stock_balances WHERE session_id=$1 AND product_id=$2 FOR UPDATE',
      [root.id, productId],
    );
    const confirming = Promise.resolve(pay(version, total, paymentKey));
    let lateReturn;
    try {
      await waitForBlockedCommands(1);
      lateReturn = Promise.resolve(
        request(cashier, {
          method: 'PATCH',
          url: url + '/items/' + item.id,
          headers: { 'idempotency-key': randomUUID(), 'if-match': String(version) },
          payload: { quantityBaseUnits: '22', returnDisposition: 'RETURN_TO_LOOSE' },
        }),
      );
      await waitForBlockedCommands(2);
    } finally {
      await setup.query('ROLLBACK');
    }
    // Discard the response body as if the connection dropped after the payment committed.
    expect((await confirming).statusCode).toBe(201);
    expectProblem(await lateReturn, 409, 'SESSION_NOT_ACTIVE');
    const recovered = await pay(version, total, paymentKey);
    expect(recovered.statusCode).toBe(201);
    const receipt = recovered.json();
    expect(receipt).toMatchObject({
      totalVnd: total,
      status: 'PAID',
      billingRootSessionId: root.id,
    });
    expect(await prisma.invoice.count({ where: { billingRootSessionId: root.id } })).toBe(1);
    const sales = await prisma.inventoryMovement.findMany({
      where: { invoiceId: receipt.id, movementType: 'SALE', productId },
    });
    expect(sales).toHaveLength(1);
    expect(sales[0]?.quantityBaseUnits).toBe(23n);
    const reconciled = await request(otherCashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/preview-close',
    });
    expect(reconciled.json()).toMatchObject({
      cashInvoiceCount: 1,
      cashRevenueVnd: total,
      transferInvoiceCount: 0,
      theoreticalCashVnd: total,
      blockers: [],
    });
    const roomWithCase = await request(owner, {
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        name: 'One case by default',
        roomType: 'STANDARD',
        hourlyRateVnd: '100000',
        active: true,
        defaults: [{ productId, productUnitId: packId, quantity: '1' }],
      },
    });
    expect(roomWithCase.statusCode).toBe(201);
    expect((await repack()).statusCode).toBe(200);
    expect(
      (await prisma.productUnit.findUniqueOrThrow({ where: { id: packId } })).factorToBase,
    ).toBe(20n);
    expect(
      (
        await request(otherCashier, { method: 'GET', url: '/api/v1/invoices/' + receipt.id })
      ).json(),
    ).toEqual(receipt);
    expect((await purchase(packId, '1')).statusCode).toBe(201);
    expect(
      (
        await prisma.stockBalance.findUniqueOrThrow({
          where: { productId_location: { productId, location: 'MAIN_STOCK' } },
        })
      ).quantityBaseUnits,
    ).toBe(20n);
    const nextRoom = await request(cashier, {
      method: 'POST',
      url: '/api/v1/sessions/open',
      headers: { 'idempotency-key': randomUUID() },
      payload: { roomId: roomWithCase.json().id },
    });
    expect(nextRoom.statusCode).toBe(201);
    expect(nextRoom.json().items).toEqual([
      expect.objectContaining({ productId, quantityBaseUnits: '20' }),
    ]);
  }, 30000);

  async function createMasterData() {
    const categoryKey = randomUUID();
    const categoryBody = { name: `Phase 3 category ${categoryKey}`, active: true };
    const first = await request(owner, {
      method: 'POST',
      url: '/api/v1/categories',
      headers: { 'idempotency-key': categoryKey },
      payload: categoryBody,
    });
    expect(first.statusCode).toBe(201);
    const replay = await request(owner, {
      method: 'POST',
      url: '/api/v1/categories',
      headers: { 'idempotency-key': categoryKey },
      payload: { active: true, name: categoryBody.name },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json()).toEqual(first.json());
    const categoryId = first.json<{ id: string }>().id;

    const mismatch = await request(owner, {
      method: 'POST',
      url: '/api/v1/categories',
      headers: { 'idempotency-key': categoryKey },
      payload: { ...categoryBody, name: `${categoryBody.name} changed` },
    });
    expectProblem(mismatch, 409, 'IDEMPOTENCY_KEY_REUSED');

    const concurrentKey = randomUUID();
    const concurrentBody = { name: `Concurrent category ${concurrentKey}`, active: true };
    const concurrent = await Promise.all([
      request(owner, {
        method: 'POST',
        url: '/api/v1/categories',
        headers: { 'idempotency-key': concurrentKey },
        payload: concurrentBody,
      }),
      request(owner, {
        method: 'POST',
        url: '/api/v1/categories',
        headers: { 'idempotency-key': concurrentKey },
        payload: concurrentBody,
      }),
    ]);
    expect(concurrent.map((response) => response.statusCode)).toEqual([201, 201]);
    expect(concurrent[0]?.json()).toEqual(concurrent[1]?.json());

    const unit = await request(owner, {
      method: 'POST',
      url: '/api/v1/units',
      headers: { 'idempotency-key': randomUUID() },
      payload: { code: `U${randomUUID().slice(0, 8)}`, name: 'Bottle', active: true },
    });
    expect(unit.statusCode).toBe(201);
    const unitId = unit.json<{ id: string }>().id;

    const product = await request(owner, {
      method: 'POST',
      url: '/api/v1/products',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        sku: `SKU-${randomUUID().slice(0, 8)}`,
        name: 'Phase 3 water',
        categoryId,
        baseUnitId: unitId,
        salePricePerBaseUnitVnd: '12000',
        stockPolicy: 'RETURN_UNOPENED_TO_MAIN',
        active: true,
        units: [
          {
            unitId,
            factorToBase: '1',
            base: true,
            canAllocateToRoom: true,
            sealedPackage: true,
            active: true,
          },
        ],
      },
    });
    expect(product.statusCode).toBe(201);
    const productBody = product.json<{ id: string; units: Array<{ id: string }> }>();
    const productId = productBody.id;
    const baseUnit = productBody.units[0];
    if (!baseUnit) throw new Error('Created product did not return its base unit');
    const productUnitId = baseUnit.id;

    const companion = await request(owner, {
      method: 'POST',
      url: '/api/v1/products',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        sku: `PAGE-${randomUUID().slice(0, 8)}`,
        name: `Pagination companion ${randomUUID()}`,
        categoryId,
        baseUnitId: unitId,
        salePricePerBaseUnitVnd: '1000',
        stockPolicy: 'NOT_TRACKED',
        active: true,
        units: [
          {
            unitId,
            factorToBase: '1',
            base: true,
            canAllocateToRoom: true,
            sealedPackage: false,
            active: true,
          },
        ],
      },
    });
    expect(companion.statusCode).toBe(201);

    const purchase = await request(owner, {
      method: 'POST',
      url: '/api/v1/inventory/purchases',
      headers: { 'idempotency-key': randomUUID() },
      payload: { productId, productUnitId, quantity: '100', reason: 'Phase 3 acceptance' },
    });
    expect(purchase.statusCode).toBe(201);

    const room = await request(owner, {
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        name: `Phase 3 room ${randomUUID().slice(0, 8)}`,
        roomType: 'STANDARD',
        hourlyRateVnd: '120000',
        active: true,
        note: null,
        defaults: [{ productId, productUnitId, quantity: '2' }],
      },
    });
    expect(room.statusCode).toBe(201);
    const roomId = room.json<{ id: string }>().id;

    const looseKey = randomUUID();
    const looseWater = await request(owner, {
      method: 'POST',
      url: '/api/v1/inventory/adjustments',
      headers: { 'idempotency-key': looseKey },
      payload: {
        productId,
        location: 'LOOSE_STOCK',
        movementType: 'STOCKTAKE_ADJUSTMENT',
        quantityBaseUnits: '1',
        reason: 'Loose stock is reserved for beer',
      },
    });
    expectProblem(looseWater, 422, 'REQUEST_FAILED');
    expect(await prisma.inventoryMovement.count({ where: { requestId: looseKey } })).toBe(0);
    expect(
      await prisma.stockBalance.findUnique({
        where: { productId_location: { productId, location: 'LOOSE_STOCK' } },
      }),
    ).toBeNull();

    const stocktake = await request(owner, {
      method: 'POST',
      url: '/api/v1/inventory/adjustments',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        productId,
        location: 'MAIN_STOCK',
        movementType: 'STOCKTAKE_ADJUSTMENT',
        quantityBaseUnits: '-5',
        reason: 'Phase 3 signed stocktake acceptance',
      },
    });
    expect(stocktake.statusCode).toBe(201);
    expect(stocktake.json()).toMatchObject({
      movementType: 'STOCKTAKE_ADJUSTMENT',
      quantityBaseUnits: '5',
    });
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const inventoryReport = await request(owner, {
      method: 'GET',
      url: `/api/v1/reports/inventory?fromBusinessDate=${today}&toBusinessDate=${today}`,
    });
    expect(inventoryReport.statusCode).toBe(200);
    expect(
      inventoryReport
        .json<{ products: Array<{ productId: string; stocktakeNetBaseUnits: string }> }>()
        .products.find((entry) => entry.productId === productId),
    ).toMatchObject({ stocktakeNetBaseUnits: '-5' });
    const untracked = companion.json<{ id: string; units: Array<{ id: string }> }>();
    return { roomId, productId, productUnitId, untracked };
  }

  it('executes the full cash shift from room opening through payment, reprint, closing and reporting', async () => {
    const { roomId, productId, productUnitId, untracked } = await createMasterData();
    const shift = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '500000' },
    });
    expect(shift.statusCode).toBe(201);
    expect(shift.json()).toMatchObject({ status: 'OPEN', openingCashVnd: '500000' });

    const opened = await request(cashier, {
      method: 'POST',
      url: '/api/v1/sessions/open',
      headers: { 'idempotency-key': randomUUID() },
      payload: { roomId },
    });
    expect(opened.statusCode).toBe(201);
    const openedBody = opened.json<{ root: { id: string; version: number; sessionNo: string } }>();
    const sessionId = openedBody.root.id;
    let sessionVersion = openedBody.root.version;
    expect(BigInt(openedBody.root.sessionNo)).toBeGreaterThan(0n);

    const createBareRoom = async (label: string) => {
      const id = randomUUID();
      await prisma.room.create({
        data: {
          id,
          name: `${label} ${id}`,
          roomType: 'STANDARD',
          hourlyRateVnd: 100000n,
        },
      });
      return id;
    };
    const openBareSession = async (targetRoomId: string) => {
      const response = await request(cashier, {
        method: 'POST',
        url: '/api/v1/sessions/open',
        headers: { 'idempotency-key': randomUUID() },
        payload: { roomId: targetRoomId },
      });
      expect(response.statusCode).toBe(201);
      return response.json<{ root: { id: string; version: number } }>().root;
    };
    const mergeIntoMain = async (source: { id: string; version: number }) => {
      const response = await request(cashier, {
        method: 'POST',
        url: `/api/v1/sessions/${sessionId}/merge`,
        headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
        payload: { sourceSessionId: source.id, sourceVersion: source.version },
      });
      expect(response.statusCode).toBe(200);
      sessionVersion = response.json<{ root: { version: number } }>().root.version;
    };

    const concurrentRoomId = await createBareRoom('Concurrent open');
    const concurrentOpen = await Promise.all([
      request(cashier, {
        method: 'POST',
        url: '/api/v1/sessions/open',
        headers: { 'idempotency-key': randomUUID() },
        payload: { roomId: concurrentRoomId },
      }),
      request(cashier, {
        method: 'POST',
        url: '/api/v1/sessions/open',
        headers: { 'idempotency-key': randomUUID() },
        payload: { roomId: concurrentRoomId },
      }),
    ]);
    expect(concurrentOpen.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    const concurrentSession = required(
      concurrentOpen.find((response) => response.statusCode === 201),
      'Concurrent open did not return a successful response',
    ).json<{ root: { id: string; version: number } }>().root;
    const sourceItems = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${concurrentSession.id}/items`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(concurrentSession.version) },
      payload: { productId, productUnitId, quantity: '2' },
    });
    expect(sourceItems.statusCode).toBe(200);
    const sourceItem = await prisma.sessionItem.findFirstOrThrow({
      where: { sessionId: concurrentSession.id, productId },
    });
    const returnSourceItems = () =>
      request(cashier, {
        method: 'PATCH',
        url: `/api/v1/sessions/${sessionId}/items/${sourceItem.id}`,
        headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
        payload: { quantityBaseUnits: '0', returnDisposition: 'RETURN_TO_MAIN' },
      });
    expect((await returnSourceItems()).statusCode).toBe(404);
    await mergeIntoMain(sourceItems.json().root);
    const returned = await returnSourceItems();
    expect(returned.statusCode).toBe(200);
    sessionVersion = returned.json().root.version;
    expect(
      await prisma.inventoryMovement.findFirst({
        where: { fromSessionId: concurrentSession.id, productId, toLocation: 'MAIN_STOCK' },
      }),
    ).toMatchObject({ quantityBaseUnits: 2n });

    const transferSourceRoom = await createBareRoom('Transfer source');
    const transferTargetA = await createBareRoom('Transfer target A');
    const transferTargetB = await createBareRoom('Transfer target B');
    const transferSession = await openBareSession(transferSourceRoom);
    const transferRace = await Promise.all([
      request(cashier, {
        method: 'POST',
        url: `/api/v1/sessions/${transferSession.id}/transfer`,
        headers: { 'idempotency-key': randomUUID(), 'if-match': '1' },
        payload: { targetRoomId: transferTargetA },
      }),
      request(cashier, {
        method: 'POST',
        url: `/api/v1/sessions/${transferSession.id}/transfer`,
        headers: { 'idempotency-key': randomUUID(), 'if-match': '1' },
        payload: { targetRoomId: transferTargetB },
      }),
    ]);
    expect(transferRace.filter((response) => response.statusCode === 200)).toHaveLength(1);
    expect(
      transferRace.filter((response) => [409, 412].includes(response.statusCode)),
    ).toHaveLength(1);
    const transferred = required(
      transferRace.find((response) => response.statusCode === 200),
      'Transfer race did not return a successful response',
    ).json<{ root: { id: string; version: number } }>().root;
    const sourceRoomAfterTransfer = await prisma.room.findUniqueOrThrow({
      where: { id: transferSourceRoom },
    });
    expect(sourceRoomAfterTransfer.state).toBe('CLEANING');
    expect(
      required(sourceRoomAfterTransfer.cleaningDueAt, 'Cleaning due timestamp missing').getTime() -
        required(
          sourceRoomAfterTransfer.cleaningStartedAt,
          'Cleaning start timestamp missing',
        ).getTime(),
    ).toBe(3 * 60_000);
    await mergeIntoMain(transferred);

    const groupRoot = await openBareSession(await createBareRoom('Nested merge root'));
    const groupChild = await openBareSession(await createBareRoom('Nested merge child'));
    const firstMerge = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${groupRoot.id}/merge`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': '1' },
      payload: { sourceSessionId: groupChild.id, sourceVersion: 1 },
    });
    expect(firstMerge.statusCode).toBe(200);
    const nestedRoot = firstMerge.json<{ root: { id: string; version: number } }>().root;
    await mergeIntoMain(nestedRoot);
    const mergedGroupRows = await prisma.roomSession.findMany({
      where: { id: { in: [groupRoot.id, groupChild.id] } },
      select: { billingRootSessionId: true },
    });
    expect(mergedGroupRows).toEqual([
      { billingRootSessionId: sessionId },
      { billingRootSessionId: sessionId },
    ]);

    const added = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/items`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
      payload: { productId, productUnitId, quantity: '1' },
    });
    expect(added.statusCode).toBe(200);
    sessionVersion = added.json<{ root: { version: number } }>().root.version;
    const addedUntracked = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/items`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
      payload: {
        productId: untracked.id,
        productUnitId: required(untracked.units[0], 'Missing unit').id,
        quantity: '3',
      },
    });
    expect(addedUntracked.statusCode).toBe(200);
    sessionVersion = addedUntracked.json<{ root: { version: number } }>().root.version;

    const estimate = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/estimate`,
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(estimate.statusCode).toBe(200);
    expect(estimate.json<{ finalTotalVnd: string }>().finalTotalVnd).toMatch(/^(0|[1-9][0-9]*)$/);
    const map = await request(cashier, { method: 'GET', url: '/api/v1/rooms/map' });
    expect(map.json().rooms).toContainEqual(
      expect.objectContaining({
        room: expect.objectContaining({ id: roomId }),
        currentEstimate: estimate.json(),
      }),
    );

    const checkout = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/checkout`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
    });
    expect(checkout.statusCode).toBe(200);
    const checkoutBody = checkout.json<{
      session: { version: number; checkoutTimeOriginal: string; checkoutTime: string };
      quote: { finalTotalVnd: string; preRoundTotalRawVnd: string };
    }>();
    expect(checkoutBody.session.checkoutTime).toBe(checkoutBody.session.checkoutTimeOriginal);
    expect(checkoutBody.quote.preRoundTotalRawVnd).toMatch(/^\d+\.\d{6}$/);
    sessionVersion = checkoutBody.session.version;

    const repeatedCheckout = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/checkout`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
    });
    expect(repeatedCheckout.statusCode).toBe(200);
    expect(repeatedCheckout.json()).toEqual(checkoutBody);
    const frozenEstimate = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/estimate`,
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(frozenEstimate.json()).toMatchObject({
      type: 'ESTIMATE',
      cutoffAt: checkoutBody.session.checkoutTime,
      preRoundTotalRawVnd: checkoutBody.quote.preRoundTotalRawVnd,
    });

    const postCheckoutItem = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/items`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
      payload: { productId, productUnitId, quantity: '1' },
    });
    expect(postCheckoutItem.statusCode).toBe(200);
    sessionVersion = postCheckoutItem.json<{ root: { version: number } }>().root.version;

    const adjusted = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/time-adjustment`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
      payload: { checkoutTime: checkoutBody.session.checkoutTime },
    });
    expect(adjusted.statusCode).toBe(200);
    sessionVersion = adjusted.json<{ session: { version: number } }>().session.version;

    const blockedPreview = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/preview-close',
    });
    expect(blockedPreview.statusCode).toBe(200);
    expect(blockedPreview.json<{ blockers: unknown[] }>().blockers).toContainEqual({
      code: 'CHECKOUT_AWAITING_PAYMENT',
      roomId,
      sessionId,
    });

    const paymentMethod = await request(cashier, {
      method: 'PUT',
      url: `/api/v1/sessions/${sessionId}/payment-method`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
      payload: { paymentMethod: 'CASH' },
    });
    expect(paymentMethod.statusCode).toBe(200);
    const paymentBody = paymentMethod.json<{
      session: { version: number };
      quote: { finalTotalVnd: string };
    }>();
    sessionVersion = paymentBody.session.version;
    const expectedTotalVnd = paymentBody.quote.finalTotalVnd;

    const paymentKeys = [randomUUID(), randomUUID()];
    const paymentRace = await Promise.all(
      paymentKeys.map((paymentKey) =>
        request(cashier, {
          method: 'POST',
          url: `/api/v1/sessions/${sessionId}/payment`,
          headers: { 'idempotency-key': paymentKey, 'if-match': String(sessionVersion) },
          payload: {
            paymentMethod: 'CASH',
            expectedTotalVnd,
            confirmation: 'RECEIVED_IN_FULL',
          },
        }),
      ),
    );
    expect(paymentRace.filter((response) => response.statusCode === 201)).toHaveLength(1);
    expect(paymentRace.filter((response) => response.statusCode === 409)).toHaveLength(1);
    const paidIndex = paymentRace.findIndex((response) => response.statusCode === 201);
    const paymentKey = required(paymentKeys[paidIndex], 'Successful payment key missing');
    const paid = required(paymentRace[paidIndex], 'Successful payment response missing');
    expect(paid.statusCode).toBe(201);
    const invoice = paid.json<{ id: string; status: string; totalVnd: string }>();
    expect(invoice).toMatchObject({ status: 'PAID', totalVnd: expectedTotalVnd });
    const invoiceId = invoice.id;
    expect(await prisma.invoiceSessionLink.count({ where: { invoiceId } })).toBe(5);

    const replay = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/payment`,
      headers: { 'idempotency-key': paymentKey, 'if-match': String(sessionVersion) },
      payload: {
        confirmation: 'RECEIVED_IN_FULL',
        expectedTotalVnd,
        paymentMethod: 'CASH',
      },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json()).toEqual(paid.json());
    await printAndClose(roomId, invoiceId);
    await verifyReportDates(productId, sessionId, invoiceId);
    const report = await request(owner, { method: 'GET', url: '/api/v1/reports/inventory' });
    expect(report.json().topSellingProducts).toContainEqual(
      expect.objectContaining({
        productId: untracked.id,
        soldBaseUnits: '3',
        mainStockBaseUnits: '0',
      }),
    );
  }, 30_000);

  async function printAndClose(roomId: string, invoiceId: string) {
    const firstPrint = await request(cashier, {
      method: 'POST',
      url: `/api/v1/invoices/${invoiceId}/print`,
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(firstPrint.statusCode).toBe(201);
    expect(firstPrint.json()).toMatchObject({ printNumber: 1, isCopy: false });
    const secondPrint = await request(cashier, {
      method: 'POST',
      url: `/api/v1/invoices/${invoiceId}/print`,
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(secondPrint.statusCode).toBe(201);
    expect(secondPrint.json()).toMatchObject({ printNumber: 2, isCopy: true });

    const room = await request(cashier, { method: 'GET', url: `/api/v1/rooms/${roomId}` });
    expect(room.statusCode).toBe(200);
    expect(room.json()).toMatchObject({ state: 'CLEANING' });
    const persistedCleaningRoom = await prisma.room.findUniqueOrThrow({ where: { id: roomId } });
    expect(
      required(persistedCleaningRoom.cleaningDueAt, 'Cleaning due timestamp missing').getTime() -
        required(
          persistedCleaningRoom.cleaningStartedAt,
          'Cleaning start timestamp missing',
        ).getTime(),
    ).toBe(3 * 60_000);
    const cleaned = await request(cashier, {
      method: 'POST',
      url: `/api/v1/rooms/${roomId}/cleaning/complete`,
      headers: {
        'idempotency-key': randomUUID(),
        'if-match': String(room.json<{ version: number }>().version),
      },
    });
    expect(cleaned.statusCode).toBe(200);
    expect(cleaned.json()).toMatchObject({ state: 'AVAILABLE' });

    const preview = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/preview-close',
    });
    expect(preview.statusCode).toBe(200);
    const theoretical = preview.json<{ theoreticalCashVnd: string }>().theoreticalCashVnd;
    const closed = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/close',
      headers: { 'idempotency-key': randomUUID() },
      payload: { actualCashVnd: theoretical },
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json()).toMatchObject({ status: 'CLOSED', cashVarianceVnd: '0' });

    expect(await prisma.auditLog.count()).toBeGreaterThan(0);
    expect(await prisma.outboxEvent.count()).toBeGreaterThan(0);
    expect(await prisma.inventoryMovement.count()).toBeGreaterThanOrEqual(3);
  }

  async function verifyReportDates(productId: string, sessionId: string, invoiceId: string) {
    const day = '2005-01-02';
    const movement = {
      productId,
      fromLocation: 'MAIN_STOCK' as const,
      reason: 'Report boundary fixture',
    };
    await prisma.inventoryMovement.createMany({
      data: [
        {
          ...movement,
          id: randomUUID(),
          requestId: randomUUID(),
          movementType: 'DAMAGE',
          quantityBaseUnits: 3n,
          occurredAt: new Date(day + 'T00:00:00+07:00'),
        },
        {
          ...movement,
          id: randomUUID(),
          requestId: randomUUID(),
          movementType: 'DAMAGE',
          quantityBaseUnits: 7n,
          occurredAt: new Date('2005-01-03T00:00:00+07:00'),
        },
        {
          id: randomUUID(),
          requestId: randomUUID(),
          productId,
          fromSessionId: sessionId,
          fromLocation: 'ROOM_ALLOCATED',
          movementType: 'DAMAGE',
          reason: 'Session business date fixture',
          quantityBaseUnits: 1n,
          occurredAt: new Date(day + 'T12:00:00+07:00'),
        },
      ],
    });
    const onDay = async (date: string) => {
      const report = await request(owner, {
        method: 'GET',
        url: `/api/v1/reports/inventory?fromBusinessDate=${date}&toBusinessDate=${date}`,
      });
      expect(report.statusCode).toBe(200);
      return report
        .json<{ products: Array<{ productId: string; soldBaseUnits: string }> }>()
        .products.find((row) => row.productId === productId);
    };
    expect(await onDay(day)).toMatchObject({ damageBaseUnits: '3', soldBaseUnits: '0' });
    const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const sales = await prisma.inventoryMovement.aggregate({
      where: { productId, invoiceId, movementType: 'SALE' },
      _sum: { quantityBaseUnits: true },
    });
    expect(await onDay(invoice.businessDate.toISOString().slice(0, 10))).toMatchObject({
      damageBaseUnits: '1',
      soldBaseUnits: sales._sum.quantityBaseUnits?.toString(),
    });
  }

  it('reconciles overdue cleaning from database time exactly once', async () => {
    const overdueRoomId = randomUUID();
    await prisma.room.create({
      data: {
        id: overdueRoomId,
        name: `Overdue cleaning ${overdueRoomId}`,
        roomType: 'STANDARD',
        hourlyRateVnd: 100000n,
        state: 'CLEANING',
        cleaningStartedAt: new Date(Date.now() - 10 * 60_000),
        cleaningDueAt: new Date(Date.now() - 7 * 60_000),
      },
    });
    const reconciler = app.get(CleaningReconcilerService);
    expect(await reconciler.reconcileDueRooms()).toBe(1);
    expect(await reconciler.reconcileDueRooms()).toBe(0);
    expect(await prisma.room.findUniqueOrThrow({ where: { id: overdueRoomId } })).toMatchObject({
      state: 'AVAILABLE',
      cleaningStartedAt: null,
      cleaningDueAt: null,
      version: 2,
    });
    expect(await prisma.auditLog.count({ where: { entityId: overdueRoomId } })).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { aggregateId: overdueRoomId } })).toBe(1);
  });

  it('applies filters, inactive-room selection and query validation', async () => {
    const category = await prisma.productCategory.create({
      data: { id: randomUUID(), name: 'Beverages' },
    });
    const unit = await prisma.unit.create({
      data: { id: randomUUID(), name: 'Bottle', code: 'BT' },
    });
    await prisma.product.createMany({
      data: ['A', 'B'].map((name) => ({
        name,
        sku: name,
        id: randomUUID(),
        categoryId: category.id,
        baseUnitId: unit.id,
        salePricePerBaseUnitVnd: 1000n,
        stockPolicy: 'NOT_TRACKED' as const,
      })),
    });
    const invalidPrint = await request(cashier, {
      method: 'POST',
      url: '/api/v1/invoices/undefined/print',
      headers: { 'idempotency-key': randomUUID() },
    });
    expectProblem(invalidPrint, 404, 'REQUEST_FAILED');
    expect(await prisma.invoicePrint.count()).toBe(0);
    const firstProductPage = await request(owner, {
      method: 'GET',
      url: '/api/v1/products?limit=1',
    });
    const firstProductPageBody = firstProductPage.json<{
      data: Array<{ id: string }>;
      page: { nextCursor: string | null };
    }>();
    expect(firstProductPageBody.data).toHaveLength(1);
    expect(firstProductPageBody.page.nextCursor).toMatch(/^[0-9a-f-]{36}$/i);
    const secondProductPage = await request(owner, {
      method: 'GET',
      url: `/api/v1/products?limit=1&cursor=${firstProductPageBody.page.nextCursor}`,
    });
    const secondProductPageBody = secondProductPage.json<{ data: Array<{ id: string }> }>();
    expect(secondProductPageBody.data).toHaveLength(1);
    expect(required(secondProductPageBody.data[0], 'Second product page is empty').id).not.toBe(
      required(firstProductPageBody.data[0], 'First product page is empty').id,
    );

    const noMatchProduct = await request(owner, {
      method: 'GET',
      url: '/api/v1/products?query=definitely-no-such-product',
    });
    expect(noMatchProduct.statusCode).toBe(200);
    expect(noMatchProduct.json()).toMatchObject({ data: [] });

    const unknownProductId = randomUUID();
    const balances = await request(owner, {
      method: 'GET',
      url: `/api/v1/inventory/balances?productId=${unknownProductId}`,
    });
    expect(balances.json()).toMatchObject({ data: [] });
    const movements = await request(owner, {
      method: 'GET',
      url: `/api/v1/inventory/movements?productId=${unknownProductId}`,
    });
    expect(movements.json()).toMatchObject({ data: [] });

    const futureShifts = await request(owner, {
      method: 'GET',
      url: '/api/v1/shifts?fromBusinessDate=2099-01-01&toBusinessDate=2099-12-31',
    });
    expect(futureShifts.json()).toMatchObject({ data: [] });
    const futureInvoices = await request(owner, {
      method: 'GET',
      url: '/api/v1/invoices?fromBusinessDate=2099-01-01&toBusinessDate=2099-12-31',
    });
    expect(futureInvoices.json()).toMatchObject({ data: [] });
    const transferRevenue = await request(owner, {
      method: 'GET',
      url: '/api/v1/reports/revenue?fromBusinessDate=2020-01-01&toBusinessDate=2099-12-31&paymentMethod=BANK_TRANSFER',
    });
    expect(transferRevenue.json()).toMatchObject({
      invoiceCount: 0,
      cashRevenueVnd: '0',
      transferRevenueVnd: '0',
    });
    const audit = await request(owner, {
      method: 'GET',
      url: '/api/v1/audit-logs?action=DEFINITELY_NOT_AN_ACTION',
    });
    expect(audit.json()).toMatchObject({ data: [] });

    const inactiveRoomId = randomUUID();
    await prisma.room.create({
      data: {
        id: inactiveRoomId,
        name: `Inactive ${inactiveRoomId}`,
        roomType: 'STANDARD',
        hourlyRateVnd: 100000n,
        isActive: false,
      },
    });
    const defaultMap = await request(owner, { method: 'GET', url: '/api/v1/rooms/map' });
    expect(defaultMap.json<{ rooms: Array<{ room: { id: string } }> }>().rooms).not.toContainEqual(
      expect.objectContaining({ room: expect.objectContaining({ id: inactiveRoomId }) }),
    );
    const completeMap = await request(owner, {
      method: 'GET',
      url: '/api/v1/rooms/map?includeInactive=true',
    });
    expect(completeMap.json<{ rooms: Array<{ room: { id: string } }> }>().rooms).toContainEqual(
      expect.objectContaining({ room: expect.objectContaining({ id: inactiveRoomId }) }),
    );

    const maintenanceRoomId = randomUUID();
    await prisma.room.create({
      data: {
        id: maintenanceRoomId,
        name: `Maintenance ${maintenanceRoomId}`,
        roomType: 'STANDARD',
        hourlyRateVnd: 100000n,
      },
    });
    const maintenance = await request(owner, {
      method: 'POST',
      url: `/api/v1/rooms/${maintenanceRoomId}/maintenance`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': '1' },
      payload: { enabled: true, note: 'Runtime status acceptance' },
    });
    expect(maintenance.statusCode).toBe(200);
    expect(maintenance.json()).toMatchObject({ state: 'MAINTENANCE', version: 2 });

    const invalidLimit = await request(owner, {
      method: 'GET',
      url: '/api/v1/products?limit=0',
    });
    expectProblem(invalidLimit, 422, 'REQUEST_FAILED');
    const invalidRange = await request(owner, {
      method: 'GET',
      url: '/api/v1/shifts?fromBusinessDate=2099-12-31&toBusinessDate=2099-01-01',
    });
    expectProblem(invalidRange, 422, 'REQUEST_FAILED');
    const invalidCursor = await request(owner, {
      method: 'GET',
      url: `/api/v1/products?cursor=${randomUUID()}`,
    });
    expectProblem(invalidCursor, 422, 'REQUEST_FAILED');
  });

  it('rejects an obsolete count after another cashier changes opening cash and accepts a reviewed count', async () => {
    const opened = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '100000' },
    });
    expect(opened.statusCode).toBe(201);
    const preview = () =>
      request(cashier, { method: 'POST', url: '/api/v1/shifts/current/preview-close' });
    const first = (await preview()).json();
    const other = await createPrincipal(Role.CASHIER);
    const changed = await request(other, {
      method: 'PATCH',
      url: '/api/v1/shifts/current/opening-cash',
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(opened.json().version) },
      payload: { openingCashVnd: '200000' },
    });
    expect(changed.statusCode).toBe(200);
    const close = (actualCashVnd: string, previewToken: string, key = randomUUID()) =>
      request(cashier, {
        method: 'POST',
        url: '/api/v1/shifts/current/close',
        headers: { 'idempotency-key': key },
        payload: { actualCashVnd, previewToken },
      });
    expectProblem(await close('100000', first.previewToken), 412, 'VERSION_MISMATCH');
    const fresh = (await preview()).json();
    expect(fresh).toMatchObject({ openingCashVnd: '200000', theoreticalCashVnd: '200000' });
    const key = randomUUID();
    const closed = await close('200000', fresh.previewToken, key);
    expect(closed.statusCode).toBe(200);
    expect(closed.json()).toMatchObject({ status: 'CLOSED', cashVarianceVnd: '0' });
    expect((await close('200000', fresh.previewToken, key)).json()).toEqual(closed.json());
  });

  it('keeps bank transfer out of theoretical cash and replays close idempotently', async () => {
    const openedShift = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '1000' },
    });
    expect(openedShift.statusCode).toBe(201);
    const bankRoomId = randomUUID();
    const prior = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/preview-close',
    });
    expect(prior.json().previewToken).toMatch(/^[a-f0-9]{64}$/);
    await prisma.room.create({
      data: {
        id: bankRoomId,
        name: `Bank transfer ${bankRoomId}`,
        roomType: 'STANDARD',
        hourlyRateVnd: 60000n,
      },
    });
    const openedSession = await request(cashier, {
      method: 'POST',
      url: '/api/v1/sessions/open',
      headers: { 'idempotency-key': randomUUID() },
      payload: { roomId: bankRoomId },
    });
    const bankSession = openedSession.json<{ root: { id: string; version: number } }>().root;
    const checkout = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${bankSession.id}/checkout`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(bankSession.version) },
    });
    const checkoutBody = checkout.json<{
      session: { version: number };
      quote: { finalTotalVnd: string };
    }>();
    const method = await request(cashier, {
      method: 'PUT',
      url: `/api/v1/sessions/${bankSession.id}/payment-method`,
      headers: {
        'idempotency-key': randomUUID(),
        'if-match': String(checkoutBody.session.version),
      },
      payload: { paymentMethod: 'BANK_TRANSFER' },
    });
    const methodBody = method.json<{
      session: { version: number };
      quote: { finalTotalVnd: string };
    }>();
    const payment = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${bankSession.id}/payment`,
      headers: {
        'idempotency-key': randomUUID(),
        'if-match': String(methodBody.session.version),
      },
      payload: {
        paymentMethod: 'BANK_TRANSFER',
        expectedTotalVnd: methodBody.quote.finalTotalVnd,
        confirmation: 'RECEIVED_IN_FULL',
      },
    });
    expect(payment.statusCode).toBe(201);
    const preview = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/preview-close',
    });
    expect(preview.json()).toMatchObject({
      cashRevenueVnd: '0',
      transferInvoiceCount: 1,
      transferRevenueVnd: methodBody.quote.finalTotalVnd,
      theoreticalCashVnd: '1000',
      blockers: [],
    });
    expectProblem(
      await request(cashier, {
        method: 'POST',
        url: '/api/v1/shifts/current/close',
        headers: { 'idempotency-key': randomUUID() },
        payload: { actualCashVnd: '1000', previewToken: prior.json().previewToken },
      }),
      412,
      'VERSION_MISMATCH',
    );
    const closeKey = randomUUID();
    const closed = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/close',
      headers: { 'idempotency-key': closeKey },
      payload: { actualCashVnd: '500' },
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json()).toMatchObject({
      theoreticalCashVnd: '1000',
      actualCashVnd: '500',
      cashVarianceVnd: '-500',
    });
    const replay = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/close',
      headers: { 'idempotency-key': closeKey },
      payload: { actualCashVnd: '500' },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(closed.json());
  });

  it('charges exactly 5000 VND for three one-minute segments after two transfers', async () => {
    const shift = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '0' },
    });
    expect(shift.statusCode).toBe(201);
    const rooms = [randomUUID(), randomUUID(), randomUUID()] as const;
    await prisma.room.createMany({
      data: rooms.map((id) => ({
        id,
        name: `Exact rounding ${id}`,
        roomType: 'STANDARD',
        hourlyRateVnd: 100000n,
      })),
    });
    const open = await request(cashier, {
      method: 'POST',
      url: '/api/v1/sessions/open',
      headers: { 'idempotency-key': randomUUID() },
      payload: { roomId: rooms[0] },
    });
    expect(open.statusCode).toBe(201);
    let root = open.json<{ root: { id: string; version: number } }>().root;
    for (const targetRoomId of rooms.slice(1)) {
      // Normalize test time, not business data: each transfer must follow its segment start.
      await prisma.roomUsageSegment.updateMany({
        where: { sessionId: root.id, endedAt: null },
        data: { startedAt: new Date(Date.now() - 1000) },
      });
      const transfer = await request(cashier, {
        method: 'POST',
        url: `/api/v1/sessions/${root.id}/transfer`,
        headers: { 'idempotency-key': randomUUID(), 'if-match': String(root.version) },
        payload: { targetRoomId },
      });
      expect(transfer.statusCode).toBe(200);
      const next = transfer.json<{ root: typeof root }>().root;
      expect(next.id).toBe(root.id);
      root = next;
    }
    const segments = await prisma.roomUsageSegment.findMany({
      where: { sessionId: root.id },
      orderBy: { sequenceNo: 'asc' },
    });
    expect(segments).toHaveLength(3);
    const fixtureEnd = Date.now() - 1000;
    await prisma.$transaction(
      segments.map((segment, index) => {
        const end = fixtureEnd - (2 - index) * 60_000;
        return prisma.roomUsageSegment.update({
          where: { id: segment.id },
          data: {
            startedAt: new Date(end - (segment.endedAt ? 60_000 : 0)),
            ...(segment.endedAt ? { endedAt: new Date(end) } : {}),
          },
        });
      }),
    );
    const checkout = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${root.id}/checkout`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(root.version) },
    });
    expect(checkout.statusCode).toBe(200);
    const checkoutBody = checkout.json<{
      session: { version: number };
      quote: { finalTotalVnd: string };
    }>();
    const method = await request(cashier, {
      method: 'PUT',
      url: `/api/v1/sessions/${root.id}/payment-method`,
      headers: {
        'idempotency-key': randomUUID(),
        'if-match': String(checkoutBody.session.version),
      },
      payload: { paymentMethod: 'CASH' },
    });
    expect(method.statusCode).toBe(200);
    const selection = method.json<typeof checkoutBody>();
    const paymentOptions = {
      method: 'POST' as const,
      url: `/api/v1/sessions/${root.id}/payment`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(selection.session.version) },
      payload: {
        paymentMethod: 'CASH',
        expectedTotalVnd: selection.quote.finalTotalVnd,
        confirmation: 'RECEIVED_IN_FULL',
      },
    };
    const payment = await request(cashier, paymentOptions);
    expect(payment.statusCode).toBe(201);
    const paid = payment.json<{ id: string }>();
    expect((await request(cashier, paymentOptions)).json()).toEqual(paid);
    const read = await request(cashier, { method: 'GET', url: `/api/v1/invoices/${paid.id}` });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual(paid);
    const stored = await prisma.invoice.findUniqueOrThrow({
      where: { id: paid.id },
      include: { roomLines: { orderBy: { sequenceNo: 'asc' } } },
    });
    expect(stored.roomLines.map((line) => line.billedMinutes)).toEqual([1, 1, 1]);
    const money = {
      status: 'PAID',
      preRoundTotalRawVnd: stored.preRoundTotalRawVnd.toFixed(6),
      roundingAdjustmentRawVnd: stored.roundingAdjustmentRawVnd.toFixed(6),
      totalVnd: stored.totalVnd.toString(),
    };
    expect({ ...money, status: stored.status }).toEqual({
      status: 'PAID',
      preRoundTotalRawVnd: '5000.000000',
      roundingAdjustmentRawVnd: '0.000000',
      totalVnd: '5000',
    });
    expect(checkoutBody.quote).toMatchObject({
      preRoundTotalRawVnd: money.preRoundTotalRawVnd,
      roundingAdjustmentRawVnd: money.roundingAdjustmentRawVnd,
      finalTotalVnd: money.totalVnd,
    });
    expect(await prisma.invoice.count({ where: { billingRootSessionId: root.id } })).toBe(1);
  });
});
