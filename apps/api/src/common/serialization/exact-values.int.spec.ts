import { PrismaClient } from '../../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { serializeExactValues } from './exact-values';

const integration = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeDatabase = integration ? describe : describe.skip;

describeDatabase('exact numeric database serialization', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is required');
    const adapter = new PrismaPg({ connectionString });
    prisma = new PrismaClient({ adapter });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('keeps BIGINT and NUMERIC values exact through Prisma and JSON', async () => {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT 9007199254740993::bigint AS identity_no,
              (-1234567890123456789)::bigint AS cash_variance_vnd,
              12345678901234.123456::numeric(20,6) AS exact_decimal`,
    );
    const json = JSON.stringify(serializeExactValues(rows[0]));

    expect(JSON.parse(json)).toEqual({
      identity_no: '9007199254740993',
      cash_variance_vnd: '-1234567890123456789',
      exact_decimal: '12345678901234.123456',
    });
  });
});
