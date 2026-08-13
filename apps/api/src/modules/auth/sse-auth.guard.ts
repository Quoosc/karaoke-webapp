import { createHash } from 'node:crypto';

import {
  CanActivate,
  Injectable,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FastifyRequest } from 'fastify';

import { PrismaService } from '../../database/prisma.service';
import { Role } from '../../generated/prisma/client';

type AuthenticatedRequest = FastifyRequest & { user?: { id: string; role: Role } };

function cookieValue(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const segment of header.split(';')) {
    const separator = segment.indexOf('=');
    if (separator < 0) continue;
    if (segment.slice(0, separator).trim() !== name) continue;
    return decodeURIComponent(segment.slice(separator + 1).trim());
  }
  return undefined;
}

function bearerValue(header: string | string[] | undefined): string | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match?.[1];
}

@Injectable()
export class SseAuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token =
      bearerValue(request.headers.authorization) ??
      cookieValue(
        request.headers.cookie,
        this.config.get<string>('SESSION_COOKIE_NAME', 'karaoke_session'),
      );

    if (!token) throw new UnauthorizedException('Authentication required');

    const session = await this.prisma.authSession.findFirst({
      where: {
        tokenHash: createHash('sha256').update(token).digest(),
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: {
          isActive: true,
          lockedAt: null,
          role: { in: [Role.OWNER, Role.CASHIER] },
        },
      },
      select: { user: { select: { id: true, role: true } } },
    });

    if (!session) throw new UnauthorizedException('Invalid or expired session');
    request.user = session.user;
    return true;
  }
}
