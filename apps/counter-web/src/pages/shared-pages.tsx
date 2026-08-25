import type { components } from '@karaoke/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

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
} from '../components/ui';
import { api, commandHeaders, problemMessage, requireData, requireOk } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';

export function CurrentShiftPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<components['schemas']['ShiftClosePreview'] | null>(null);
  const [actualCash, setActualCash] = useState('0');
  const [openingCash, setOpeningCash] = useState('');
  const [error, setError] = useState((location.state as { notice?: string } | null)?.notice || '');

  const shiftQuery = useQuery({
    queryKey: ['shift', 'current'],
    queryFn: async () => requireData(await api.GET('/shifts/current')),
  });

  const previewMutation = useMutation({
    mutationFn: async () =>
      requireData(await api.POST('/shifts/current/preview-close', { headers: commandHeaders() })),
    onSuccess: setPreview,
    onError: (reason) => setError(problemMessage(reason)),
  });

  const openingCashMutation = useMutation({
    mutationFn: async () => {
      const shift = shiftQuery.data?.data;
      if (!shift) throw new Error('Không có ca đang mở');
      return requireData(
        await api.PATCH('/shifts/current/opening-cash', {
          params: {
            header: commandHeaders({ idempotent: true, version: shift.version }),
          },
          body: { openingCashVnd: openingCash },
        }),
      );
    },
    onSuccess: async () => {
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
      return requireData(
        await api.POST('/shifts/current/close', {
          params: {
            header: commandHeaders({ idempotent: true, version: shift.version }),
          },
          body: { actualCashVnd: actualCash },
        }),
      );
    },
    onSuccess: async () => {
      setPreview(null);
      await auth.refresh();
      void queryClient.invalidateQueries();
      navigate('/login', { replace: true });
    },
    onError: (reason) => setError(problemMessage(reason)),
  });

  if (shiftQuery.isPending) return <LoadingState />;
  if (shiftQuery.error) return <ErrorState message={problemMessage(shiftQuery.error)} />;
  const shift = shiftQuery.data.data;
  if (!shift) return <EmptyState title="Không có ca đang mở" />;

  return (
    <>
      <PageHeader
        eyebrow={`Ca #${shift.shiftNo}`}
        title="Ca hiện tại"
        description={`Ngày kinh doanh ${shift.businessDate}`}
        actions={<StatusChip state={shift.status}>{shift.status}</StatusChip>}
      />
      {error ? <div className="form-alert page-alert">{error}</div> : null}
      <div className="metric-grid">
        <Card>
          <span>Mở lúc</span>
          <strong>{formatDateTime(shift.openedAt)}</strong>
        </Card>
        <Card>
          <span>Tiền đầu ca</span>
          <Money value={shift.openingCashVnd} />
        </Card>
        <Card>
          <span>Doanh thu hiện tại</span>
          <Money value={shift.totalRevenueVnd || '0'} />
        </Card>
        <Card>
          <span>Tiền mặt lý thuyết</span>
          <Money value={shift.theoreticalCashVnd || shift.openingCashVnd} />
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
        <div className="inline-form">
          <Field label="Tiền đầu ca mới" hint={`Hiện tại ${formatMoney(shift.openingCashVnd)}`}>
            <input
              className="input"
              inputMode="numeric"
              placeholder={shift.openingCashVnd}
              value={openingCash}
              onChange={(event) => setOpeningCash(event.target.value)}
            />
          </Field>
          <Button
            className="button-secondary"
            onClick={() => openingCashMutation.mutate()}
            disabled={!/^(0|[1-9][0-9]*)$/.test(openingCash) || openingCashMutation.isPending}
          >
            {openingCashMutation.isPending ? 'Đang lưu…' : 'Cập nhật'}
          </Button>
        </div>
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
          onClick={() => previewMutation.mutate()}
          disabled={previewMutation.isPending}
        >
          {previewMutation.isPending ? 'Đang kiểm tra…' : 'Xem trước đóng ca'}
        </Button>
      </Card>
      <Modal
        open={Boolean(preview)}
        title="Đối soát và đóng ca"
        description="Không thể đóng khi còn blocker. Tiền chuyển khoản không được cộng vào tiền mặt lý thuyết."
        onClose={() => setPreview(null)}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setPreview(null)}>
              Quay lại
            </Button>
            <Button
              className="button-danger"
              onClick={() => closeMutation.mutate()}
              disabled={Boolean(preview?.blockers.length) || closeMutation.isPending}
            >
              Đóng ca
            </Button>
          </>
        }
      >
        {preview ? (
          <>
            <div className="summary-grid">
              <div>
                <span>Tiền mặt</span>
                <strong>{formatMoney(preview.cashRevenueVnd)}</strong>
              </div>
              <div>
                <span>Chuyển khoản</span>
                <strong>{formatMoney(preview.transferRevenueVnd)}</strong>
              </div>
              <div>
                <span>Tổng doanh thu</span>
                <strong>{formatMoney(preview.totalRevenueVnd)}</strong>
              </div>
              <div>
                <span>Tiền mặt lý thuyết</span>
                <strong>{formatMoney(preview.theoreticalCashVnd)}</strong>
              </div>
            </div>
            {preview.blockers.length ? (
              <div className="blocker-list">
                {preview.blockers.map((blocker, index) => (
                  <div key={`${blocker.code}-${index}`}>
                    <b>{blocker.code}</b>
                    <span>{blocker.roomId || blocker.sessionId}</span>
                  </div>
                ))}
              </div>
            ) : (
              <Field label="Tiền mặt thực tế" hint="Nhập số nguyên VND đã kiểm đếm tại quầy">
                <input
                  className="input"
                  inputMode="numeric"
                  value={actualCash}
                  onChange={(event) => setActualCash(event.target.value)}
                />
              </Field>
            )}
          </>
        ) : null}
      </Modal>
    </>
  );
}

export function InvoicesPage({ owner = false }: { owner?: boolean }) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<'ALL' | 'CASH' | 'BANK_TRANSFER'>('ALL');
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['invoices', method, search],
    queryFn: async () =>
      requireData(
        await api.GET('/invoices', {
          params: {
            query: {
              ...(method === 'ALL' ? {} : { paymentMethod: method }),
              ...(search.trim() ? { query: search.trim() } : {}),
              limit: 100,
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
            onClick={() => setMethod(value)}
          >
            {value === 'ALL' ? 'Tất cả' : value === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}
          </button>
        ))}
      </div>
      <div className="toolbar-row">
        <input
          className="input search-input"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm mã hoặc số hóa đơn…"
          aria-label="Tìm mã hoặc số hóa đơn"
        />
      </div>
      <Card className="table-card">
        {(query.data.data ?? []).length ? (
          <div className="data-table-wrap">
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
                    <td>{invoice.businessDate}</td>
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
          </div>
        ) : (
          <EmptyState title="Chưa có hóa đơn" />
        )}
      </Card>
    </>
  );
}

export function InvoiceDetailPage({ owner = false }: { owner?: boolean }) {
  const { invoiceId = '' } = useParams();
  const [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['invoice', invoiceId],
    queryFn: async () =>
      requireData(await api.GET('/invoices/{invoiceId}', { params: { path: { invoiceId } } })),
  });
  const print = async () => {
    try {
      requireData(
        await api.POST('/invoices/{invoiceId}/print', {
          params: {
            path: { invoiceId },
            header: commandHeaders({ idempotent: true }),
          },
        }),
      );
      setNotice('Đã ghi nhận bản in. Hộp thoại in của trình duyệt sẽ mở.');
      window.print();
    } catch (error) {
      setNotice(problemMessage(error));
    }
  };
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState message={problemMessage(query.error)} />;
  const invoice = query.data;
  return (
    <>
      <PageHeader
        eyebrow="Hóa đơn bất biến"
        title={invoice.invoiceCode}
        description={`Thanh toán ${formatDateTime(invoice.paidAt)}`}
        actions={
          !owner ? (
            <Button className="button-primary" onClick={() => void print()}>
              In / in lại
            </Button>
          ) : undefined
        }
      />
      {notice ? <div className="info-banner">{notice}</div> : null}
      <div className="invoice-layout">
        <Card className="invoice-paper">
          <div className="invoice-title">
            <span>KARAOKE NAM PHONG</span>
            <StatusChip state="paid">PAID</StatusChip>
          </div>
          <dl>
            <div>
              <dt>Ngày kinh doanh</dt>
              <dd>{invoice.businessDate}</dd>
            </div>
            <div>
              <dt>Thu ngân</dt>
              <dd>{invoice.paidBy.displayName}</dd>
            </div>
            <div>
              <dt>Phương thức</dt>
              <dd>{invoice.paymentMethod}</dd>
            </div>
          </dl>
          <h3>Tiền phòng</h3>
          {invoice.roomLines.map((line, index) => (
            <div className="invoice-line" key={index}>
              <span>{line.roomName}</span>
              <strong>{formatMoney(line.amountRawVnd)}</strong>
            </div>
          ))}
          <h3>Hàng hóa</h3>
          {invoice.itemLines.map((line, index) => (
            <div className="invoice-line" key={index}>
              <span>
                {line.productName} × {line.quantityBaseUnits}
              </span>
              <strong>{formatMoney(line.amountRawVnd)}</strong>
            </div>
          ))}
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
    queryFn: async () =>
      requireData(await api.GET('/products', { params: { query: { active: true, limit: 100 } } })),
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
        <div className="data-table-wrap">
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
        </div>
      </Card>
    </>
  );
}

export function AccountPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'account' | 'password'>('account');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState('');
  const change = async () => {
    setNotice('');
    try {
      requireOk(
        await api.POST('/auth/change-password', {
          params: { header: commandHeaders({ idempotent: true }) },
          body: { currentPassword, newPassword },
        }),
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
                <dd>{auth.session?.currentShift?.businessDate || 'Xác lập khi mở ca'}</dd>
              </div>
            </dl>
            <Button className="button-danger" onClick={() => void logout()}>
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
              disabled={!currentPassword || newPassword.length < 12}
            >
              Đổi mật khẩu
            </Button>
          </Card>
        ) : null}
      </div>
    </>
  );
}
