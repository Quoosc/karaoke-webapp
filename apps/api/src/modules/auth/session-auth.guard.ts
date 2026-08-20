import { CanActivate, HttpStatus, Injectable, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { DomainException } from '../../common/http/domain.exception';
import { PUBLIC_ROUTE } from './auth.decorators';
import type { AuthenticatedRequest } from './auth.types';
import { SessionAuthService } from './session-auth.service';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionAuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.url.startsWith('/docs')) return true;
    const token = this.sessions.tokenFromHeaders(request.headers);
    if (!token) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_REQUIRED',
        'Authentication required',
      );
    }
    const principal = await this.sessions.authenticate(token);
    if (!principal) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_REQUIRED',
        'Invalid or expired session',
      );
    }
    request.user = principal;
    return true;
  }
}
