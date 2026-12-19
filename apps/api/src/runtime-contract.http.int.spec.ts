import { createHash, randomUUID } from 'node:crypto';

import { HttpStatus, ValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { InjectOptions } from 'fastify';

import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { ExactValuesInterceptor } from './common/serialization/exact-values.interceptor';
import type { PrismaService } from './database/prisma.service';
import { Role } from './generated/prisma/client';
import frozenOpenApi from './openapi/openapi-v1.json';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

type FrozenOperation = {
  operationId: string;
  'x-roles'?: Role[];
  responses: Record<string, ResponseContract>;
};
type Schema = {
  $ref?: string;
  allOf?: Schema[];
  oneOf?: Schema[];
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  pattern?: string;
  format?: string;
  minimum?: number;
  additionalProperties?: boolean;
};
type ResponseContract = {
  $ref?: string;
  content?: Record<string, { schema?: Schema }>;
};
type OperationCase = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  operationId: string;
  roles: Role[];
  responses: Record<string, ResponseContract>;
};

const operationCases: OperationCase[] = Object.entries(frozenOpenApi.paths).flatMap(
  ([path, pathItem]) =>
    Object.entries(pathItem as Record<string, unknown>)
      .filter(([method]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method))
      .map(([method, operation]) => {
        const value = operation as FrozenOperation;
        return {
          method: method.toUpperCase() as OperationCase['method'],
          path,
          operationId: value.operationId,
          roles: value['x-roles'] ?? [],
          responses: value.responses,
        };
      }),
);
const protectedOperations = operationCases.filter((operation) => operation.roles.length > 0);
const componentSchemas = frozenOpenApi.components.schemas as unknown as Record<string, Schema>;
const componentResponses = frozenOpenApi.components.responses as unknown as Record<
  string,
  ResponseContract
>;
const fallbackResponseByStatus: Record<number, string> = {
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'NotFound',
  409: 'Conflict',
  412: 'VersionMismatch',
  422: 'ValidationFailed',
};

function required<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) throw new Error(message);
  return value;
}

function validateSchema(schema: Schema, value: unknown, path = '$'): void {
  if (schema.$ref) {
    const name = required(schema.$ref.split('/').at(-1), `${path}: invalid schema reference`);
    const referenced = componentSchemas[name];
    if (!referenced) throw new Error(`${path}: unresolved schema ${schema.$ref}`);
    validateSchema(referenced, value, path);
    return;
  }
  for (const entry of schema.allOf ?? []) validateSchema(entry, value, path);
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((entry) => {
      try {
        validateSchema(entry, value, path);
        return true;
      } catch {
        return false;
      }
    });
    if (matches.length === 0) throw new Error(`${path}: no oneOf schema matched`);
    return;
  }
  if (schema.const !== undefined && value !== schema.const)
    throw new Error(`${path}: expected constant ${String(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value))
    throw new Error(`${path}: value is outside the enum`);
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  if (types.includes('null') && value === null) return;
  const primaryType = types.find((type) => type !== 'null');
  if (primaryType === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error(`${path}: expected object`);
    const record = value as Record<string, unknown>;
    for (const required of schema.required ?? []) {
      if (!(required in record)) throw new Error(`${path}.${required}: required property missing`);
    }
    for (const [name, propertySchema] of Object.entries(schema.properties ?? {})) {
      if (name in record) validateSchema(propertySchema, record[name], `${path}.${name}`);
    }
    if (schema.additionalProperties === false && schema.properties) {
      const properties = schema.properties;
      const extras = Object.keys(record).filter((name) => !(name in properties));
      if (extras.length) throw new Error(`${path}: unexpected properties ${extras.join(', ')}`);
    }
    return;
  }
  if (primaryType === 'array') {
    if (!Array.isArray(value)) throw new Error(`${path}: expected array`);
    const items = schema.items;
    if (items) value.forEach((entry, index) => validateSchema(items, entry, `${path}[${index}]`));
    return;
  }
  if (primaryType === 'string') {
    if (typeof value !== 'string') throw new Error(`${path}: expected string`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value))
      throw new Error(`${path}: string does not match ${schema.pattern}`);
    if (
      schema.format === 'uuid' &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    )
      throw new Error(`${path}: invalid UUID`);
    if (schema.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value))
      throw new Error(`${path}: invalid date`);
    if (schema.format === 'date-time' && Number.isNaN(Date.parse(value)))
      throw new Error(`${path}: invalid date-time`);
    return;
  }
  if (primaryType === 'integer' || primaryType === 'number') {
    if (typeof value !== 'number' || (primaryType === 'integer' && !Number.isInteger(value)))
      throw new Error(`${path}: expected ${primaryType}`);
    if (schema.minimum !== undefined && value < schema.minimum)
      throw new Error(`${path}: value is below minimum`);
  }
}

function validateContractResponse(
  operation: OperationCase,
  response: Awaited<ReturnType<NestFastifyApplication['inject']>>,
) {
  let contract =
    operation.responses[String(response.statusCode)] ??
    componentResponses[fallbackResponseByStatus[response.statusCode] ?? ''];
  if (!contract)
    throw new Error(`${operation.operationId}: undocumented HTTP ${response.statusCode}`);
  if (contract.$ref) {
    const name = required(
      contract.$ref.split('/').at(-1),
      `${operation.operationId}: invalid response reference`,
    );
    contract = required(
      componentResponses[name],
      `${operation.operationId}: unresolved response ${contract.$ref}`,
    );
  }
  if (response.statusCode === 204 || response.body.length === 0) return;
  const contentType = String(response.headers['content-type'] ?? '').split(';')[0] ?? '';
  const media = contract.content?.[contentType];
  if (!media?.schema) throw new Error(`${operation.operationId}: undocumented ${contentType}`);
  validateSchema(media.schema, response.json(), operation.operationId);
}

describeDatabase('frozen OpenAPI runtime authentication and role matrix', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const userIds: string[] = [];
  const users = new Map<Role, string>();

  beforeAll(async () => {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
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
    for (const role of [Role.OWNER, Role.CASHIER]) {
      const userId = randomUUID();
      userIds.push(userId);
      users.set(role, userId);
      await prisma.user.create({
        data: {
          id: userId,
          username: `runtime-matrix-${role.toLowerCase()}-${userId}`,
          displayName: `Runtime matrix ${role}`,
          role,
          passwordHash: 'not-used-for-session-authentication',
          passwordChangedAt: new Date(),
        },
      });
    }
  }, 30_000);

  afterAll(async () => {
    await prisma?.authSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma?.user.deleteMany({ where: { id: { in: userIds } } });
    await app?.close();
  });

  function route(path: string) {
    return `/api/v1${path.replaceAll(/\{[^}]+\}/g, randomUUID())}`;
  }

  async function headers(role: Role) {
    const token = randomUUID();
    const csrf = randomUUID();
    await prisma.authSession.create({
      data: {
        id: randomUUID(),
        userId: required(users.get(role), `Missing ${role} test user`),
        tokenHash: createHash('sha256').update(token).digest(),
        lastSeenAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    return {
      cookie: `karaoke_session=${token}; karaoke_csrf=${csrf}`,
      origin: 'http://counter.localhost:8080',
      'x-csrf-token': csrf,
    };
  }

  function inject(operation: OperationCase, options: Partial<InjectOptions> = {}) {
    return app.inject({
      method: operation.method,
      url: route(operation.path),
      ...options,
    });
  }

  it('keeps the frozen operation inventory at 61 with 60 protected operations', () => {
    expect(operationCases).toHaveLength(61);
    expect(protectedOperations).toHaveLength(60);
    expect(operationCases.filter((operation) => operation.roles.length === 0)).toEqual([
      expect.objectContaining({ operationId: 'login' }),
    ]);
  });

  it('returns 200 and cookie credentials for login', async () => {
    const password = `runtime-login-${randomUUID()}`;
    const userId = randomUUID();
    userIds.push(userId);
    await prisma.user.create({
      data: {
        id: userId,
        username: `runtime-login-${userId}`,
        displayName: 'Runtime login',
        role: Role.OWNER,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        passwordChangedAt: new Date(),
      },
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: `runtime-login-${userId}`, password },
    });
    expect(response.statusCode).toBe(200);
    expect(
      Array.isArray(response.headers['set-cookie'])
        ? response.headers['set-cookie'].join(';')
        : response.headers['set-cookie'],
    ).toContain('karaoke_session=');
    expect(response.json()).toMatchObject({ user: { id: userId, role: Role.OWNER } });
    validateContractResponse(
      required(
        operationCases.find((operation) => operation.operationId === 'login'),
        'Login operation missing from frozen OpenAPI',
      ),
      response,
    );
  });

  it.each(protectedOperations)(
    '$operationId rejects unauthenticated requests',
    async (operation) => {
      const response = await inject(operation);
      expect(response.statusCode).toBe(401);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.json()).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
      validateContractResponse(operation, response);
    },
  );

  it.each(
    protectedOperations.flatMap((operation) =>
      [Role.OWNER, Role.CASHIER]
        .filter((role) => !operation.roles.includes(role))
        .map((role) => ({ ...operation, deniedRole: role })),
    ),
  )('$operationId denies $deniedRole', async (operation) => {
    const response = await inject(operation, { headers: await headers(operation.deniedRole) });
    expect(response.statusCode).toBe(403);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    validateContractResponse(operation, response);
  });

  it.each(protectedOperations.filter((operation) => operation.operationId !== 'streamEvents'))(
    '$operationId lets a contracted role reach the operation boundary',
    async (operation) => {
      const response = await inject(operation, {
        headers: await headers(required(operation.roles[0], 'Contracted role missing')),
      });
      expect(response.statusCode).not.toBe(401);
      expect(response.statusCode).not.toBe(403);
      validateContractResponse(operation, response);
    },
  );
});
