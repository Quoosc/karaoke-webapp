import type { components } from '@karaoke/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';

import { useAuth } from '../auth/use-auth';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  Money,
  PageHeader,
  StatusChip,
  TableScroll,
} from '../components/ui';
import { useCommandIntent } from '../hooks/use-command-intent';
import { listAllProducts } from '../lib/products';
import {
  api,
  commandHeaders,
  problemCode,
  problemMessage,
  requireData,
  requireOk,
} from '../lib/api';
import { formatBusinessDate, formatDateTime, formatMoney } from '../lib/format';

import { ShiftBlockers, ShiftRevenue } from './shift-reconciliation';

export function CurrentShiftPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<components['schemas']['ShiftClosePreview'] | null>(null);
  const [actualCash, setActualCash] = useState('');
  const [openingCash, setOpeningCash] = useState('');
  const [openingCashOpen, setOpeningCashOpen] = useState(false);
  const [closedShift, setClosedShift] = useState<components['schemas']['Shift'] | null>(null);
  const [error, setError] = useState((location.state as { notice?: string } | null)?.notice || '');
  const commands = useCommandIntent();
  const actualCashValid = /^(0|[1-9][0-9]*)$/.test(actualCash);
  const variance =
    preview && !preview.blockers.length && actualCashValid
      ? BigInt(actualCash) - BigInt(preview.theoreticalCashVnd)
      : null;

  const shiftQuery = useQuery({
    queryKey: ['shift', 'current'],
    queryFn: async () => requireData(await api.GET('/shifts/current')),
    refetchOnMount: 'always',
  });

  const previewMutation = useMutation({
    mutationFn: async () =>
      requireData(await api.POST('/shifts/current/preview-close', { headers: commandHeaders() })),
    onSuccess: (next) => {
      setActualCash('');
      setPreview(next);
    },
    onError: (reason) => setError(problemMessage(reason)),
  });

  const openingCashMutation = useMutation({
    mutationFn: async () => {
      const shift = shiftQuery.data?.data;
      if (!shift) throw new Error('Không có ca đang mở');
      return commands.execute(`opening-cash:${openingCash}`, async (idempotencyKey) =>
        requireData(
          await api.PATCH('/shifts/current/opening-cash', {
            params: {
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: shift.version,
              }),
            },
            body: { openingCashVnd: openingCash },
          }),
        ),
      );
    },
    onSuccess: async () => {
      setOpeningCashOpen(false);
      setOpeningCash('');
      setError('');
      await queryClient.invalidateQueries({ queryKey: ['shift', 'current'] });
    },
    onError: (reason) => setError(problemMessage(reason)),
  });

  const closeMutation = useMutation({
    mutationFn: async () => {
      const shift = shiftQuery.data?.data;
      if (!shift) throw new Error('Không có ca đang mở');
      if (shift.id !== preview?.shiftId || !preview.previewToken)
        throw new Error('Cần xem lại số liệu ca');
      return commands.execute(
        `close-shift:${preview.previewToken}:${actualCash}`,
        async (idempotencyKey) =>
          requireData(
            await api.POST('/shifts/current/close', {
              params: {
                header: commandHeaders({
                  idempotent: true,
                  idempotencyKey,
                }),
              },
              body: { actualCashVnd: actualCash, previewToken: preview.previewToken },
            }),
          ),
      );
    },
    onSuccess: async (closed) => {
      setPreview(null);
      setClosedShift(closed);
      await auth.refresh();
      void queryClient.invalidateQueries();
    },
    onError: (reason) => {
      if (
        ['VERSION_MISMATCH', 'ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE'].includes(
          problemCode(reason) ?? '',
        )
      ) {
        setError('Số liệu ca đã thay đổi. Vui lòng đối chiếu lại và nhập lại số tiền thực đếm.');
        setPreview(null);
        setActualCash('');
        void shiftQuery.refetch();
        previewMutation.mutate();
      } else setError(problemMessage(reason));
    },
  });

  if (closedShift)
    return (
      <Card className="success-card">
        <span className="success-mark">✓</span>
        <p className="eyebrow">Đã đóng ca</p>
        <h1>Ca #{closedShift.shiftNo}</h1>
        <Money value={closedShift.totalRevenueVnd ?? '0'} className="success-total" />
        <dl className="summary-grid">
          {[
            ['Tiền đầu ca', closedShift.openingCashVnd],
            ['Doanh thu tiền mặt', closedShift.cashRevenueVnd],
            ['Tiền mặt phải có', closedShift.theoreticalCashVnd],
            ['Tiền mặt thực tế', closedShift.actualCashVnd],
            ['Doanh thu chuyển khoản', closedShift.transferRevenueVnd],
          ].map(([label, amount]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{amount == null ? '—' : <Money value={amount} />}</dd>
            </div>
          ))}
        </dl>
        <p>
          Chênh lệch tiền mặt: <strong>{formatMoney(closedShift.cashVarianceVnd ?? '0')}</strong>
        </p>
        {error ? (
          <div className="form-alert" role="alert">
            {error}
          </div>
        ) : null}
        <div className="success-actions">
          <Button className="button-secondary" onClick={() => navigate('/open-shift')}>
            Mở ca tiếp theo
          </Button>
          <Button
            className="button-primary"
            onClick={() =>
              void auth
                .logout()
                .then(() => navigate('/login', { replace: true }))
                .catch((reason: unknown) => setError(problemMessage(reason)))
            }
          >
            Đăng xuất
          </Button>
        </div>
      </Card>
    );
  if (shiftQuery.isPending) return <LoadingState />;
  if (shiftQuery.error) return <ErrorState message={problemMessage(shiftQuery.error)} />;
  const shift = shiftQuery.data.data;
  if (!shift)
    return shiftQuery.isFetching ? <LoadingState /> : <Navigate to="/open-shift" replace />;

  return (
    <>
      <PageHeader
        eyebrow={`Ca #${shift.shiftNo}`}
        title="Ca hiện tại"
        description={`Ngày kinh doanh ${shift.businessDate}`}
        actions={<StatusChip state={shift.status}>Đang mở</StatusChip>}
      />
      {error && !preview && !openingCashOpen ? (
        <div className="form-alert page-alert" role="alert">
          {error}
        </div>
      ) : null}
      <div className="metric-grid">
        <Card>
          <span>Mở lúc</span>
          <strong>{formatDateTime(shift.openedAt)}</strong>
        </Card>
        <Card>
          <span>Tiền đầu ca</span>
          <Money value={shift.openingCashVnd} />
        </Card>
      </div>
      <Card className="detail-card">
        <div className="detail-card-heading">
          <div>
            <p className="eyebrow">Tiền mặt tại quầy</p>
            <h2>Điều chỉnh tiền đầu ca</h2>
          </div>
        </div>
        <p>
          Chỉ có thể thay đổi trước hóa đơn PAID đầu tiên; máy chủ sẽ từ chối bản ghi cũ hoặc ca
          không còn hợp lệ.
        </p>
        <Button
          className="button-secondary"
          onClick={() => {
            setError('');
            setOpeningCash(shift.openingCashVnd);
            setOpeningCashOpen(true);
          }}
        >
          Điều chỉnh tiền đầu ca
        </Button>
      </Card>
      <Card className="detail-card">
        <div className="detail-card-heading">
          <div>
            <p className="eyebrow">Đối soát</p>
            <h2>Kết thúc ca</h2>
          </div>
        </div>
        <p>
          Máy chủ kiểm tra phiên đang hoạt động, phòng đang dùng và checkout chờ thanh toán trước
          khi cho phép đóng.
        </p>
        <Button
          className="button-primary"
          onClick={() => {
            setError('');
            previewMutation.mutate();
          }}
          disabled={previewMutation.isPending}
        >
          {previewMutation.isPending ? 'Đang kiểm tra…' : 'Xem trước đóng ca'}
        </Button>
      </Card>
      <Modal
        open={openingCashOpen}
        title="Điều chỉnh tiền đầu ca"
        description="Chỉ có hiệu lực trước hóa đơn PAID đầu tiên; máy chủ là nơi quyết định cuối cùng."
        busy={openingCashMutation.isPending}
        onClose={() => setOpeningCashOpen(false)}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpeningCashOpen(false)}>
              Hủy
            </Button>
            <Button
              className="button-primary"
              onClick={() => openingCashMutation.mutate()}
              disabled={!/^(0|[1-9][0-9]*)$/.test(openingCash) || openingCashMutation.isPending}
            >
              {openingCashMutation.isPending ? 'Đang lưu…' : 'Lưu số tiền'}
            </Button>
          </>
        }
      >
        <Field label="Tiền đầu ca mới" hint={`Hiện tại ${formatMoney(shift.openingCashVnd)}`}>
          <input
            className="input"
            inputMode="numeric"
            value={openingCash}
            onChange={(event) => setOpeningCash(event.target.value)}
          />
        </Field>
        {error ? (
          <p className="form-alert" role="alert">
            {error}
          </p>
        ) : null}
      </Modal>
      <Modal
        open={preview?.shiftId === shift.id}
        className="shift-reconcile"
        title="Đối soát và đóng ca"
        description="Tiền mặt phải có bằng tiền đầu ca cộng doanh thu tiền mặt. Đối chiếu chuyển khoản riêng."
        onClose={() => setPreview(null)}
        busy={closeMutation.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setPreview(null)}>
              Quay lại
            </Button>
            <Button
              className="button-danger"
              onClick={() => closeMutation.mutate()}
              disabled={
                !actualCashValid || Boolean(preview?.blockers.length) || closeMutation.isPending
              }
            >
              {closeMutation.isPending ? 'Đang đóng ca…' : 'Đóng ca'}
            </Button>
          </>
        }
      >
        {preview ? (
          <>
            <ShiftRevenue
              key={preview.shiftId}
              preview={preview}
              businessDate={shift.businessDate}
              openingCash={preview.openingCashVnd}
            />
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-counter-control bg-counter-active px-4 py-3 text-white">
              <span className="text-sm font-semibold">Tiền mặt lý thuyết</span>
              <Money
                className="shift-reconcile-amount text-xl"
                value={preview.theoreticalCashVnd}
              />
            </div>
            {preview.blockers.length ? (
              <ShiftBlockers blockers={preview.blockers} />
            ) : (
              <Field label="Tiền mặt thực tế" hint="Nhập số nguyên VND đã kiểm đếm tại quầy">
                <input
                  className="input"
                  inputMode="numeric"
                  value={actualCash}
                  onChange={(event) => {
                    setError('');
                    setActualCash(event.target.value);
                  }}
                  disabled={closeMutation.isPending}
                />
              </Field>
            )}
            {variance !== null ? (
              <div
                className={`flex flex-wrap justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${variance === 0n ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-amber-200 bg-amber-50 text-amber-950'}`}
              >
                <span>
                  {variance < 0n
                    ? 'Thiếu so với lý thuyết'
                    : variance > 0n
                      ? 'Thừa so với lý thuyết'
                      : 'Khớp tiền mặt'}
                </span>
                <Money value={variance.toString()} />
              </div>
            ) : null}
            {error ? (
              <p className="form-alert mt-3" role="alert">
                {error}
              </p>
            ) : null}
          </>
        ) : null}
      </Modal>
    </>
  );
}

export function InvoicesPage({ owner = false }: { owner?: boolean }) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<'ALL' | 'CASH' | 'BANK_TRANSFER'>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [fromBusinessDate, setFromBusinessDate] = useState('');
  const [toBusinessDate, setToBusinessDate] = useState('');
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors.at(-1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setCursors([undefined]);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: ['invoices', method, search, fromBusinessDate, toBusinessDate, cursor],
    queryFn: async () =>
      requireData(
        await api.GET('/invoices', {
          params: {
            query: {
              ...(method === 'ALL' ? {} : { paymentMethod: method }),
              ...(search ? { query: search } : {}),
              ...(fromBusinessDate ? { fromBusinessDate } : {}),
              ...(toBusinessDate ? { toBusinessDate } : {}),
              ...(cursor ? { cursor } : {}),
              limit: 30,
            },
          },
        }),
      ),
  });
  if (query.isPending) return <LoadingState label="Đang tải hóa đơn…" />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  return (
    <>
      <PageHeader
        eyebrow={owner ? 'Kiểm tra doanh thu' : 'Lịch sử thanh toán'}
        title="Hóa đơn PAID"
        description="Hóa đơn và các dòng snapshot không thể sửa hoặc xóa."
      />
      <div className="filter-tabs compact">
        {(['ALL', 'CASH', 'BANK_TRANSFER'] as const).map((value) => (
          <button
            key={value}
            className={method === value ? 'active' : ''}
            onClick={() => {
              setMethod(value);
              setCursors([undefined]);
            }}
          >
            {value === 'ALL' ? 'Tất cả' : value === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}
          </button>
        ))}
      </div>
      <div className="toolbar-row">
        <input
          className="input search-input"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Tìm mã hoặc số hóa đơn…"
          aria-label="Tìm mã hoặc số hóa đơn"
        />
        <input
          className="input"
          type="date"
          value={fromBusinessDate}
          onChange={(event) => {
            setFromBusinessDate(event.target.value);
            setCursors([undefined]);
          }}
          aria-label="Từ ngày kinh doanh"
        />
        <input
          className="input"
          type="date"
          min={fromBusinessDate || undefined}
          value={toBusinessDate}
          onChange={(event) => {
            setToBusinessDate(event.target.value);
            setCursors([undefined]);
          }}
          aria-label="Đến ngày kinh doanh"
        />
      </div>
      <Card className="table-card">
        {(query.data.data ?? []).length ? (
          <TableScroll label="Danh sách hóa đơn">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã hóa đơn</th>
                  <th>Ngày kinh doanh</th>
                  <th>Thanh toán</th>
                  <th>Thời gian</th>
                  <th>Tổng</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(query.data.data ?? []).map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <strong>{invoice.invoiceCode}</strong>
                      <small>#{invoice.invoiceNo}</small>
                    </td>
                    <td>{formatBusinessDate(invoice.businessDate)}</td>
                    <td>
                      <StatusChip state={invoice.paymentMethod}>{invoice.paymentMethod}</StatusChip>
                    </td>
                    <td>{formatDateTime(invoice.paidAt)}</td>
                    <td>
                      <Money value={invoice.totalVnd} />
                    </td>
                    <td>
                      <Button
                        className="button-ghost button-small"
                        onClick={() =>
                          navigate(`${owner ? '/owner/invoices' : '/invoices'}/${invoice.id}`)
                        }
                      >
                        Chi tiết
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        ) : (
          <EmptyState title="Chưa có hóa đơn" />
        )}
      </Card>
      <div className="page-actions">
        <Button
          className="button-secondary"
          disabled={cursors.length === 1 || query.isFetching}
          onClick={() => setCursors((current) => current.slice(0, -1))}
        >
          Trang trước
        </Button>
        <Button
          className="button-secondary"
          disabled={!query.data.page.nextCursor || query.isFetching}
          onClick={() =>
            setCursors((current) => [...current, query.data.page.nextCursor ?? undefined])
          }
        >
          Trang sau
        </Button>
      </div>
    </>
  );
}

export function InvoiceDetailPage({ owner = false }: { owner?: boolean }) {
  const { invoiceId = '' } = useParams();
  return <InvoiceReceipt key={invoiceId} invoiceId={invoiceId} owner={owner} />;
}

function InvoiceReceipt({ invoiceId, owner }: { invoiceId: string; owner: boolean }) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState('');
  const [printJob, setPrintJob] = useState<{
    invoiceId: string;
    printNumber: number;
    isCopy: boolean;
  } | null>(null);
  const commands = useCommandIntent();
  const query = useQuery({
    queryKey: ['invoice', invoiceId],
    queryFn: async () =>
      requireData(await api.GET('/invoices/{invoiceId}', { params: { path: { invoiceId } } })),
  });
  const print = async () => {
    const receipt = receiptRef.current;
    if (owner || !receipt) return;
    setNotice('');
    setPrintJob(null);
    try {
      const job = await commands.execute(`print:${invoiceId}`, async (idempotencyKey) =>
        requireData(
          await api.POST('/invoices/{invoiceId}/print', {
            params: {
              path: { invoiceId },
              header: commandHeaders({ idempotent: true, idempotencyKey }),
            },
          }),
        ),
      );
      if (receiptRef.current !== receipt) return;
      // Print only after this receipt contains the server's accepted copy number.
      flushSync(() => {
        setPrintJob({ invoiceId, ...job });
        setNotice(
          `Đã ghi nhận lượt in #${job.printNumber} (${job.isCopy ? 'bản sao' : 'lần đầu'}). Hãy xác nhận trong hộp thoại in.`,
        );
      });
      window.print();
    } catch (error) {
      if (receiptRef.current === receipt) setNotice(problemMessage(error));
    }
  };
  if (query.isPending) return <LoadingState />;
  if (query.error)
    return <ErrorState message={problemMessage(query.error)} retry={() => void query.refetch()} />;
  const invoice = query.data;
  return (
    <>
      <PageHeader
        eyebrow="Hóa đơn bất biến"
        title={invoice.invoiceCode}
        description={`Thanh toán ${formatDateTime(invoice.paidAt)}`}
        actions={
          !owner ? (
            <Button
              className="button-primary"
              onClick={() => void print()}
              disabled={commands.isPending}
            >
              {commands.isPending ? 'Đang ghi nhận bản in…' : 'In / in lại'}
            </Button>
          ) : undefined
        }
      />
      {notice ? (
        <div className="info-banner print:hidden" role="status">
          {notice}
        </div>
      ) : null}
      <div ref={receiptRef} className="invoice-layout">
        <Card className="invoice-paper">
          <div className="invoice-title flex-wrap gap-2">
            <span>KARAOKE NAM PHONG</span>
            <StatusChip state="paid">Đã thanh toán</StatusChip>
          </div>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <strong>{invoice.invoiceCode}</strong>
            {!owner && printJob?.invoiceId === invoiceId ? (
              <p className="invoice-print-mark font-semibold">
                {printJob.isCopy ? 'BẢN SAO · ' : ''}Lượt in #{printJob.printNumber}
              </p>
            ) : null}
          </div>
          <dl>
            <div>
              <dt>Ngày kinh doanh</dt>
              <dd>{formatBusinessDate(invoice.businessDate)}</dd>
            </div>
            <div>
              <dt>Thu ngân</dt>
              <dd>{invoice.paidBy.displayName}</dd>
            </div>
            <div>
              <dt>Phương thức</dt>
              <dd>{invoice.paymentMethod === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</dd>
            </div>
          </dl>
          <h3>Tiền phòng</h3>
          {invoice.roomLines.map((line, index) => (
            <div className="invoice-line" key={index}>
              <span>
                <strong>
                  {line.roomName} · {line.roomType}
                </strong>
                <small>
                  {formatDateTime(line.startedAt)} → {formatDateTime(line.endedAt)} ·{' '}
                  {line.billedMinutes} phút · {formatMoney(line.hourlyRateVnd)}/giờ
                </small>
              </span>
              <strong>{formatMoney(line.amountRawVnd)}</strong>
            </div>
          ))}
          <h3>Hàng hóa</h3>
          {invoice.itemLines.map((line, index) => (
            <div className="invoice-line" key={index}>
              <span>
                {line.productName} × {line.quantityBaseUnits} {line.baseUnitName} ·{' '}
                {formatMoney(line.unitPriceVnd)}/đơn vị
              </span>
              <strong>{formatMoney(line.amountRawVnd)}</strong>
            </div>
          ))}
          <div className="billing-summary">
            <div>
              <span>Tổng tiền phòng</span>
              <strong>{formatMoney(invoice.roomSubtotalRawVnd)}</strong>
            </div>
            <div>
              <span>Tổng tiền hàng</span>
              <strong>{formatMoney(invoice.itemSubtotalRawVnd)}</strong>
            </div>
            <div>
              <span>Phụ thu ({invoice.surchargeRateBps} bps)</span>
              <strong>{formatMoney(invoice.surchargeRawVnd)}</strong>
            </div>
            <div>
              <span>Tổng trước làm tròn</span>
              <strong>{formatMoney(invoice.preRoundTotalRawVnd)}</strong>
            </div>
            <div>
              <span>Điều chỉnh làm tròn</span>
              <strong>{formatMoney(invoice.roundingAdjustmentRawVnd)}</strong>
            </div>
          </div>
          <div className="invoice-total">
            <span>Tổng thanh toán</span>
            <Money value={invoice.totalVnd} />
          </div>
        </Card>
      </div>
    </>
  );
}

export function InventoryPage() {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('ALL');
  const query = useQuery({
    queryKey: ['inventory', 'balances'],
    queryFn: async () => requireData(await api.GET('/inventory/balances')),
  });
  const products = useQuery({
    queryKey: ['products', 'inventory-read'],
    queryFn: ({ signal }) => listAllProducts({ active: true }, signal),
  });
  const categories = useQuery({
    queryKey: ['categories', 'inventory-read'],
    queryFn: async () => requireData(await api.GET('/categories')),
  });
  if (query.isPending) return <LoadingState label="Đang đồng bộ tồn kho…" />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  if (products.error || categories.error)
    return <ErrorState message={problemMessage(products.error || categories.error)} />;
  const productById = new Map((products.data?.data ?? []).map((product) => [product.id, product]));
  const categoryById = new Map(
    (categories.data?.data ?? []).map((category) => [category.id, category.name]),
  );
  const rows = (query.data.data ?? []).filter((row) => {
    const product = productById.get(row.productId);
    const matchesSearch = `${row.productName} ${product?.sku ?? ''}`
      .toLocaleLowerCase('vi')
      .includes(search.toLocaleLowerCase('vi').trim());
    return matchesSearch && (categoryId === 'ALL' || product?.categoryId === categoryId);
  });
  return (
    <>
      <PageHeader
        eyebrow="Tồn kho trực tiếp"
        title="Số dư hàng hóa"
        description="MAIN/LOOSE là tồn toàn cục; ROOM_ALLOCATED được tổng hợp từ phiên phòng."
      />
      <div className="toolbar-row">
        <input
          className="input search-input"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm sản phẩm hoặc SKU…"
          aria-label="Tìm sản phẩm hoặc SKU"
        />
        <select
          className="input compact-select"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="ALL">Tất cả danh mục</option>
          {(categories.data?.data ?? []).map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </div>
      <Card className="table-card">
        <TableScroll label="Tồn kho theo sản phẩm">
          <table className="data-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>SKU / danh mục</th>
                <th>Kho chính</th>
                <th>Có thể dùng</th>
                <th>Đang ở phòng</th>
                <th>Kho lẻ</th>
                <th>Trạng thái</th>
                <th>Quy cách</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const product = productById.get(row.productId);
                const totalAvailable =
                  BigInt(row.mainStockBaseUnits) + BigInt(row.looseStockBaseUnits);
                const tracked = product?.stockPolicy !== 'NOT_TRACKED';
                return (
                  <tr key={row.productId}>
                    <td>
                      <strong>{row.productName}</strong>
                      <small>{row.baseUnitName}</small>
                    </td>
                    <td>
                      <strong>{product?.sku || '—'}</strong>
                      <small>{product ? categoryById.get(product.categoryId) || '—' : '—'}</small>
                    </td>
                    <td>{row.mainStockBaseUnits}</td>
                    <td>{tracked ? totalAvailable.toString() : '—'}</td>
                    <td>{row.roomAllocatedBaseUnits}</td>
                    <td>{row.looseStockBaseUnits}</td>
                    <td>
                      <StatusChip
                        state={
                          tracked && totalAvailable === 0n
                            ? 'danger'
                            : tracked
                              ? 'success'
                              : 'neutral'
                        }
                      >
                        {!tracked
                          ? 'Không theo dõi'
                          : totalAvailable === 0n
                            ? 'Hết hàng'
                            : 'Có hàng'}
                      </StatusChip>
                    </td>
                    <td>
                      {row.sealedPackageSize
                        ? `${row.sealedPackagesAvailable} × ${row.sealedPackageSize}`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    </>
  );
}

export function AccountPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const commands = useCommandIntent();
  const [tab, setTab] = useState<'account' | 'password'>('account');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState('');
  const change = async () => {
    setNotice('');
    try {
      await commands.execute('change-password', async (idempotencyKey) =>
        requireOk(
          await api.POST('/auth/change-password', {
            params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
            body: { currentPassword, newPassword },
          }),
        ),
      );
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Mật khẩu đã được cập nhật.');
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const logout = async () => {
    try {
      await auth.logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  return (
    <>
      <PageHeader
        eyebrow="Bảo mật tài khoản"
        title={auth.session?.user.displayName || 'Tài khoản'}
        description={`@${auth.session?.user.username}`}
      />
      <div className="filter-tabs compact" role="tablist" aria-label="Tài khoản">
        <button className={tab === 'account' ? 'active' : ''} onClick={() => setTab('account')}>
          Tài khoản
        </button>
        <button className={tab === 'password' ? 'active' : ''} onClick={() => setTab('password')}>
          Đổi mật khẩu
        </button>
      </div>
      <div className="account-layout">
        {tab === 'account' ? (
          <Card className="profile-card">
            <span className="profile-avatar">{auth.session?.user.displayName.slice(0, 1)}</span>
            <h2>{auth.session?.user.displayName}</h2>
            <StatusChip state={auth.session?.user.role || ''}>{auth.session?.user.role}</StatusChip>
            <p>Quyền truy cập được máy chủ xác định. Không có role selector phía client.</p>
            <dl className="account-facts">
              <div>
                <dt>Ca hiện tại</dt>
                <dd>
                  {auth.session?.currentShift
                    ? `#${auth.session.currentShift.shiftNo}`
                    : 'Chưa mở ca'}
                </dd>
              </div>
              <div>
                <dt>Ngày kinh doanh</dt>
                <dd>
                  {auth.session?.currentShift
                    ? formatBusinessDate(auth.session.currentShift.businessDate)
                    : 'Xác lập khi mở ca'}
                </dd>
              </div>
            </dl>
            {auth.session?.user.role === 'CASHIER' && auth.session.currentShift ? (
              <div className="info-banner">
                Thu ngân phải xử lý blocker và đóng ca trước khi đăng xuất; máy chủ sẽ từ chối nếu
                ca vẫn OPEN.
              </div>
            ) : null}
            <Button
              className="button-danger"
              onClick={() => void logout()}
              disabled={commands.isPending}
            >
              Đăng xuất
            </Button>
          </Card>
        ) : null}
        {tab === 'password' ? (
          <Card className="detail-card">
            <p className="eyebrow">Đổi mật khẩu</p>
            <h2>Cập nhật thông tin đăng nhập</h2>
            <Field label="Mật khẩu hiện tại">
              <input
                className="input"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </Field>
            <Field label="Mật khẩu mới" hint="Tối thiểu 12 ký tự">
              <input
                className="input"
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </Field>
            {notice ? <div className="info-banner">{notice}</div> : null}
            <Button
              className="button-primary"
              onClick={() => void change()}
              disabled={!currentPassword || newPassword.length < 12 || commands.isPending}
            >
              {commands.isPending ? 'Đang cập nhật…' : 'Đổi mật khẩu'}
            </Button>
          </Card>
        ) : null}
      </div>
    </>
  );
}
