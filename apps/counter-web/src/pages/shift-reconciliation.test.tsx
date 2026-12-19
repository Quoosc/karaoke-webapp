import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { CurrentShiftPage } from './shared-pages';
import { rememberCsrf } from '../lib/api';

vi.hoisted(() => vi.stubEnv('VITE_API_URL', 'http://localhost/api/v1'));
vi.mock('../auth/use-auth', () => ({ useAuth: () => ({ refresh: vi.fn() }) }));
afterEach(() => {
  cleanup();
  rememberCsrf(undefined);
  vi.unstubAllGlobals();
});

async function openPreview(
  blockers: Array<{ code: string; roomId: string; sessionId: string | null }>,
  rejectClose = false,
) {
  rememberCsrf('shift-test');
  const calls: URL[] = [];
  const closes: unknown[] = [];
  const receipt = {
    id: 'cash-id',
    invoiceCode: 'HD-TM',
    shiftId: 'this-shift',
    paymentMethod: 'CASH',
    paidAt: '2026-12-12T11:00:00Z',
    totalVnd: '200000',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      const url = new URL(req.url);
      calls.push(url);
      if (url.pathname.endsWith('/current'))
        return Response.json({
          data: {
            id: 'this-shift',
            shiftNo: '2',
            openingCashVnd: '100000',
            businessDate: '2026-12-12',
            openedAt: '2026-12-12T10:00:00Z',
            status: 'OPEN',
          },
        });
      if (url.pathname.endsWith('/close') && rejectClose) {
        closes.push(await req.json());
        return Response.json({ code: 'VERSION_MISMATCH', status: 412 }, { status: 412 });
      }
      if (url.pathname.endsWith('/preview-close'))
        return Response.json({
          shiftId: 'this-shift',
          openingCashVnd: closes.length ? '200000' : '100000',
          previewToken: (closes.length ? 'b' : 'a').repeat(64),
          cashInvoiceCount: 1,
          transferInvoiceCount: 1,
          cashRevenueVnd: '200000',
          transferRevenueVnd: '80000',
          totalRevenueVnd: '280000',
          theoreticalCashVnd: closes.length ? '400000' : '300000',
          blockers,
        });
      if (url.pathname.endsWith('/rooms/map'))
        return Response.json({
          rooms: ['1', '2', '3'].map((id) => ({ room: { id, name: 'Phòng ' + id } })),
        });
      if (url.searchParams.get('paymentMethod') === 'BANK_TRANSFER')
        return Response.json({
          data: [
            {
              ...receipt,
              id: 'bank-id',
              invoiceCode: 'HD-CK',
              totalVnd: '80000',
              paymentMethod: 'BANK_TRANSFER',
            },
          ],
          page: { nextCursor: null },
        });
      return Response.json(
        url.searchParams.has('cursor')
          ? { data: [receipt], page: { nextCursor: null } }
          : {
              data: [{ ...receipt, id: 'old-id', invoiceCode: 'HD-CA-KHÁC', shiftId: 'previous' }],
              page: { nextCursor: 'next' },
            },
      );
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <CurrentShiftPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Xem trước đóng ca' }));
  return {
    dialog: within(await screen.findByRole('dialog', { name: 'Đối soát và đóng ca' })),
    calls,
    closes,
  };
}

it('refreshes a stale preview and requires a fresh count before retrying close', async () => {
  const { dialog, closes } = await openPreview([], true);
  await userEvent.type(dialog.getByRole('textbox', { name: /Tiền mặt thực tế/ }), '300000');
  await userEvent.click(dialog.getByRole('button', { name: 'Đóng ca' }));
  expect(await screen.findByText('400.000 ₫')).toBeVisible();
  const refreshed = within(screen.getByRole('dialog'));
  expect(refreshed.getByRole('textbox', { name: /Tiền mặt thực tế/ })).toHaveValue('');
  expect(refreshed.getByRole('button', { name: 'Đóng ca' })).toBeDisabled();
  expect(closes).toEqual([{ actualCashVnd: '300000', previewToken: 'a'.repeat(64) }]);
});

it('opens each blocker at its own session, checkout or room and prevents close', async () => {
  const { dialog } = await openPreview([
    { code: 'ACTIVE_SESSION', roomId: '1', sessionId: 'singing' },
    { code: 'CHECKOUT_AWAITING_PAYMENT', roomId: '2', sessionId: 'waiting' },
    { code: 'ROOM_IN_USE', roomId: '3', sessionId: null },
  ]);
  await dialog.findByText('Phòng 3');
  expect(dialog.getByRole('link', { name: 'Mở phiên' })).toHaveAttribute(
    'href',
    '/sessions/singing',
  );
  expect(dialog.getByRole('link', { name: 'Mở thanh toán' })).toHaveAttribute(
    'href',
    '/sessions/waiting/checkout',
  );
  expect(dialog.getByRole('link', { name: 'Xem phòng' })).toHaveAttribute(
    'href',
    '/rooms?roomId=3',
  );
  expect(dialog.getByText(/thiếu phiên hoạt động/)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Đóng ca' })).toBeDisabled();
});

it('reconciles counted cash and lists only invoices in this shift and selected payment method across pages', async () => {
  const { dialog, calls } = await openPreview([]);
  expect(dialog.getByText('100.000 ₫')).toBeVisible();
  expect(dialog.getByText('300.000 ₫')).toBeVisible();
  await userEvent.type(dialog.getByRole('textbox', { name: /Tiền mặt thực tế/ }), '297000');
  expect(dialog.getByText('Thiếu so với lý thuyết')).toBeVisible();
  expect(dialog.getByText(/-3.000/)).toBeVisible();
  await userEvent.click(dialog.getByRole('button', { name: 'Hóa đơn tiền mặt' }));
  expect(await dialog.findByRole('link', { name: 'HD-TM' })).toHaveAttribute(
    'href',
    '/invoices/cash-id',
  );
  expect(dialog.queryByText('HD-CA-KHÁC')).toBeNull();
  await userEvent.click(dialog.getByRole('button', { name: 'Hóa đơn chuyển khoản' }));
  expect(await dialog.findByRole('link', { name: 'HD-CK' })).toHaveAttribute(
    'href',
    '/invoices/bank-id',
  );
  expect(dialog.queryByText('HD-TM')).toBeNull();
  expect(
    calls
      .filter((u) => u.pathname.endsWith('/invoices'))
      .every(
        (u) =>
          u.searchParams.get('fromBusinessDate') === '2026-12-12' &&
          u.searchParams.get('toBusinessDate') === '2026-12-12',
      ),
  ).toBe(true);
});
