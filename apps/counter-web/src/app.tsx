import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
} from 'react-router-dom';
import { useState } from 'react';

import { AuthProvider } from './auth/auth-context';
import { canAccessRole, landingPath } from './auth/route-policy';
import { useAuth } from './auth/use-auth';
import { AppShell, NotFoundPage } from './components/app-shell';
import { LoadingState } from './components/ui';
import { CheckoutPage, RoomMapPage, SessionPage } from './pages/cashier-operations';
import { LoginPage } from './pages/login-page';
import { OpenShiftPage } from './pages/open-shift-page';
import {
  OwnerAuditPage,
  OwnerCatalogPage,
  OwnerDashboardPage,
  OwnerFeaturesPage,
  OwnerInventoryPage,
  OwnerReportsPage,
  OwnerRoomsPage,
  OwnerShiftsPage,
  OwnerStaffPage,
  OwnerSurchargesPage,
} from './pages/owner-pages';
import {
  AccountPage,
  CurrentShiftPage,
  InvoiceDetailPage,
  InvoicesPage,
  InventoryPage,
} from './pages/shared-pages';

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
                { path: '/shift', element: <CurrentShiftPage /> },
                { path: '/invoices', element: <InvoicesPage /> },
                { path: '/invoices/:invoiceId', element: <InvoiceDetailPage /> },
                { path: '/inventory', element: <InventoryPage /> },
              ],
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
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
