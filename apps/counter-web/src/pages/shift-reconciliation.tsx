import type { components } from '@karaoke/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ErrorState, Money } from '../components/ui';
import { api, problemMessage, requireData } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { invoicePages } from '../lib/invoice-pages';

type Preview = components['schemas']['ShiftClosePreview'];
type Method = components['schemas']['PaymentMethod'];

export function ShiftBlockers({ blockers }: { blockers: Preview['blockers'] }) {
  const rooms = useQuery({
    queryKey: ['rooms', 'map', 'reconciliation'],
    queryFn: async ({ signal }) =>
      requireData(
        await api.GET('/rooms/map', { params: { query: { includeInactive: true } }, signal }),
      ),
  });
  return (
    <div className="blocker-list">
      {rooms.isError && (
        <ErrorState message="Chưa tải được tên phòng." retry={() => void rooms.refetch()} />
      )}
      {blockers.map((blocker) => {
        const name = rooms.data?.rooms.find((row) => row.room.id === blocker.roomId)?.room.name;
        const checkout = blocker.code === 'CHECKOUT_AWAITING_PAYMENT';
        return (
          <div key={[blocker.code, blocker.roomId, blocker.sessionId].join('/')}>
            <b>{name ?? (blocker.roomId ? `Phòng ${blocker.roomId}` : 'Phiên phòng')}</b>
            <span>
              {checkout
                ? 'Phiên đang chờ thanh toán'
                : blocker.sessionId
                  ? 'Phiên chưa kết thúc'
                  : 'Phòng đang sử dụng nhưng thiếu phiên hoạt động. Cần đối chiếu tại quầy trước khi đóng ca.'}
            </span>
            {blocker.sessionId ? (
              <Link
                className="button-ghost button-small"
                to={`/sessions/${blocker.sessionId}${checkout ? '/checkout' : ''}`}
              >
                {checkout ? 'Mở thanh toán' : 'Mở phiên'}
              </Link>
            ) : (
              blocker.roomId && (
                <Link className="button-ghost button-small" to={`/rooms?roomId=${blocker.roomId}`}>
                  Xem phòng
                </Link>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ShiftRevenue({
  preview,
  businessDate,
  openingCash,
}: {
  preview: Preview;
  businessDate: string;
  openingCash: string;
}) {
  const [method, setMethod] = useState<Method | null>(null);
  const invoices = useQuery({
    queryKey: ['invoices', 'shift', preview.shiftId, businessDate, method],
    enabled: method !== null,
    queryFn: async ({ signal }) => {
      const rows: components['schemas']['Invoice'][] = [];
      if (method)
        for await (const page of invoicePages(
          { fromBusinessDate: businessDate, toBusinessDate: businessDate, paymentMethod: method },
          signal,
        )) {
          rows.push(
            ...page.filter(
              (row) => row.shiftId === preview.shiftId && row.paymentMethod === method,
            ),
          );
        }
      return rows;
    },
  });
  return (
    <>
      <div className="summary-grid">
        <div>
          <span>Tiền đầu ca</span>
          <Money value={openingCash} />
        </div>
        {(['CASH', 'BANK_TRANSFER'] as const).map((kind) => {
          const cash = kind === 'CASH';
          const label = cash ? 'Tiền mặt' : 'Chuyển khoản';
          return (
            <div key={kind}>
              <span>{label}</span>
              <Money value={cash ? preview.cashRevenueVnd : preview.transferRevenueVnd} />
              <Button
                className="button-ghost button-small"
                aria-expanded={method === kind}
                aria-label={`Hóa đơn ${label.toLowerCase()}`}
                onClick={() => setMethod(method === kind ? null : kind)}
              >
                {cash ? preview.cashInvoiceCount : preview.transferInvoiceCount} hóa đơn
              </Button>
            </div>
          );
        })}
        <div>
          <span>Tổng doanh thu</span>
          <Money value={preview.totalRevenueVnd} />
        </div>
      </div>
      {method && (
        <section aria-label="Hóa đơn cấu thành" className="my-3 space-y-2">
          {invoices.isPending ? (
            <p role="status">Đang tải hóa đơn…</p>
          ) : invoices.isError ? (
            <ErrorState
              message={problemMessage(invoices.error)}
              retry={() => void invoices.refetch()}
            />
          ) : invoices.data.length ? (
            <ul className="divide-y">
              {invoices.data.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link
                    className="font-semibold text-counter-active underline"
                    to={`/invoices/${row.id}`}
                  >
                    {row.invoiceCode}
                  </Link>
                  <span>{formatDateTime(row.paidAt)}</span>
                  <Money value={row.totalVnd} />
                </li>
              ))}
            </ul>
          ) : (
            <p>Ca này chưa có hóa đơn theo phương thức đã chọn.</p>
          )}
        </section>
      )}
    </>
  );
}
