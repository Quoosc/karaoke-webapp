import { ExecutionContext, HttpStatus } from '@nestjs/common';

import { Role } from '../../generated/prisma/client';
import { SseAuthGuard } from './sse-auth.guard';

function context(headers: Record<string, string>): ExecutionContext {
  const request = { headers };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('SseAuthGuard', () => {
  const authenticate = jest.fn();
  const tokenFromHeaders = jest.fn(
    (headers: Record<string, string>) =>
      headers.authorization?.replace(/^Bearer /, '') ??
      headers.cookie?.replace('karaoke_session=', ''),
  );
  const guard = new SseAuthGuard({ authenticate, tokenFromHeaders } as never);

  beforeEach(() => authenticate.mockReset());

  it.each([
    ['missing', {}],
    ['invalid', { authorization: 'Bearer invalid-token' }],
    ['revoked', { authorization: 'Bearer revoked-token' }],
    ['expired', { authorization: 'Bearer expired-token' }],
    ['inactive user', { authorization: 'Bearer inactive-token' }],
    ['locked user', { authorization: 'Bearer locked-token' }],
  ])('rejects %s sessions', async (_name, headers) => {
    authenticate.mockResolvedValue(null);
    await expect(guard.canActivate(context(headers))).rejects.toMatchObject({
      response: { code: 'AUTH_REQUIRED' },
      status: HttpStatus.UNAUTHORIZED,
    });
  });

  it.each([Role.OWNER, Role.CASHIER])('accepts a valid %s session', async (role) => {
    authenticate.mockResolvedValue({
      id: '00000000-0000-0000-0000-000000000001',
      sessionId: '00000000-0000-0000-0000-000000000002',
      role,
    });
    await expect(guard.canActivate(context({ authorization: 'Bearer valid-token' }))).resolves.toBe(
      true,
    );
  });

  it('accepts the configured session cookie', async () => {
    authenticate.mockResolvedValue({
      id: '00000000-0000-0000-0000-000000000001',
      sessionId: '00000000-0000-0000-0000-000000000002',
      role: Role.OWNER,
    });
    await expect(
      guard.canActivate(context({ cookie: 'karaoke_session=cookie-token' })),
    ).resolves.toBe(true);
  });
});
