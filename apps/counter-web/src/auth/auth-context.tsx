import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, type ReactNode } from 'react';

import {
  api,
  authRequiredEvent,
  commandHeaders,
  rememberCsrf,
  requireData,
  requireOk,
} from '../lib/api';
import { AuthContext, type AuthContextValue } from './auth-store';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const expireSession = () => {
      rememberCsrf(undefined);
      try {
        window.sessionStorage.setItem(
          'karaoke:auth-notice',
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        );
      } catch {
        // Restricted browser storage must not block authentication cleanup.
      }
      queryClient.clear();
    };
    window.addEventListener(authRequiredEvent, expireSession);
    return () => window.removeEventListener(authRequiredEvent, expireSession);
  }, [queryClient]);

  const sessionQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      const result = await api.GET('/auth/me');
      if (result.response.status === 401) return null;
      const session = requireData(result);
      rememberCsrf(session.csrfToken);
      return session;
    },
    retry: false,
    staleTime: 15_000,
  });

  const loginMutation = useMutation({
    mutationFn: async (input: { username: string; password: string }) => {
      const session = requireData(
        await api.POST('/auth/login', {
          body: input,
        }),
      );
      rememberCsrf(session.csrfToken);
      queryClient.setQueryData(['auth', 'me'], session);
      return session;
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      requireOk(await api.POST('/auth/logout', { headers: commandHeaders() }));
      rememberCsrf(undefined);
      queryClient.clear();
    },
  });

  const value = useMemo<AuthContextValue>(
    () => ({
      session: sessionQuery.data ?? null,
      loading: sessionQuery.isPending,
      login: loginMutation.mutateAsync,
      logout: logoutMutation.mutateAsync,
      refresh: async () => {
        await sessionQuery.refetch();
      },
    }),
    [loginMutation.mutateAsync, logoutMutation.mutateAsync, sessionQuery],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
