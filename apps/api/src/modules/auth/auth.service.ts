import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { ConflictException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';

import { CommandService } from '../../common/database/command.service';
import { DomainException } from '../../common/http/domain.exception';
import { PrismaService } from '../../database/prisma.service';
import { Role, ShiftStatus } from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly config: ConfigService,
  ) {}

  async login(usernameInput: string, password: string) {
    const username = usernameInput.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({ where: { username } });
    const valid = user ? await argon2.verify(user.passwordHash, password) : false;
    if (!user || !valid) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid username or password',
      );
    }
    if (!user.isActive) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid username or password',
      );
    }
    if (user.lockedAt) {
      throw new DomainException(HttpStatus.LOCKED, 'ACCOUNT_LOCKED', 'Account is locked');
    }

    const token = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const now = new Date();
    const ttlMinutes = this.config.get<number>('SESSION_TTL_MINUTES', 720);
    const session = await this.prisma.$transaction(async (tx) => {
      const created = await tx.authSession.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          tokenHash: createHash('sha256').update(token).digest(),
          createdAt: now,
          lastSeenAt: now,
          expiresAt: new Date(now.getTime() + ttlMinutes * 60_000),
        },
      });
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
      return created;
    });
    return { token, csrfToken, session, body: await this.authSessionBody(user, csrfToken) };
  }

  async current(principal: AuthenticatedPrincipal, csrfToken: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: principal.id } });
    return this.authSessionBody(user, csrfToken);
  }

  async logout(principal: AuthenticatedPrincipal) {
    if (principal.role === Role.CASHIER) {
      const openShift = await this.prisma.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
      if (openShift) {
        throw new ConflictException({
          code: 'OPEN_SHIFT_LOGOUT_BLOCKED',
          message: 'Cashier cannot log out while the operational shift is open',
        });
      }
    }
    await this.prisma.authSession.updateMany({
      where: { id: principal.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(
    principal: AuthenticatedPrincipal,
    key: string,
    currentPassword: string,
    newPassword: string,
  ) {
    await this.commands.execute({
      userId: principal.id,
      key,
      request: { currentPassword, newPassword },
      responseStatus: 204,
      operation: async (tx) => {
        const user = await tx.user.findUniqueOrThrow({ where: { id: principal.id } });
        if (!(await argon2.verify(user.passwordHash, currentPassword))) {
          throw new DomainException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'INVALID_CREDENTIALS',
            'Current password is invalid',
          );
        }
        await tx.user.update({
          where: { id: principal.id },
          data: {
            passwordHash: await argon2.hash(newPassword, { type: argon2.argon2id }),
            passwordChangedAt: new Date(),
            version: { increment: 1 },
          },
        });
        await tx.authSession.updateMany({
          where: { userId: principal.id, id: { not: principal.sessionId }, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return null;
      },
    });
  }

  private async authSessionBody(
    user: { id: string; username: string; displayName: string; role: Role },
    csrfToken: string,
  ) {
    const currentShift = await this.prisma.shift.findFirst({ where: { status: ShiftStatus.OPEN } });
    const shift = currentShift
      ? {
          id: currentShift.id,
          shiftNo: currentShift.shiftNo.toString(),
          status: currentShift.status,
          businessDate: currentShift.businessDate.toISOString().slice(0, 10),
          openedAt: currentShift.openedAt,
          openingCashVnd: currentShift.openingCashVnd.toString(),
          version: currentShift.version,
        }
      : null;
    return {
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
      currentShift: shift,
      csrfToken,
    };
  }
}
