import { CanActivate, HttpStatus, Injectable, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { DomainException } from '../../common/http/domain.exception';
import type { Role } from '../../generated/prisma/client';
import { ALLOWED_ROLES } from './auth.decorators';
import type { AuthenticatedRequest } from './auth.types';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ALLOWED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user || !roles.includes(request.user.role)) {
      throw new DomainException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Insufficient role authority');
    }
    return true;
  }
}
