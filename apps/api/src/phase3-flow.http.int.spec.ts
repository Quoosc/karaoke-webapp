import { createHash, randomUUID } from 'node:crypto';

import { ValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';

import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { ExactValuesInterceptor } from './common/serialization/exact-values.interceptor';
import type { PrismaService } from './database/prisma.service';
import { Role } from './generated/prisma/client';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

type SessionHeaders = { cookie: string; origin: string; 'x-csrf-token': string };

describeDatabase('Phase 3 internal API PostgreSQL flow', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let owner: SessionHeaders;
  let cashier: SessionHeaders;
  let categoryId: string;
  let unitId: string;
  let productId: string;
  let productUnitId: string;
  let roomId: string;
  let sessionId: string;
  let sessionVersion: number;
  let invoiceId: string;
  let expectedTotalVnd: string;

  beforeAll(async () => {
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
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ProblemDetailsFilter());
    app.useGlobalInterceptors(new ExactValuesInterceptor());
    app.useGlobalPipes(
      new ValidationPipe({ forbidNonWhitelisted: true, transform: true, whitelist: true }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(prismaModule.PrismaService);
    owner = await createPrincipal(Role.OWNER);
    cashier = await createPrincipal(Role.CASHIER);
  });

  afterAll(async () => {
    await app?.close();
  });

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

  it('creates owner master data with deterministic idempotency behavior', async () => {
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
    categoryId = first.json<{ id: string }>().id;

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
    unitId = unit.json<{ id: string }>().id;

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
    productId = productBody.id;
    const baseUnit = productBody.units[0];
    if (!baseUnit) throw new Error('Created product did not return its base unit');
    productUnitId = baseUnit.id;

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
    roomId = room.json<{ id: string }>().id;
  });

  it('executes shift, room session, stock, checkout and atomic payment', async () => {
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
    sessionId = openedBody.root.id;
    sessionVersion = openedBody.root.version;
    expect(BigInt(openedBody.root.sessionNo)).toBeGreaterThan(0n);

    const added = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/items`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
      payload: { productId, productUnitId, quantity: '1' },
    });
    expect(added.statusCode).toBe(201);
    sessionVersion = added.json<{ root: { version: number } }>().root.version;

    const estimate = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/estimate`,
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(estimate.statusCode).toBe(201);
    expect(estimate.json<{ finalTotalVnd: string }>().finalTotalVnd).toMatch(/^(0|[1-9][0-9]*)$/);

    const checkout = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/checkout`,
      headers: { 'idempotency-key': randomUUID(), 'if-match': String(sessionVersion) },
    });
    expect(checkout.statusCode).toBe(201);
    const checkoutBody = checkout.json<{
      session: { version: number; checkoutTimeOriginal: string; checkoutTime: string };
      quote: { finalTotalVnd: string; preRoundTotalRawVnd: string };
    }>();
    expect(checkoutBody.session.checkoutTime).toBe(checkoutBody.session.checkoutTimeOriginal);
    expect(checkoutBody.quote.preRoundTotalRawVnd).toMatch(/^\d+\.\d{6}$/);
    sessionVersion = checkoutBody.session.version;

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
    expectedTotalVnd = paymentBody.quote.finalTotalVnd;

    const paymentKey = randomUUID();
    const paid = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/payment`,
      headers: { 'idempotency-key': paymentKey, 'if-match': String(sessionVersion) },
      payload: {
        paymentMethod: 'CASH',
        expectedTotalVnd,
        confirmation: 'RECEIVED_IN_FULL',
      },
    });
    expect(paid.statusCode).toBe(201);
    const invoice = paid.json<{ id: string; status: string; totalVnd: string }>();
    expect(invoice).toMatchObject({ status: 'PAID', totalVnd: expectedTotalVnd });
    invoiceId = invoice.id;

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
  });

  it('records print copies, completes cleaning and closes the shift', async () => {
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
    const cleaned = await request(cashier, {
      method: 'POST',
      url: `/api/v1/rooms/${roomId}/cleaning/complete`,
      headers: {
        'idempotency-key': randomUUID(),
        'if-match': String(room.json<{ version: number }>().version),
      },
    });
    expect(cleaned.statusCode).toBe(201);
    expect(cleaned.json()).toMatchObject({ state: 'AVAILABLE' });

    const preview = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/preview-close',
    });
    expect(preview.statusCode).toBe(201);
    const theoretical = preview.json<{ theoreticalCashVnd: string }>().theoreticalCashVnd;
    const closed = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts/current/close',
      headers: { 'idempotency-key': randomUUID() },
      payload: { actualCashVnd: theoretical },
    });
    expect(closed.statusCode).toBe(201);
    expect(closed.json()).toMatchObject({ status: 'CLOSED', cashVarianceVnd: '0' });

    expect(await prisma.auditLog.count()).toBeGreaterThan(0);
    expect(await prisma.outboxEvent.count()).toBeGreaterThan(0);
    expect(await prisma.inventoryMovement.count()).toBeGreaterThanOrEqual(3);
  });
});
