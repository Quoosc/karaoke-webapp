import type { AuthSession } from './auth-store';
import { canAccessRole, landingPath } from './route-policy';

const baseUser = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'operator',
  displayName: 'Người vận hành',
};

const owner: AuthSession = {
  user: { ...baseUser, role: 'OWNER' },
  currentShift: null,
  csrfToken: 'csrf-test',
};
const cashierWithoutShift: AuthSession = {
  user: { ...baseUser, role: 'CASHIER' },
  currentShift: null,
  csrfToken: 'csrf-test',
};
const cashierWithShift: AuthSession = {
  ...cashierWithoutShift,
  currentShift: {
    id: '00000000-0000-4000-8000-000000000002',
    shiftNo: '9007199254740993',
    status: 'OPEN',
    businessDate: '2026-08-20',
    openedAt: '2026-08-20T10:00:00.000Z',
    openingCashVnd: '1000000',
    version: 1,
  },
};

describe('server-derived route policy', () => {
  it.each([
    [null, '/login'],
    [owner, '/owner'],
    [cashierWithoutShift, '/open-shift'],
    [cashierWithShift, '/rooms'],
  ])('maps session %j to %s', (session, expected) => {
    expect(landingPath(session)).toBe(expected);
  });

  it('does not treat OWNER as an implicit CASHIER', () => {
    expect(canAccessRole(owner, 'OWNER')).toBe(true);
    expect(canAccessRole(owner, 'CASHIER')).toBe(false);
  });
});
