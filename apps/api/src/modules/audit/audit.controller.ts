import { Controller, Get } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { PrismaService } from '../../database/prisma.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
@Roles(Role.OWNER)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}
  @Get() @ApiOperation({ operationId: 'listAuditLogs' }) async list() {
    const values = await this.prisma.auditLog.findMany({
      include: { actorUser: true },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });
    return {
      data: values.map((v) => ({
        id: v.id,
        auditNo: v.auditNo.toString(),
        action: v.action,
        actorType: v.actorType,
        actor: v.actorUser
          ? {
              id: v.actorUser.id,
              username: v.actorUser.username,
              displayName: v.actorUser.displayName,
              role: v.actorUser.role,
            }
          : null,
        entityType: v.entityType,
        entityId: v.entityId,
        requestId: v.requestId,
        beforeData: v.beforeData,
        afterData: v.afterData,
        metadata: v.metadata,
        occurredAt: v.occurredAt,
      })),
      page: { nextCursor: null },
    };
  }
}
