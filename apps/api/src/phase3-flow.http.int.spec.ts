import { createHash, randomUUID } from 'node:crypto';

import { HttpStatus, ValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';

import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { ExactValuesInterceptor } from './common/serialization/exact-values.interceptor';
import type { PrismaService } from './database/prisma.service';
import { Role } from './generated/prisma/client';
import { CleaningReconcilerService } from './modules/rooms/cleaning-reconciler.service';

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
      new ValidationPipe({
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        forbidNonWhitelisted: true,
        transform: true,
        whitelist: true,
      }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(prismaModule.PrismaService);
    owner = await createPrincipal(Role.OWNER);
    cashier = await createPrincipal(Role.CASHIER);
  }, 30_000);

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
    roomId = room.json<{ id: string }>().id;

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
    const today = new Date().toISOString().slice(0, 10);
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
    await mergeIntoMain(concurrentSession);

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

    const estimate = await request(cashier, {
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/estimate`,
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(estimate.statusCode).toBe(200);
    expect(estimate.json<{ finalTotalVnd: string }>().finalTotalVnd).toMatch(/^(0|[1-9][0-9]*)$/);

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
    expectedTotalVnd = paymentBody.quote.finalTotalVnd;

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
    invoiceId = invoice.id;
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
  });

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

  it('keeps bank transfer out of theoretical cash and replays close idempotently', async () => {
    const openedShift = await request(cashier, {
      method: 'POST',
      url: '/api/v1/shifts',
      headers: { 'idempotency-key': randomUUID() },
      payload: { openingCashVnd: '1000' },
    });
    expect(openedShift.statusCode).toBe(201);
    const bankRoomId = randomUUID();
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
});
