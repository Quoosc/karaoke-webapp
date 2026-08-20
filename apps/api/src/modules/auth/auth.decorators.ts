import { SetMetadata } from '@nestjs/common';

import type { Role } from '../../generated/prisma/client';

export const PUBLIC_ROUTE = 'karaoke:public-route';
export const ALLOWED_ROLES = 'karaoke:allowed-roles';

export const Public = () => SetMetadata(PUBLIC_ROUTE, true);
export const Roles = (...roles: Role[]) => SetMetadata(ALLOWED_ROLES, roles);
