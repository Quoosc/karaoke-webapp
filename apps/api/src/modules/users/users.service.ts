import { randomUUID } from 'node:crypto';

import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';

import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { isUniqueViolation } from '../../common/database/database-errors';
import { DomainException } from '../../common/http/domain.exception';
import { PrismaService } from '../../database/prisma.service';
import { Role, type User } from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import type { CreateCashierDto, ResetCashierPasswordDto, UpdateCashierDto } from './users.dto';

function account(user: User) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    active: user.isActive,
    lockedAt: user.lockedAt,
    lastLoginAt: user.lastLoginAt,
    version: user.version,
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const users = await this.prisma.user.findMany({
      orderBy: [{ username: 'asc' }, { id: 'asc' }],
    });
    return { data: users.map(account) };
  }

  async create(principal: AuthenticatedPrincipal, key: string, body: CreateCashierDto) {
    const passwordHash = await argon2.hash(body.password, { type: argon2.argon2id });
    try {
      return await this.commands.execute({
        userId: principal.id,
        key,
        request: body,
        responseStatus: 201,
        operation: async (tx, requestId) => {
          const now = new Date();
          const created = await tx.user.create({
            data: {
              id: randomUUID(),
              username: body.username.trim().toLowerCase(),
              displayName: body.displayName.trim(),
              passwordHash,
              role: Role.CASHIER,
              passwordChangedAt: now,
            },
          });
          const result = account(created);
          await this.audit.append(tx, {
            action: 'CASHIER_CREATED',
            actorUserId: principal.id,
            entityType: 'User',
            entityId: created.id,
            requestId,
            after: result,
          });
          return result;
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          code: 'CONCURRENT_MODIFICATION',
          message: 'Username exists',
        });
      }
      throw error;
    }
  }

  async update(
    principal: AuthenticatedPrincipal,
    userId: string,
    version: number,
    key: string,
    body: UpdateCashierDto,
  ) {
    if (body.displayName === undefined && body.active === undefined) {
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'No update supplied',
      );
    }
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { userId, version, body },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const before = await tx.user.findUnique({ where: { id: userId } });
        if (!before || before.role !== Role.CASHIER)
          throw new NotFoundException('Cashier not found');
        if (before.version !== version) {
          throw new DomainException(
            HttpStatus.PRECONDITION_FAILED,
            'VERSION_MISMATCH',
            'User version is stale',
          );
        }
        const updated = await tx.user.update({
          where: { id: userId },
          data: {
            ...(body.displayName !== undefined ? { displayName: body.displayName.trim() } : {}),
            ...(body.active !== undefined ? { isActive: body.active } : {}),
            version: { increment: 1 },
          },
        });
        if (body.active === false) {
          await tx.authSession.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        const result = account(updated);
        await this.audit.append(tx, {
          action: 'CASHIER_UPDATED',
          actorUserId: principal.id,
          entityType: 'User',
          entityId: userId,
          requestId,
          before: account(before),
          after: result,
        });
        return result;
      },
    });
  }

  async resetPassword(
    principal: AuthenticatedPrincipal,
    userId: string,
    key: string,
    body: ResetCashierPasswordDto,
  ) {
    const passwordHash = await argon2.hash(body.newPassword, { type: argon2.argon2id });
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { userId, body },
      responseStatus: 204,
      operation: async (tx, requestId) => {
        const target = await tx.user.findUnique({ where: { id: userId } });
        if (!target || target.role !== Role.CASHIER)
          throw new NotFoundException('Cashier not found');
        await tx.user.update({
          where: { id: userId },
          data: {
            passwordHash,
            passwordChangedAt: new Date(),
            version: { increment: 1 },
          },
        });
        await tx.authSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.audit.append(tx, {
          action: 'CASHIER_PASSWORD_RESET',
          actorUserId: principal.id,
          entityType: 'User',
          entityId: userId,
          requestId,
        });
        return null;
      },
    });
  }
}
