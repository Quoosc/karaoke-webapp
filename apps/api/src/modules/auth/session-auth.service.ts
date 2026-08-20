import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../database/prisma.service';
import { Role } from '../../generated/prisma/client';
import { cookieValue } from './cookie';
import type { AuthenticatedPrincipal } from './auth.types';

function bearerValue(header: string | string[] | undefined): string | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  const match = value ? /^Bearer\s+(.+)$/i.exec(value.trim()) : null;
  return match?.[1];
}

@Injectable()
export class SessionAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  tokenFromHeaders(headers: {
    authorization?: string | string[] | undefined;
    cookie?: string | undefined;
  }): string | undefined {
    return (
      bearerValue(headers.authorization) ??
      cookieValue(headers.cookie, this.config.get<string>('SESSION_COOKIE_NAME', 'karaoke_session'))
    );
  }

  async authenticate(token: string, now = new Date()): Promise<AuthenticatedPrincipal | null> {
    const session = await this.prisma.authSession.findFirst({
      where: {
        tokenHash: createHash('sha256').update(token).digest(),
        revokedAt: null,
        expiresAt: { gt: now },
        user: {
          isActive: true,
          lockedAt: null,
          role: { in: [Role.OWNER, Role.CASHIER] },
        },
      },
      select: { id: true, user: { select: { id: true, role: true } } },
    });
    return session ? { ...session.user, sessionId: session.id } : null;
  }
}
