import { CanActivate, HttpStatus, Injectable, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import { DomainException } from '../../common/http/domain.exception';
import { PUBLIC_ROUTE } from './auth.decorators';
import { cookieValue } from './cookie';
import type { AuthenticatedRequest } from './auth.types';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (SAFE_METHODS.has(request.method)) return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const allowedOrigins = [
      this.config.getOrThrow<string>('COUNTER_WEB_ORIGIN'),
      this.config.getOrThrow<string>('PUBLIC_WEB_ORIGIN'),
    ];
    const origin = request.headers.origin;
    if (!origin || !allowedOrigins.includes(origin)) {
      throw new DomainException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Origin is not allowed');
    }

    const cookieName = this.config.get<string>('CSRF_COOKIE_NAME', 'karaoke_csrf');
    const headerName = this.config.get<string>('CSRF_HEADER_NAME', 'X-CSRF-Token').toLowerCase();
    const cookieToken = cookieValue(request.headers.cookie, cookieName);
    const rawHeader = request.headers[headerName];
    const headerToken = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (!cookieToken || !headerToken || cookieToken !== headerToken) {
      throw new DomainException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'CSRF token is invalid');
    }
    return true;
  }
}
