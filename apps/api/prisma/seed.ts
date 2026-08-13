import 'dotenv/config';

import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';

import { createUuidV7 } from '../src/common/ids/uuid-v7';
import { FeatureFlagKey, PrismaClient, Role } from '../src/generated/prisma/client';

const connectionString = process.env.DATABASE_URL;
const username = process.env.BOOTSTRAP_OWNER_USERNAME?.trim().toLowerCase();
const displayName = process.env.BOOTSTRAP_OWNER_DISPLAY_NAME?.trim() || 'Owner';
const password = process.env.BOOTSTRAP_OWNER_PASSWORD;

if (!connectionString || !username || !password) {
  throw new Error(
    'DATABASE_URL, BOOTSTRAP_OWNER_USERNAME and BOOTSTRAP_OWNER_PASSWORD are required for db:seed',
  );
}

if (password.length < 12) {
  throw new Error('BOOTSTRAP_OWNER_PASSWORD must contain at least 12 characters');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  const existing = await prisma.user.findFirst({ where: { username } });
  const owner = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { displayName, role: Role.OWNER, isActive: true, lockedAt: null },
      })
    : await prisma.user.create({
        data: {
          id: createUuidV7(),
          username,
          displayName,
          passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
          role: Role.OWNER,
          passwordChangedAt: new Date(),
        },
      });

  const featureFlags = [
    FeatureFlagKey.DYNAMIC_BANK_QR_ENABLED,
    FeatureFlagKey.DISCOUNT_ENABLED,
    FeatureFlagKey.MEMBERSHIP_ENABLED,
    FeatureFlagKey.DEPOSIT_PAYMENT_ENABLED,
    FeatureFlagKey.SPLIT_PAYMENT_ENABLED,
  ];

  for (const key of featureFlags) {
    await prisma.featureFlag.upsert({
      where: { key },
      create: { key, enabled: false, updatedByUserId: owner.id },
      update: { updatedByUserId: owner.id },
    });
  }

  console.log(`Seeded owner ${owner.username} and ${featureFlags.length} disabled feature flags.`);
}

void main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Seed failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
