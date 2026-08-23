import type { components } from '@karaoke/api-client';
import { createContext } from 'react';

export type AuthSession = components['schemas']['AuthSession'];

export type AuthContextValue = {
  session: AuthSession | null;
  loading: boolean;
  login: (input: { username: string; password: string }) => Promise<AuthSession>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
