import { CanActivate, HttpStatus, Injectable, type ExecutionContext } from '@nestjs/common';

import { DomainException } from '../../common/http/domain.exception';
import type { AuthenticatedRequest } from './auth.types';
import { SessionAuthService } from './session-auth.service';

@Injectable()
export class SseAuthGuard implements CanActivate {
  constructor(private readonly sessions: SessionAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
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
