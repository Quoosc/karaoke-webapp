import type { AuthSession } from './auth-store';

export function landingPath(session: AuthSession | null) {
  if (!session) return '/login';
  if (session.user.role === 'OWNER') return '/owner';
  return session.currentShift ? '/rooms' : '/open-shift';
}

export function canAccessRole(session: AuthSession, role: 'OWNER' | 'CASHIER') {
  return session.user.role === role;
}
