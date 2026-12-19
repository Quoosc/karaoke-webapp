import type { components } from '@karaoke/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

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
  SuccessNotice,
} from '../components/ui';
import { CounterIcon, type CounterIconName } from '../components/counter-icon';
import { useAuth } from '../auth/use-auth';
import { useCommandIntent } from '../hooks/use-command-intent';
import { listAllProducts } from '../lib/products';
import { findPaidInvoice } from '../lib/invoice-pages';
import {
  api,
  commandHeaders,
  isAmbiguousNetworkError,
  problemCode,
  problemMessage,
  requireData,
} from '../lib/api';
import {
  formatDateTime,
  formatMoney,
  fromCounterDateTimeInput,
  roomStateLabel,
  toCounterDateTimeInput,
} from '../lib/format';

type RoomCard = components['schemas']['RoomCard'];
type Product = components['schemas']['Product'];
type SessionDetail = components['schemas']['SessionDetail'];
type Checkout = components['schemas']['Checkout'];
type PaymentMethod = components['schemas']['PaymentMethod'];
type BillQuote = components['schemas']['BillQuote'];

const roomIcons: Record<RoomCard['room']['state'], CounterIconName> = {
  AVAILABLE: 'rooms',
  IN_USE: 'mic',
  CLEANING: 'sparkle',
  MAINTENANCE: 'tool',
};

export function RoomMapPage({ readOnly = false }: { readOnly?: boolean }) {
  const [params, setParams] = useSearchParams();
  const focusedRoom = params.get('roomId');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('ALL');
  const [roomType, setRoomType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [opening, setOpening] = useState<RoomCard | null>(null);
  const [cleaning, setCleaning] = useState<RoomCard | null>(null);
  const [checkInAt, setCheckInAt] = useState('');
  const [expectedEndAt, setExpectedEndAt] = useState('');
  const [error, setError] = useState('');
  const commands = useCommandIntent();

  const roomsQuery = useQuery({
    queryKey: ['rooms', 'map', readOnly || Boolean(focusedRoom)],
    queryFn: async () =>
      requireData(
        await api.GET('/rooms/map', {
          params: { query: { includeInactive: readOnly || Boolean(focusedRoom) } },
        }),
      ),
    refetchInterval: 30_000,
  });
  const productsQuery = useQuery({
    queryKey: ['products', 'room-map-defaults'],
    queryFn: ({ signal }) => listAllProducts({ active: true }, signal),
  });

  const openMutation = useMutation({
    mutationFn: async () => {
      if (!opening) throw new Error('Chưa chọn phòng');
      return commands.execute(`open-room:${opening.room.id}`, async (idempotencyKey) =>
        requireData(
          await api.POST('/sessions/open', {
            params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
            body: {
              roomId: opening.room.id,
              ...(checkInAt ? { checkInAt: fromCounterDateTimeInput(checkInAt) } : {}),
              ...(expectedEndAt ? { expectedEndAt: fromCounterDateTimeInput(expectedEndAt) } : {}),
            },
          }),
        ),
      );
    },
    onSuccess: (session) => {
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      navigate(`/sessions/${session.root.id}`);
    },
    onError: (reason) => setError(problemMessage(reason)),
  });

  const cleanMutation = useMutation({
    mutationFn: async (card: RoomCard) =>
      commands.execute(`complete-cleaning:${card.room.id}`, async (idempotencyKey) =>
        requireData(
          await api.POST('/rooms/{roomId}/cleaning/complete', {
            params: {
              path: { roomId: card.room.id },
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: card.room.version,
              }),
            },
          }),
        ),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['rooms'] }),
    onError: (reason) => setError(problemMessage(reason)),
  });

  if (roomsQuery.isPending) return <LoadingState label="Đang đồng bộ sơ đồ phòng…" />;
  if (roomsQuery.error)
    return (
      <ErrorState
        message={problemMessage(roomsQuery.error)}
        retry={() => void roomsQuery.refetch()}
      />
    );

  const rooms = roomsQuery.data.rooms.filter((card) => {
    const matchesState = matchesRoomFilter(card, filter);
    const matchesType = roomType === 'ALL' || card.room.roomType === roomType;
    const matchesSearch = card.room.name
      .toLocaleLowerCase('vi')
      .includes(search.toLocaleLowerCase('vi'));
    return (
      (!focusedRoom || card.room.id === focusedRoom) && matchesState && matchesType && matchesSearch
    );
  });

  return (
    <>
      <h1 className="sr-only">Sơ đồ phòng hát</h1>
      {focusedRoom && (
        <Button className="button-secondary" onClick={() => setParams({})}>
          Xem tất cả phòng
        </Button>
      )}
      {readOnly ? (
        <div className="info-banner">
          Chế độ giám sát — Chỉ Thu ngân đang vận hành ca mới có thể thay đổi phiên.
        </div>
      ) : null}
      {error && !opening && !cleaning ? (
        <div className="form-alert page-alert" role="alert">
          {error}
        </div>
      ) : null}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="filter-tabs mb-0! grow" role="group" aria-label="Lọc trạng thái phòng">
          {['ALL', 'AVAILABLE', 'IN_USE', 'AWAITING_PAYMENT', 'CLEANING', 'MAINTENANCE'].map(
            (state) => (
              <button
                key={state}
                className={filter === state ? 'active' : ''}
                aria-pressed={filter === state}
                onClick={() => setFilter(state)}
              >
                {state === 'ALL'
                  ? 'Tất cả'
                  : state === 'AWAITING_PAYMENT'
                    ? 'Chờ thanh toán'
                    : roomStateLabel(state)}
                <span>
                  {roomsQuery.data.rooms.filter((card) => matchesRoomFilter(card, state)).length}
                </span>
              </button>
            ),
          )}
        </div>
        <input
          className="input search-input min-h-9!"
          type="search"
          aria-label="Tìm phòng"
          placeholder="Tìm phòng…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="room-type-toolbar">
        <div className="filter-tabs compact" role="group" aria-label="Lọc loại phòng">
          {['ALL', 'STANDARD', 'VIP'].map((value) => (
            <button
              key={value}
              className={roomType === value ? 'active' : ''}
              aria-pressed={roomType === value}
              onClick={() => setRoomType(value)}
            >
              {value === 'ALL' ? 'Mọi loại phòng' : value === 'VIP' ? 'VIP' : 'Tiêu chuẩn'}
            </button>
          ))}
        </div>
        <p className="room-filter-count" role="status">
          {rooms.length} phòng
        </p>
      </div>
      {rooms.length ? (
        <div className="room-map-grid">
          {rooms.map((card) => (
            <Card
              key={card.room.id}
              className="room-card"
              data-room-state={
                card.activeSession?.checkoutTimeOriginal ? 'AWAITING_PAYMENT' : card.room.state
              }
            >
              <div className="room-card-heading">
                <div className="min-w-0">
                  <h2 className="wrap-anywhere">{card.room.name}</h2>
                  <small>{card.room.roomType === 'VIP' ? 'VIP' : 'Tiêu chuẩn'}</small>
                </div>
                <div className="room-status">
                  <span className="room-status-icon">
                    <CounterIcon
                      name={
                        card.activeSession?.checkoutTimeOriginal
                          ? 'receipt'
                          : roomIcons[card.room.state]
                      }
                    />
                  </span>
                  {card.activeSession?.checkoutTimeOriginal ? (
                    <StatusChip state="warning">Chờ thanh toán</StatusChip>
                  ) : (
                    <StatusChip state={card.room.state}>
                      {roomStateLabel(card.room.state)}
                    </StatusChip>
                  )}
                </div>
              </div>
              <div className="room-card-body">
                {card.room.state === 'AVAILABLE' ? (
                  <>
                    <span>Sẵn sàng phục vụ</span>
                    <span className="room-rate">
                      <Money value={card.room.hourlyRateVnd} /> / giờ
                    </span>
                  </>
                ) : card.activeSession ? (
                  <>
                    <div className="flex w-full flex-wrap items-baseline justify-between gap-x-2">
                      <span>Bắt đầu · #{card.activeSession.sessionNo}</span>
                      <strong>{formatDateTime(card.activeSession.checkInAt)}</strong>
                    </div>
                    {card.currentEstimate ? (
                      <>
                        <div className="flex w-full flex-wrap items-baseline justify-between gap-x-2">
                          <span>Tạm tính</span>
                          <Money value={card.currentEstimate.finalTotalVnd} />
                        </div>
                        <small>
                          Tạm tính lúc {formatDateTime(card.currentEstimate.calculatedAt)}
                        </small>
                      </>
                    ) : (
                      <small>Chưa có tạm tính</small>
                    )}
                  </>
                ) : card.room.state === 'CLEANING' ? (
                  <>
                    <span>Bắt đầu dọn</span>
                    <strong>{formatDateTime(card.room.cleaningStartedAt)}</strong>
                    <small>Hạn: {formatDateTime(card.room.cleaningDueAt)}</small>
                  </>
                ) : (
                  <>
                    <span>Không khả dụng</span>
                    <strong>{card.room.note || 'Đang bảo trì'}</strong>
                  </>
                )}
              </div>
              <div className="room-card-actions">
                {card.room.state === 'AVAILABLE' && !readOnly ? (
                  <Button
                    className="button-primary"
                    onClick={() => {
                      setError('');
                      setCheckInAt('');
                      setExpectedEndAt('');
                      setOpening(card);
                    }}
                  >
                    Mở phòng
                  </Button>
                ) : card.room.state === 'IN_USE' && card.activeSession ? (
                  <Button
                    className={
                      readOnly || card.activeSession.checkoutTimeOriginal
                        ? 'button-secondary'
                        : 'button-primary button-confirm'
                    }
                    onClick={() =>
                      navigate(`${readOnly ? '/owner' : ''}/sessions/${card.activeSession?.id}`)
                    }
                  >
                    {readOnly ? 'Xem chi tiết' : 'Vào phiên'}
                  </Button>
                ) : card.room.state === 'CLEANING' && !readOnly ? (
                  <Button
                    className="button-purple"
                    onClick={() => {
                      setError('');
                      setCleaning(card);
                    }}
                    disabled={cleanMutation.isPending}
                  >
                    Dọn xong
                  </Button>
                ) : (
                  <Button className="button-ghost" disabled>
                    {readOnly ? 'Chỉ xem' : 'Không khả dụng'}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          title="Không có phòng phù hợp"
          detail="Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm."
        />
      )}
      <p className="mt-3 text-xs text-(--muted)">
        Dữ liệu máy chủ:{' '}
        <time dateTime={roomsQuery.data.serverTime}>
          {formatDateTime(roomsQuery.data.serverTime)}
        </time>
      </p>
      <Modal
        open={Boolean(opening)}
        title={`Mở phòng — ${opening?.room.name || ''}`}
        description="Giờ vào mặc định là thời gian máy chủ; chỉ nhập khi cần backdate trong giới hạn 30 phút."
        onClose={() => setOpening(null)}
        busy={openMutation.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpening(null)}>
              Hủy
            </Button>
            <Button
              className="button-primary"
              onClick={() => openMutation.mutate()}
              disabled={openMutation.isPending}
            >
              {openMutation.isPending ? 'Đang mở…' : 'Xác nhận mở phòng'}
            </Button>
          </>
        }
      >
        <div className="summary-grid">
          <div>
            <span>Loại phòng</span>
            <strong>{opening?.room.roomType}</strong>
          </div>
          <div>
            <span>Giá cố định</span>
            <strong>{formatMoney(opening?.room.hourlyRateVnd)}</strong>
          </div>
          <div>
            <span>Hàng mặc định</span>
            <strong>{opening?.room.defaults.length || 0} loại</strong>
          </div>
        </div>
        <Field label="Giờ vào tùy chọn">
          <input
            className="input"
            type="datetime-local"
            value={checkInAt}
            onChange={(event) => setCheckInAt(event.target.value)}
          />
        </Field>
        <Field label="Giờ kết thúc dự kiến (tùy chọn)">
          <input
            className="input"
            type="datetime-local"
            value={expectedEndAt}
            onChange={(event) => setExpectedEndAt(event.target.value)}
          />
        </Field>
        {opening?.room.defaults.length ? (
          <div className="default-products">
            {opening.room.defaults.map((item) => (
              <span key={`${item.productId}-${item.productUnitId}`}>
                {item.quantity} ×{' '}
                {productsQuery.data?.data.find((product) => product.id === item.productId)?.name ??
                  'Sản phẩm'}{' '}
                (
                {productsQuery.data?.data
                  .flatMap((product) => product.units)
                  .find((unit) => unit.id === item.productUnitId)?.unitName ?? 'đơn vị'}
                )
              </span>
            ))}
          </div>
        ) : null}
        {error ? <div className="form-alert">{error}</div> : null}
      </Modal>
      <Modal
        open={Boolean(cleaning)}
        title={`Xác nhận dọn xong — ${cleaning?.room.name || ''}`}
        description="Phòng sẽ trở về AVAILABLE và có thể mở phiên mới ngay sau khi máy chủ xác nhận."
        busy={cleanMutation.isPending}
        onClose={() => setCleaning(null)}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setCleaning(null)}>
              Chưa xong
            </Button>
            <Button
              className="button-purple"
              disabled={cleanMutation.isPending}
              onClick={() => {
                if (!cleaning) return;
                cleanMutation.mutate(cleaning, { onSuccess: () => setCleaning(null) });
              }}
            >
              {cleanMutation.isPending ? 'Đang xác nhận…' : 'Xác nhận dọn xong'}
            </Button>
          </>
        }
      >
        <p>Kiểm tra phòng và hàng hóa trước khi chuyển trạng thái.</p>
        {error ? (
          <div className="form-alert mt-3" role="alert">
            {error}
          </div>
        ) : null}
      </Modal>
    </>
  );
}

function matchesRoomFilter(card: RoomCard, filter: string) {
  if (filter === 'ALL') return true;
  const awaitingPayment = Boolean(card.activeSession?.checkoutTimeOriginal);
  if (filter === 'AWAITING_PAYMENT') return awaitingPayment;
  if (filter === 'IN_USE' && awaitingPayment) return false;
  return card.room.state === filter;
}

export function SessionPage({ readOnly = false }: { readOnly?: boolean }) {
  const { sessionId = '' } = useParams();
  return <SessionWorkspace key={sessionId} sessionId={sessionId} readOnly={readOnly} />;
}

function SessionWorkspace({ sessionId, readOnly }: { sessionId: string; readOnly: boolean }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('ALL');
  const [transferOpen, setTransferOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [estimateQuote, setEstimateQuote] = useState<BillQuote | null>(null);
  const estimateButtonRef = useRef<HTMLButtonElement>(null);
  const [returning, setReturning] = useState<{
    item: SessionDetail['items'][number];
    next: bigint;
  } | null>(null);
  const commands = useCommandIntent();

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    const handleCheckoutShortcut = (event: KeyboardEvent) => {
      if (event.key !== 'F9' || event.defaultPrevented || document.querySelector('dialog[open]'))
        return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      )
        return;
      const button = document.querySelector<HTMLButtonElement>('[data-checkout-command]');
      if (button && !button.disabled) {
        event.preventDefault();
        button.click();
      }
    };
    window.addEventListener('keydown', handleCheckoutShortcut);
    return () => window.removeEventListener('keydown', handleCheckoutShortcut);
  }, []);

  const sessionQuery = useQuery({
    queryKey: ['session', sessionId],
    queryFn: async () =>
      requireData(await api.GET('/sessions/{sessionId}', { params: { path: { sessionId } } })),
  });
  const productsQuery = useQuery({
    queryKey: ['products', search, categoryId],
    queryFn: ({ signal }) =>
      listAllProducts(
        {
          active: true,
          ...(search ? { query: search } : {}),
          ...(categoryId !== 'ALL' ? { categoryId } : {}),
        },
        signal,
      ),
    enabled: !readOnly,
  });
  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: async () => requireData(await api.GET('/categories')),
    enabled: !readOnly,
  });
  const inventoryQuery = useQuery({
    queryKey: ['inventory', 'balances'],
    queryFn: async () => requireData(await api.GET('/inventory/balances')),
    enabled: !readOnly,
  });
  const roomsQuery = useQuery({
    queryKey: ['rooms', 'map'],
    queryFn: async () =>
      requireData(await api.GET('/rooms/map', { params: { query: { includeInactive: false } } })),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['session', sessionId] });
    void queryClient.invalidateQueries({ queryKey: ['rooms'] });
  };
  const run = async (
    intent: string,
    operation: (idempotencyKey: string) => Promise<unknown>,
    successText?: string,
  ) => {
    setError('');
    setNotice(null);
    try {
      await commands.execute(intent, operation);
      refresh();
      if (successText) setNotice({ text: successText });
    } catch (reason) {
      setError(problemMessage(reason));
      if (
        ['VERSION_MISMATCH', 'SESSION_NOT_ACTIVE', 'ALREADY_PAID'].includes(
          problemCode(reason) ?? '',
        )
      )
        refresh();
    }
  };

  if (sessionQuery.isPending) return <LoadingState label="Đang tải phiên phòng…" />;
  if (sessionQuery.error)
    return (
      <ErrorState
        message={problemMessage(sessionQuery.error)}
        retry={() => void sessionQuery.refetch()}
      />
    );

  const detail = sessionQuery.data;
  const root = detail.root;
  const currentSegment =
    detail.segments.find((segment) => !segment.endedAt) ?? detail.segments.at(-1);
  const serverReference = root.checkoutTime ?? roomsQuery.data?.serverTime;
  const elapsedMinutes = serverReference
    ? Math.max(
        0,
        Math.floor(
          (new Date(serverReference).getTime() - new Date(root.checkInAt).getTime()) / 60_000,
        ),
      )
    : null;
  const elapsedLabel =
    elapsedMinutes === null
      ? 'Đang đồng bộ'
      : `${Math.floor(elapsedMinutes / 60)} giờ ${String(elapsedMinutes % 60).padStart(2, '0')} phút`;
  const checkoutStarted = Boolean(root.checkoutTimeOriginal);
  const availableRooms =
    roomsQuery.data?.rooms.filter((card) => card.room.state === 'AVAILABLE') || [];
  const mergeCandidates =
    roomsQuery.data?.rooms.filter(
      (card) => card.activeSession && card.activeSession.billingRootSessionId !== root.id,
    ) || [];

  const addProduct = (product: Product, unit: Product['units'][number]) => {
    void run(
      `add-product:${product.id}`,
      async (idempotencyKey) =>
        requireData(
          await api.POST('/sessions/{sessionId}/items', {
            params: {
              path: { sessionId },
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: root.version,
              }),
            },
            body: { productId: product.id, productUnitId: unit.id, quantity: '1' },
          }),
        ),
      `Đã thêm ${product.name}`,
    );
  };

  const applyQuantity = (
    item: SessionDetail['items'][number],
    next: bigint,
    returnDisposition?: 'RETURN_TO_MAIN' | 'RETURN_TO_LOOSE',
  ) => {
    if (next < 0n) return;
    void run(`set-quantity:${item.id}:${next}`, async (idempotencyKey) =>
      requireData(
        await api.PATCH('/sessions/{sessionId}/items/{itemId}', {
          params: {
            path: { sessionId, itemId: item.id },
            header: commandHeaders({
              idempotent: true,
              idempotencyKey,
              version: root.version,
            }),
          },
          body: {
            quantityBaseUnits: next.toString(),
            ...(returnDisposition ? { returnDisposition } : {}),
          },
        }),
      ),
    );
  };

  const requestQuantity = (item: SessionDetail['items'][number], next: bigint) => {
    const current = BigInt(item.quantityBaseUnits);
    if (next < 0n || next === current) return;
    if (next < current && item.stockPolicy !== 'NOT_TRACKED') {
      if (item.stockPolicy === 'NON_RETURNABLE') {
        setError('Mặt hàng này không được phép trả sau khi đã cấp vào phòng.');
        return;
      }
      setReturning({ item, next });
      return;
    }
    applyQuantity(item, next);
  };

  const estimate = () =>
    void run('estimate', async (idempotencyKey) => {
      const quote = requireData(
        await api.POST('/sessions/{sessionId}/estimate', {
          params: {
            path: { sessionId },
            header: commandHeaders({ idempotent: true, idempotencyKey }),
          },
        }),
      );
      setEstimateQuote(quote);
      return quote;
    });
  const checkout = () => navigate(`/sessions/${sessionId}/checkout`);

  return (
    <>
      <PageHeader
        title={currentSegment?.roomName || 'Nhóm thanh toán'}
        description={`Phiên #${root.sessionNo} · ${detail.sessions.length} phiên trong nhóm`}
        actions={<StatusChip state={root.status}>{root.status}</StatusChip>}
      />
      {error && !transferOpen && !mergeOpen ? (
        <div className="form-alert page-alert" role="alert">
          {error}
        </div>
      ) : null}
      {checkoutStarted ? (
        <div className="form-alert page-alert">
          Checkout đã bắt đầu. Thu ngân vẫn được sửa món, hàng trả, phương thức và thời gian trước
          khi tạo hóa đơn PAID; chuyển phòng và gộp phiên đã bị khóa.
        </div>
      ) : null}
      <div className={`pos-layout ${readOnly ? 'pos-read-only' : ''}`}>
        <div className="pos-summary min-w-0">
          <Card className="session-summary-card" aria-label="Thông tin phiên">
            <div>
              <span>Giờ vào</span>
              <strong>{formatDateTime(root.checkInAt)}</strong>
            </div>
            <div>
              <span>Loại phòng</span>
              <strong>{currentSegment?.roomType ?? '—'}</strong>
            </div>
            <div>
              <span>Đã sử dụng</span>
              <strong>{elapsedLabel}</strong>
            </div>
          </Card>
        </div>
        {!readOnly ? (
          <section className="pos-products min-w-0" aria-label="Danh mục bán hàng">
            <div className="section-heading">
              <h2 className="sr-only">Thêm món</h2>
              <input
                className="input"
                type="search"
                aria-label="Tìm sản phẩm"
                placeholder="Tìm sản phẩm…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="filter-tabs" role="group" aria-label="Lọc danh mục sản phẩm">
              <button
                className={categoryId === 'ALL' ? 'active' : ''}
                aria-pressed={categoryId === 'ALL'}
                onClick={() => setCategoryId('ALL')}
              >
                Tất cả
              </button>
              {categoriesQuery.data?.data
                ?.filter((category) => category.active)
                .map((category) => (
                  <button
                    key={category.id}
                    className={categoryId === category.id ? 'active' : ''}
                    aria-pressed={categoryId === category.id}
                    onClick={() => setCategoryId(category.id)}
                  >
                    {category.name}
                  </button>
                ))}
            </div>
            <SuccessNotice>
              {notice ? (
                <>
                  <CounterIcon name="check" /> {notice.text}
                </>
              ) : null}
            </SuccessNotice>
            {productsQuery.isPending ? (
              <LoadingState />
            ) : productsQuery.error ? (
              <ErrorState
                message={problemMessage(productsQuery.error)}
                retry={() => void productsQuery.refetch()}
              />
            ) : !productsQuery.data?.data.length ? (
              <EmptyState
                title="Không tìm thấy mặt hàng"
                detail="Thử thay đổi từ khóa hoặc danh mục."
              />
            ) : (
              <div className="product-grid">
                {productsQuery.data?.data.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    available={inventoryQuery.data?.data?.find(
                      (balance) => balance.productId === product.id,
                    )}
                    disabled={commands.isPending}
                    onAdd={(unit) => addProduct(product, unit)}
                  />
                ))}
              </div>
            )}
          </section>
        ) : null}
        <Card className="order-panel pos-order relative min-w-0">
          <div className="order-panel-header">
            <div>
              <h2>Đơn hàng hiện tại</h2>
            </div>
            {checkoutStarted ? <StatusChip state="warning">Đang thanh toán</StatusChip> : null}
          </div>
          <div
            className="order-lines"
            tabIndex={detail.items.length ? 0 : undefined}
            role="region"
            aria-label="Các món trong đơn"
          >
            {detail.items.length ? (
              detail.items.map((item) => (
                <div className="order-line" key={item.id}>
                  <div>
                    <strong>{item.productName}</strong>
                    <small>
                      {item.default ? 'Hàng mặc định' : 'Đã thêm'} · {item.baseUnitName}
                    </small>
                  </div>
                  {!readOnly ? (
                    <QuantityControl
                      key={`${item.id}:${item.quantityBaseUnits}`}
                      value={item.quantityBaseUnits}
                      disabled={commands.isPending}
                      decreaseDisabled={item.stockPolicy === 'NON_RETURNABLE'}
                      increaseStep={
                        item.stockPolicy === 'BEER_SEALED_CASE'
                          ? inventoryQuery.data?.data?.find(
                              (row) => row.productId === item.productId,
                            )?.sealedPackageSize
                          : '1'
                      }
                      onSet={(next) => requestQuantity(item, next)}
                    />
                  ) : (
                    <span>{item.quantityBaseUnits}</span>
                  )}
                  <span className="text-right">
                    <Money value={item.unitPriceVnd} />
                    <small className="block">/ {item.baseUnitName}</small>
                  </span>
                </div>
              ))
            ) : (
              <EmptyState title="Chưa có mặt hàng" />
            )}
          </div>
          <div className="billing-summary">
            <div>
              <span>Tiền phòng</span>
              <strong>{formatMoney(detail.quote?.roomSubtotalRawVnd)}</strong>
            </div>
            <div>
              <span>Tiền hàng</span>
              <strong>{formatMoney(detail.quote?.itemSubtotalRawVnd)}</strong>
            </div>
            <div>
              <span>Phụ thu</span>
              <strong>{formatMoney(detail.quote?.surchargeRawVnd)}</strong>
            </div>
            <div className="billing-total">
              <span>Tổng máy chủ</span>
              {detail.quote ? (
                <Money value={detail.quote.finalTotalVnd} />
              ) : (
                <strong>Chưa có tạm tính</strong>
              )}
            </div>
            {detail.quote ? (
              <details className="in-flow-details">
                <summary>Chi tiết báo giá · {formatDateTime(detail.quote.calculatedAt)}</summary>
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-xs">
                  <dt>Trước làm tròn</dt>
                  <dd>{formatMoney(detail.quote.preRoundTotalRawVnd)}</dd>
                  <dt>Điều chỉnh làm tròn</dt>
                  <dd>{formatMoney(detail.quote.roundingAdjustmentRawVnd)}</dd>
                </dl>
              </details>
            ) : null}
          </div>
          {!readOnly ? (
            <div className="grid grid-cols-2 gap-2 px-4 py-4 sm:grid-cols-3">
              <Button
                className="button-secondary"
                onClick={() => {
                  setError('');
                  setTransferOpen(true);
                }}
                disabled={checkoutStarted || commands.isPending}
                title={checkoutStarted ? 'Không thể chuyển phòng sau khi checkout bắt đầu' : ''}
              >
                Chuyển phòng
              </Button>
              <Button
                className="button-secondary"
                onClick={() => {
                  setError('');
                  setMergeOpen(true);
                }}
                disabled={checkoutStarted || commands.isPending}
                title={checkoutStarted ? 'Không thể gộp phiên sau khi checkout bắt đầu' : ''}
              >
                Gộp phiên
              </Button>
              <Button
                className="button-secondary"
                ref={estimateButtonRef}
                onClick={estimate}
                disabled={checkoutStarted || commands.isPending}
                title={checkoutStarted ? 'Checkout replay dùng mốc thời gian đã lưu' : ''}
              >
                Tạm tính
              </Button>
              <Button
                className="button-primary col-span-full"
                onClick={checkout}
                disabled={commands.isPending}
                data-checkout-command
              >
                {checkoutStarted ? 'Tiếp tục thanh toán (F9)' : 'Tính tiền (F9)'}
              </Button>
            </div>
          ) : null}
        </Card>
        <details className="pos-history in-flow-details min-w-0" open={readOnly || undefined}>
          <summary>Chi tiết phiên và lịch sử phòng</summary>
          <Card className="session-summary-card" aria-label="Thông tin bổ sung của phiên">
            <div>
              <span>Giờ checkout gốc</span>
              <strong>{formatDateTime(root.checkoutTimeOriginal)}</strong>
            </div>
            <div>
              <span>Ca / ngày kinh doanh</span>
              <strong>
                {auth.session?.currentShift
                  ? `#${auth.session.currentShift.shiftNo} · ${auth.session.currentShift.businessDate}`
                  : 'Chưa có ca mở'}
              </strong>
            </div>
            <div>
              <span>Thu ngân mở phiên</span>
              <strong>Chưa ghi nhận trong session contract</strong>
            </div>
            <div>
              <span>Giờ kết thúc dự kiến</span>
              <strong>
                {root.expectedEndAt ? formatDateTime(root.expectedEndAt) : 'Không đặt'}
              </strong>
            </div>
            <div>
              <span>Phiên gộp</span>
              <strong>{detail.sessions.length}</strong>
            </div>
            <div>
              <span>Phiên bản</span>
              <strong>{root.version}</strong>
            </div>
          </Card>
          <Card className="session-summary-card" aria-label="Lịch sử sử dụng phòng">
            {detail.segments.map((segment, index) => (
              <div key={segment.id}>
                <span>
                  Chặng {index + 1} · {segment.roomName}
                </span>
                <strong>
                  {formatDateTime(segment.startedAt)} →{' '}
                  {segment.endedAt ? formatDateTime(segment.endedAt) : 'đang sử dụng'}
                </strong>
                <small>{segment.endedAt ? 'Đã kết thúc chặng' : segment.roomType}</small>
              </div>
            ))}
          </Card>
        </details>
      </div>
      {transferOpen ? (
        <SelectionModal
          title="Chuyển phòng"
          error={error}
          items={availableRooms.map((card) => ({
            id: card.room.id,
            label: card.room.name,
            detail: formatMoney(card.room.hourlyRateVnd),
          }))}
          onClose={() => setTransferOpen(false)}
          pending={commands.isPending}
          onSelect={(targetRoomId) =>
            void run(`transfer:${targetRoomId}`, async (idempotencyKey) => {
              requireData(
                await api.POST('/sessions/{sessionId}/transfer', {
                  params: {
                    path: { sessionId },
                    header: commandHeaders({
                      idempotent: true,
                      idempotencyKey,
                      version: root.version,
                    }),
                  },
                  body: { targetRoomId },
                }),
              );
              setTransferOpen(false);
            })
          }
        />
      ) : null}
      {mergeOpen ? (
        <SelectionModal
          title="Gộp nhóm thanh toán"
          error={error}
          items={mergeCandidates.flatMap((card) => {
            const session = card.activeSession;
            return session
              ? [{ id: session.id, label: card.room.name, detail: `Phiên #${session.sessionNo}` }]
              : [];
          })}
          onClose={() => setMergeOpen(false)}
          pending={commands.isPending}
          onSelect={(sourceSessionId) => {
            const source = mergeCandidates.find(
              (card) => card.activeSession?.id === sourceSessionId,
            )?.activeSession;
            if (!source) return;
            void run(`merge:${sourceSessionId}`, async (idempotencyKey) => {
              requireData(
                await api.POST('/sessions/{sessionId}/merge', {
                  params: {
                    path: { sessionId },
                    header: commandHeaders({
                      idempotent: true,
                      idempotencyKey,
                      version: root.version,
                    }),
                  },
                  body: { sourceSessionId, sourceVersion: source.version },
                }),
              );
              setMergeOpen(false);
            });
          }}
        />
      ) : null}
      <Modal
        open={Boolean(estimateQuote)}
        returnFocusRef={estimateButtonRef}
        title="Tạm tính từ máy chủ"
        {...(estimateQuote
          ? { description: `Mốc tính: ${formatDateTime(estimateQuote.cutoffAt)}` }
          : {})}
        onClose={() => setEstimateQuote(null)}
        footer={
          <Button className="button-primary" onClick={() => setEstimateQuote(null)}>
            Đã hiểu
          </Button>
        }
      >
        <div className="irreversible-warning">
          <b>ĐÂY KHÔNG PHẢI HÓA ĐƠN.</b> Số liệu chỉ là snapshot ước tính và không tạo checkout hay
          giao dịch thanh toán.
        </div>
        <QuoteBreakdown quote={estimateQuote} />
      </Modal>
      <Modal
        open={Boolean(returning)}
        title={`Trả hàng — ${returning?.item.productName || ''}`}
        description="Chọn đúng kho nhận. Quyết định này được máy chủ kiểm tra theo chính sách tồn kho."
        busy={commands.isPending}
        onClose={() => setReturning(null)}
      >
        <div className="selection-list">
          {returning?.item.stockPolicy === 'RETURN_UNOPENED_TO_MAIN' ? (
            <button
              onClick={() => {
                applyQuantity(returning.item, returning.next, 'RETURN_TO_MAIN');
                setReturning(null);
              }}
            >
              <strong>Trả kho chính</strong>
              <span>Hàng còn nguyên theo chính sách sản phẩm</span>
            </button>
          ) : (
            <>
              <button
                onClick={() => {
                  if (!returning) return;
                  applyQuantity(returning.item, returning.next, 'RETURN_TO_LOOSE');
                  setReturning(null);
                }}
              >
                <strong>Trả kho lẻ</strong>
                <span>Thùng/gói đã mở hoặc số lượng lẻ</span>
              </button>
              <button
                onClick={() => {
                  if (!returning) return;
                  applyQuantity(returning.item, returning.next, 'RETURN_TO_MAIN');
                  setReturning(null);
                }}
              >
                <strong>Trả kho chính</strong>
                <span>Chỉ hợp lệ khi số lượng tạo thành kiện niêm phong đầy đủ</span>
              </button>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}

function ProductCard({
  product,
  available,
  disabled,
  onAdd,
}: {
  product: Product;
  available: components['schemas']['InventoryBalanceView'] | undefined;
  disabled: boolean;
  onAdd: (unit: Product['units'][number]) => void;
}) {
  const unit = product.units.find(
    (entry) =>
      entry.active &&
      entry.canAllocateToRoom &&
      (product.stockPolicy !== 'BEER_SEALED_CASE' || entry.sealedPackage),
  );
  const baseName = product.units.find((entry) => entry.base)?.unitName ?? 'đơn vị cơ sở';
  const availability =
    product.stockPolicy === 'NOT_TRACKED'
      ? 'Không theo dõi tồn'
      : available?.sealedPackagesAvailable
        ? `${available.sealedPackagesAvailable} kiện kín · ${available.mainStockBaseUnits} ${available.baseUnitName}`
        : `${available?.mainStockBaseUnits ?? '0'} ${available?.baseUnitName ?? 'đơn vị'} ở kho chính`;
  return (
    <button
      type="button"
      className="product-card"
      onClick={() => unit && onAdd(unit)}
      disabled={disabled || !unit}
    >
      <span>{product.sku}</span>
      <strong>{product.name}</strong>
      <span>
        <Money value={product.salePricePerBaseUnitVnd} /> / {baseName}
      </span>
      <small>
        {unit
          ? `Thêm 1 ${unit.unitName}${unit.factorToBase !== '1' ? ` · ${unit.factorToBase} ${baseName}` : ''}`
          : 'Chưa có đơn vị được cấp phòng'}
      </small>
      <small>{availability}</small>
    </button>
  );
}

function QuantityControl({
  value,
  disabled,
  decreaseDisabled,
  increaseStep,
  onSet,
}: {
  value: string;
  disabled: boolean;
  decreaseDisabled: boolean;
  increaseStep: string | null | undefined;
  onSet: (next: bigint) => void;
}) {
  const [draft, setDraft] = useState(value);
  const cancelBlur = useRef(false);

  const commit = () => {
    if (cancelBlur.current) {
      cancelBlur.current = false;
      return;
    }
    if (!/^\d+$/.test(draft)) {
      setDraft(value);
      return;
    }
    onSet(BigInt(draft));
  };

  return (
    <div className="quantity-control">
      <button
        type="button"
        onClick={() => onSet(BigInt(value) - 1n)}
        disabled={disabled || decreaseDisabled || value === '0'}
        aria-label="Giảm số lượng"
      >
        −
      </button>
      <input
        value={draft}
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="Số lượng chính xác"
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            cancelBlur.current = true;
            setDraft(value);
            event.currentTarget.blur();
          }
        }}
      />
      <button
        type="button"
        onClick={() => increaseStep && onSet(BigInt(value) + BigInt(increaseStep))}
        disabled={disabled || !increaseStep}
        aria-label="Tăng số lượng"
      >
        +
      </button>
    </div>
  );
}

function QuoteBreakdown({ quote }: { quote: BillQuote | null }) {
  if (!quote) return null;
  return (
    <div className="billing-summary">
      <div>
        <span>Tiền phòng</span>
        <strong>{formatMoney(quote.roomSubtotalRawVnd)}</strong>
      </div>
      <div>
        <span>Tiền hàng</span>
        <strong>{formatMoney(quote.itemSubtotalRawVnd)}</strong>
      </div>
      <div>
        <span>Phụ thu</span>
        <strong>{formatMoney(quote.surchargeRawVnd)}</strong>
      </div>
      <div>
        <span>Trước làm tròn</span>
        <strong>{formatMoney(quote.preRoundTotalRawVnd)}</strong>
      </div>
      <div>
        <span>Điều chỉnh làm tròn</span>
        <strong>{formatMoney(quote.roundingAdjustmentRawVnd)}</strong>
      </div>
      <div className="billing-total">
        <span>Tổng máy chủ</span>
        <Money value={quote.finalTotalVnd} />
      </div>
      <div>
        <span>Tính lúc</span>
        <strong>{formatDateTime(quote.calculatedAt)}</strong>
      </div>
    </div>
  );
}

function SelectionModal({
  title,
  error,
  items,
  onClose,
  onSelect,
  pending,
}: {
  title: string;
  error: string;
  items: { id: string; label: string; detail: string }[];
  onClose: () => void;
  onSelect: (id: string) => void;
  pending: boolean;
}) {
  const [selectedId, setSelectedId] = useState('');
  const selection = items.find((item) => item.id === selectedId);
  return (
    <Modal
      open
      title={title}
      description="Hệ thống sẽ kiểm tra lại trạng thái và phiên bản sau khi khóa dữ liệu."
      onClose={onClose}
      busy={pending}
      footer={
        <>
          <Button className="button-secondary" onClick={onClose} disabled={pending}>
            Hủy
          </Button>
          <Button
            className="button-primary"
            disabled={!selection || pending}
            onClick={() => selection && onSelect(selection.id)}
          >
            {pending ? 'Đang xác nhận…' : 'Xác nhận thao tác'}
          </Button>
        </>
      }
    >
      <div className="selection-list">
        {items.length ? (
          items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={selectedId === item.id ? 'active' : ''}
              aria-pressed={selectedId === item.id}
              disabled={pending}
              onClick={() => setSelectedId(item.id)}
            >
              <strong>{item.label}</strong>
              <span>{item.detail}</span>
              <b>→</b>
            </button>
          ))
        ) : (
          <EmptyState title="Không có lựa chọn hợp lệ" />
        )}
      </div>
      {error ? (
        <p className="form-alert mt-3" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}

export function CheckoutPage() {
  const { sessionId = '' } = useParams();
  return <SessionCheckout key={sessionId} sessionId={sessionId} />;
}

function SessionCheckout({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [invoice, setInvoice] = useState<components['schemas']['Invoice'] | null>(null);
  const [adjustedCheckInAt, setAdjustedCheckInAt] = useState('');
  const [adjustedCheckoutTime, setAdjustedCheckoutTime] = useState('');
  const [adjustingTime, setAdjustingTime] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const commands = useCommandIntent();
  const checkoutAttempt = useRef<{ key: string; version: number } | null>(null);

  const startMutation = useMutation({
    mutationFn: () =>
      commands.execute('start-checkout', async (idempotencyKey) => {
        if (checkoutAttempt.current?.key !== idempotencyKey) {
          const current = requireData(
            await api.GET('/sessions/{sessionId}', { params: { path: { sessionId } } }),
          );
          if (current.root.status === 'COMPLETED') {
            const receipt = await findPaidInvoice(current.root.id);
            if (!receipt) throw new Error('Không tìm thấy hóa đơn của phiên đã kết thúc.');
            return { receipt };
          }
          checkoutAttempt.current = { key: idempotencyKey, version: current.root.version };
        }
        const next = requireData(
          await api.POST('/sessions/{sessionId}/checkout', {
            params: {
              path: { sessionId },
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: checkoutAttempt.current.version,
              }),
            },
          }),
        );
        return { next };
      }),
    onSuccess: (result) => {
      if (result.receipt) setInvoice(result.receipt);
      else loadCheckout(result.next);
    },
    onError: (reason) => setError(problemMessage(reason)),
  });

  const currentCheckout = checkout;

  function loadCheckout(next: Checkout) {
    queryClient.setQueryData<SessionDetail>(['session', sessionId], (previous) =>
      previous && previous.root.version <= next.session.version
        ? { ...previous, root: next.session, quote: next.quote }
        : previous,
    );
    setCheckout(next);
    setMethod(next.paymentMethod);
    setAdjustedCheckInAt(toCounterDateTimeInput(next.session.checkInAt));
    setAdjustedCheckoutTime(
      next.session.checkoutTime ? toCounterDateTimeInput(next.session.checkoutTime) : '',
    );
  }

  useEffect(() => {
    if (startMutation.isIdle) startMutation.mutate();
  }, [startMutation]);
  const selectMethod = async (paymentMethod: PaymentMethod) => {
    if (!currentCheckout) return;
    setError('');
    try {
      const next = await commands.execute(
        `payment-method:${paymentMethod}`,
        async (idempotencyKey) =>
          requireData(
            await api.PUT('/sessions/{sessionId}/payment-method', {
              params: {
                path: { sessionId },
                header: commandHeaders({
                  idempotent: true,
                  idempotencyKey,
                  version: currentCheckout.session.version,
                }),
              },
              body: { paymentMethod },
            }),
          ),
      );
      loadCheckout(next);
    } catch (reason) {
      setError(problemMessage(reason));
    }
  };

  const adjustTime = async () => {
    if (!currentCheckout || !adjustedCheckInAt || !adjustedCheckoutTime) return;
    const checkInAt = fromCounterDateTimeInput(adjustedCheckInAt);
    const checkoutTime = fromCounterDateTimeInput(adjustedCheckoutTime);
    const body = {
      ...(checkInAt !== currentCheckout.session.checkInAt ? { checkInAt } : {}),
      ...(checkoutTime !== currentCheckout.session.checkoutTime ? { checkoutTime } : {}),
    };
    if (!Object.keys(body).length) return;
    setError('');
    setAdjustingTime(true);
    try {
      const next = await commands.execute(
        `time-adjustment:${adjustedCheckInAt}:${adjustedCheckoutTime}`,
        async (idempotencyKey) =>
          requireData(
            await api.POST('/sessions/{sessionId}/time-adjustment', {
              params: {
                path: { sessionId },
                header: commandHeaders({
                  idempotent: true,
                  idempotencyKey,
                  version: currentCheckout.session.version,
                }),
              },
              body,
            }),
          ),
      );
      loadCheckout(next);
    } catch (reason) {
      setError(problemMessage(reason));
    } finally {
      setAdjustingTime(false);
    }
  };

  const confirm = async () => {
    if (!currentCheckout || !method) return;
    setError('');
    try {
      const intent = `confirm-payment:${currentCheckout.session.version}:${method}:${currentCheckout.quote.finalTotalVnd}`;
      const paid = await commands.execute(intent, async (idempotencyKey) =>
        requireData(
          await api.POST('/sessions/{sessionId}/payment', {
            params: {
              path: { sessionId },
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: currentCheckout.session.version,
              }),
            },
            body: {
              paymentMethod: method,
              expectedTotalVnd: currentCheckout.quote.finalTotalVnd,
              confirmation: 'RECEIVED_IN_FULL',
            },
          }),
        ),
      );
      setInvoice(paid);
      setConfirmOpen(false);
      void queryClient.invalidateQueries();
    } catch (reason) {
      setConfirmOpen(false);
      if (isAmbiguousNetworkError(reason) || problemCode(reason) === 'ALREADY_PAID') {
        try {
          const latest = requireData(
            await api.GET('/sessions/{sessionId}', { params: { path: { sessionId } } }),
          );
          if (latest.root.status === 'COMPLETED') {
            const receipt = await findPaidInvoice(latest.root.id);
            if (receipt) {
              setInvoice(receipt);
              void queryClient.invalidateQueries();
              return;
            }
          }
        } catch {
          // Keep the original command available for a deliberate retry after reconnect.
        }
      }
      if (['TOTAL_CHANGED', 'VERSION_MISMATCH'].includes(problemCode(reason) ?? '')) {
        try {
          const latest = requireData(
            await api.GET('/sessions/{sessionId}', { params: { path: { sessionId } } }),
          );
          const refreshed = await commands.execute('refresh-checkout', async (idempotencyKey) =>
            requireData(
              await api.POST('/sessions/{sessionId}/checkout', {
                params: {
                  path: { sessionId },
                  header: commandHeaders({
                    idempotent: true,
                    idempotencyKey,
                    version: latest.root.version,
                  }),
                },
              }),
            ),
          );
          loadCheckout(refreshed);
          setError(
            'Tổng tiền đã thay đổi. Dữ liệu mới đã được tải; vui lòng kiểm tra và xác nhận lại.',
          );
          return;
        } catch (refreshError) {
          setError(problemMessage(refreshError));
          return;
        }
      }
      setError(problemMessage(reason));
    }
  };

  if (invoice) {
    return (
      <Card className="success-card">
        <span className="success-mark">
          <CounterIcon name="check" width="32" height="32" />
        </span>
        <h1>Thanh toán hoàn tất</h1>
        <p>
          Mã hóa đơn: <strong>{invoice.invoiceCode}</strong>
        </p>
        <Money value={invoice.totalVnd} className="success-total" />
        <StatusChip state="paid">
          Đã thanh toán · {invoice.paymentMethod === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}
        </StatusChip>
        <p>Hóa đơn đã bất biến; phòng liên quan chuyển sang trạng thái đang dọn.</p>
        {error ? <div className="form-alert">{error}</div> : null}
        <div className="success-actions">
          <Button className="button-secondary" onClick={() => navigate(`/invoices/${invoice.id}`)}>
            Xem và in hóa đơn
          </Button>
          <Button className="button-primary" onClick={() => navigate('/rooms')}>
            Về sơ đồ phòng
          </Button>
        </div>
      </Card>
    );
  }

  if (!currentCheckout)
    return startMutation.isError ? (
      <ErrorState message={error} retry={() => startMutation.mutate()} />
    ) : (
      <LoadingState label="Đang lấy tổng checkout từ máy chủ…" />
    );

  return (
    <div className="checkout-layout">
      <Link
        to={`/sessions/${sessionId}`}
        className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-counter-active hover:underline"
      >
        <CounterIcon name="arrow" className="rotate-180" /> Quay lại phiên
      </Link>
      <PageHeader
        title="Xác nhận thanh toán"
        description={`Phiên #${currentCheckout.session.sessionNo} · Báo giá lúc ${formatDateTime(currentCheckout.quote.calculatedAt)}`}
      />
      {error ? (
        <div className="form-alert page-alert" role="alert">
          {error}
        </div>
      ) : null}
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(16rem,0.78fr)]">
        <Card className="checkout-breakdown min-w-0 md:col-start-1 md:row-start-1">
          <h2>Chi tiết tính tiền</h2>
          <div>
            <span>Tiền phòng</span>
            <strong>{formatMoney(currentCheckout.quote.roomSubtotalRawVnd)}</strong>
          </div>
          <div>
            <span>Tiền hàng</span>
            <strong>{formatMoney(currentCheckout.quote.itemSubtotalRawVnd)}</strong>
          </div>
          <div>
            <span>Phụ thu</span>
            <strong>{formatMoney(currentCheckout.quote.surchargeRawVnd)}</strong>
          </div>
          <div>
            <span>Tạm tính trước làm tròn</span>
            <strong>{formatMoney(currentCheckout.quote.preRoundTotalRawVnd)}</strong>
          </div>
          <div>
            <span>Điều chỉnh làm tròn</span>
            <strong>{formatMoney(currentCheckout.quote.roundingAdjustmentRawVnd)}</strong>
          </div>
          <div className="checkout-total">
            <span>Khách cần trả</span>
            <Money value={currentCheckout.quote.finalTotalVnd} />
          </div>
        </Card>
        <section
          className="grid min-w-0 gap-3 md:col-start-2 md:row-span-2 md:row-start-1"
          aria-label="Thu tiền"
        >
          <Card className="min-w-0">
            <h2>Phương thức thanh toán</h2>
            <div className="payment-methods" role="group" aria-label="Phương thức thanh toán">
              {(['CASH', 'BANK_TRANSFER'] as PaymentMethod[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={method === value}
                  onClick={() => void selectMethod(value)}
                  disabled={commands.isPending}
                >
                  <strong className="flex items-center justify-between gap-2">
                    {value === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}
                    {method === value ? <CounterIcon name="check" width="16" height="16" /> : null}
                  </strong>
                  <small>
                    {value === 'CASH' ? 'Kiểm đếm tại quầy' : 'Kiểm tra đã nhận đủ tiền'}
                  </small>
                </button>
              ))}
            </div>
          </Card>
          <div className="checkout-amount grid gap-1 rounded-counter px-4 py-4 text-white">
            <span className="text-xs font-semibold tracking-wide uppercase">Số tiền cần nhận</span>
            <Money className="text-2xl" value={currentCheckout.quote.finalTotalVnd} />
            <span className="text-sm">
              {method === 'CASH'
                ? 'Tiền mặt'
                : method === 'BANK_TRANSFER'
                  ? 'Chuyển khoản'
                  : 'Chưa chọn phương thức'}
            </span>
          </div>
          <p className="irreversible-warning">
            <b>Không thể hoàn tác.</b> Xác nhận sẽ tạo hóa đơn, ghi nhận bán hàng và hoàn tất nhóm
            phiên.
          </p>
          <Button
            className="button-primary button-confirm button-wide"
            onClick={() => setConfirmOpen(true)}
            disabled={commands.isPending || !method}
          >
            {commands.pendingIntent?.startsWith('payment-method:')
              ? 'Đang lưu phương thức…'
              : 'Xác nhận đã nhận đủ'}
          </Button>
          <Button
            className="button-secondary button-wide"
            onClick={() => navigate(`/sessions/${sessionId}`)}
            disabled={commands.isPending}
          >
            Quay lại chỉnh sửa món / hàng trả
          </Button>
        </section>
        <Card className="min-w-0 md:col-start-1 md:row-start-2">
          <h2>Điều chỉnh thời gian</h2>
          <p className="mb-2 text-sm text-[var(--muted)]">
            Mốc chốt giờ gốc: {formatDateTime(currentCheckout.session.checkoutTimeOriginal)}
          </p>
          <div className="grid items-end gap-x-3 min-[520px]:max-md:grid-cols-2 xl:grid-cols-2">
            <Field label="Giờ vào hiệu lực">
              <input
                className="input"
                type="datetime-local"
                step="0.001"
                value={adjustedCheckInAt}
                onChange={(event) => setAdjustedCheckInAt(event.target.value)}
              />
            </Field>
            <Field label="Giờ chốt hiệu lực">
              <input
                className="input"
                type="datetime-local"
                step="0.001"
                value={adjustedCheckoutTime}
                onChange={(event) => setAdjustedCheckoutTime(event.target.value)}
              />
            </Field>
            <Button
              className="button-secondary col-span-full justify-self-start"
              onClick={() => void adjustTime()}
              disabled={commands.isPending || !adjustedCheckInAt || !adjustedCheckoutTime}
            >
              {adjustingTime ? 'Đang điều chỉnh…' : 'Áp dụng thời gian'}
            </Button>
          </div>
        </Card>
      </div>
      <Modal
        open={confirmOpen}
        className="checkout-confirmation"
        title="Xác nhận tạo hóa đơn PAID"
        description="Đây là thao tác bất biến và không thể hoàn tác trong phạm vi V1."
        busy={commands.pendingIntent?.startsWith('confirm-payment:') ?? false}
        onClose={() => setConfirmOpen(false)}
        footer={
          <>
            <Button
              className="button-secondary"
              onClick={() => setConfirmOpen(false)}
              disabled={commands.isPending}
            >
              Kiểm tra lại
            </Button>
            <Button
              className="button-primary button-confirm"
              onClick={() => void confirm()}
              disabled={commands.pendingIntent?.startsWith('confirm-payment:')}
            >
              {commands.pendingIntent?.startsWith('confirm-payment:')
                ? 'Đang xác nhận trên máy chủ…'
                : `Đã nhận đủ ${formatMoney(currentCheckout.quote.finalTotalVnd)}`}
            </Button>
          </>
        }
      >
        <QuoteBreakdown quote={currentCheckout.quote} />
        <p className="mt-3 text-sm">
          Phương thức: <strong>{method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</strong>
        </p>
      </Modal>
    </div>
  );
}
