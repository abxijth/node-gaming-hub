import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/hooks/useAuth';
import { PublicLayout } from '@/components/PublicLayout';
import { AdminLayout, RequireOwner } from '@/pages/admin/AdminLayout';

const BookingPage = lazy(() => import('@/pages/BookingPage').then((m) => ({ default: m.BookingPage })));
const BookingSuccessPage = lazy(() =>
  import('@/pages/BookingSuccessPage').then((m) => ({ default: m.BookingSuccessPage })),
);
const ContactPage = lazy(() => import('@/pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const HomePage = lazy(() => import('@/pages/HomePage').then((m) => ({ default: m.HomePage })));
const LegalPage = lazy(() => import('@/pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const MembershipPage = lazy(() => import('@/pages/MembershipPage').then((m) => ({ default: m.MembershipPage })));
const ShowcasePage = lazy(() => import('@/pages/ShowcasePage').then((m) => ({ default: m.ShowcasePage })));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const ZonesPage = lazy(() => import('@/pages/ZonesPage').then((m) => ({ default: m.ZonesPage })));
const GamesPage = lazy(() => import('@/pages/GamesPage').then((m) => ({ default: m.GamesPage })));
const GamesAdminPage = lazy(() => import('@/pages/admin/GamesAdminPage').then((m) => ({ default: m.GamesAdminPage })));

const AdminLoginPage = lazy(() =>
  import('@/pages/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })),
);
const AuditLogsPage = lazy(() => import('@/pages/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const BookingsPage = lazy(() => import('@/pages/admin/BookingsPage').then((m) => ({ default: m.BookingsPage })));
const CalendarPage = lazy(() => import('@/pages/admin/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const ContentPage = lazy(() => import('@/pages/admin/ContentPage').then((m) => ({ default: m.ContentPage })));
const CustomersPage = lazy(() => import('@/pages/admin/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const DashboardPage = lazy(() => import('@/pages/admin/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const HoursSettingsPage = lazy(() =>
  import('@/pages/admin/HoursSettingsPage').then((m) => ({ default: m.HoursSettingsPage })),
);
const MembershipsPage = lazy(() =>
  import('@/pages/admin/MembershipsPage').then((m) => ({ default: m.MembershipsPage })),
);
const MessagesPage = lazy(() => import('@/pages/admin/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const PaymentsPage = lazy(() => import('@/pages/admin/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const PricingPage = lazy(() => import('@/pages/admin/PricingPage').then((m) => ({ default: m.PricingPage })));
const ShowcaseAdminPage = lazy(() => import('@/pages/admin/ShowcaseAdminPage').then((m) => ({ default: m.ShowcaseAdminPage })));
const StaffPage = lazy(() => import('@/pages/admin/StaffPage').then((m) => ({ default: m.StaffPage })));
const ZonesResourcesPage = lazy(() =>
  import('@/pages/admin/ZonesResourcesPage').then((m) => ({ default: m.ZonesResourcesPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PageLoader() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[50vh] items-center justify-center px-6">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary motion-reduce:animate-none"
        />
        Loading…
      </div>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/zones" element={<ZonesPage />} />
                <Route path="/games" element={<GamesPage />} />
                <Route path="/booking" element={<BookingPage />} />
                <Route path="/booking/success" element={<BookingSuccessPage />} />
                <Route path="/membership" element={<MembershipPage />} />
                <Route path="/showcase" element={<ShowcasePage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/privacy" element={<LegalPage type="privacy_policy" />} />
                <Route path="/terms" element={<LegalPage type="booking_terms" />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              <Route path="/admin/login" element={<AdminLoginPage />} />

              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="bookings" element={<BookingsPage />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="memberships" element={<MembershipsPage />} />
                <Route path="customers" element={<CustomersPage />} />
                <Route path="payments" element={<PaymentsPage />} />
                <Route path="messages" element={<MessagesPage />} />
                <Route path="games" element={<RequireOwner><GamesAdminPage /></RequireOwner>} />
                <Route path="showcase" element={<RequireOwner><ShowcaseAdminPage /></RequireOwner>} />
                <Route
                  path="zones"
                  element={
                    <RequireOwner>
                      <ZonesResourcesPage />
                    </RequireOwner>
                  }
                />
                <Route
                  path="pricing"
                  element={
                    <RequireOwner>
                      <PricingPage />
                    </RequireOwner>
                  }
                />
                <Route
                  path="content"
                  element={
                    <RequireOwner>
                      <ContentPage />
                    </RequireOwner>
                  }
                />
                <Route
                  path="hours"
                  element={
                    <RequireOwner>
                      <HoursSettingsPage />
                    </RequireOwner>
                  }
                />
                <Route
                  path="staff"
                  element={
                    <RequireOwner>
                      <StaffPage />
                    </RequireOwner>
                  }
                />
                <Route
                  path="audit"
                  element={
                    <RequireOwner>
                      <AuditLogsPage />
                    </RequireOwner>
                  }
                />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster theme="dark" position="top-center" richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  );
}
