import type { components } from '@karaoke/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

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
} from '../components/ui';
import { useAuth } from '../auth/use-auth';
import { useCommandIntent } from '../hooks/use-command-intent';
import { api, commandHeaders, problemCode, problemMessage, requireData } from '../lib/api';
import { formatDateTime, formatMoney, roomStateLabel, toLocalDateTimeInput } from '../lib/format';

type RoomCard = components['schemas']['RoomCard'];
type Product = components['schemas']['Product'];
type SessionDetail = components['schemas']['SessionDetail'];
type Checkout = components['schemas']['Checkout'];
type PaymentMethod = components['schemas']['PaymentMethod'];
type BillQuote = components['schemas']['BillQuote'];

export function RoomMapPage({ readOnly = false }: { readOnly?: boolean }) {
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
    queryKey: ['rooms', 'map', readOnly],
    queryFn: async () =>
      requireData(
        await api.GET('/rooms/map', {
          params: { query: { includeInactive: readOnly } },
        }),
      ),
    refetchInterval: 30_000,
  });
  const productsQuery = useQuery({
    queryKey: ['products', 'room-map-defaults'],
    queryFn: async () =>
      requireData(await api.GET('/products', { params: { query: { active: true, limit: 100 } } })),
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
              ...(checkInAt ? { checkInAt: new Date(checkInAt).toISOString() } : {}),
              ...(expectedEndAt ? { expectedEndAt: new Date(expectedEndAt).toISOString() } : {}),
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
    const matchesState = filter === 'ALL' || card.room.state === filter;
    const matchesType = roomType === 'ALL' || card.room.roomType === roomType;
    const matchesSearch = card.room.name
      .toLocaleLowerCase('vi')
      .includes(search.toLocaleLowerCase('vi'));
    return matchesState && matchesType && matchesSearch;
  });

  return (
    <>
      <PageHeader
        eyebrow={readOnly ? 'Giám sát trực tiếp' : 'Vận hành quầy'}
        title="Sơ đồ phòng hát"
        description={`Cập nhật từ máy chủ lúc ${formatDateTime(roomsQuery.data.serverTime)}`}
        actions={
          <input
            className="input search-input"
            placeholder="Tìm phòng…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        }
      />
      {readOnly ? (
        <div className="info-banner">
          Chế độ giám sát — Chỉ Thu ngân đang vận hành ca mới có thể thay đổi phiên.
        </div>
      ) : null}
      {error ? <div className="form-alert page-alert">{error}</div> : null}
      <div className="filter-tabs" role="tablist" aria-label="Lọc trạng thái phòng">
        {['ALL', 'AVAILABLE', 'IN_USE', 'CLEANING', 'MAINTENANCE'].map((state) => (
          <button
            key={state}
            className={filter === state ? 'active' : ''}
            onClick={() => setFilter(state)}
          >
            {state === 'ALL' ? 'Tất cả' : roomStateLabel(state)}
            <span>
              {
                roomsQuery.data.rooms.filter((card) => state === 'ALL' || card.room.state === state)
                  .length
              }
            </span>
          </button>
        ))}
      </div>
      <div className="filter-tabs compact" role="tablist" aria-label="Lọc loại phòng">
        {['ALL', 'STANDARD', 'VIP'].map((value) => (
          <button
            key={value}
            className={roomType === value ? 'active' : ''}
            onClick={() => setRoomType(value)}
          >
            {value === 'ALL' ? 'Mọi loại phòng' : value}
          </button>
        ))}
      </div>
      {rooms.length ? (
        <div className="room-grid">
          {rooms.map((card) => (
            <Card key={card.room.id} className={`room-card room-${card.room.state.toLowerCase()}`}>
              <div className="room-card-accent" />
              <div className="room-card-heading">
                <div>
                  <h2>{card.room.name}</h2>
                  <small>{card.room.roomType}</small>
                </div>
                <StatusChip state={card.room.state}>{roomStateLabel(card.room.state)}</StatusChip>
              </div>
              <div className="room-card-body">
                {card.room.state === 'AVAILABLE' ? (
                  <>
                    <span>Sẵn sàng phục vụ</span>
                    <Money value={card.room.hourlyRateVnd} />
                    <small>/ giờ</small>
                  </>
                ) : card.activeSession ? (
                  <>
                    <span>Phiên #{card.activeSession.sessionNo}</span>
                    <strong>{formatDateTime(card.activeSession.checkInAt)}</strong>
                    <small>
                      {card.activeSession.checkoutTimeOriginal
                        ? 'Đang chờ thanh toán'
                        : 'Ước tính hiện tại'}
                    </small>
                    <Money value={card.currentEstimate?.finalTotalVnd || '0'} />
                    {card.currentEstimate ? (
                      <small>Tính lúc {formatDateTime(card.currentEstimate.calculatedAt)}</small>
                    ) : null}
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
                    className="button-secondary"
                    onClick={() =>
                      navigate(`${readOnly ? '/owner' : ''}/sessions/${card.activeSession?.id}`)
                    }
                  >
                    {readOnly ? 'Xem chi tiết' : 'Vào phiên'}
                  </Button>
                ) : card.room.state === 'CLEANING' && !readOnly ? (
                  <Button
                    className="button-purple"
                    onClick={() => setCleaning(card)}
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
      </Modal>
    </>
  );
}

export function SessionPage({ readOnly = false }: { readOnly?: boolean }) {
  const auth = useAuth();
  const { sessionId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('ALL');
  const [transferOpen, setTransferOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [estimateQuote, setEstimateQuote] = useState<BillQuote | null>(null);
  const [returning, setReturning] = useState<{
    item: SessionDetail['items'][number];
    next: bigint;
  } | null>(null);
  const commands = useCommandIntent();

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
    queryFn: async () =>
      requireData(
        await api.GET('/products', {
          params: {
            query: {
              ...(search ? { query: search } : {}),
              ...(categoryId !== 'ALL' ? { categoryId } : {}),
              active: true,
              limit: 100,
            },
          },
        }),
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
  const run = async (intent: string, operation: (idempotencyKey: string) => Promise<unknown>) => {
    setError('');
    try {
      await commands.execute(intent, operation);
      refresh();
    } catch (reason) {
      setError(problemMessage(reason));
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

  const addProduct = (product: Product) => {
    const unit = product.units.find((candidate) => candidate.active);
    if (!unit) return;
    void run(`add-product:${product.id}`, async (idempotencyKey) =>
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
        eyebrow={`Phiên #${root.sessionNo}`}
        title={detail.segments.find((segment) => !segment.endedAt)?.roomName || 'Nhóm thanh toán'}
        description={`Bắt đầu ${formatDateTime(root.checkInAt)} · ${detail.sessions.length} phiên trong nhóm`}
        actions={<StatusChip state={root.status}>{root.status}</StatusChip>}
      />
      {error ? <div className="form-alert page-alert">{error}</div> : null}
      {checkoutStarted ? (
        <div className="form-alert page-alert">
          Checkout đã bắt đầu. Thu ngân vẫn được sửa món, hàng trả, phương thức và thời gian trước
          khi tạo hóa đơn PAID; chuyển phòng và gộp phiên đã bị khóa.
        </div>
      ) : null}
      <div className="session-layout">
        <section className="product-workspace">
          <Card className="session-summary-card">
            <div>
              <span>Giờ vào</span>
              <strong>{formatDateTime(root.checkInAt)}</strong>
            </div>
            <div>
              <span>Giờ checkout gốc</span>
              <strong>{formatDateTime(root.checkoutTimeOriginal)}</strong>
            </div>
            <div>
              <span>Loại phòng</span>
              <strong>{currentSegment?.roomType ?? '—'}</strong>
            </div>
            <div>
              <span>Đã sử dụng</span>
              <strong>{elapsedLabel}</strong>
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
              <strong>{formatDateTime(root.expectedEndAt) || 'Không đặt'}</strong>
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
          {!readOnly ? (
            <>
              <div className="section-heading">
                <div>
                  <p className="eyebrow">Danh mục bán hàng</p>
                  <h2>Thêm món</h2>
                </div>
                <input
                  className="input search-input"
                  placeholder="Tìm sản phẩm…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div className="filter-tabs" role="tablist" aria-label="Lọc danh mục sản phẩm">
                <button
                  className={categoryId === 'ALL' ? 'active' : ''}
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
                      onClick={() => setCategoryId(category.id)}
                    >
                      {category.name}
                    </button>
                  ))}
              </div>
              {productsQuery.isPending ? (
                <LoadingState />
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
                      onAdd={() => addProduct(product)}
                    />
                  ))}
                </div>
              )}
            </>
          ) : null}
        </section>
        <Card className="order-panel">
          <div className="order-panel-header">
            <div>
              <p className="eyebrow">Đơn hàng hiện tại</p>
              <h2>Chi tiết phiên</h2>
            </div>
            {checkoutStarted ? <StatusChip state="warning">Đang thanh toán</StatusChip> : null}
          </div>
          <div className="order-lines">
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
                      onSet={(next) => requestQuantity(item, next)}
                    />
                  ) : (
                    <span>{item.quantityBaseUnits}</span>
                  )}
                  <Money value={item.unitPriceVnd} />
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
            <div>
              <span>Tạm tính trước làm tròn</span>
              <strong>{formatMoney(detail.quote?.preRoundTotalRawVnd)}</strong>
            </div>
            <div>
              <span>Điều chỉnh làm tròn</span>
              <strong>{formatMoney(detail.quote?.roundingAdjustmentRawVnd)}</strong>
            </div>
            <div className="billing-total">
              <span>Tổng máy chủ</span>
              <Money value={detail.quote?.finalTotalVnd || '0'} />
            </div>
          </div>
          {!readOnly ? (
            <div className="sticky-actions">
              <Button
                className="button-secondary"
                onClick={() => setTransferOpen(true)}
                disabled={checkoutStarted}
                title={checkoutStarted ? 'Không thể chuyển phòng sau khi checkout bắt đầu' : ''}
              >
                Chuyển phòng
              </Button>
              <Button
                className="button-secondary"
                onClick={() => setMergeOpen(true)}
                disabled={checkoutStarted}
                title={checkoutStarted ? 'Không thể gộp phiên sau khi checkout bắt đầu' : ''}
              >
                Gộp phiên
              </Button>
              <Button
                className="button-secondary"
                onClick={estimate}
                disabled={checkoutStarted || commands.isPending}
                title={checkoutStarted ? 'Checkout replay dùng mốc thời gian đã lưu' : ''}
              >
                Tạm tính
              </Button>
              <Button
                className="button-primary"
                onClick={checkout}
                disabled={commands.isPending}
                data-checkout-command
              >
                {checkoutStarted ? 'Tiếp tục thanh toán (F9)' : 'Tính tiền (F9)'}
              </Button>
            </div>
          ) : null}
        </Card>
      </div>
      <SelectionModal
        open={transferOpen}
        title="Chuyển phòng"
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
      <SelectionModal
        open={mergeOpen}
        title="Gộp nhóm thanh toán"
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
      <Modal
        open={Boolean(estimateQuote)}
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
  onAdd: () => void;
}) {
  const availability =
    product.stockPolicy === 'NOT_TRACKED'
      ? 'Không theo dõi tồn'
      : available?.sealedPackagesAvailable
        ? `${available.sealedPackagesAvailable} kiện kín · ${available.mainStockBaseUnits} ${available.baseUnitName}`
        : `${available?.mainStockBaseUnits ?? '0'} ${available?.baseUnitName ?? 'đơn vị'} ở kho chính`;
  return (
    <button type="button" className="product-card" onClick={onAdd} disabled={disabled}>
      <span>{product.sku}</span>
      <strong>{product.name}</strong>
      <Money value={product.salePricePerBaseUnitVnd} />
      <small>{availability}</small>
    </button>
  );
}

function QuantityControl({
  value,
  disabled,
  decreaseDisabled,
  onSet,
}: {
  value: string;
  disabled: boolean;
  decreaseDisabled: boolean;
  onSet: (next: bigint) => void;
}) {
  const [draft, setDraft] = useState(value);

  const commit = () => {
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
            setDraft(value);
            event.currentTarget.blur();
          }
        }}
      />
      <button
        type="button"
        onClick={() => onSet(BigInt(value) + 1n)}
        disabled={disabled}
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
  open,
  title,
  items,
  onClose,
  onSelect,
  pending,
}: {
  open: boolean;
  title: string;
  items: { id: string; label: string; detail: string }[];
  onClose: () => void;
  onSelect: (id: string) => void;
  pending: boolean;
}) {
  const [selectedId, setSelectedId] = useState('');
  const close = () => {
    setSelectedId('');
    onClose();
  };
  return (
    <Modal
      open={open}
      title={title}
      description="Hệ thống sẽ kiểm tra lại trạng thái và phiên bản sau khi khóa dữ liệu."
      onClose={close}
      busy={pending}
      footer={
        <>
          <Button className="button-secondary" onClick={close} disabled={pending}>
            Hủy
          </Button>
          <Button
            className="button-primary"
            disabled={!selectedId || pending}
            onClick={() => {
              const selection = selectedId;
              setSelectedId('');
              onSelect(selection);
            }}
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
              className={selectedId === item.id ? 'active' : ''}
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
    </Modal>
  );
}

export function CheckoutPage() {
  const { sessionId = '' } = useParams();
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
          checkoutAttempt.current = { key: idempotencyKey, version: current.root.version };
        }
        return requireData(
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
      }),
    onSuccess: loadCheckout,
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
    setAdjustedCheckInAt(toLocalDateTimeInput(next.session.checkInAt));
    setAdjustedCheckoutTime(
      next.session.checkoutTime ? toLocalDateTimeInput(next.session.checkoutTime) : '',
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
    const checkInAt = new Date(adjustedCheckInAt).toISOString();
    const checkoutTime = new Date(adjustedCheckoutTime).toISOString();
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
      const paid = await commands.execute('confirm-payment', async (idempotencyKey) =>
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

  const printInvoice = async () => {
    if (!invoice) return;
    setError('');
    try {
      await commands.execute(`print:${invoice.id}`, async (idempotencyKey) =>
        requireData(
          await api.POST('/invoices/{invoiceId}/print', {
            params: {
              path: { invoiceId: invoice.id },
              header: commandHeaders({ idempotent: true, idempotencyKey }),
            },
          }),
        ),
      );
      window.print();
    } catch (reason) {
      setError(problemMessage(reason));
    }
  };

  if (!currentCheckout)
    return startMutation.isError ? (
      <ErrorState message={error} retry={() => startMutation.mutate()} />
    ) : (
      <LoadingState label="Đang lấy tổng checkout từ máy chủ…" />
    );

  if (invoice) {
    return (
      <Card className="success-card">
        <span className="success-mark">✓</span>
        <p className="eyebrow">Thanh toán hoàn tất</p>
        <h1>{invoice.invoiceCode}</h1>
        <Money value={invoice.totalVnd} className="success-total" />
        <StatusChip state="paid">PAID · {invoice.paymentMethod}</StatusChip>
        <p>Hóa đơn đã bất biến; phòng liên quan chuyển sang trạng thái đang dọn.</p>
        {error ? <div className="form-alert">{error}</div> : null}
        <div className="success-actions">
          <Button
            className="button-secondary"
            onClick={() => void printInvoice()}
            disabled={commands.isPending}
          >
            {commands.pendingIntent?.startsWith('print:') ? 'Đang ghi nhận bản in…' : 'In hóa đơn'}
          </Button>
          <Button className="button-secondary" onClick={() => navigate(`/invoices/${invoice.id}`)}>
            Xem hóa đơn
          </Button>
          <Button className="button-primary" onClick={() => navigate('/rooms')}>
            Về sơ đồ phòng
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Checkout"
        title="Xác nhận thanh toán"
        description="Tổng tiền luôn lấy từ máy chủ và chỉ làm tròn một lần."
      />
      {error ? <div className="form-alert page-alert">{error}</div> : null}
      <div className="checkout-layout">
        <Card className="checkout-breakdown">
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
          <div className="checkout-time-adjustment">
            <Field
              label="Giờ vào hiệu lực"
              hint="Điều chỉnh được máy chủ kiểm tra theo giới hạn của hợp đồng."
            >
              <input
                className="input"
                type="datetime-local"
                step="0.001"
                value={adjustedCheckInAt}
                onChange={(event) => setAdjustedCheckInAt(event.target.value)}
              />
            </Field>
            <Field
              label="Giờ checkout hiệu lực"
              hint={`Mốc gốc: ${formatDateTime(currentCheckout.session.checkoutTimeOriginal)}`}
            >
              <input
                className="input"
                type="datetime-local"
                step="0.001"
                value={adjustedCheckoutTime}
                onChange={(event) => setAdjustedCheckoutTime(event.target.value)}
              />
            </Field>
            <Button
              className="button-secondary"
              onClick={() => void adjustTime()}
              disabled={commands.isPending || !adjustedCheckInAt || !adjustedCheckoutTime}
            >
              {adjustingTime ? 'Đang điều chỉnh…' : 'Áp dụng thời gian'}
            </Button>
          </div>
        </Card>
        <Card className="payment-card">
          <p className="eyebrow">Phương thức</p>
          <h2>Đã nhận đủ tiền?</h2>
          <div className="payment-methods">
            {(['CASH', 'BANK_TRANSFER'] as PaymentMethod[]).map((value) => (
              <button
                key={value}
                className={method === value ? 'active' : ''}
                onClick={() => void selectMethod(value)}
                disabled={commands.isPending}
              >
                <span>{value === 'CASH' ? '₫' : '⇄'}</span>
                <strong>{value === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</strong>
                <small>
                  {value === 'CASH' ? 'Đã kiểm đếm tại quầy' : 'Thu ngân tự xác nhận đã nhận đủ'}
                </small>
              </button>
            ))}
          </div>
          <div className="irreversible-warning">
            <b>Không thể hoàn tác.</b> Thao tác tạo hóa đơn PAID, ghi nhận bán hàng và hoàn tất nhóm
            phiên.
          </div>
          <Button
            className="button-secondary button-wide"
            onClick={() => navigate(`/sessions/${sessionId}`)}
            disabled={commands.isPending}
          >
            Quay lại chỉnh sửa món / hàng trả
          </Button>
          <Button
            className="button-primary button-wide"
            onClick={() => setConfirmOpen(true)}
            disabled={commands.isPending || !method}
          >
            Xác nhận đã nhận đủ
          </Button>
        </Card>
      </div>
      <Modal
        open={confirmOpen}
        title="Xác nhận tạo hóa đơn PAID"
        description="Đây là thao tác bất biến và không thể hoàn tác trong phạm vi V1."
        busy={commands.pendingIntent === 'confirm-payment'}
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
              className="button-primary"
              onClick={() => void confirm()}
              disabled={commands.pendingIntent === 'confirm-payment'}
            >
              {commands.pendingIntent === 'confirm-payment'
                ? 'Đang xác nhận trên máy chủ…'
                : `Đã nhận đủ ${formatMoney(currentCheckout.quote.finalTotalVnd)}`}
            </Button>
          </>
        }
      >
        <QuoteBreakdown quote={currentCheckout.quote} />
        <p>
          Phương thức: <strong>{method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</strong>
        </p>
      </Modal>
    </>
  );
}
