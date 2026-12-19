import type { components } from '@karaoke/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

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
import {
  formatBusinessDate,
  formatDateTime,
  formatExact,
  formatMoney,
  inventoryLocationLabel,
  inventoryMovementLabel,
  roomStateLabel,
} from '../lib/format';

export function OwnerDashboardPage() {
  const navigate = useNavigate();
  const bootstrap = useQuery({
    queryKey: ['operations', 'bootstrap'],
    queryFn: async () => requireData(await api.GET('/operations/bootstrap')),
  });
  const revenue = useQuery({
    queryKey: ['reports', 'revenue', 'dashboard'],
    queryFn: async () => requireData(await api.GET('/reports/revenue')),
  });
  const balances = useQuery({
    queryKey: ['inventory', 'balances', 'dashboard'],
    queryFn: async () => requireData(await api.GET('/inventory/balances')),
  });
  const users = useQuery({
    queryKey: ['users', 'dashboard'],
    queryFn: async () => requireData(await api.GET('/users')),
  });
  const audit = useQuery({
    queryKey: ['audit', 'dashboard'],
    queryFn: async () =>
      requireData(await api.GET('/audit-logs', { params: { query: { limit: 5 } } })),
  });
  if (
    bootstrap.isPending ||
    revenue.isPending ||
    balances.isPending ||
    users.isPending ||
    audit.isPending
  )
    return <LoadingState label="Đang tổng hợp vận hành…" />;
  if (bootstrap.error || revenue.error || balances.error || users.error || audit.error)
    return (
      <ErrorState
        message={problemMessage(
          bootstrap.error || revenue.error || balances.error || users.error || audit.error,
        )}
      />
    );
  const roomCounts = bootstrap.data.rooms.reduce<Record<string, number>>((counts, card) => {
    counts[card.room.state] = (counts[card.room.state] ?? 0) + 1;
    return counts;
  }, {});
  const awaitingPayment = bootstrap.data.rooms.filter(
    (card) => card.activeSession?.checkoutTimeOriginal,
  ).length;
  const zeroStock = (balances.data.data ?? []).filter(
    (row) => BigInt(row.mainStockBaseUnits) + BigInt(row.looseStockBaseUnits) === 0n,
  ).length;
  const unavailableCashiers = (users.data.data ?? []).filter(
    (user) => user.role === 'CASHIER' && (!user.active || Boolean(user.lockedAt)),
  ).length;
  return (
    <div className="owner-dashboard">
      <PageHeader
        title="Trung tâm giám sát"
        description={`Dữ liệu máy chủ ${formatDateTime(bootstrap.data.serverTime)}`}
        actions={
          <>
            <Link className="button button-secondary" to="/owner/operations">
              Giám sát vận hành
            </Link>
            <Link className="button button-primary" to="/owner/reports">
              Xem báo cáo
            </Link>
          </>
        }
      />
      <p className="mb-2 text-sm text-(--muted)">
        Ngày kinh doanh:{' '}
        <strong className="text-counter-ink">
          {formatBusinessDate(bootstrap.data.currentShift?.businessDate)}
        </strong>
      </p>
      <div className="metric-grid dashboard-metrics">
        <Link className="card" to="/owner/operations">
          <strong>{roomCounts.IN_USE ?? 0}</strong>
          <span>Đang hát</span>
        </Link>
        <Link className="card" to="/owner/operations">
          <strong>{roomCounts.AVAILABLE ?? 0}</strong>
          <span>Phòng trống</span>
        </Link>
        <Link className="card" to="/owner/operations">
          <strong>{roomCounts.CLEANING ?? 0}</strong>
          <span>Đang dọn</span>
        </Link>
        <Link className="card" to="/owner/rooms">
          <strong>{roomCounts.MAINTENANCE ?? 0}</strong>
          <span>Bảo trì</span>
        </Link>
      </div>
      <section className="metric-grid owner-revenue-metrics" aria-label="Doanh thu kỳ hiện tại">
        <Card>
          <span>Tổng doanh thu</span>
          <Money value={revenue.data.totalRevenueVnd} />
        </Card>
        <Card>
          <span>Tiền mặt</span>
          <Money value={revenue.data.cashRevenueVnd} />
        </Card>
        <Card>
          <span>Chuyển khoản</span>
          <Money value={revenue.data.transferRevenueVnd} />
        </Card>
        <Card>
          <span>Hóa đơn đã thu</span>
          <strong>{revenue.data.invoiceCount}</strong>
        </Card>
      </section>
      <div className="dashboard-layout">
        <Card className="detail-card">
          <h2>Ca vận hành</h2>
          {bootstrap.data.currentShift ? (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <StatusChip state="open">Đang mở</StatusChip>
                <strong>Ca #{bootstrap.data.currentShift.shiftNo}</strong>
              </div>
              <dl className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-y border-counter-hairline py-2.5 text-sm">
                <dt>Giờ mở</dt>
                <dd>{formatDateTime(bootstrap.data.currentShift.openedAt)}</dd>
                <dt>Ngày kinh doanh</dt>
                <dd>{formatBusinessDate(bootstrap.data.currentShift.businessDate)}</dd>
                <dt>Tiền đầu ca</dt>
                <dd>
                  <Money value={bootstrap.data.currentShift.openingCashVnd} />
                </dd>
              </dl>
              <Link
                className="button button-secondary button-small"
                to={`/owner/shifts/${bootstrap.data.currentShift.id}`}
              >
                Xem chi tiết ca
              </Link>
            </>
          ) : (
            <>
              <p>Chưa có ca đang mở.</p>
              <Link className="button button-secondary button-small" to="/owner/shifts">
                Xem lịch sử ca
              </Link>
            </>
          )}
        </Card>
        <Card className="detail-card">
          <h2>Cảnh báo quản lý</h2>
          <div className="split-metrics">
            <div>
              <span>Chờ thanh toán</span>
              <strong>{awaitingPayment}</strong>
            </div>
            <div>
              <span>Hết tồn khả dụng</span>
              <strong>{zeroStock}</strong>
            </div>
            <div>
              <span>Thu ngân khóa/tắt</span>
              <strong>{unavailableCashiers}</strong>
            </div>
          </div>
        </Card>
        <Card className="detail-card sm:col-span-full">
          <h2>Hoạt động gần đây</h2>
          <div className="compact-list">
            {(audit.data.data ?? []).map((entry) => (
              <div key={entry.id}>
                <strong>{entry.action}</strong>
                <small>{formatDateTime(entry.occurredAt)}</small>
              </div>
            ))}
          </div>
          <Button className="button-secondary" onClick={() => navigate('/owner/audit')}>
            Mở nhật ký
          </Button>
        </Card>
      </div>
    </div>
  );
}

export function OwnerShiftsPage() {
  const navigate = useNavigate();
  const [fromBusinessDate, setFromBusinessDate] = useState('');
  const [toBusinessDate, setToBusinessDate] = useState('');
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors.at(-1);
  const query = useQuery({
    queryKey: ['shifts', 'history', fromBusinessDate, toBusinessDate, cursor],
    queryFn: async () =>
      requireData(
        await api.GET('/shifts', {
          params: {
            query: {
              ...(fromBusinessDate ? { fromBusinessDate } : {}),
              ...(toBusinessDate ? { toBusinessDate } : {}),
              ...(cursor ? { cursor } : {}),
              limit: 30,
            },
          },
        }),
      ),
  });
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Lịch sử bất biến"
        title="Ca làm việc"
        description="Owner chỉ giám sát; thao tác mở/đóng ca thuộc CASHIER."
      />
      <div className="toolbar-row">
        <input
          className="input"
          type="date"
          value={fromBusinessDate}
          onChange={(event) => {
            setFromBusinessDate(event.target.value);
            setCursors([undefined]);
          }}
          aria-label="Ca từ ngày kinh doanh"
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
          aria-label="Ca đến ngày kinh doanh"
        />
      </div>
      <Card className="table-card">
        <TableScroll label="Lịch sử ca">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ca</th>
                <th>Ngày kinh doanh</th>
                <th>Mở lúc</th>
                <th>Trạng thái</th>
                <th>Tiền đầu ca</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(query.data.data ?? []).map((shift) => (
                <tr key={shift.id}>
                  <td>
                    <strong>#{shift.shiftNo}</strong>
                  </td>
                  <td>{shift.businessDate}</td>
                  <td>{formatDateTime(shift.openedAt)}</td>
                  <td>
                    <StatusChip state={shift.status}>{shift.status}</StatusChip>
                  </td>
                  <td>
                    <Money value={shift.openingCashVnd} />
                  </td>
                  <td>
                    <Button
                      className="button-ghost button-small"
                      onClick={() => navigate(`/owner/shifts/${shift.id}`)}
                    >
                      Chi tiết
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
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

export function OwnerStaffPage() {
  const queryClient = useQueryClient();
  const commands = useCommandIntent();
  const [open, setOpen] = useState(false);
  const [resetUser, setResetUser] = useState<components['schemas']['UserAccount'] | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [form, setForm] = useState({ username: '', displayName: '', password: '' });
  const [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['users'],
    queryFn: async () => requireData(await api.GET('/users')),
  });
  const create = async () => {
    setNotice('');
    try {
      await commands.execute('create-cashier', async (idempotencyKey) =>
        requireData(
          await api.POST('/users/cashiers', {
            params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
            body: form,
          }),
        ),
      );
      setOpen(false);
      setForm({ username: '', displayName: '', password: '' });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggle = async (user: components['schemas']['UserAccount']) => {
    try {
      await commands.execute(`toggle-user:${user.id}:${!user.active}`, async (idempotencyKey) =>
        requireData(
          await api.PATCH('/users/{userId}', {
            params: {
              path: { userId: user.id },
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: user.version,
              }),
            },
            body: { active: !user.active },
          }),
        ),
      );
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const reset = async () => {
    if (!resetUser) return;
    try {
      await commands.execute(`reset-password:${resetUser.id}`, async (idempotencyKey) =>
        requireOk(
          await api.POST('/users/{userId}/reset-password', {
            params: {
              path: { userId: resetUser.id },
              header: commandHeaders({ idempotent: true, idempotencyKey }),
            },
            body: { newPassword: resetPassword },
          }),
        ),
      );
      setResetUser(null);
      setResetPassword('');
      setNotice('Mật khẩu đã được đặt lại; các phiên đăng nhập cũ đã bị thu hồi.');
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Quản trị tài khoản"
        title="Nhân viên Thu ngân"
        description="Soft-disable giữ nguyên lịch sử nghiệp vụ."
        actions={
          <Button className="button-primary" onClick={() => setOpen(true)}>
            Tạo Thu ngân
          </Button>
        }
      />
      {notice ? <div className="form-alert page-alert">{notice}</div> : null}
      <Card className="table-card">
        <TableScroll label="Nhân viên">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nhân viên</th>
                <th>Tài khoản</th>
                <th>Lần đăng nhập cuối</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(query.data.data ?? []).map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.displayName}</strong>
                    <small>{user.role}</small>
                  </td>
                  <td>@{user.username}</td>
                  <td>{formatDateTime(user.lastLoginAt)}</td>
                  <td>
                    <StatusChip
                      state={user.lockedAt ? 'warning' : user.active ? 'active' : 'disabled'}
                    >
                      {user.lockedAt ? 'Đã khóa' : user.active ? 'Đang hoạt động' : 'Đã tắt'}
                    </StatusChip>
                  </td>
                  <td>
                    <div className="table-actions">
                      <Button
                        className="button-ghost button-small"
                        onClick={() => setResetUser(user)}
                        disabled={commands.isPending}
                      >
                        Đặt lại mật khẩu
                      </Button>
                      <Button
                        className={
                          user.active
                            ? 'button-danger button-small'
                            : 'button-secondary button-small'
                        }
                        onClick={() => void toggle(user)}
                        disabled={commands.isPending}
                      >
                        {user.active ? 'Tắt tài khoản' : 'Kích hoạt'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
      <Modal
        open={open}
        title="Tạo tài khoản Thu ngân"
        onClose={() => setOpen(false)}
        busy={commands.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button
              className="button-primary"
              onClick={() => void create()}
              disabled={commands.isPending}
            >
              {commands.isPending ? 'Đang tạo…' : 'Tạo tài khoản'}
            </Button>
          </>
        }
      >
        <Field label="Tên đăng nhập">
          <input
            className="input"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
          />
        </Field>
        <Field label="Tên hiển thị">
          <input
            className="input"
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />
        </Field>
        <Field label="Mật khẩu tạm" hint="Tối thiểu 12 ký tự">
          <input
            className="input"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </Field>
        {notice ? <div className="form-alert">{notice}</div> : null}
      </Modal>
      <Modal
        open={Boolean(resetUser)}
        title={`Đặt lại mật khẩu — ${resetUser?.displayName ?? ''}`}
        description="Thao tác sẽ thu hồi toàn bộ phiên đăng nhập hiện có của tài khoản."
        onClose={() => setResetUser(null)}
        busy={commands.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setResetUser(null)}>
              Hủy
            </Button>
            <Button
              className="button-danger"
              onClick={() => void reset()}
              disabled={resetPassword.length < 12 || commands.isPending}
            >
              Xác nhận đặt lại
            </Button>
          </>
        }
      >
        <Field label="Mật khẩu tạm mới" hint="Tối thiểu 12 ký tự">
          <input
            className="input"
            type="password"
            value={resetPassword}
            onChange={(event) => setResetPassword(event.target.value)}
          />
        </Field>
      </Modal>
    </>
  );
}

export function OwnerRoomsPage() {
  const queryClient = useQueryClient();
  const commands = useCommandIntent();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<components['schemas']['Room'] | null>(null);
  const [defaultProductId, setDefaultProductId] = useState('');
  const [form, setForm] = useState({
    name: '',
    roomType: 'STANDARD' as components['schemas']['RoomType'],
    hourlyRateVnd: '0',
    active: true,
    defaults: [] as components['schemas']['RoomDefaultProduct'][],
  });
  const [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['rooms', 'admin'],
    queryFn: async () => requireData(await api.GET('/rooms')),
  });
  const products = useQuery({
    queryKey: ['products', 'room-defaults'],
    queryFn: ({ signal }) => listAllProducts({ active: true }, signal),
  });
  const save = async () => {
    try {
      await commands.execute(
        editing ? `save-room:${editing.id}` : 'create-room',
        async (idempotencyKey) => {
          if (editing)
            return requireData(
              await api.PATCH('/rooms/{roomId}', {
                params: {
                  path: { roomId: editing.id },
                  header: commandHeaders({
                    idempotent: true,
                    idempotencyKey,
                    version: editing.version,
                  }),
                },
                body: form,
              }),
            );
          return requireData(
            await api.POST('/rooms', {
              params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
              body: form,
            }),
          );
        },
      );
      setOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggle = async (room: components['schemas']['Room']) => {
    try {
      await commands.execute(`toggle-room:${room.id}:${!room.active}`, async (idempotencyKey) =>
        requireData(
          await api.PATCH('/rooms/{roomId}', {
            params: {
              path: { roomId: room.id },
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: room.version,
              }),
            },
            body: {
              name: room.name,
              roomType: room.roomType,
              hourlyRateVnd: room.hourlyRateVnd,
              active: !room.active,
              ...(room.note !== undefined ? { note: room.note } : {}),
              defaults: room.defaults,
            },
          }),
        ),
      );
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const maintenance = async (room: components['schemas']['Room']) => {
    try {
      await commands.execute(`maintenance:${room.id}:${room.state}`, async (idempotencyKey) =>
        requireData(
          await api.POST('/rooms/{roomId}/maintenance', {
            params: {
              path: { roomId: room.id },
              header: commandHeaders({
                idempotent: true,
                idempotencyKey,
                version: room.version,
              }),
            },
            body: {
              enabled: room.state !== 'MAINTENANCE',
              note: room.state === 'MAINTENANCE' ? null : 'Bảo trì theo yêu cầu Owner',
            },
          }),
        ),
      );
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const beginCreate = () => {
    setEditing(null);
    setForm({ name: '', roomType: 'STANDARD', hourlyRateVnd: '0', active: true, defaults: [] });
    setOpen(true);
  };
  const beginEdit = (room: components['schemas']['Room']) => {
    setEditing(room);
    setForm({
      name: room.name,
      roomType: room.roomType,
      hourlyRateVnd: room.hourlyRateVnd,
      active: room.active,
      defaults: room.defaults,
    });
    setOpen(true);
  };
  const addDefault = () => {
    const product = products.data?.data?.find((row) => row.id === defaultProductId);
    const unit = product?.units.find((row) => row.active && row.canAllocateToRoom);
    if (!product || !unit || form.defaults.some((row) => row.productId === product.id)) return;
    setForm({
      ...form,
      defaults: [
        ...form.defaults,
        { productId: product.id, productUnitId: unit.id, quantity: '1' },
      ],
    });
  };
  const moveDefault = (index: number, offset: -1 | 1) => {
    setForm((current) => {
      const target = index + offset;
      const entry = current.defaults[index];
      if (!entry || target < 0 || target >= current.defaults.length) return current;
      const defaults = [...current.defaults];
      defaults.splice(index, 1);
      defaults.splice(target, 0, entry);
      return { ...current, defaults };
    });
  };
  if (query.isPending || products.isPending) return <LoadingState />;
  if (query.error || products.error)
    return <ErrorState message={problemMessage(query.error ?? products.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Master data"
        title="Phòng hát"
        description="Cấu hình giá cố định, sản phẩm mặc định và soft-disable."
        actions={
          <Button className="button-primary" onClick={beginCreate}>
            Thêm phòng
          </Button>
        }
      />
      {notice ? <div className="form-alert page-alert">{notice}</div> : null}
      <div className="room-admin-grid">
        {(query.data.data ?? []).map((room) => (
          <Card key={room.id} className="room-admin-card">
            <div>
              <h2>{room.name}</h2>
              <StatusChip state={room.state}>{roomStateLabel(room.state)}</StatusChip>
            </div>
            <p>
              {room.roomType} · {formatMoney(room.hourlyRateVnd)}
            </p>
            <small>
              {room.defaults.length} sản phẩm mặc định · v{room.version}
            </small>
            <div>
              <Button className="button-ghost button-small" onClick={() => beginEdit(room)}>
                Chỉnh sửa
              </Button>
              <Button
                className="button-secondary button-small"
                onClick={() => void maintenance(room)}
                disabled={commands.isPending}
              >
                {room.state === 'MAINTENANCE' ? 'Kết thúc bảo trì' : 'Bảo trì'}
              </Button>
              <Button
                className={
                  room.active ? 'button-danger button-small' : 'button-secondary button-small'
                }
                onClick={() => void toggle(room)}
                disabled={commands.isPending}
              >
                {room.active ? 'Soft-disable' : 'Kích hoạt'}
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <Modal
        open={open}
        title={editing ? `Chỉnh sửa ${editing.name}` : 'Thêm phòng hát'}
        description="Giá và hàng mặc định chỉ áp dụng cho phiên mở sau khi cấu hình được lưu."
        onClose={() => setOpen(false)}
        busy={commands.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button
              className="button-primary"
              onClick={() => void save()}
              disabled={commands.isPending}
            >
              {commands.isPending ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo phòng'}
            </Button>
          </>
        }
      >
        <Field label="Tên phòng">
          <input
            className="input"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Loại phòng">
          <select
            className="input"
            value={form.roomType}
            onChange={(e) =>
              setForm({ ...form, roomType: e.target.value as components['schemas']['RoomType'] })
            }
          >
            <option value="STANDARD">STANDARD</option>
            <option value="VIP">VIP</option>
          </select>
        </Field>
        <Field label="Giá phòng / giờ (VND)">
          <input
            className="input"
            inputMode="numeric"
            value={form.hourlyRateVnd}
            onChange={(e) => setForm({ ...form, hourlyRateVnd: e.target.value })}
          />
        </Field>
        <Field label="Sản phẩm mặc định" hint="Chọn sản phẩm có đơn vị được phép cấp vào phòng">
          <div className="inline-form">
            <select
              className="input"
              value={defaultProductId}
              onChange={(event) => setDefaultProductId(event.target.value)}
            >
              <option value="">Chọn sản phẩm</option>
              {products.data?.data?.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
            <Button
              className="button-secondary"
              type="button"
              onClick={addDefault}
              disabled={commands.isPending || !defaultProductId}
            >
              Thêm
            </Button>
          </div>
        </Field>
        <ol className="my-3 grid gap-2" aria-label="Thứ tự sản phẩm mặc định">
          {form.defaults.map((row, index) => {
            const name =
              products.data?.data?.find((product) => product.id === row.productId)?.name ??
              'Sản phẩm';
            return (
              <li
                key={row.productId}
                className="grid items-center gap-2 rounded-lg border border-[var(--line)] p-2 sm:grid-cols-[minmax(0,1fr)_5rem_auto]"
              >
                <span className="wrap-anywhere">
                  <span className="mr-2 tabular-nums text-[var(--muted)]">{index + 1}.</span>
                  {name}
                </span>
                <input
                  className="input"
                  inputMode="numeric"
                  aria-label={`Số lượng ${name}`}
                  value={row.quantity}
                  disabled={commands.isPending}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      defaults: form.defaults.map((item) =>
                        item.productId === row.productId
                          ? { ...item, quantity: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
                <div className="flex flex-wrap gap-1">
                  <Button
                    className="button-secondary button-small"
                    onClick={() => moveDefault(index, -1)}
                    disabled={commands.isPending || index === 0}
                    aria-label={`Đưa ${name} lên`}
                  >
                    Lên
                  </Button>
                  <Button
                    className="button-secondary button-small"
                    onClick={() => moveDefault(index, 1)}
                    disabled={commands.isPending || index === form.defaults.length - 1}
                    aria-label={`Đưa ${name} xuống`}
                  >
                    Xuống
                  </Button>
                  <Button
                    className="button-ghost button-small"
                    type="button"
                    disabled={commands.isPending}
                    aria-label={`Bỏ ${name} khỏi danh sách mặc định`}
                    onClick={() =>
                      setForm({
                        ...form,
                        defaults: form.defaults.filter((item) => item.productId !== row.productId),
                      })
                    }
                  >
                    Bỏ
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
        {notice ? <div className="form-alert">{notice}</div> : null}
      </Modal>
    </>
  );
}

export function OwnerCatalogPage() {
  const queryClient = useQueryClient();
  const commands = useCommandIntent();
  const [tab, setTab] = useState<'products' | 'categories' | 'units'>('products');
  const [modal, setModal] = useState<'product' | 'category' | 'unit' | null>(null);
  const [notice, setNotice] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [caseUnitId, setCaseUnitId] = useState('');
  const [caseSize, setCaseSize] = useState('');
  const [repacking, setRepacking] = useState<components['schemas']['Product'] | null>(null);
  const [newSize, setNewSize] = useState('');
  const [pricing, setPricing] = useState<components['schemas']['Product'] | null>(null);
  const [newPrice, setNewPrice] = useState('');
  const [unit, setUnit] = useState({ code: '', name: '' });
  const [product, setProduct] = useState({
    sku: '',
    name: '',
    categoryId: '',
    baseUnitId: '',
    salePricePerBaseUnitVnd: '0',
    stockPolicy: 'NOT_TRACKED' as components['schemas']['StockPolicy'],
  });
  const beer = product.stockPolicy === 'BEER_SEALED_CASE';
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: async () => requireData(await api.GET('/categories')),
  });
  const units = useQuery({
    queryKey: ['units'],
    queryFn: async () => requireData(await api.GET('/units')),
  });
  const products = useQuery({
    queryKey: ['products', 'owner'],
    queryFn: ({ signal }) => listAllProducts({}, signal),
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['categories'] });
    void queryClient.invalidateQueries({ queryKey: ['units'] });
    void queryClient.invalidateQueries({ queryKey: ['products'] });
  };
  const create = async () => {
    setNotice('');
    try {
      if (!modal) return;
      await commands.execute(`create-${modal}`, async (idempotencyKey) => {
        if (modal === 'category')
          return requireData(
            await api.POST('/categories', {
              params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
              body: { name: categoryName, active: true },
            }),
          );
        if (modal === 'unit')
          return requireData(
            await api.POST('/units', {
              params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
              body: { ...unit, active: true },
            }),
          );
        return requireData(
          await api.POST('/products', {
            params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
            body: {
              ...product,
              active: true,
              units: [
                {
                  unitId: product.baseUnitId,
                  factorToBase: '1',
                  base: true,
                  canAllocateToRoom: !beer,
                  sealedPackage: false,
                  active: true,
                },
                ...(beer
                  ? [
                      {
                        unitId: caseUnitId,
                        factorToBase: caseSize,
                        base: false,
                        canAllocateToRoom: true,
                        sealedPackage: true,
                        active: true,
                      },
                    ]
                  : []),
              ],
            },
          }),
        );
      });
      setModal(null);
      invalidate();
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggleCategory = async (row: components['schemas']['ProductCategory']) => {
    try {
      await commands.execute(`toggle-category:${row.id}:${!row.active}`, async (idempotencyKey) =>
        requireData(
          await api.PATCH('/categories/{categoryId}', {
            params: {
              path: { categoryId: row.id },
              header: commandHeaders({ idempotent: true, idempotencyKey, version: row.version }),
            },
            body: { name: row.name, active: !row.active },
          }),
        ),
      );
      invalidate();
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggleUnit = async (row: components['schemas']['Unit']) => {
    try {
      await commands.execute(`toggle-unit:${row.id}:${!row.active}`, async (idempotencyKey) =>
        requireData(
          await api.PATCH('/units/{unitId}', {
            params: {
              path: { unitId: row.id },
              header: commandHeaders({ idempotent: true, idempotencyKey, version: row.version }),
            },
            body: { code: row.code, name: row.name, active: !row.active },
          }),
        ),
      );
      invalidate();
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const updateProduct = async (
    row: components['schemas']['Product'],
    change: { active: boolean } | { size: string } | { price: string },
  ) => {
    const size = 'size' in change ? change.size : undefined;
    try {
      await commands.execute(
        `product:${row.id}:${row.version}:${JSON.stringify(change)}`,
        async (idempotencyKey) =>
          requireData(
            await api.PATCH('/products/{productId}', {
              params: {
                path: { productId: row.id },
                header: commandHeaders({ idempotent: true, idempotencyKey, version: row.version }),
              },
              body: {
                sku: row.sku,
                name: row.name,
                categoryId: row.categoryId,
                baseUnitId: row.baseUnitId,
                salePricePerBaseUnitVnd:
                  'price' in change ? change.price : row.salePricePerBaseUnitVnd,
                stockPolicy: row.stockPolicy,
                active: 'active' in change ? change.active : row.active,
                units: row.units.map((item) => ({
                  unitId: item.unitId,
                  factorToBase:
                    size && item.active && item.sealedPackage ? size : item.factorToBase,
                  base: item.base,
                  canAllocateToRoom: item.canAllocateToRoom,
                  sealedPackage: item.sealedPackage,
                  active: item.active,
                })),
              },
            }),
          ),
      );
      setRepacking(null);
      setPricing(null);
      setNotice('');
      invalidate();
    } catch (error) {
      if (problemCode(error) === 'VERSION_MISMATCH') {
        setPricing(null);
        setRepacking(null);
        invalidate();
      }
      setNotice(
        size && problemCode(error) === 'INVALID_PRODUCT_UNIT'
          ? 'Không thể đổi quy cách. Kiểm tra số lon và tồn ở kho chính, phòng. Nếu bán song song, hãy tạo mã sản phẩm mới.'
          : problemMessage(error),
      );
    }
  };
  if (categories.isPending || units.isPending || products.isPending) return <LoadingState />;
  return (
    <>
      <PageHeader
        eyebrow="Danh mục bán hàng"
        title="Sản phẩm, nhóm và đơn vị"
        description="Mọi giá tiền được gửi và hiển thị dưới dạng chuỗi VND chính xác."
        actions={
          <Button
            className="button-primary"
            onClick={() =>
              setModal(tab === 'products' ? 'product' : tab === 'categories' ? 'category' : 'unit')
            }
          >
            Thêm mới
          </Button>
        }
      />
      {notice ? <div className="form-alert page-alert">{notice}</div> : null}
      <div className="filter-tabs compact">
        {(['products', 'categories', 'units'] as const).map((value) => (
          <button
            key={value}
            className={tab === value ? 'active' : ''}
            onClick={() => setTab(value)}
          >
            {value === 'products' ? 'Sản phẩm' : value === 'categories' ? 'Nhóm hàng' : 'Đơn vị'}
          </button>
        ))}
      </div>
      <Card className="table-card">
        <TableScroll label="Danh mục">
          <table className="data-table">
            <thead>
              <tr>
                {tab === 'products' ? (
                  <>
                    <th>SKU</th>
                    <th>Sản phẩm</th>
                    <th>Giá</th>
                    <th>Chính sách kho</th>
                    <th>Trạng thái</th>
                    <th />
                  </>
                ) : (
                  <>
                    <th>Mã</th>
                    <th>Tên</th>
                    <th>Trạng thái</th>
                    <th />
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {tab === 'products'
                ? products.data?.data?.map((row) => (
                    <tr key={row.id}>
                      <td>{row.sku}</td>
                      <td>
                        <strong>{row.name}</strong>
                      </td>
                      <td>
                        <Money value={row.salePricePerBaseUnitVnd} />
                      </td>
                      <td>{row.stockPolicy}</td>
                      <td>
                        <StatusChip state={row.active ? 'active' : 'disabled'}>
                          {row.active ? 'Hoạt động' : 'Đã tắt'}
                        </StatusChip>
                      </td>
                      <td>
                        <Button
                          className="button-ghost button-small"
                          onClick={() => void updateProduct(row, { active: !row.active })}
                          disabled={commands.isPending}
                        >
                          {row.active ? 'Tắt' : 'Bật'}
                        </Button>
                        <Button
                          className="button-secondary button-small"
                          disabled={commands.isPending}
                          onClick={() => {
                            setNotice('');
                            setNewPrice(row.salePricePerBaseUnitVnd);
                            setPricing(row);
                          }}
                        >
                          Sửa giá
                        </Button>
                        {row.stockPolicy === 'BEER_SEALED_CASE' && (
                          <Button
                            className="button-secondary button-small"
                            onClick={() => {
                              setNotice('');
                              setNewSize(
                                row.units.find((entry) => entry.active && entry.sealedPackage)
                                  ?.factorToBase ?? '',
                              );
                              setRepacking(row);
                            }}
                          >
                            Đổi quy cách
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                : tab === 'categories'
                  ? categories.data?.data?.map((row) => (
                      <tr key={row.id}>
                        <td>#{row.version}</td>
                        <td>
                          <strong>{row.name}</strong>
                        </td>
                        <td>{row.active ? 'Hoạt động' : 'Đã tắt'}</td>
                        <td>
                          <Button
                            className="button-ghost button-small"
                            onClick={() => void toggleCategory(row)}
                            disabled={commands.isPending}
                          >
                            {row.active ? 'Tắt' : 'Bật'}
                          </Button>
                        </td>
                      </tr>
                    ))
                  : units.data?.data?.map((row) => (
                      <tr key={row.id}>
                        <td>{row.code}</td>
                        <td>
                          <strong>{row.name}</strong>
                        </td>
                        <td>{row.active ? 'Hoạt động' : 'Đã tắt'}</td>
                        <td>
                          <Button
                            className="button-ghost button-small"
                            onClick={() => void toggleUnit(row)}
                            disabled={commands.isPending}
                          >
                            {row.active ? 'Tắt' : 'Bật'}
                          </Button>
                        </td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
      <Modal
        open={Boolean(modal)}
        title={
          modal === 'product'
            ? 'Thêm sản phẩm'
            : modal === 'category'
              ? 'Thêm nhóm hàng'
              : 'Thêm đơn vị'
        }
        onClose={() => setModal(null)}
        busy={commands.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setModal(null)}>
              Hủy
            </Button>
            <Button
              className="button-primary"
              onClick={() => void create()}
              disabled={
                commands.isPending ||
                (modal === 'product' &&
                  beer &&
                  (!caseUnitId ||
                    caseUnitId === product.baseUnitId ||
                    !/^[1-9][0-9]*$/.test(caseSize)))
              }
            >
              {commands.isPending ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </>
        }
      >
        {modal === 'category' ? (
          <Field label="Tên nhóm">
            <input
              className="input"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
            />
          </Field>
        ) : modal === 'unit' ? (
          <>
            <Field label="Mã đơn vị">
              <input
                className="input"
                value={unit.code}
                onChange={(e) => setUnit({ ...unit, code: e.target.value })}
              />
            </Field>
            <Field label="Tên đơn vị">
              <input
                className="input"
                value={unit.name}
                onChange={(e) => setUnit({ ...unit, name: e.target.value })}
              />
            </Field>
          </>
        ) : (
          <>
            <Field label="SKU">
              <input
                className="input"
                value={product.sku}
                onChange={(e) => setProduct({ ...product, sku: e.target.value })}
              />
            </Field>
            <Field label="Tên sản phẩm">
              <input
                className="input"
                value={product.name}
                onChange={(e) => setProduct({ ...product, name: e.target.value })}
              />
            </Field>
            <Field label="Nhóm hàng">
              <select
                className="input"
                value={product.categoryId}
                onChange={(e) => setProduct({ ...product, categoryId: e.target.value })}
              >
                <option value="">Chọn nhóm</option>
                {categories.data?.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Đơn vị cơ sở">
              <select
                className="input"
                value={product.baseUnitId}
                onChange={(e) => setProduct({ ...product, baseUnitId: e.target.value })}
              >
                <option value="">Chọn đơn vị</option>
                {units.data?.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Giá / đơn vị cơ sở">
              <input
                className="input"
                inputMode="numeric"
                value={product.salePricePerBaseUnitVnd}
                onChange={(e) =>
                  setProduct({ ...product, salePricePerBaseUnitVnd: e.target.value })
                }
              />
            </Field>
            <Field label="Chính sách kho">
              <select
                className="input"
                value={product.stockPolicy}
                onChange={(e) =>
                  setProduct({
                    ...product,
                    stockPolicy: e.target.value as components['schemas']['StockPolicy'],
                  })
                }
              >
                {[
                  'NOT_TRACKED',
                  'NON_RETURNABLE',
                  'RETURN_UNOPENED_TO_MAIN',
                  'BEER_SEALED_CASE',
                ].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            {beer && (
              <>
                <Field label="Đơn vị thùng nguyên">
                  <select
                    className="input"
                    value={caseUnitId}
                    onChange={(event) => setCaseUnitId(event.target.value)}
                  >
                    <option value="">Chọn đơn vị đóng gói</option>
                    {units.data?.data
                      ?.filter((row) => row.active && row.id !== product.baseUnitId)
                      .map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field
                  label="Số đơn vị cơ sở mỗi thùng"
                  hint="Dùng mã sản phẩm riêng để bán song song hai quy cách."
                >
                  <input
                    className="input"
                    inputMode="numeric"
                    value={caseSize}
                    onChange={(event) => setCaseSize(event.target.value)}
                  />
                </Field>
              </>
            )}
          </>
        )}
        {notice ? <div className="form-alert">{notice}</div> : null}
      </Modal>
      <Modal
        open={Boolean(repacking)}
        title="Đổi quy cách thùng"
        onClose={() => setRepacking(null)}
        busy={commands.isPending}
        footer={
          <Button
            className="button-primary"
            disabled={commands.isPending || !/^[1-9][0-9]*$/.test(newSize)}
            onClick={() => repacking && void updateProduct(repacking, { size: newSize })}
          >
            Lưu quy cách
          </Button>
        }
      >
        <Field
          label="Số đơn vị cơ sở mỗi thùng"
          hint={`${repacking?.sku ?? ''} · Kho chính và phòng phải hết bia quy cách cũ.`}
        >
          <input
            className="input"
            inputMode="numeric"
            value={newSize}
            onChange={(event) => setNewSize(event.target.value)}
          />
        </Field>
        {notice && (
          <p className="form-alert" role="alert">
            {notice}
          </p>
        )}
      </Modal>
      <Modal
        open={Boolean(pricing)}
        title="Sửa giá bán"
        onClose={() => setPricing(null)}
        busy={commands.isPending}
        footer={
          <Button
            className="button-primary"
            disabled={
              commands.isPending ||
              !/^(0|[1-9][0-9]*)$/.test(newPrice) ||
              newPrice === pricing?.salePricePerBaseUnitVnd
            }
            onClick={() => pricing && void updateProduct(pricing, { price: newPrice })}
          >
            Lưu giá
          </Button>
        }
      >
        <Field
          label="Giá mới mỗi đơn vị cơ sở (₫)"
          hint={
            pricing
              ? `${pricing.name} · Giá hiện tại ${formatMoney(pricing.salePricePerBaseUnitVnd)}`
              : undefined
          }
        >
          <input
            className="input"
            inputMode="numeric"
            value={newPrice}
            onChange={(event) => setNewPrice(event.target.value)}
          />
        </Field>
        {notice && (
          <p className="form-alert" role="alert">
            {notice}
          </p>
        )}
      </Modal>
    </>
  );
}

export function OwnerInventoryPage() {
  const queryClient = useQueryClient();
  const commands = useCommandIntent();
  const [action, setAction] = useState<'purchase' | 'adjust' | null>(null);
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');
  const [movementCursors, setMovementCursors] = useState<(string | undefined)[]>([undefined]);
  const movementCursor = movementCursors.at(-1);
  const [selectedMovement, setSelectedMovement] = useState<
    components['schemas']['InventoryMovement'] | null
  >(null);
  const [form, setForm] = useState({
    productId: '',
    productUnitId: '',
    quantity: '1',
    quantityBaseUnits: '0',
    reason: '',
    location: 'MAIN_STOCK' as 'MAIN_STOCK' | 'LOOSE_STOCK',
    movementType: 'STOCKTAKE_ADJUSTMENT' as
      'INTERNAL_USE' | 'DAMAGE' | 'LOSS' | 'STOCKTAKE_ADJUSTMENT',
  });
  const [notice, setNotice] = useState('');
  const balances = useQuery({
    queryKey: ['inventory', 'balances'],
    queryFn: async () => requireData(await api.GET('/inventory/balances')),
  });
  const products = useQuery({
    queryKey: ['products', 'inventory'],
    queryFn: ({ signal }) => listAllProducts({ active: true }, signal),
  });
  const movements = useQuery({
    queryKey: ['inventory', 'movements', movementTypeFilter, movementCursor],
    queryFn: async () =>
      requireData(
        await api.GET('/inventory/movements', {
          params: {
            query: {
              limit: 20,
              ...(movementCursor ? { cursor: movementCursor } : {}),
              ...(movementTypeFilter === 'ALL'
                ? {}
                : {
                    movementType:
                      movementTypeFilter as components['schemas']['InventoryMovementType'],
                  }),
            },
          },
        }),
      ),
  });
  const users = useQuery({
    queryKey: ['users', 'inventory-actors'],
    queryFn: async () => requireData(await api.GET('/users')),
  });
  const selected = products.data?.data.find((item) => item.id === form.productId);
  const submit = async () => {
    setNotice('');
    try {
      if (!action) return;
      await commands.execute(`inventory-${action}:${form.productId}`, async (idempotencyKey) => {
        if (action === 'purchase')
          return requireData(
            await api.POST('/inventory/purchases', {
              params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
              body: {
                productId: form.productId,
                productUnitId: form.productUnitId,
                quantity: form.quantity,
                reason: form.reason,
              },
            }),
          );
        return requireData(
          await api.POST('/inventory/adjustments', {
            params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
            body: {
              productId: form.productId,
              location: form.location,
              movementType: form.movementType,
              quantityBaseUnits: form.quantityBaseUnits,
              reason: form.reason,
            },
          }),
        );
      });
      setAction(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  if (balances.isPending || products.isPending || movements.isPending || users.isPending)
    return <LoadingState />;
  if (balances.error || products.error || movements.error || users.error)
    return (
      <ErrorState
        message={problemMessage(balances.error || products.error || movements.error || users.error)}
      />
    );
  return (
    <>
      <PageHeader
        eyebrow="Ledger inventory"
        title="Quản trị tồn kho"
        description="Điều chỉnh stocktake dùng signed delta; mọi lệnh có idempotency và lý do."
        actions={
          <>
            <Button className="button-secondary" onClick={() => setAction('adjust')}>
              Điều chỉnh
            </Button>
            <Button className="button-primary" onClick={() => setAction('purchase')}>
              Nhập hàng
            </Button>
          </>
        }
      />
      {notice ? <div className="form-alert page-alert">{notice}</div> : null}
      <div className="metric-grid">
        {balances.data?.data?.slice(0, 4).map((row) => (
          <Card key={row.productId}>
            <span>{row.productName}</span>
            <strong>{row.mainStockBaseUnits}</strong>
            <small>kho chính · {row.roomAllocatedBaseUnits} tại phòng</small>
          </Card>
        ))}
      </div>
      <div className="toolbar-row">
        <label className="field compact-field">
          <span className="field-label">Lọc loại movement</span>
          <select
            className="input compact-select"
            value={movementTypeFilter}
            onChange={(event) => {
              setMovementTypeFilter(event.target.value);
              setMovementCursors([undefined]);
            }}
          >
            <option value="ALL">Tất cả</option>
            {[
              'PURCHASE_IN',
              'ALLOCATE_TO_ROOM',
              'RETURN_TO_MAIN',
              'RETURN_TO_LOOSE',
              'SALE',
              'INTERNAL_USE',
              'DAMAGE',
              'LOSS',
              'STOCKTAKE_ADJUSTMENT',
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      <Card className="table-card">
        <TableScroll label="Sổ biến động kho">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Loại</th>
                <th>Sản phẩm</th>
                <th>Số lượng</th>
                <th>Điểm đi → đến</th>
                <th>Thời gian</th>
                <th>Audit</th>
              </tr>
            </thead>
            <tbody>
              {movements.data?.data.map((movement) => (
                <tr
                  key={movement.id}
                  onClick={() => setSelectedMovement(movement)}
                  className="clickable-row"
                >
                  <td>#{movement.movementNo}</td>
                  <td>{inventoryMovementLabel(movement.movementType)}</td>
                  <td>
                    {products.data?.data.find((product) => product.id === movement.productId)
                      ?.name ?? 'Sản phẩm không còn hoạt động'}
                  </td>
                  <td>{movement.quantityBaseUnits}</td>
                  <td>
                    {inventoryLocationLabel(movement.fromLocation)} →{' '}
                    {inventoryLocationLabel(movement.toLocation)}
                  </td>
                  <td>{formatDateTime(movement.occurredAt)}</td>
                  <td>
                    <button
                      type="button"
                      className="button-link"
                      onClick={() => setSelectedMovement(movement)}
                      aria-label={`Mở audit movement ${movement.movementNo}`}
                    >
                      Chi tiết
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
      <div className="page-actions">
        <Button
          className="button-secondary"
          disabled={movementCursors.length === 1 || movements.isFetching}
          onClick={() => setMovementCursors((current) => current.slice(0, -1))}
        >
          Trang trước
        </Button>
        <Button
          className="button-secondary"
          disabled={!movements.data?.page.nextCursor || movements.isFetching}
          onClick={() =>
            setMovementCursors((current) => [
              ...current,
              movements.data?.page.nextCursor ?? undefined,
            ])
          }
        >
          Trang sau
        </Button>
      </div>
      <Modal
        open={Boolean(selectedMovement)}
        title={selectedMovement ? `Movement #${selectedMovement.movementNo}` : 'Chi tiết movement'}
        description="Dữ liệu audit đã được lưu cùng movement; không thể sửa hoặc xóa."
        onClose={() => setSelectedMovement(null)}
        footer={
          <Button className="button-secondary" onClick={() => setSelectedMovement(null)}>
            Đóng
          </Button>
        }
      >
        {selectedMovement ? (
          <dl className="detail-list">
            <div>
              <dt>Loại</dt>
              <dd>{inventoryMovementLabel(selectedMovement.movementType)}</dd>
            </div>
            <div>
              <dt>Product</dt>
              <dd>
                {products.data?.data.find((product) => product.id === selectedMovement.productId)
                  ?.name ?? selectedMovement.productId}
              </dd>
            </div>
            <div>
              <dt>Actor</dt>
              <dd>
                {users.data?.data.find((user) => user.id === selectedMovement.actorUserId)
                  ?.displayName ??
                  (selectedMovement.actorUserId ? 'Tài khoản lịch sử' : 'Hệ thống')}
              </dd>
            </div>
            <div>
              <dt>Request</dt>
              <dd>{selectedMovement.requestId}</dd>
            </div>
            <div>
              <dt>Invoice</dt>
              <dd>{selectedMovement.invoiceId || '—'}</dd>
            </div>
            <div>
              <dt>Session nguồn/đích</dt>
              <dd>
                {selectedMovement.fromSessionId || '—'} → {selectedMovement.toSessionId || '—'}
              </dd>
            </div>
            <div>
              <dt>Balance nguồn</dt>
              <dd>
                {selectedMovement.sourceBalanceBefore || '—'} →{' '}
                {selectedMovement.sourceBalanceAfter || '—'}
              </dd>
            </div>
            <div>
              <dt>Balance đích</dt>
              <dd>
                {selectedMovement.destinationBalanceBefore || '—'} →{' '}
                {selectedMovement.destinationBalanceAfter || '—'}
              </dd>
            </div>
            <div>
              <dt>Lý do</dt>
              <dd>{selectedMovement.reason || '—'}</dd>
            </div>
          </dl>
        ) : null}
      </Modal>
      <Modal
        open={Boolean(action)}
        title={action === 'purchase' ? 'Ghi nhận nhập hàng' : 'Điều chỉnh tồn kho'}
        description={
          action === 'adjust'
            ? 'STOCKTAKE_ADJUSTMENT chấp nhận signed delta; số dư không được âm.'
            : 'Số lượng mua là số nguyên dương theo đơn vị chọn.'
        }
        onClose={() => setAction(null)}
        busy={commands.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setAction(null)}>
              Hủy
            </Button>
            <Button
              className="button-primary"
              onClick={() => void submit()}
              disabled={commands.isPending || !form.productId || !form.reason.trim()}
            >
              {commands.isPending ? 'Đang ghi nhận…' : 'Xác nhận'}
            </Button>
          </>
        }
      >
        <Field label="Sản phẩm">
          <select
            className="input"
            value={form.productId}
            onChange={(e) => {
              const productId = e.target.value;
              const item = products.data?.data.find((p) => p.id === productId);
              setForm({ ...form, productId, productUnitId: item?.units[0]?.id || '' });
            }}
          >
            <option value="">Chọn sản phẩm</option>
            {products.data?.data.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        {action === 'purchase' ? (
          <>
            <Field label="Đơn vị">
              <select
                className="input"
                value={form.productUnitId}
                onChange={(e) => setForm({ ...form, productUnitId: e.target.value })}
              >
                {selected?.units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.unitName} × {unit.factorToBase}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Số lượng">
              <input
                className="input"
                inputMode="numeric"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              />
            </Field>
          </>
        ) : (
          <>
            <Field label="Vị trí">
              <select
                className="input"
                value={form.location}
                onChange={(e) =>
                  setForm({ ...form, location: e.target.value as typeof form.location })
                }
              >
                <option>MAIN_STOCK</option>
                <option>LOOSE_STOCK</option>
              </select>
            </Field>
            <Field label="Loại movement">
              <select
                className="input"
                value={form.movementType}
                onChange={(e) =>
                  setForm({ ...form, movementType: e.target.value as typeof form.movementType })
                }
              >
                {['STOCKTAKE_ADJUSTMENT', 'INTERNAL_USE', 'DAMAGE', 'LOSS'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <Field label="Signed quantity">
              <input
                className="input"
                value={form.quantityBaseUnits}
                onChange={(e) => setForm({ ...form, quantityBaseUnits: e.target.value })}
              />
            </Field>
          </>
        )}
        <Field label="Lý do">
          <textarea
            className="input textarea"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
        </Field>
        {notice ? <div className="form-alert">{notice}</div> : null}
      </Modal>
    </>
  );
}

export function OwnerFeaturesPage() {
  const queryClient = useQueryClient();
  const commands = useCommandIntent();
  const [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['settings', 'features'],
    queryFn: async () => requireData(await api.GET('/settings/feature-flags')),
  });
  const toggle = async (flag: components['schemas']['FeatureFlag']) => {
    try {
      await commands.execute(`feature:${flag.key}:${!flag.enabled}`, async (idempotencyKey) =>
        requireData(
          await api.PUT('/settings/feature-flags/{key}', {
            params: {
              path: { key: flag.key },
              header: commandHeaders({ idempotent: true, idempotencyKey, version: flag.version }),
            },
            body: { enabled: !flag.enabled, config: flag.config },
          }),
        ),
      );
      void queryClient.invalidateQueries({ queryKey: ['settings', 'features'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Cấu hình an toàn"
        title="Tính năng hệ thống"
        description="Năm cờ mặc định tắt; thay đổi có optimistic version."
      />
      {notice ? <div className="form-alert page-alert">{notice}</div> : null}
      <div className="settings-grid">
        {(query.data.data ?? []).map((flag) => (
          <Card key={flag.key} className="setting-card">
            <div>
              <strong>{flag.key}</strong>
              <small>Version {flag.version}</small>
            </div>
            <button
              className={`toggle ${flag.enabled ? 'on' : ''}`}
              onClick={() => void toggle(flag)}
              disabled={commands.isPending}
              aria-label={`Đổi ${flag.key}`}
            >
              <span />
            </button>
          </Card>
        ))}
      </div>
    </>
  );
}

export function OwnerSurchargesPage() {
  const queryClient = useQueryClient();
  const commands = useCommandIntent();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    name: '',
    startDate: '',
    endDate: '',
    rateBps: 0,
    priority: 0,
    active: true,
  });
  const query = useQuery({
    queryKey: ['settings', 'surcharges'],
    queryFn: async () => requireData(await api.GET('/settings/surcharge-rules')),
  });
  const create = async () => {
    try {
      await commands.execute('create-surcharge', async (idempotencyKey) =>
        requireData(
          await api.POST('/settings/surcharge-rules', {
            params: { header: commandHeaders({ idempotent: true, idempotencyKey }) },
            body: form,
          }),
        ),
      );
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['settings', 'surcharges'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggle = async (rule: components['schemas']['SurchargeRule']) => {
    try {
      await commands.execute(
        `toggle-surcharge:${rule.id}:${!rule.active}`,
        async (idempotencyKey) =>
          requireData(
            await api.PATCH('/settings/surcharge-rules/{ruleId}', {
              params: {
                path: { ruleId: rule.id },
                header: commandHeaders({ idempotent: true, idempotencyKey, version: rule.version }),
              },
              body: {
                name: rule.name,
                startDate: rule.startDate,
                endDate: rule.endDate,
                rateBps: rule.rateBps,
                priority: rule.priority,
                active: !rule.active,
              },
            }),
          ),
      );
      void queryClient.invalidateQueries({ queryKey: ['settings', 'surcharges'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Pricing"
        title="Phụ thu ngày đặc biệt"
        description="Database ngăn các khoảng ngày active cùng priority bị chồng lấn."
        actions={
          <Button className="button-primary" onClick={() => setOpen(true)}>
            Thêm quy tắc
          </Button>
        }
      />
      {notice ? <div className="form-alert page-alert">{notice}</div> : null}
      <Card className="table-card">
        <TableScroll label="Quy tắc phụ thu">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Khoảng ngày</th>
                <th>Tỷ lệ</th>
                <th>Ưu tiên</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(query.data.data ?? []).map((rule) => (
                <tr key={rule.id}>
                  <td>
                    <strong>{rule.name}</strong>
                  </td>
                  <td>
                    {rule.startDate} → {rule.endDate}
                  </td>
                  <td>{rule.rateBps} bps</td>
                  <td>{rule.priority}</td>
                  <td>
                    <StatusChip state={rule.active ? 'active' : 'disabled'}>
                      {rule.active ? 'Active' : 'Disabled'}
                    </StatusChip>
                  </td>
                  <td>
                    <Button
                      className="button-ghost button-small"
                      onClick={() => void toggle(rule)}
                      disabled={commands.isPending}
                    >
                      {rule.active ? 'Tắt' : 'Bật'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
      <Modal
        open={open}
        title="Thêm quy tắc phụ thu"
        onClose={() => setOpen(false)}
        busy={commands.isPending}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button
              className="button-primary"
              onClick={() => void create()}
              disabled={commands.isPending}
            >
              {commands.isPending ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </>
        }
      >
        <Field label="Tên">
          <input
            className="input"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <div className="form-grid">
          <Field label="Từ ngày">
            <input
              className="input"
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </Field>
          <Field label="Đến ngày">
            <input
              className="input"
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </Field>
          <Field label="Tỷ lệ bps">
            <input
              className="input"
              type="number"
              value={form.rateBps}
              onChange={(e) => setForm({ ...form, rateBps: e.target.valueAsNumber })}
            />
          </Field>
          <Field label="Ưu tiên">
            <input
              className="input"
              type="number"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.valueAsNumber })}
            />
          </Field>
        </div>
        {notice ? <div className="form-alert">{notice}</div> : null}
      </Modal>
    </>
  );
}

export function OwnerReportsPage() {
  const [method, setMethod] = useState<'ALL' | 'CASH' | 'BANK_TRANSFER'>('ALL');
  const [fromBusinessDate, setFromBusinessDate] = useState('');
  const [toBusinessDate, setToBusinessDate] = useState('');
  const revenue = useQuery({
    queryKey: ['reports', 'revenue', method, fromBusinessDate, toBusinessDate],
    queryFn: async () =>
      requireData(
        await api.GET('/reports/revenue', {
          params: {
            query: {
              ...(method === 'ALL' ? {} : { paymentMethod: method }),
              ...(fromBusinessDate ? { fromBusinessDate } : {}),
              ...(toBusinessDate ? { toBusinessDate } : {}),
            },
          },
        }),
      ),
  });
  const inventory = useQuery({
    queryKey: ['reports', 'inventory', fromBusinessDate, toBusinessDate],
    queryFn: async () =>
      requireData(
        await api.GET('/reports/inventory', {
          params: {
            query: {
              ...(fromBusinessDate ? { fromBusinessDate } : {}),
              ...(toBusinessDate ? { toBusinessDate } : {}),
            },
          },
        }),
      ),
  });
  return (
    <div className="owner-dashboard">
      <PageHeader
        title="Doanh thu và tồn kho"
        description="Doanh thu theo ngày kinh doanh; báo cáo hàng hóa theo đơn vị cơ sở."
      />
      <div
        className="mb-4 grid grid-cols-1 gap-3 rounded-counter border border-counter-hairline bg-white px-4 sm:grid-cols-3"
        role="group"
        aria-label="Bộ lọc báo cáo"
      >
        <Field label="Từ ngày kinh doanh">
          <input
            className="input"
            type="date"
            value={fromBusinessDate}
            onChange={(event) => setFromBusinessDate(event.target.value)}
            aria-label="Báo cáo từ ngày kinh doanh"
          />
        </Field>
        <Field label="Đến ngày kinh doanh">
          <input
            className="input"
            type="date"
            min={fromBusinessDate || undefined}
            value={toBusinessDate}
            onChange={(event) => setToBusinessDate(event.target.value)}
            aria-label="Báo cáo đến ngày kinh doanh"
          />
        </Field>
        <Field label="Phương thức thanh toán">
          <select
            className="input"
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
          >
            <option value="ALL">Mọi phương thức</option>
            <option value="CASH">Tiền mặt</option>
            <option value="BANK_TRANSFER">Chuyển khoản</option>
          </select>
        </Field>
      </div>
      {revenue.isPending || inventory.isPending ? <LoadingState label="Đang tải báo cáo…" /> : null}
      {revenue.error || inventory.error ? (
        <ErrorState
          message={problemMessage(revenue.error || inventory.error)}
          retry={() => {
            void revenue.refetch();
            void inventory.refetch();
          }}
        />
      ) : null}
      {revenue.data && !revenue.error ? (
        <>
          <div className="metric-grid owner-revenue-metrics">
            <Card>
              <span>Tổng doanh thu</span>
              <Money value={revenue.data.totalRevenueVnd} />
            </Card>
            <Card>
              <span>Tiền phòng trước làm tròn</span>
              <Money value={revenue.data.roomRevenueRawVnd} />
            </Card>
            <Card>
              <span>Tiền hàng trước làm tròn</span>
              <Money value={revenue.data.itemRevenueRawVnd} />
            </Card>
            <Card>
              <span>Hóa đơn</span>
              <strong>{revenue.data.invoiceCount}</strong>
            </Card>
          </div>
          <Card className="table-card mb-4">
            <div className="detail-card-heading">
              <div>
                <h2>Doanh thu theo ngày</h2>
                <p className="page-description">
                  {formatBusinessDate(revenue.data.fromBusinessDate)} –{' '}
                  {formatBusinessDate(revenue.data.toBusinessDate)}
                </p>
              </div>
            </div>
            {revenue.data.byBusinessDate.length ? (
              <TableScroll label="Doanh thu theo ngày kinh doanh">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Ngày kinh doanh</th>
                      <th scope="col">Doanh thu</th>
                      <th scope="col">Hóa đơn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revenue.data.byBusinessDate.map((row) => (
                      <tr key={row.businessDate}>
                        <th scope="row">
                          <time dateTime={row.businessDate}>
                            {formatBusinessDate(row.businessDate)}
                          </time>
                        </th>
                        <td>
                          <Money value={row.totalRevenueVnd} />
                        </td>
                        <td>{row.invoiceCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            ) : (
              <EmptyState
                title="Không có hóa đơn trong kỳ này"
                detail="Đổi kỳ báo cáo hoặc chọn mọi phương thức thanh toán."
              />
            )}
          </Card>
        </>
      ) : null}
      {inventory.data && !inventory.error ? (
        <Card className="table-card">
          <div className="detail-card-heading">
            <div>
              <h2>Sản phẩm bán chạy</h2>
              <p className="page-description">
                Tính theo khoảng ngày, gồm mọi phương thức thanh toán.
              </p>
            </div>
          </div>
          <TableScroll label="Báo cáo hàng hóa">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Đơn vị cơ sở</th>
                  <th>Đã bán</th>
                  <th>Chênh lệch kiểm kê</th>
                  <th>Kho chính</th>
                  <th>Kho lẻ</th>
                  <th>Tại phòng</th>
                </tr>
              </thead>
              <tbody>
                {inventory.data.topSellingProducts.map((row) => (
                  <tr key={row.productId}>
                    <td>
                      <strong>{row.productName}</strong>
                    </td>
                    <td>{row.baseUnitName}</td>
                    <td>{formatExact(row.soldBaseUnits)}</td>
                    <td>{formatExact(row.stocktakeNetBaseUnits)}</td>
                    <td>{formatExact(row.mainStockBaseUnits)}</td>
                    <td>{formatExact(row.looseStockBaseUnits)}</td>
                    <td>{formatExact(row.roomAllocatedBaseUnits)}</td>
                  </tr>
                ))}
                {inventory.data.topSellingProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7}>Chưa có sản phẩm đã bán trong kỳ này.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </TableScroll>
        </Card>
      ) : null}
    </div>
  );
}

export function OwnerAuditPage() {
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actorUserId, setActorUserId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors.at(-1);
  const users = useQuery({
    queryKey: ['users', 'audit-filter'],
    queryFn: async () => requireData(await api.GET('/users')),
  });
  const query = useQuery({
    queryKey: ['audit', action, entityType, actorUserId, fromDate, toDate, cursor],
    queryFn: async () =>
      requireData(
        await api.GET('/audit-logs', {
          params: {
            query: {
              ...(action ? { action } : {}),
              ...(entityType ? { entityType } : {}),
              ...(actorUserId ? { actorUserId } : {}),
              ...(fromDate ? { from: `${fromDate}T00:00:00.000Z` } : {}),
              ...(toDate ? { to: `${toDate}T23:59:59.999Z` } : {}),
              ...(cursor ? { cursor } : {}),
              limit: 30,
            },
          },
        }),
      ),
  });
  if (query.isPending || users.isPending) return <LoadingState />;
  if (query.error || users.error)
    return <ErrorState message={problemMessage(query.error || users.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Append-only"
        title="Nhật ký hoạt động"
        description="Audit number và identity được giữ dưới dạng chuỗi chính xác."
      />
      <div className="toolbar-row">
        <input
          className="input search-input"
          placeholder="Lọc action chính xác…"
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setCursors([undefined]);
          }}
        />
        <input
          className="input"
          placeholder="Loại entity…"
          value={entityType}
          onChange={(event) => {
            setEntityType(event.target.value);
            setCursors([undefined]);
          }}
        />
        <select
          className="input"
          value={actorUserId}
          onChange={(event) => {
            setActorUserId(event.target.value);
            setCursors([undefined]);
          }}
          aria-label="Lọc người thực hiện"
        >
          <option value="">Mọi người thực hiện</option>
          {(users.data.data ?? []).map((user) => (
            <option key={user.id} value={user.id}>
              {user.displayName}
            </option>
          ))}
        </select>
        <input
          className="input"
          type="date"
          value={fromDate}
          onChange={(event) => {
            setFromDate(event.target.value);
            setCursors([undefined]);
          }}
          aria-label="Audit từ ngày"
        />
        <input
          className="input"
          type="date"
          min={fromDate || undefined}
          value={toDate}
          onChange={(event) => {
            setToDate(event.target.value);
            setCursors([undefined]);
          }}
          aria-label="Audit đến ngày"
        />
      </div>
      <Card className="timeline-card">
        {(query.data.data ?? []).length ? (
          (query.data.data ?? []).map((log) => (
            <article className="audit-entry" key={log.id}>
              <span className="audit-number">#{log.auditNo}</span>
              <div>
                <strong>{log.action}</strong>
                <p>
                  {log.entityType} · {log.entityId || 'system'}
                </p>
                <small>
                  {formatDateTime(log.occurredAt)} · {log.actor?.displayName || log.actorType}
                </small>
              </div>
            </article>
          ))
        ) : (
          <EmptyState title="Không có log phù hợp" />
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
