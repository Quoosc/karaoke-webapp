import type { components } from '@karaoke/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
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
import { api, commandHeaders, problemMessage, requireData } from '../lib/api';
import { formatDateTime, formatMoney, roomStateLabel } from '../lib/format';

type RoomCard = components['schemas']['RoomCard'];
type Product = components['schemas']['Product'];
type SessionDetail = components['schemas']['SessionDetail'];
type Checkout = components['schemas']['Checkout'];
type PaymentMethod = components['schemas']['PaymentMethod'];

export function RoomMapPage({ readOnly = false }: { readOnly?: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [opening, setOpening] = useState<RoomCard | null>(null);
  const [checkInAt, setCheckInAt] = useState('');
  const [error, setError] = useState('');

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

  const openMutation = useMutation({
    mutationFn: async () => {
      if (!opening) throw new Error('Chưa chọn phòng');
      return requireData(
        await api.POST('/sessions/open', {
          params: { header: commandHeaders({ idempotent: true }) },
          body: {
            roomId: opening.room.id,
            ...(checkInAt ? { checkInAt: new Date(checkInAt).toISOString() } : {}),
          },
        }),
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
      requireData(
        await api.POST('/rooms/{roomId}/cleaning/complete', {
          params: {
            path: { roomId: card.room.id },
            header: commandHeaders({ idempotent: true, version: card.room.version }),
          },
        }),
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
    const matchesSearch = card.room.name
      .toLocaleLowerCase('vi')
      .includes(search.toLocaleLowerCase('vi'));
    return matchesState && matchesSearch;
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
                    <Money value={card.currentEstimate?.finalTotalVnd || '0'} />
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
                    onClick={() => cleanMutation.mutate(card)}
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
        {opening?.room.defaults.length ? (
          <div className="default-products">
            {opening.room.defaults.map((item) => (
              <span key={`${item.productId}-${item.productUnitId}`}>
                {item.quantity} × sản phẩm mặc định
              </span>
            ))}
          </div>
        ) : null}
        {error ? <div className="form-alert">{error}</div> : null}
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
  const [transferOpen, setTransferOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  const sessionQuery = useQuery({
    queryKey: ['session', sessionId],
    queryFn: async () =>
      requireData(await api.GET('/sessions/{sessionId}', { params: { path: { sessionId } } })),
  });
  const productsQuery = useQuery({
    queryKey: ['products', search],
    queryFn: async () =>
      requireData(
        await api.GET('/products', {
          params: {
            query: { ...(search ? { query: search } : {}), active: true, limit: 100 },
          },
        }),
      ),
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
  const run = async (operation: () => Promise<unknown>) => {
    setError('');
    try {
      await operation();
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
  const serverReference = roomsQuery.data?.serverTime;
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
    void run(async () =>
      requireData(
        await api.POST('/sessions/{sessionId}/items', {
          params: {
            path: { sessionId },
            header: commandHeaders({ idempotent: true, version: root.version }),
          },
          body: { productId: product.id, productUnitId: unit.id, quantity: '1' },
        }),
      ),
    );
  };

  const setQuantity = (item: SessionDetail['items'][number], delta: bigint) => {
    const next = BigInt(item.quantityBaseUnits) + delta;
    if (next < 0n) return;
    const returnDisposition =
      delta < 0n && item.stockPolicy !== 'NOT_TRACKED'
        ? item.stockPolicy === 'RETURN_UNOPENED_TO_MAIN'
          ? 'RETURN_TO_MAIN'
          : 'RETURN_TO_LOOSE'
        : undefined;
    void run(async () =>
      requireData(
        await api.PATCH('/sessions/{sessionId}/items/{itemId}', {
          params: {
            path: { sessionId, itemId: item.id },
            header: commandHeaders({ idempotent: true, version: root.version }),
          },
          body: {
            quantityBaseUnits: next.toString(),
            ...(returnDisposition ? { returnDisposition } : {}),
          },
        }),
      ),
    );
  };

  const estimate = () =>
    void run(async () =>
      requireData(
        await api.POST('/sessions/{sessionId}/estimate', {
          params: {
            path: { sessionId },
            header: commandHeaders({ idempotent: true }),
          },
        }),
      ),
    );
  const checkout = () =>
    void run(async () => {
      requireData(
        await api.POST('/sessions/{sessionId}/checkout', {
          params: {
            path: { sessionId },
            header: commandHeaders({ idempotent: true, version: root.version }),
          },
        }),
      );
      navigate(`/sessions/${sessionId}/checkout`);
    });

  return (
    <>
      <PageHeader
        eyebrow={`Phiên #${root.sessionNo}`}
        title={detail.segments.find((segment) => !segment.endedAt)?.roomName || 'Nhóm thanh toán'}
        description={`Bắt đầu ${formatDateTime(root.checkInAt)} · ${detail.sessions.length} phiên trong nhóm`}
        actions={<StatusChip state={root.status}>{root.status}</StatusChip>}
      />
      {error ? <div className="form-alert page-alert">{error}</div> : null}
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
              {productsQuery.isPending ? (
                <LoadingState />
              ) : (
                <div className="product-grid">
                  {productsQuery.data?.data.map((product) => (
                    <button
                      key={product.id}
                      className="product-card"
                      onClick={() => addProduct(product)}
                      disabled={checkoutStarted}
                    >
                      <span>{product.sku}</span>
                      <strong>{product.name}</strong>
                      <Money value={product.salePricePerBaseUnitVnd} />
                      <small>{product.stockPolicy}</small>
                    </button>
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
                    <div className="quantity-control">
                      <button
                        onClick={() => setQuantity(item, -1n)}
                        disabled={checkoutStarted || item.stockPolicy === 'NON_RETURNABLE'}
                      >
                        −
                      </button>
                      <span>{item.quantityBaseUnits}</span>
                      <button onClick={() => setQuantity(item, 1n)} disabled={checkoutStarted}>
                        +
                      </button>
                    </div>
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
              >
                Chuyển phòng
              </Button>
              <Button
                className="button-secondary"
                onClick={() => setMergeOpen(true)}
                disabled={checkoutStarted}
              >
                Gộp phiên
              </Button>
              <Button className="button-secondary" onClick={estimate} disabled={checkoutStarted}>
                Tạm tính
              </Button>
              <Button className="button-primary" onClick={checkout}>
                {checkoutStarted ? 'Tiếp tục thanh toán' : 'Checkout'}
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
        onSelect={(targetRoomId) =>
          void run(async () => {
            requireData(
              await api.POST('/sessions/{sessionId}/transfer', {
                params: {
                  path: { sessionId },
                  header: commandHeaders({ idempotent: true, version: root.version }),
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
        onSelect={(sourceSessionId) => {
          const source = mergeCandidates.find(
            (card) => card.activeSession?.id === sourceSessionId,
          )?.activeSession;
          if (!source) return;
          void run(async () => {
            requireData(
              await api.POST('/sessions/{sessionId}/merge', {
                params: {
                  path: { sessionId },
                  header: commandHeaders({ idempotent: true, version: root.version }),
                },
                body: { sourceSessionId, sourceVersion: source.version },
              }),
            );
            setMergeOpen(false);
          });
        }}
      />
    </>
  );
}

function SelectionModal({
  open,
  title,
  items,
  onClose,
  onSelect,
}: {
  open: boolean;
  title: string;
  items: { id: string; label: string; detail: string }[];
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      description="Hệ thống sẽ kiểm tra lại trạng thái và phiên bản sau khi khóa dữ liệu."
      onClose={onClose}
    >
      <div className="selection-list">
        {items.length ? (
          items.map((item) => (
            <button key={item.id} onClick={() => onSelect(item.id)}>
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
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [invoice, setInvoice] = useState<components['schemas']['Invoice'] | null>(null);
  const [adjustedCheckoutTime, setAdjustedCheckoutTime] = useState('');
  const [adjustingTime, setAdjustingTime] = useState(false);
  const [error, setError] = useState('');

  const sessionQuery = useQuery({
    queryKey: ['session', sessionId, 'checkout'],
    queryFn: async () =>
      requireData(await api.GET('/sessions/{sessionId}', { params: { path: { sessionId } } })),
  });
  const root = sessionQuery.data?.root;

  const startMutation = useMutation({
    mutationFn: async () => {
      if (!root) throw new Error('Phiên chưa sẵn sàng');
      return requireData(
        await api.POST('/sessions/{sessionId}/checkout', {
          params: {
            path: { sessionId },
            header: commandHeaders({ idempotent: true, version: root.version }),
          },
        }),
      );
    },
    onSuccess: (next) => {
      setCheckout(next);
      setAdjustedCheckoutTime(
        next.session.checkoutTime
          ? new Date(next.session.checkoutTime).toISOString().slice(0, 16)
          : '',
      );
    },
    onError: (reason) => setError(problemMessage(reason)),
  });

  const currentCheckout = checkout;

  useEffect(() => {
    if (root && !checkout && !startMutation.isPending && !startMutation.isError)
      startMutation.mutate();
  }, [checkout, root, startMutation]);
  const selectMethod = async (paymentMethod: PaymentMethod) => {
    if (!currentCheckout) return;
    setError('');
    try {
      const next = requireData(
        await api.PUT('/sessions/{sessionId}/payment-method', {
          params: {
            path: { sessionId },
            header: commandHeaders({
              idempotent: true,
              version: currentCheckout.session.version,
            }),
          },
          body: { paymentMethod },
        }),
      );
      setMethod(paymentMethod);
      setCheckout(next);
    } catch (reason) {
      setError(problemMessage(reason));
    }
  };

  const adjustTime = async () => {
    if (!currentCheckout || !adjustedCheckoutTime) return;
    setError('');
    setAdjustingTime(true);
    try {
      const next = requireData(
        await api.POST('/sessions/{sessionId}/time-adjustment', {
          params: {
            path: { sessionId },
            header: commandHeaders({
              idempotent: true,
              version: currentCheckout.session.version,
            }),
          },
          body: { checkoutTime: new Date(adjustedCheckoutTime).toISOString() },
        }),
      );
      setCheckout(next);
      setAdjustedCheckoutTime(
        next.session.checkoutTime
          ? new Date(next.session.checkoutTime).toISOString().slice(0, 16)
          : '',
      );
    } catch (reason) {
      setError(problemMessage(reason));
    } finally {
      setAdjustingTime(false);
    }
  };

  const confirm = async () => {
    if (!currentCheckout) return;
    setError('');
    try {
      const paid = requireData(
        await api.POST('/sessions/{sessionId}/payment', {
          params: {
            path: { sessionId },
            header: commandHeaders({
              idempotent: true,
              version: currentCheckout.session.version,
            }),
          },
          body: {
            paymentMethod: method,
            expectedTotalVnd: currentCheckout.quote.finalTotalVnd,
            confirmation: 'RECEIVED_IN_FULL',
          },
        }),
      );
      setInvoice(paid);
      void queryClient.invalidateQueries();
    } catch (reason) {
      setError(problemMessage(reason));
    }
  };

  if (sessionQuery.isPending) return <LoadingState />;
  if (sessionQuery.error) return <ErrorState message={problemMessage(sessionQuery.error)} />;
  if (!currentCheckout) return <LoadingState label="Đang lấy tổng checkout từ máy chủ…" />;

  if (invoice) {
    return (
      <Card className="success-card">
        <span className="success-mark">✓</span>
        <p className="eyebrow">Thanh toán hoàn tất</p>
        <h1>{invoice.invoiceCode}</h1>
        <Money value={invoice.totalVnd} className="success-total" />
        <StatusChip state="paid">PAID · {invoice.paymentMethod}</StatusChip>
        <p>Hóa đơn đã bất biến; phòng liên quan chuyển sang trạng thái đang dọn.</p>
        <div className="success-actions">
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
            <span>Điều chỉnh làm tròn</span>
            <strong>{formatMoney(currentCheckout.quote.roundingAdjustmentRawVnd)}</strong>
          </div>
          <div className="checkout-total">
            <span>Khách cần trả</span>
            <Money value={currentCheckout.quote.finalTotalVnd} />
          </div>
          <div className="checkout-time-adjustment">
            <Field
              label="Giờ checkout hiệu lực"
              hint={`Mốc gốc: ${formatDateTime(currentCheckout.session.checkoutTimeOriginal)}`}
            >
              <input
                className="input"
                type="datetime-local"
                value={adjustedCheckoutTime}
                onChange={(event) => setAdjustedCheckoutTime(event.target.value)}
              />
            </Field>
            <Button
              className="button-secondary"
              onClick={() => void adjustTime()}
              disabled={adjustingTime || !adjustedCheckoutTime}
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
          <Button className="button-primary button-wide" onClick={() => void confirm()}>
            Xác nhận đã nhận đủ
          </Button>
        </Card>
      </div>
    </>
  );
}
