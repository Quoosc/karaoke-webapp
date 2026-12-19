import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { CheckoutPage } from './cashier-operations';
import { rememberCsrf } from '../lib/api';

vi.hoisted(() => vi.stubEnv('VITE_API_URL', 'http://localhost/api/v1'));
afterEach(() => {
  cleanup();
  rememberCsrf(undefined);
  vi.unstubAllGlobals();
});

it('loads a fresh checkout when navigating between two sessions on the same route', async () => {
  rememberCsrf('checkout-test-token');
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname;
      const id = path.includes('/second') ? 'second' : 'first';
      const root = {
        id,
        sessionNo: id === 'first' ? '11' : '22',
        version: 1,
        checkInAt: '2026-12-12T10:00:00.000Z',
        checkoutTime: '2026-12-12T11:00:00.000Z',
      };
      if (request.method === 'GET') return Response.json({ root });
      calls.push(path);
      return Response.json({
        session: root,
        paymentMethod: null,
        quote: { finalTotalVnd: id === 'first' ? '1000' : '9000' },
      });
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/sessions/first/checkout']}>
        <Link to="/sessions/second/checkout">Phiên khác</Link>
        <Routes>
          <Route path="/sessions/:sessionId/checkout" element={<CheckoutPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: 'Chi tiết tính tiền' });
  await userEvent.click(screen.getByRole('link', { name: 'Phiên khác' }));
  await waitFor(() =>
    expect(calls).toEqual(['/api/v1/sessions/first/checkout', '/api/v1/sessions/second/checkout']),
  );
  expect(await screen.findAllByText('9.000 ₫')).not.toHaveLength(0);
  expect(screen.queryByText('1.000 ₫')).toBeNull();
});

it('recovers the committed receipt after losing the payment response and reloading checkout', async () => {
  rememberCsrf('checkout-test-token');
  let committed = false;
  let offline = false;
  let payments = 0;
  let starts = 0;
  const id = 'paid-session';
  const root = {
    id,
    version: 3,
    sessionNo: '12',
    checkInAt: '2026-12-12T10:00:00Z',
    checkoutTime: '2026-12-12T11:00:00Z',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      const url = new URL(req.url);
      if (offline) throw new TypeError('offline');
      if (url.pathname.endsWith('/payment')) {
        payments++;
        committed = true;
        offline = true;
        throw new TypeError('response lost');
      }
      if (url.pathname.endsWith('/checkout')) {
        starts++;
        return Response.json({
          session: root,
          quote: { finalTotalVnd: '15000' },
          paymentMethod: 'CASH',
        });
      }
      if (url.pathname.endsWith('/invoices'))
        return Response.json(
          url.searchParams.has('cursor')
            ? {
                data: [
                  {
                    id: 'receipt',
                    billingRootSessionId: id,
                    invoiceCode: 'HD-012',
                    totalVnd: '15000',
                    paymentMethod: 'CASH',
                  },
                ],
                page: { nextCursor: null },
              }
            : {
                data: [{ id: 'other', billingRootSessionId: 'other-session' }],
                page: { nextCursor: 'next' },
              },
        );
      return Response.json({ root: { ...root, status: committed ? 'COMPLETED' : 'ACTIVE' } });
    }),
  );
  const mount = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/sessions/' + id + '/checkout']}>
          <Routes>
            <Route path="/sessions/:sessionId/checkout" element={<CheckoutPage />} />
            <Route path="/invoices/receipt" element={<h1>In hóa đơn HD-012</h1>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  const view = mount();
  await userEvent.click(await screen.findByRole('button', { name: 'Xác nhận đã nhận đủ' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Đã nhận đủ/ }));
  await screen.findByRole('alert');
  view.unmount();
  offline = false;
  mount();
  await screen.findByText('HD-012');
  await userEvent.click(screen.getByRole('button', { name: 'Xem và in hóa đơn' }));
  await screen.findByRole('heading', { name: 'In hóa đơn HD-012' });
  expect({ payments, starts }).toEqual({ payments: 1, starts: 1 });
});

it('loads the reduced total after another cashier returns an item and waits for fresh confirmation', async () => {
  rememberCsrf('checkout-test-token');
  let version = 1;
  const submitted: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      const root = {
        id: 'bill',
        status: 'ACTIVE',
        version,
        sessionNo: '19',
        checkInAt: '2026-12-12T10:00:00Z',
        checkoutTime: '2026-12-12T11:00:00Z',
      };
      if (req.method === 'GET') return Response.json({ root });
      if (path.endsWith('/checkout'))
        return Response.json({
          session: root,
          paymentMethod: 'CASH',
          quote: { finalTotalVnd: version === 1 ? '30000' : '15000' },
        });
      submitted.push((await req.json()).expectedTotalVnd);
      if (version === 1) {
        version++;
        return Response.json({ code: 'VERSION_MISMATCH', status: 412 }, { status: 412 });
      }
      return Response.json({
        id: 'receipt',
        invoiceCode: 'HD-019',
        paymentMethod: 'CASH',
        totalVnd: '15000',
      });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/sessions/bill/checkout']}>
        <Routes>
          <Route path="/sessions/:sessionId/checkout" element={<CheckoutPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const confirm = async (amount: string) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Xác nhận đã nhận đủ' }));
    await userEvent.click(await screen.findByRole('button', { name: `Đã nhận đủ ${amount} ₫` }));
  };
  await confirm('30.000');
  expect(await screen.findByRole('alert')).toHaveTextContent('Tổng tiền đã thay đổi');
  expect(submitted).toEqual(['30000']);
  await confirm('15.000');
  await screen.findByText('HD-019');
  expect(submitted).toEqual(['30000', '15000']);
});
