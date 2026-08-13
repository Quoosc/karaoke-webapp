import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { Role } from '../../generated/prisma/client';
import { SseAuthGuard } from './sse-auth.guard';

function context(headers: Record<string, string>): ExecutionContext {
  const request = { headers };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('SseAuthGuard', () => {
  const config = new ConfigService({ SESSION_COOKIE_NAME: 'karaoke_session' });
  const findFirst = jest.fn();
  const prisma = { authSession: { findFirst } } as never;
  const guard = new SseAuthGuard(prisma, config);

  beforeEach(() => findFirst.mockReset());

  it.each([
    ['unauthenticated', {}],
    ['revoked', { authorization: 'Bearer revoked-token' }],
    ['expired', { authorization: 'Bearer expired-token' }],
    ['inactive user', { authorization: 'Bearer inactive-token' }],
  ])('rejects %s sessions', async (_name, headers) => {
    if (Object.keys(headers).length > 0) findFirst.mockResolvedValue(null);
    await expect(guard.canActivate(context(headers))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it.each([Role.OWNER, Role.CASHIER])('accepts a valid %s session', async (role) => {
    findFirst.mockResolvedValue({ user: { id: '00000000-0000-0000-0000-000000000001', role } });
    await expect(guard.canActivate(context({ authorization: 'Bearer valid-token' }))).resolves.toBe(
      true,
    );
  });

  it('accepts the configured session cookie', async () => {
    findFirst.mockResolvedValue({
      user: { id: '00000000-0000-0000-0000-000000000001', role: Role.OWNER },
    });
    await expect(
      guard.canActivate(context({ cookie: 'karaoke_session=cookie-token' })),
    ).resolves.toBe(true);
  });
});
