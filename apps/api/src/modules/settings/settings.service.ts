import { randomUUID } from 'node:crypto';

import { ConflictException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';

import { AuditService } from '../../common/database/audit.service';
import { CommandService } from '../../common/database/command.service';
import { postgresErrorCode } from '../../common/database/database-errors';
import { DomainException } from '../../common/http/domain.exception';
import { PrismaService } from '../../database/prisma.service';
import {
  FeatureFlagKey,
  Prisma,
  type FeatureFlag,
  type SpecialDaySurchargeRule,
} from '../../generated/prisma/client';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import type { UpdateFeatureFlagDto, UpsertSurchargeRuleDto } from './settings.dto';

const featureView = (value: FeatureFlag) => ({
  key: value.key,
  enabled: value.enabled,
  config: value.config ?? {},
  version: value.version,
});
const surchargeView = (value: SpecialDaySurchargeRule) => ({
  id: value.id,
  name: value.name,
  startDate: value.startDate.toISOString().slice(0, 10),
  endDate: value.endDate.toISOString().slice(0, 10),
  rateBps: value.rateBps,
  priority: value.priority,
  active: value.isActive,
  version: value.version,
});

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commands: CommandService,
    private readonly audit: AuditService,
  ) {}

  async flags() {
    return {
      data: (await this.prisma.featureFlag.findMany({ orderBy: { key: 'asc' } })).map(featureView),
    };
  }
  async rules() {
    return {
      data: (
        await this.prisma.specialDaySurchargeRule.findMany({
          orderBy: [{ startDate: 'desc' }, { priority: 'desc' }],
        })
      ).map(surchargeView),
    };
  }

  updateFlag(
    principal: AuthenticatedPrincipal,
    key: FeatureFlagKey,
    version: number,
    idempotencyKey: string,
    body: UpdateFeatureFlagDto,
  ) {
    return this.commands.execute({
      userId: principal.id,
      key: idempotencyKey,
      request: { key, version, body },
      responseStatus: 200,
      operation: async (tx, requestId) => {
        const before = await tx.featureFlag.findUnique({ where: { key } });
        if (!before) throw new NotFoundException('Feature flag not found');
        if (before.version !== version) this.stale();
        const updated = await tx.featureFlag.update({
          where: { key },
          data: {
            enabled: body.enabled,
            ...(body.config !== undefined ? { config: body.config as Prisma.InputJsonObject } : {}),
            updatedByUserId: principal.id,
            version: { increment: 1 },
          },
        });
        const result = featureView(updated);
        await this.audit.append(tx, {
          action: 'FEATURE_FLAG_UPDATED',
          actorUserId: principal.id,
          entityType: 'FeatureFlag',
          requestId,
          before: featureView(before),
          after: result,
          metadata: { key },
        });
        return result;
      },
    });
  }

  surcharge(
    principal: AuthenticatedPrincipal,
    key: string,
    body: UpsertSurchargeRuleDto,
    id?: string,
    version?: number,
  ) {
    const startDate = new Date(`${body.startDate}T00:00:00.000Z`),
      endDate = new Date(`${body.endDate}T00:00:00.000Z`);
    if (endDate < startDate)
      throw new DomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REQUEST_FAILED',
        'endDate must be on or after startDate',
      );
    return this.commands.execute({
      userId: principal.id,
      key,
      request: { id, version, body },
      responseStatus: id ? 200 : 201,
      operation: async (tx, requestId) => {
        try {
          const before = id ? await tx.specialDaySurchargeRule.findUnique({ where: { id } }) : null;
          if (id && !before) throw new NotFoundException('Surcharge rule not found');
          if (before && before.version !== version) this.stale();
          const value = id
            ? await tx.specialDaySurchargeRule.update({
                where: { id },
                data: {
                  name: body.name.trim(),
                  startDate,
                  endDate,
                  rateBps: body.rateBps,
                  priority: body.priority,
                  isActive: body.active,
                  updatedByUserId: principal.id,
                  version: { increment: 1 },
                },
              })
            : await tx.specialDaySurchargeRule.create({
                data: {
                  id: randomUUID(),
                  name: body.name.trim(),
                  startDate,
                  endDate,
                  rateBps: body.rateBps,
                  priority: body.priority,
                  isActive: body.active,
                  createdByUserId: principal.id,
                },
              });
          const result = surchargeView(value);
          await this.audit.append(tx, {
            action: id ? 'SURCHARGE_RULE_UPDATED' : 'SURCHARGE_RULE_CREATED',
            actorUserId: principal.id,
            entityType: 'SpecialDaySurchargeRule',
            entityId: value.id,
            requestId,
            after: result,
          });
          return result;
        } catch (error) {
          if (postgresErrorCode(error) === '23P01')
            throw new ConflictException({
              code: 'CONCURRENT_MODIFICATION',
              message: 'Active surcharge ranges overlap',
            });
          throw error;
        }
      },
    });
  }

  private stale(): never {
    throw new DomainException(
      HttpStatus.PRECONDITION_FAILED,
      'VERSION_MISMATCH',
      'Version is stale',
    );
  }
}
