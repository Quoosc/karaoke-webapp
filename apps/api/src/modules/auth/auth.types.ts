import type { FastifyRequest } from 'fastify';

import type { Role } from '../../generated/prisma/client';

export type AuthenticatedPrincipal = {
  id: string;
  role: Role;
  sessionId: string;
};

export type AuthenticatedRequest = FastifyRequest & {
  user: AuthenticatedPrincipal;
};
