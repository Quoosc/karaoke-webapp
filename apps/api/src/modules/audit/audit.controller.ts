import { Controller, Get, Query, UnprocessableEntityException } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { pageResult, requireCursor } from '../../common/http/query.dto';
import { PrismaService } from '../../database/prisma.service';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../auth/auth.decorators';
import { AuditLogsQueryDto } from './audit.dto';
@Roles(Role.OWNER)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}
  @Get() @ApiOperation({ operationId: 'listAuditLogs' }) async list(
    @Query() query: AuditLogsQueryDto,
  ) {
    if (query.from && query.to && new Date(query.from) > new Date(query.to))
      throw new UnprocessableEntityException({
        code: 'REQUEST_FAILED',
        message: 'from must not be after to',
      });
    const cursor = requireCursor(
      query.cursor,
      query.cursor ? await this.prisma.auditLog.findUnique({ where: { id: query.cursor } }) : null,
    );
    const values = await this.prisma.auditLog.findMany({
      where: {
        ...(query.action ? { action: query.action } : {}),
        ...(query.entityType ? { entityType: query.entityType } : {}),
        ...(query.entityId ? { entityId: query.entityId } : {}),
        ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
        ...(query.from || query.to
          ? {
              occurredAt: {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lte: new Date(query.to) } : {}),
              },
            }
          : {}),
        ...(cursor
          ? {
              OR: [
                { occurredAt: { lt: cursor.occurredAt } },
                { occurredAt: cursor.occurredAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      include: { actorUser: true },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = pageResult(values, query.limit, (value) => value.id);
    return {
      data: page.data.map((v) => ({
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
      page: page.page,
    };
  }
}
