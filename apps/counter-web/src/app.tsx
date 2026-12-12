import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
} from 'react-router-dom';
import { lazy, Suspense, useState } from 'react';

import { AuthProvider } from './auth/auth-context';
import { canAccessRole, landingPath } from './auth/route-policy';
import { useAuth } from './auth/use-auth';
import { AppShell, NotFoundPage } from './components/app-shell';
import { LoadingState } from './components/ui';

const LoginPage = lazy(() =>
  import('./pages/login-page').then((module) => ({ default: module.LoginPage })),
);
const OpenShiftPage = lazy(() =>
  import('./pages/open-shift-page').then((module) => ({ default: module.OpenShiftPage })),
);
const RoomMapPage = lazy(() =>
  import('./pages/cashier-operations').then((module) => ({ default: module.RoomMapPage })),
);
const SessionPage = lazy(() =>
  import('./pages/cashier-operations').then((module) => ({ default: module.SessionPage })),
);
const CheckoutPage = lazy(() =>
  import('./pages/cashier-operations').then((module) => ({ default: module.CheckoutPage })),
);
const OwnerShiftDetailPage = lazy(() =>
  import('./pages/owner-shift-detail-page').then((module) => ({
    default: module.OwnerShiftDetailPage,
  })),
);
const ownerPages = () => import('./pages/owner-pages');
const OwnerAuditPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerAuditPage })),
);
const OwnerCatalogPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerCatalogPage })),
);
const OwnerDashboardPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerDashboardPage })),
);
const OwnerFeaturesPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerFeaturesPage })),
);
const OwnerInventoryPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerInventoryPage })),
);
const OwnerReportsPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerReportsPage })),
);
const OwnerRoomsPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerRoomsPage })),
);
const OwnerShiftsPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerShiftsPage })),
);
const OwnerStaffPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerStaffPage })),
);
const OwnerSurchargesPage = lazy(() =>
  ownerPages().then((module) => ({ default: module.OwnerSurchargesPage })),
);
const sharedPages = () => import('./pages/shared-pages');
const AccountPage = lazy(() => sharedPages().then((module) => ({ default: module.AccountPage })));
const CurrentShiftPage = lazy(() =>
  sharedPages().then((module) => ({ default: module.CurrentShiftPage })),
);
const InvoiceDetailPage = lazy(() =>
  sharedPages().then((module) => ({ default: module.InvoiceDetailPage })),
);
const InvoicesPage = lazy(() => sharedPages().then((module) => ({ default: module.InvoicesPage })));
const InventoryPage = lazy(() =>
  sharedPages().then((module) => ({ default: module.InventoryPage })),
);

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 15_000 },
      mutations: { retry: false },
    },
  });
}

function Root() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

function Authenticated({
  role,
  shiftRequired = false,
}: {
  role?: 'OWNER' | 'CASHIER';
  shiftRequired?: boolean;
}) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return <LoadingState label="Đang kiểm tra phiên đăng nhập…" />;
  if (!auth.session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (role && !canAccessRole(auth.session, role))
    return <Navigate to={landingPath(auth.session)} replace />;
  if (shiftRequired && auth.session.user.role === 'CASHIER' && !auth.session.currentShift)
    return <Navigate to="/open-shift" replace />;
  return <Outlet />;
}

function createRouter() {
  return createBrowserRouter([
    {
      element: <Root />,
      children: [
        { path: '/login', element: <LoginPage /> },
        {
          element: <Authenticated role="CASHIER" />,
          children: [{ path: '/open-shift', element: <OpenShiftPage /> }],
        },
        {
          element: <Authenticated role="CASHIER" shiftRequired />,
          children: [
            {
              element: <AppShell />,
              children: [
                { path: '/rooms', element: <RoomMapPage /> },
                { path: '/sessions/:sessionId', element: <SessionPage /> },
                { path: '/sessions/:sessionId/checkout', element: <CheckoutPage /> },
                { path: '/invoices', element: <InvoicesPage /> },
                { path: '/invoices/:invoiceId', element: <InvoiceDetailPage /> },
                { path: '/inventory', element: <InventoryPage /> },
              ],
            },
          ],
        },
        {
          element: <Authenticated role="CASHIER" />,
          children: [
            {
              element: <AppShell />,
              children: [{ path: '/shift', element: <CurrentShiftPage /> }],
            },
          ],
        },
        {
          element: <Authenticated role="OWNER" />,
          children: [
            {
              element: <AppShell />,
              children: [
                { path: '/owner', element: <OwnerDashboardPage /> },
                { path: '/owner/operations', element: <RoomMapPage readOnly /> },
                { path: '/owner/sessions/:sessionId', element: <SessionPage readOnly /> },
                { path: '/owner/shifts', element: <OwnerShiftsPage /> },
                { path: '/owner/shifts/:shiftId', element: <OwnerShiftDetailPage /> },
                { path: '/owner/invoices', element: <InvoicesPage owner /> },
                { path: '/owner/invoices/:invoiceId', element: <InvoiceDetailPage owner /> },
                { path: '/owner/staff', element: <OwnerStaffPage /> },
                { path: '/owner/rooms', element: <OwnerRoomsPage /> },
                { path: '/owner/catalog', element: <OwnerCatalogPage /> },
                { path: '/owner/inventory', element: <OwnerInventoryPage /> },
                { path: '/owner/surcharges', element: <OwnerSurchargesPage /> },
                { path: '/owner/features', element: <OwnerFeaturesPage /> },
                { path: '/owner/reports', element: <OwnerReportsPage /> },
                { path: '/owner/audit', element: <OwnerAuditPage /> },
              ],
            },
          ],
        },
        {
          element: <Authenticated shiftRequired />,
          children: [
            { element: <AppShell />, children: [{ path: '/account', element: <AccountPage /> }] },
          ],
        },
        { path: '/', element: <LandingRedirect /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ]);
}

function LandingRedirect() {
  const auth = useAuth();
  if (auth.loading) return <LoadingState />;
  if (!auth.session) return <Navigate to="/login" replace />;
  return <Navigate to={landingPath(auth.session)} replace />;
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(createRouter);
  return (
    <QueryClientProvider client={queryClient}>
      <Suspense fallback={<LoadingState label="Đang tải màn hình…" />}>
        <RouterProvider router={router} />
      </Suspense>
    </QueryClientProvider>
  );
}
