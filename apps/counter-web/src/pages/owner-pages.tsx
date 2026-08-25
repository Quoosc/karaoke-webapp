import type { components } from '@karaoke/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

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
import { api, commandHeaders, problemMessage, requireData, requireOk } from '../lib/api';
import { formatDateTime, formatMoney, roomStateLabel } from '../lib/format';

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
  if (bootstrap.isPending || revenue.isPending)
    return <LoadingState label="Đang tổng hợp vận hành…" />;
  if (bootstrap.error || revenue.error)
    return <ErrorState message={problemMessage(bootstrap.error || revenue.error)} />;
  const roomCounts = bootstrap.data.rooms.reduce<Record<string, number>>((counts, card) => {
    counts[card.room.state] = (counts[card.room.state] ?? 0) + 1;
    return counts;
  }, {});
  return (
    <>
      <PageHeader
        eyebrow="Tổng quan Owner"
        title="Trung tâm giám sát"
        description={`Dữ liệu máy chủ ${formatDateTime(bootstrap.data.serverTime)}`}
      />
      <div className="metric-grid dashboard-metrics">
        <Card onClick={() => navigate('/owner/operations')}>
          <span>Đang hát</span>
          <strong>{roomCounts.IN_USE ?? 0}</strong>
          <small>phòng</small>
        </Card>
        <Card onClick={() => navigate('/owner/operations')}>
          <span>Phòng trống</span>
          <strong>{roomCounts.AVAILABLE ?? 0}</strong>
          <small>phòng</small>
        </Card>
        <Card onClick={() => navigate('/owner/operations')}>
          <span>Đang dọn</span>
          <strong>{roomCounts.CLEANING ?? 0}</strong>
          <small>phòng</small>
        </Card>
        <Card onClick={() => navigate('/owner/rooms')}>
          <span>Bảo trì</span>
          <strong>{roomCounts.MAINTENANCE ?? 0}</strong>
          <small>phòng</small>
        </Card>
      </div>
      <div className="dashboard-layout">
        <Card className="detail-card">
          <p className="eyebrow">Doanh thu kỳ hiện tại</p>
          <h2>{formatMoney(revenue.data.totalRevenueVnd)}</h2>
          <div className="split-metrics">
            <div>
              <span>Tiền mặt</span>
              <strong>{formatMoney(revenue.data.cashRevenueVnd)}</strong>
            </div>
            <div>
              <span>Chuyển khoản</span>
              <strong>{formatMoney(revenue.data.transferRevenueVnd)}</strong>
            </div>
            <div>
              <span>Hóa đơn</span>
              <strong>{revenue.data.invoiceCount}</strong>
            </div>
          </div>
          <Button className="button-secondary" onClick={() => navigate('/owner/reports')}>
            Mở báo cáo
          </Button>
        </Card>
        <Card className="detail-card">
          <p className="eyebrow">Ca vận hành</p>
          <h2>
            {bootstrap.data.currentShift
              ? `Ca #${bootstrap.data.currentShift.shiftNo}`
              : 'Chưa mở ca'}
          </h2>
          <p>
            {bootstrap.data.currentShift
              ? `Ngày kinh doanh ${bootstrap.data.currentShift.businessDate}`
              : 'Owner không bị yêu cầu mở ca và không thực hiện thao tác Thu ngân.'}
          </p>
          <Button className="button-secondary" onClick={() => navigate('/owner/shifts')}>
            Xem lịch sử ca
          </Button>
        </Card>
      </div>
    </>
  );
}

export function OwnerShiftsPage() {
  const query = useQuery({
    queryKey: ['shifts', 'history'],
    queryFn: async () =>
      requireData(await api.GET('/shifts', { params: { query: { limit: 100 } } })),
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
      <Card className="table-card">
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ca</th>
                <th>Ngày kinh doanh</th>
                <th>Mở lúc</th>
                <th>Trạng thái</th>
                <th>Tiền đầu ca</th>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

export function OwnerStaffPage() {
  const queryClient = useQueryClient();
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
      requireData(
        await api.POST('/users/cashiers', {
          params: { header: commandHeaders({ idempotent: true }) },
          body: form,
        }),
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
      requireData(
        await api.PATCH('/users/{userId}', {
          params: {
            path: { userId: user.id },
            header: commandHeaders({ idempotent: true, version: user.version }),
          },
          body: { active: !user.active },
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const reset = async () => {
    if (!resetUser) return;
    try {
      requireOk(
        await api.POST('/users/{userId}/reset-password', {
          params: {
            path: { userId: resetUser.id },
            header: commandHeaders({ idempotent: true }),
          },
          body: { newPassword: resetPassword },
        }),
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
        <div className="data-table-wrap">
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
                    <StatusChip state={user.active ? 'active' : 'disabled'}>
                      {user.active ? 'Đang hoạt động' : 'Đã tắt'}
                    </StatusChip>
                  </td>
                  <td>
                    <div className="table-actions">
                      <Button
                        className="button-ghost button-small"
                        onClick={() => setResetUser(user)}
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
                      >
                        {user.active ? 'Tắt tài khoản' : 'Kích hoạt'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Modal
        open={open}
        title="Tạo tài khoản Thu ngân"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button className="button-primary" onClick={() => void create()}>
              Tạo tài khoản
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
        footer={
          <>
            <Button className="button-secondary" onClick={() => setResetUser(null)}>
              Hủy
            </Button>
            <Button
              className="button-danger"
              onClick={() => void reset()}
              disabled={resetPassword.length < 12}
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
    queryFn: async () =>
      requireData(await api.GET('/products', { params: { query: { active: true, limit: 100 } } })),
  });
  const save = async () => {
    try {
      if (editing)
        requireData(
          await api.PATCH('/rooms/{roomId}', {
            params: {
              path: { roomId: editing.id },
              header: commandHeaders({ idempotent: true, version: editing.version }),
            },
            body: form,
          }),
        );
      else
        requireData(
          await api.POST('/rooms', {
            params: { header: commandHeaders({ idempotent: true }) },
            body: form,
          }),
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
      requireData(
        await api.PATCH('/rooms/{roomId}', {
          params: {
            path: { roomId: room.id },
            header: commandHeaders({ idempotent: true, version: room.version }),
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
      );
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const maintenance = async (room: components['schemas']['Room']) => {
    try {
      requireData(
        await api.POST('/rooms/{roomId}/maintenance', {
          params: {
            path: { roomId: room.id },
            header: commandHeaders({ idempotent: true, version: room.version }),
          },
          body: {
            enabled: room.state !== 'MAINTENANCE',
            note: room.state === 'MAINTENANCE' ? null : 'Bảo trì theo yêu cầu Owner',
          },
        }),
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
              >
                {room.state === 'MAINTENANCE' ? 'Kết thúc bảo trì' : 'Bảo trì'}
              </Button>
              <Button
                className={
                  room.active ? 'button-danger button-small' : 'button-secondary button-small'
                }
                onClick={() => void toggle(room)}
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
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button className="button-primary" onClick={() => void save()}>
              {editing ? 'Lưu thay đổi' : 'Tạo phòng'}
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
            <Button className="button-secondary" type="button" onClick={addDefault}>
              Thêm
            </Button>
          </div>
        </Field>
        <div className="compact-list">
          {form.defaults.map((row) => (
            <div key={row.productId}>
              <span>
                {products.data?.data?.find((product) => product.id === row.productId)?.name ??
                  row.productId}
              </span>
              <input
                className="input"
                inputMode="numeric"
                value={row.quantity}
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
              <Button
                className="button-ghost button-small"
                type="button"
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
          ))}
        </div>
        {notice ? <div className="form-alert">{notice}</div> : null}
      </Modal>
    </>
  );
}

export function OwnerCatalogPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'products' | 'categories' | 'units'>('products');
  const [modal, setModal] = useState<'product' | 'category' | 'unit' | null>(null);
  const [notice, setNotice] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [unit, setUnit] = useState({ code: '', name: '' });
  const [product, setProduct] = useState({
    sku: '',
    name: '',
    categoryId: '',
    baseUnitId: '',
    salePricePerBaseUnitVnd: '0',
    stockPolicy: 'NOT_TRACKED' as components['schemas']['StockPolicy'],
  });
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
    queryFn: async () =>
      requireData(await api.GET('/products', { params: { query: { limit: 100 } } })),
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['categories'] });
    void queryClient.invalidateQueries({ queryKey: ['units'] });
    void queryClient.invalidateQueries({ queryKey: ['products'] });
  };
  const create = async () => {
    setNotice('');
    try {
      if (modal === 'category')
        requireData(
          await api.POST('/categories', {
            params: { header: commandHeaders({ idempotent: true }) },
            body: { name: categoryName, active: true },
          }),
        );
      if (modal === 'unit')
        requireData(
          await api.POST('/units', {
            params: { header: commandHeaders({ idempotent: true }) },
            body: { ...unit, active: true },
          }),
        );
      if (modal === 'product')
        requireData(
          await api.POST('/products', {
            params: { header: commandHeaders({ idempotent: true }) },
            body: {
              ...product,
              active: true,
              units: [
                {
                  unitId: product.baseUnitId,
                  factorToBase: '1',
                  base: true,
                  canAllocateToRoom: true,
                  sealedPackage: false,
                  active: true,
                },
              ],
            },
          }),
        );
      setModal(null);
      invalidate();
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggleCategory = async (row: components['schemas']['ProductCategory']) => {
    try {
      requireData(
        await api.PATCH('/categories/{categoryId}', {
          params: {
            path: { categoryId: row.id },
            header: commandHeaders({ idempotent: true, version: row.version }),
          },
          body: { name: row.name, active: !row.active },
        }),
      );
      invalidate();
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggleUnit = async (row: components['schemas']['Unit']) => {
    try {
      requireData(
        await api.PATCH('/units/{unitId}', {
          params: {
            path: { unitId: row.id },
            header: commandHeaders({ idempotent: true, version: row.version }),
          },
          body: { code: row.code, name: row.name, active: !row.active },
        }),
      );
      invalidate();
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggleProduct = async (row: components['schemas']['Product']) => {
    try {
      requireData(
        await api.PATCH('/products/{productId}', {
          params: {
            path: { productId: row.id },
            header: commandHeaders({ idempotent: true, version: row.version }),
          },
          body: {
            sku: row.sku,
            name: row.name,
            categoryId: row.categoryId,
            baseUnitId: row.baseUnitId,
            salePricePerBaseUnitVnd: row.salePricePerBaseUnitVnd,
            stockPolicy: row.stockPolicy,
            active: !row.active,
            units: row.units.map((item) => ({
              unitId: item.unitId,
              factorToBase: item.factorToBase,
              base: item.base,
              canAllocateToRoom: item.canAllocateToRoom,
              sealedPackage: item.sealedPackage,
              active: item.active,
            })),
          },
        }),
      );
      invalidate();
    } catch (error) {
      setNotice(problemMessage(error));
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
        <div className="data-table-wrap">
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
                          onClick={() => void toggleProduct(row)}
                        >
                          {row.active ? 'Tắt' : 'Bật'}
                        </Button>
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
                          >
                            {row.active ? 'Tắt' : 'Bật'}
                          </Button>
                        </td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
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
        footer={
          <>
            <Button className="button-secondary" onClick={() => setModal(null)}>
              Hủy
            </Button>
            <Button className="button-primary" onClick={() => void create()}>
              Lưu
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
          </>
        )}
        {notice ? <div className="form-alert">{notice}</div> : null}
      </Modal>
    </>
  );
}

export function OwnerInventoryPage() {
  const queryClient = useQueryClient();
  const [action, setAction] = useState<'purchase' | 'adjust' | null>(null);
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');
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
    queryFn: async () =>
      requireData(await api.GET('/products', { params: { query: { active: true, limit: 100 } } })),
  });
  const movements = useQuery({
    queryKey: ['inventory', 'movements', movementTypeFilter],
    queryFn: async () =>
      requireData(
        await api.GET('/inventory/movements', {
          params: {
            query: {
              limit: 20,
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
  const selected = products.data?.data.find((item) => item.id === form.productId);
  const submit = async () => {
    setNotice('');
    try {
      if (action === 'purchase')
        requireData(
          await api.POST('/inventory/purchases', {
            params: { header: commandHeaders({ idempotent: true }) },
            body: {
              productId: form.productId,
              productUnitId: form.productUnitId,
              quantity: form.quantity,
              reason: form.reason,
            },
          }),
        );
      else
        requireData(
          await api.POST('/inventory/adjustments', {
            params: { header: commandHeaders({ idempotent: true }) },
            body: {
              productId: form.productId,
              location: form.location,
              movementType: form.movementType,
              quantityBaseUnits: form.quantityBaseUnits,
              reason: form.reason,
            },
          }),
        );
      setAction(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  if (balances.isPending || products.isPending || movements.isPending) return <LoadingState />;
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
            onChange={(event) => setMovementTypeFilter(event.target.value)}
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
        <div className="data-table-wrap">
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
                  <td>{movement.movementType}</td>
                  <td>{movement.productId.slice(0, 8)}…</td>
                  <td>{movement.quantityBaseUnits}</td>
                  <td>
                    {movement.fromLocation || '—'} → {movement.toLocation || '—'}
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
        </div>
      </Card>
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
              <dd>{selectedMovement.movementType}</dd>
            </div>
            <div>
              <dt>Product</dt>
              <dd>{selectedMovement.productId}</dd>
            </div>
            <div>
              <dt>Actor</dt>
              <dd>{selectedMovement.actorUserId || 'SYSTEM'}</dd>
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
        footer={
          <>
            <Button className="button-secondary" onClick={() => setAction(null)}>
              Hủy
            </Button>
            <Button className="button-primary" onClick={() => void submit()}>
              Xác nhận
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
  const [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['settings', 'features'],
    queryFn: async () => requireData(await api.GET('/settings/feature-flags')),
  });
  const toggle = async (flag: components['schemas']['FeatureFlag']) => {
    try {
      requireData(
        await api.PUT('/settings/feature-flags/{key}', {
          params: {
            path: { key: flag.key },
            header: commandHeaders({ idempotent: true, version: flag.version }),
          },
          body: { enabled: !flag.enabled, config: flag.config },
        }),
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
        title="Feature flags"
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
      requireData(
        await api.POST('/settings/surcharge-rules', {
          params: { header: commandHeaders({ idempotent: true }) },
          body: form,
        }),
      );
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['settings', 'surcharges'] });
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  const toggle = async (rule: components['schemas']['SurchargeRule']) => {
    try {
      requireData(
        await api.PATCH('/settings/surcharge-rules/{ruleId}', {
          params: {
            path: { ruleId: rule.id },
            header: commandHeaders({ idempotent: true, version: rule.version }),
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
        title="Quy tắc phụ thu"
        description="Database ngăn các khoảng ngày active cùng priority bị chồng lấn."
        actions={
          <Button className="button-primary" onClick={() => setOpen(true)}>
            Thêm quy tắc
          </Button>
        }
      />
      {notice ? <div className="form-alert page-alert">{notice}</div> : null}
      <Card className="table-card">
        <div className="data-table-wrap">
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
                    <Button className="button-ghost button-small" onClick={() => void toggle(rule)}>
                      {rule.active ? 'Tắt' : 'Bật'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Modal
        open={open}
        title="Thêm quy tắc phụ thu"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button className="button-primary" onClick={() => void create()}>
              Lưu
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
  const revenue = useQuery({
    queryKey: ['reports', 'revenue', method],
    queryFn: async () =>
      requireData(
        await api.GET('/reports/revenue', {
          params: { query: { ...(method === 'ALL' ? {} : { paymentMethod: method }) } },
        }),
      ),
  });
  const inventory = useQuery({
    queryKey: ['reports', 'inventory'],
    queryFn: async () => requireData(await api.GET('/reports/inventory')),
  });
  if (revenue.isPending || inventory.isPending) return <LoadingState />;
  if (revenue.error || inventory.error)
    return <ErrorState message={problemMessage(revenue.error || inventory.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Báo cáo máy chủ"
        title="Doanh thu và tồn kho"
        description="Frontend không tự tính tổng, phụ thu hoặc làm tròn."
        actions={
          <select
            className="input select-compact"
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
          >
            <option value="ALL">Mọi phương thức</option>
            <option value="CASH">Tiền mặt</option>
            <option value="BANK_TRANSFER">Chuyển khoản</option>
          </select>
        }
      />
      <div className="metric-grid">
        <Card>
          <span>Tổng doanh thu</span>
          <Money value={revenue.data.totalRevenueVnd} />
        </Card>
        <Card>
          <span>Tiền phòng raw</span>
          <strong>{revenue.data.roomRevenueRawVnd}</strong>
        </Card>
        <Card>
          <span>Tiền hàng raw</span>
          <strong>{revenue.data.itemRevenueRawVnd}</strong>
        </Card>
        <Card>
          <span>Hóa đơn</span>
          <strong>{revenue.data.invoiceCount}</strong>
        </Card>
      </div>
      <Card className="table-card">
        <div className="detail-card-heading">
          <div>
            <p className="eyebrow">Top selling</p>
            <h2>Sản phẩm bán chạy</h2>
          </div>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Đã bán</th>
                <th>Stocktake net</th>
                <th>Kho chính</th>
                <th>Tại phòng</th>
              </tr>
            </thead>
            <tbody>
              {inventory.data.topSellingProducts.map((row) => (
                <tr key={row.productId}>
                  <td>
                    <strong>{row.productName}</strong>
                  </td>
                  <td>{row.soldBaseUnits}</td>
                  <td>{row.stocktakeNetBaseUnits}</td>
                  <td>{row.mainStockBaseUnits}</td>
                  <td>{row.roomAllocatedBaseUnits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

export function OwnerAuditPage() {
  const [action, setAction] = useState('');
  const query = useQuery({
    queryKey: ['audit', action],
    queryFn: async () =>
      requireData(
        await api.GET('/audit-logs', {
          params: { query: { ...(action ? { action } : {}), limit: 100 } },
        }),
      ),
  });
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  return (
    <>
      <PageHeader
        eyebrow="Append-only"
        title="Nhật ký hoạt động"
        description="Audit number và identity được giữ dưới dạng chuỗi chính xác."
        actions={
          <input
            className="input search-input"
            placeholder="Lọc action chính xác…"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          />
        }
      />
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
    </>
  );
}
