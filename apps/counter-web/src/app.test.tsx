import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

import { App } from './app';

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('Counter Web route and role gates', () => {
  it('shows cookie-session login without a client-side role selector', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ code: 'AUTH_REQUIRED', detail: 'Unauthorized' }, 401)),
    );
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Đăng nhập' }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});
