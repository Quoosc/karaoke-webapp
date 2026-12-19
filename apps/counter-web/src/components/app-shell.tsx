import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '../auth/use-auth';
import { useLiveEvents } from '../events/use-live-events';
import { api, problemMessage, requireData } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Button, Modal } from './ui';
import { CounterIcon, type CounterIconName } from './counter-icon';

type NavigationGroup = {
  label: string;
  links: readonly (readonly [to: string, label: string])[];
};

const cashierNavigation: NavigationGroup[] = [
  {
    label: 'Vận hành',
    links: [
      ['/rooms', 'Sơ đồ phòng'],
      ['/shift', 'Ca hiện tại'],
      ['/invoices', 'Hóa đơn'],
      ['/inventory', 'Tồn kho'],
    ],
  },
  { label: 'Cá nhân', links: [['/account', 'Tài khoản']] },
];

const ownerNavigation: NavigationGroup[] = [
  { label: 'Tổng quan', links: [['/owner', 'Tổng quan']] },
  {
    label: 'Giám sát',
    links: [
      ['/owner/operations', 'Vận hành'],
      ['/owner/shifts', 'Ca làm việc'],
      ['/owner/invoices', 'Hóa đơn'],
    ],
  },
  {
    label: 'Quản trị',
    links: [
      ['/owner/staff', 'Nhân viên'],
      ['/owner/rooms', 'Phòng hát'],
      ['/owner/catalog', 'Danh mục'],
      ['/owner/inventory', 'Tồn kho'],
    ],
  },
  {
    label: 'Cấu hình',
    links: [
      ['/owner/surcharges', 'Phụ thu ngày đặc biệt'],
      ['/owner/features', 'Tính năng hệ thống'],
    ],
  },
  {
    label: 'Phân tích',
    links: [
      ['/owner/reports', 'Báo cáo'],
      ['/owner/audit', 'Nhật ký hoạt động'],
    ],
  },
  { label: 'Cá nhân', links: [['/account', 'Tài khoản']] },
];

const icons: Partial<Record<string, CounterIconName>> = {
  '/rooms': 'rooms',
  '/shift': 'clock',
  '/invoices': 'receipt',
  '/inventory': 'box',
  '/account': 'user',
  '/owner': 'chart',
  '/owner/operations': 'activity',
  '/owner/shifts': 'clock',
  '/owner/invoices': 'receipt',
  '/owner/staff': 'user',
  '/owner/rooms': 'rooms',
  '/owner/catalog': 'box',
  '/owner/inventory': 'box',
  '/owner/surcharges': 'clock',
  '/owner/features': 'sliders',
  '/owner/reports': 'chart',
  '/owner/audit': 'receipt',
};

const connectionLabels = {
  connected: 'Trực tuyến',
  resynchronized: 'Đã đồng bộ lại',
  synchronizing: 'Đang đồng bộ',
  reconnecting: 'Đang kết nối lại',
  offline: 'Ngoại tuyến',
};

function topbarContext(
  path: string,
  isOwner: boolean,
): { title: string; parent: readonly [string, string] | null } {
  if (path.startsWith('/owner/sessions/'))
    return { title: 'Chi tiết phiên', parent: ['/owner/operations', 'Vận hành'] };
  if (path.startsWith('/sessions/')) {
    if (path.endsWith('/checkout'))
      return {
        title: 'Thanh toán',
        parent: [path.slice(0, -'/checkout'.length), 'Phiên đang hát'],
      };
    return { title: 'Chi tiết phiên', parent: ['/rooms', 'Sơ đồ phòng'] };
  }
  if (path.startsWith('/owner/shifts/'))
    return { title: 'Chi tiết ca', parent: ['/owner/shifts', 'Ca làm việc'] };
  if (path.startsWith('/owner/invoices/') || path.startsWith('/invoices/'))
    return {
      title: 'Chi tiết hóa đơn',
      parent: [isOwner ? '/owner/invoices' : '/invoices', 'Hóa đơn'],
    };
  if (path === '/owner') return { title: 'Bảng điều hành', parent: null };
  if (path === '/rooms') return { title: 'Sơ đồ phòng hát', parent: null };
  const section = (isOwner ? ownerNavigation : cashierNavigation)
    .flatMap((group) => group.links)
    .find(([to]) => to === path);
  return { title: section?.[1] ?? (isOwner ? 'Quản trị' : 'Quầy vận hành'), parent: null };
}

function NavigationLinks({
  groups,
  isOwner,
  onNavigate,
}: {
  groups: NavigationGroup[];
  isOwner: boolean;
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label={isOwner ? 'Điều hướng quản trị' : 'Điều hướng thu ngân'}
      className="counter-navigation"
    >
      {groups.map(({ label, links }) => (
        <div key={label}>
          {isOwner ? <p className="counter-nav-caption">{label}</p> : null}
          <ul className="grid gap-0.5">
            {links.map(([to, text]) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/owner'}
                  onClick={onNavigate}
                  className={`counter-nav-link ${(to === '/rooms' && pathname.startsWith('/sessions/')) || (to === '/owner/operations' && pathname.startsWith('/owner/sessions/')) ? 'is-section-current' : ''}`}
                >
                  <CounterIcon name={icons[to] ?? 'rooms'} />
                  {text}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const connection = useLiveEvents(auth.session?.user.id);
  const isOwner = auth.session?.user.role === 'OWNER';
  const navigation = isOwner ? ownerNavigation : cashierNavigation;
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const bootstrap = useQuery({
    queryKey: ['operations', 'shell'],
    queryFn: async () => requireData(await api.GET('/operations/bootstrap')),
    staleTime: 30_000,
  });

  const logout = async () => {
    setLogoutError('');
    setLoggingOut(true);
    try {
      await auth.logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setLogoutError(problemMessage(error));
    } finally {
      setLoggingOut(false);
    }
  };

  const requestLogout = () => {
    setMenuOpen(false);
    if (!isOwner && auth.session?.currentShift) setLogoutOpen(true);
    else void logout();
  };
  const shift = !isOwner ? auth.session?.currentShift : undefined;
  const section = topbarContext(location.pathname, isOwner);

  return (
    <div className={`app-shell ${isOwner ? 'owner-shell' : 'cashier-shell'}`}>
      <a
        href="#counter-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3"
      >
        Đến nội dung chính
      </a>
      <aside className="counter-sidebar hidden flex-col lg:flex print:hidden">
        <div className="counter-brand">
          <span className="counter-brand-icon">
            <CounterIcon name="mic" />
          </span>
          <div>
            <span>KARAOKE</span>
            <strong>NAM PHONG</strong>
            <span className="counter-brand-role">
              {isOwner ? 'Quản lý chủ quán' : 'Quầy vận hành'}
            </span>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3">
          <NavigationLinks groups={navigation} isOwner={isOwner} />
        </div>
        <div className="counter-sidebar-account">
          {shift ? (
            <p className="counter-shift-chip">
              <CounterIcon name="clock" /> Ca #{shift.shiftNo} đang mở
            </p>
          ) : null}
          <div className="flex min-w-0 items-center gap-2">
            <span className="counter-avatar">
              <CounterIcon name="user" />
            </span>
            <div className="min-w-0">
              <strong className="block truncate text-sm">{auth.session?.user.displayName}</strong>
              <span className="text-xs text-sky-100">{isOwner ? 'Chủ quán' : 'Thu ngân'}</span>
            </div>
          </div>
          <Button
            className="button-ghost counter-logout"
            onClick={requestLogout}
            disabled={loggingOut}
          >
            <CounterIcon name="logout" />
            Đăng xuất
          </Button>
        </div>
      </aside>
      <header className="counter-topbar print:hidden">
        <div className="counter-topbar-inner">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              className="button-ghost counter-menu-toggle"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <CounterIcon name="menu" /> <span className="sr-only">Menu</span>
            </Button>
            <div className="min-w-0">
              <nav
                className="flex flex-wrap items-baseline gap-x-2 text-sm leading-tight"
                aria-label="Vị trí hiện tại"
              >
                {section.parent ? (
                  <>
                    <Link className="text-sky-100 hover:underline" to={section.parent[0]}>
                      {section.parent[1]}
                    </Link>
                    <span aria-hidden="true">/</span>
                  </>
                ) : null}
                <strong aria-current="page">{section.title}</strong>
              </nav>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {bootstrap.data ? (
              <time
                className="hidden text-xs text-sky-100 xl:block"
                dateTime={bootstrap.data.serverTime}
              >
                {formatDateTime(bootstrap.data.serverTime)}
              </time>
            ) : null}
            <div className={`connection connection-${connection}`} role="status">
              <span aria-hidden="true" />
              {connectionLabels[connection]}
            </div>
            <Link
              className="counter-top-account hidden items-center gap-2 rounded-full py-1 pr-2.5 pl-1 text-xs font-bold sm:flex"
              to="/account"
              aria-label={`Tài khoản${auth.session?.user.displayName ? `: ${auth.session.user.displayName}` : ''}`}
            >
              <span className="counter-avatar grid">
                <CounterIcon name="user" />
              </span>
              <span className="max-w-28 truncate">{auth.session?.user.displayName}</span>
            </Link>
          </div>
        </div>
      </header>
      <main id="counter-main" tabIndex={-1} className="page">
        {connection === 'offline' || connection === 'reconnecting' ? (
          <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 print:hidden">
            {connection === 'offline'
              ? 'Mất mạng. Dữ liệu đang hiển thị có thể chưa cập nhật. Kiểm tra kết nối trước khi thao tác.'
              : 'Đang nối lại cập nhật trực tiếp. Hãy kiểm tra dữ liệu mới trước khi xác nhận thanh toán hoặc đóng ca.'}
          </p>
        ) : null}
        {logoutError ? (
          <p className="form-alert mb-4 print:hidden" role="alert">
            {logoutError}
          </p>
        ) : null}
        <Outlet key={location.pathname} />
      </main>
      <Modal open={menuOpen} title="Điều hướng" onClose={() => setMenuOpen(false)}>
        <NavigationLinks
          groups={navigation}
          isOwner={isOwner}
          onNavigate={() => setMenuOpen(false)}
        />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4">
          <span className="text-sm font-semibold">{auth.session?.user.displayName}</span>
          <Button className="button-secondary" onClick={requestLogout} disabled={loggingOut}>
            Đăng xuất
          </Button>
        </div>
      </Modal>
      <Modal
        open={logoutOpen}
        title="Ca làm việc vẫn đang mở"
        description="Hãy xử lý các phiên còn mở và đóng ca trước khi đăng xuất."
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
