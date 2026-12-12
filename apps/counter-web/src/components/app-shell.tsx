import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '../auth/use-auth';
import { useLiveEvents } from '../events/use-live-events';
import { api, problemMessage, requireData } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Button, Modal } from './ui';

const cashierNavigation = [
  ['/rooms', '▦', 'Sơ đồ phòng'],
  ['/shift', '◷', 'Ca hiện tại'],
  ['/invoices', '▤', 'Hóa đơn'],
  ['/inventory', '□', 'Tồn kho'],
  ['/account', '○', 'Tài khoản'],
] as const;

const ownerNavigation = [
  ['/owner', '⌂', 'Dashboard'],
  ['/owner/operations', '▦', 'Vận hành'],
  ['/owner/shifts', '◷', 'Ca làm việc'],
  ['/owner/invoices', '▤', 'Hóa đơn'],
  ['/owner/staff', '♙', 'Nhân viên'],
  ['/owner/rooms', '▱', 'Phòng hát'],
  ['/owner/catalog', '◫', 'Danh mục'],
  ['/owner/inventory', '□', 'Tồn kho'],
  ['/owner/surcharges', '%', 'Phụ thu ngày đặc biệt'],
  ['/owner/features', '⚙', 'Tính năng hệ thống'],
  ['/owner/reports', '⌁', 'Báo cáo'],
  ['/owner/audit', '≡', 'Nhật ký hoạt động'],
  ['/account', '○', 'Tài khoản'],
] as const;

export function AppShell() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const connection = useLiveEvents(auth.session?.user.id);
  const isOwner = auth.session?.user.role === 'OWNER';
  const navigation = isOwner ? ownerNavigation : cashierNavigation;
  const [logoutOpen, setLogoutOpen] = useState(false);
  const bootstrap = useQuery({
    queryKey: ['operations', 'shell'],
    queryFn: async () => requireData(await api.GET('/operations/bootstrap')),
    staleTime: 30_000,
  });

  const logout = async () => {
    try {
      await auth.logout();
      navigate('/login', { replace: true });
    } catch (error) {
      navigate('/shift', { state: { notice: problemMessage(error) } });
    }
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">♪</span>
          <span>
            <strong>KARAOKE</strong>
            <b>Nam Phong</b>
          </span>
        </div>
        <nav
          className="navigation"
          aria-label={isOwner ? 'Điều hướng Owner' : 'Điều hướng Thu ngân'}
        >
          {navigation.map(([to, icon, label]) => (
            <NavLink key={to} to={to} end={to === '/owner'} className="nav-link">
              <span aria-hidden>{icon}</span>
              {label}
            </NavLink>
          ))}
        </nav>
        {!isOwner && auth.session?.currentShift ? (
          <div className="shift-summary">
            <span>Ca đang mở</span>
            <strong>#{auth.session.currentShift.shiftNo}</strong>
            <small>{auth.session.currentShift.businessDate}</small>
          </div>
        ) : null}
        <div className="sidebar-user">
          <span className="avatar">{auth.session?.user.displayName.slice(0, 1).toUpperCase()}</span>
          <span>
            <strong>{auth.session?.user.displayName}</strong>
            <small>{isOwner ? 'Owner' : 'Thu ngân'}</small>
          </span>
          <button
            className="icon-button sidebar-logout"
            onClick={() => {
              if (!isOwner && auth.session?.currentShift) setLogoutOpen(true);
              else void logout();
            }}
            aria-label="Đăng xuất"
          >
            ↪
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div>
            <span className="topbar-kicker">Karaoke Nam Phong</span>
            <strong>
              {isOwner ? 'Trung tâm quản trị' : 'Quầy vận hành'} ·{' '}
              {bootstrap.data
                ? formatDateTime(bootstrap.data.serverTime)
                : 'đang đồng bộ giờ máy chủ'}
            </strong>
          </div>
          <div className={`connection connection-${connection}`}>
            <span />
            {connection === 'connected'
              ? 'Trực tuyến'
              : connection === 'resynchronized'
                ? 'Đã đồng bộ lại'
                : connection === 'synchronizing'
                  ? 'Đang đồng bộ'
                  : connection === 'reconnecting'
                    ? 'Đang kết nối lại'
                    : 'Ngoại tuyến'}
          </div>
        </header>
        <main className="page" key={location.pathname}>
          <Outlet />
        </main>
      </div>
      <Modal
        open={logoutOpen}
        title="Ca làm việc vẫn đang mở"
        description="Backend không cho Thu ngân đăng xuất khi ca OPEN. Hãy xử lý blocker và đóng ca trước."
        onClose={() => setLogoutOpen(false)}
        footer={
          <>
            <Button className="button-secondary" onClick={() => setLogoutOpen(false)}>
              Tiếp tục làm việc
            </Button>
            <Button
              className="button-primary"
              onClick={() => {
                setLogoutOpen(false);
                navigate('/shift');
              }}
            >
              Đi tới đóng ca
            </Button>
          </>
        }
      >
        <p>Phiên đăng nhập chỉ có thể kết thúc sau khi ca đã đóng thành công.</p>
      </Modal>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="state-panel">
      <span className="state-icon">404</span>
      <h1>Không tìm thấy màn hình</h1>
      <Button className="button-primary" onClick={() => history.back()}>
        Quay lại
      </Button>
    </div>
  );
}
