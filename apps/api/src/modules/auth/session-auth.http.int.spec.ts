import { createHash, randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { HttpStatus, ValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { ProblemDetailsFilter } from '../../common/http/problem-details.filter';
import { ExactValuesInterceptor } from '../../common/serialization/exact-values.interceptor';
import type { PrismaService } from '../../database/prisma.service';
import { Role } from '../../generated/prisma/client';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

describeDatabase('session authentication HTTP contract', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const userIds: string[] = [];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'silent';
    process.env.COUNTER_WEB_ORIGIN = 'http://counter.localhost:8080';
    process.env.PUBLIC_WEB_ORIGIN = 'http://localhost:3000';
    process.env.VENUE_TIMEZONE = 'Asia/Ho_Chi_Minh';
    process.env.SESSION_COOKIE_NAME = 'karaoke_session';
    process.env.CSRF_COOKIE_NAME = 'karaoke_csrf';
    process.env.CSRF_HEADER_NAME = 'X-CSRF-Token';
    process.env.SESSION_COOKIE_SECURE = 'false';
    process.env.SESSION_COOKIE_SAME_SITE = 'strict';
    process.env.API_PORT = '3001';

    const [{ AppModule }, prismaModule] = await Promise.all([
      import('../../app.module.js'),
      import('../../database/prisma.service.js'),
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
  });

  afterAll(async () => {
    if (prisma && userIds.length > 0) {
      await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await (app as INestApplication | undefined)?.close();
  });

  async function createSession(options: {
    expired?: boolean;
    revoked?: boolean;
    inactive?: boolean;
    locked?: boolean;
  }) {
    const suffix = randomUUID();
    const userId = randomUUID();
    const token = `phase3-${suffix}`;
    userIds.push(userId);
    await prisma.user.create({
      data: {
        id: userId,
        username: `phase3-auth-${suffix}`,
        displayName: 'Phase 3 auth fixture',
        role: Role.CASHIER,
        passwordHash: 'test-only-not-a-login-secret',
        passwordChangedAt: new Date(),
        isActive: !options.inactive,
        lockedAt: options.locked ? new Date() : null,
        authSessions: {
          create: {
            id: randomUUID(),
            tokenHash: createHash('sha256').update(token).digest(),
            lastSeenAt: new Date(),
            expiresAt: options.expired
              ? new Date(Date.now() - 60_000)
              : new Date(Date.now() + 60_000),
            revokedAt: options.revoked ? new Date() : null,
          },
        },
      },
    });
    return token;
  }

  async function expectAuthRequired(url: string, token?: string) {
    const response = await app.inject({
      method: 'GET',
      url,
      ...(token ? { headers: { cookie: `karaoke_session=${token}` } } : {}),
    });
    expect(response.statusCode).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
  }

  const endpoints = ['/api/v1/auth/me', '/api/v1/events/stream'];

  it.each(endpoints)('%s rejects a missing session with AUTH_REQUIRED', async (url) => {
    await expectAuthRequired(url);
  });

  it.each(endpoints)('%s rejects an invalid session with AUTH_REQUIRED', async (url) => {
    await expectAuthRequired(url, `invalid-${randomUUID()}`);
  });

  it.each(endpoints)('%s rejects bearer-only authentication', async (url) => {
    const token = await createSession({});
    const response = await app.inject({
      method: 'GET',
      url,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
  });

  it.each([
    ['expired', { expired: true }],
    ['revoked', { revoked: true }],
    ['inactive user', { inactive: true }],
    ['locked user', { locked: true }],
  ] as const)('%s sessions return 401 AUTH_REQUIRED over HTTP and SSE', async (_case, options) => {
    const token = await createSession(options);
    for (const url of endpoints) await expectAuthRequired(url, token);
  });
});
