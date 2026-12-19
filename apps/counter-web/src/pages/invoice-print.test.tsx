import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

import { rememberCsrf } from '../lib/api';
import { InvoiceDetailPage } from './shared-pages';

vi.hoisted(() => vi.stubEnv('VITE_API_URL', 'http://localhost/api/v1'));

const invoice = {
  invoiceCode: 'INV-THỬ-01',
  paidAt: '2026-08-12T10:00:00.000Z',
  businessDate: '2026-08-12',
  paidBy: { displayName: 'Thu ngân thử' },
  paymentMethod: 'CASH',
  roomLines: [
    {
      roomName: 'Phòng Ánh Dương',
      roomType: 'STANDARD',
      billedMinutes: 1,
      hourlyRateVnd: '100000',
      amountRawVnd: '1666.666667',
    },
    {
      roomName: 'Phòng Đêm Nhạc',
      roomType: 'VIP',
      billedMinutes: 1,
      hourlyRateVnd: '100000',
      amountRawVnd: '1666.666667',
    },
  ],
  itemLines: [
    {
      productName: 'Nước suối',
      quantityBaseUnits: '1',
      baseUnitName: 'chai',
      unitPriceVnd: '1000',
      amountRawVnd: '1000.000000',
    },
    {
      productName: 'Khăn lạnh',
      quantityBaseUnits: '1',
      baseUnitName: 'cái',
      unitPriceVnd: '500',
      amountRawVnd: '500.000000',
    },
  ],
  roomSubtotalRawVnd: '3333.333333',
  itemSubtotalRawVnd: '1500.000000',
  surchargeRateBps: 0,
  surchargeRawVnd: '0.000000',
  preRoundTotalRawVnd: '4833.333333',
  roundingAdjustmentRawVnd: '166.666667',
  totalVnd: '5000',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function showInvoice(owner = false) {
  rememberCsrf('test-csrf');
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={['/invoices/receipt']}>
        <Link to="/invoices/other">Mở hóa đơn khác</Link>
        <Link to="/invoices">Về danh sách</Link>
        <Routes>
          <Route path="/invoices" element={<h1>Danh sách</h1>} />
          <Route path="/invoices/:invoiceId" element={<InvoiceDetailPage owner={owner} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  rememberCsrf(undefined);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['Mở hóa đơn khác', 'Về danh sách'])(
  'ignores a late print result after %s',
  async (label) => {
    let complete!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: Request) =>
        input.method === 'GET'
          ? Promise.resolve(
              json({ ...invoice, invoiceCode: input.url.endsWith('/other') ? 'INV-B' : 'INV-A' }),
            )
          : new Promise<Response>((resolve) => {
              complete = resolve;
            }),
      ),
    );
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    showInvoice();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'In / in lại' }));
    await waitFor(() => expect(complete).toBeDefined());
    await user.click(screen.getByRole('link', { name: label }));
    await screen.findByRole('heading', { name: label === 'Về danh sách' ? 'Danh sách' : 'INV-B' });
    await act(async () => complete(json({ printNumber: 2, isCopy: true }, 201)));
    expect(print).not.toHaveBeenCalled();
  },
);

it('commits the accepted print number and copy mark into the receipt before printing', async () => {
  let number = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: Request) =>
      Promise.resolve(
        input.method === 'GET'
          ? json(invoice)
          : json({ printNumber: ++number, isCopy: number > 1 }, 201),
      ),
    ),
  );
  const receipts: string[] = [];
  vi.spyOn(window, 'print').mockImplementation(() => {
    receipts.push(document.querySelector('.invoice-paper')?.textContent ?? '');
  });
  showInvoice();
  const user = userEvent.setup();
  const button = await screen.findByRole('button', { name: 'In / in lại' });
  await user.click(button);
  await waitFor(() => expect(receipts).toHaveLength(1));
  await user.click(button);
  await waitFor(() => expect(receipts).toHaveLength(2));
  expect(receipts[0]).toContain('Lượt in #1');
  expect(receipts[0]).not.toContain('BẢN SAO');
  expect(receipts[1]).toContain('BẢN SAO');
  expect(receipts[1]).toContain('Lượt in #2');
  for (const printed of receipts) {
    expect(printed).toContain('INV-THỬ-01');
    expect(printed).toContain('Phòng Đêm Nhạc');
    expect(printed).toContain('Nước suối');
    expect(printed).toContain('Khăn lạnh');
    expect(printed).toContain('5.000 ₫');
  }
});

it('does not print on errors and reuses the key after an ambiguous network failure', async () => {
  const keys: Array<string | null> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      if (input.method === 'GET') return json(invoice);
      keys.push(input.headers.get('Idempotency-Key'));
      if (keys.length === 1) return json({ code: 'FORBIDDEN', status: 403 }, 403);
      if (keys.length === 2) throw new TypeError('connection interrupted');
      return json({ printNumber: 2, isCopy: true }, 201);
    }),
  );
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  showInvoice();
  const user = userEvent.setup();
  const button = await screen.findByRole('button', { name: 'In / in lại' });
  await user.click(button);
  await screen.findByText(/không có quyền/);
  expect(print).not.toHaveBeenCalled();
  await user.click(button);
  await screen.findByText(/không thể kết nối/i);
  expect(print).not.toHaveBeenCalled();
  await user.click(button);
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(keys[0]).not.toBe(keys[1]);
  expect(keys[1]).toBeTruthy();
  expect(keys[1]).toBe(keys[2]);
});

it('does not expose the print command on the Owner invoice', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json(invoice)),
  );
  showInvoice(true);
  await screen.findByRole('heading', { name: invoice.invoiceCode });
  expect(screen.queryByRole('button', { name: 'In / in lại' })).not.toBeInTheDocument();
});
