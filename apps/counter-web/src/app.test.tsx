import { render, screen } from '@testing-library/react';

import { App } from './app';

describe('Internal Web application shell', () => {
  it('renders the lazy home route', async () => {
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /internal web is ready/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Vite · React · TanStack Query')).toBeInTheDocument();
  });
});
