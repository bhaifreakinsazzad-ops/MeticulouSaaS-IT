import React, { Suspense } from 'react';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { RouterProvider, useRouter } from './router';
import { TopNav } from './components/ui/TopNav';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { Footer } from './components/ui/Footer';
import { ConsoleSkeleton } from './components/ui/Skeleton';

// Public Pages
import { HomePage } from './pages/public/HomePage';
import { ServicesPage } from './pages/public/ServicesPage';
import { ServiceDetailPage } from './pages/public/ServiceDetailPage';
import {
  LaunchSitePreviewPage,
  NotFoundPage,
  PlansPage,
  SearchPage,
  SolutionsPage,
} from './pages/public/SolutionsPlansSearchPages';

// Commerce & Auth Pages
import { CartPage } from './pages/commerce/CartPage';
import { QuoteNewPage } from './pages/commerce/QuoteNewPage';
import { CheckoutPage } from './pages/commerce/CheckoutPage';
import { PaymentSubmissionPage } from './pages/commerce/PaymentSubmissionPage';
import { LoginPage } from './pages/commerce/AuthPages';

// Lazy-loaded Customer Workspace Pages (Route code splitting)
const WorkspaceOverview = React.lazy(() =>
  import('./pages/app/WorkspaceOverview').then((m) => ({ default: m.WorkspaceOverview })),
);
const BusinessProfilePage = React.lazy(() =>
  import('./pages/app/BusinessAssetsProducts').then((m) => ({ default: m.BusinessProfilePage })),
);
const BusinessProductsPage = React.lazy(() =>
  import('./pages/app/BusinessAssetsProducts').then((m) => ({ default: m.BusinessProductsPage })),
);
const BusinessAssetsPage = React.lazy(() =>
  import('./pages/app/BusinessAssetsProducts').then((m) => ({ default: m.BusinessAssetsPage })),
);
const CustomerOrdersPage = React.lazy(() =>
  import('./pages/app/CustomerOrders').then((m) => ({ default: m.CustomerOrdersPage })),
);
const OrderDetailPage = React.lazy(() =>
  import('./pages/app/OrderDetail').then((m) => ({ default: m.OrderDetailPage })),
);
const SubscriptionsPage = React.lazy(() =>
  import('./pages/app/WorkspaceOpsPages').then((m) => ({ default: m.SubscriptionsPage })),
);
const BillingPage = React.lazy(() =>
  import('./pages/app/WorkspaceOpsPages').then((m) => ({ default: m.BillingPage })),
);
const FilesPage = React.lazy(() =>
  import('./pages/app/WorkspaceOpsPages').then((m) => ({ default: m.FilesPage })),
);
const SupportPage = React.lazy(() =>
  import('./pages/app/WorkspaceOpsPages').then((m) => ({ default: m.SupportPage })),
);
const NotificationsPage = React.lazy(() =>
  import('./pages/app/WorkspaceOpsPages').then((m) => ({ default: m.NotificationsPage })),
);

// Lazy-loaded Founder Admin Console Pages (Route code splitting)
const AdminDashboardPage = React.lazy(() =>
  import('./pages/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminOrdersPage = React.lazy(() =>
  import('./pages/admin/AdminOperationsPages').then((m) => ({ default: m.AdminOrdersPage })),
);
const AdminPaymentsPage = React.lazy(() =>
  import('./pages/admin/AdminOperationsPages').then((m) => ({ default: m.AdminPaymentsPage })),
);
const AdminDeliveriesPage = React.lazy(() =>
  import('./pages/admin/AdminOperationsPages').then((m) => ({ default: m.AdminDeliveriesPage })),
);
const AdminSubscriptionsPage = React.lazy(() =>
  import('./pages/admin/AdminOperationsPages').then((m) => ({ default: m.AdminSubscriptionsPage })),
);
const AdminCustomersPage = React.lazy(() =>
  import('./pages/admin/AdminCatalogAndSettingsPages').then((m) => ({ default: m.AdminCustomersPage })),
);
const AdminCatalogPage = React.lazy(() =>
  import('./pages/admin/AdminCatalogAndSettingsPages').then((m) => ({ default: m.AdminCatalogPage })),
);
const AdminPricesPage = React.lazy(() =>
  import('./pages/admin/AdminCatalogAndSettingsPages').then((m) => ({ default: m.AdminPricesPage })),
);
const AdminPlansPage = React.lazy(() =>
  import('./pages/admin/AdminCatalogAndSettingsPages').then((m) => ({ default: m.AdminPlansPage })),
);
const AdminContentPage = React.lazy(() =>
  import('./pages/admin/AdminCatalogAndSettingsPages').then((m) => ({ default: m.AdminContentPage })),
);
const AdminSettingsPage = React.lazy(() =>
  import('./pages/admin/AdminCatalogAndSettingsPages').then((m) => ({ default: m.AdminSettingsPage })),
);
const AdminAuditPage = React.lazy(() =>
  import('./pages/admin/AdminCatalogAndSettingsPages').then((m) => ({ default: m.AdminAuditPage })),
);

const LazyFallback: React.FC<{ admin?: boolean }> = ({ admin }) => (
  <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10">
    <ConsoleSkeleton variant={admin ? 'admin-overview' : 'workspace-overview'} />
  </div>
);

const GuestCartMergePrompt: React.FC = () => {
  const { pendingGuestMerge, resolveGuestCartMerge, locale } = useApp();
  if (!pendingGuestMerge || pendingGuestMerge.length === 0) return null;

  return (
    <div className="border-b border-[#C6A66D]/40 bg-[#C6A66D]/10 px-4 sm:px-6 py-3">
      <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3 text-xs">
        <p className="text-[var(--text-primary)]">
          {locale === 'bn'
            ? `আপনার সাইন-ইনের আগের গেস্ট কার্টে ${pendingGuestMerge.length}টি আইটেম রয়েছে। অ্যাকাউন্ট কার্টের সাথে কি যোগ করবেন?`
            : `You had ${pendingGuestMerge.length} item(s) in your guest cart before signing in. Merge into your account cart?`}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => resolveGuestCartMerge('merge')}
            className="rounded-lg bg-[#2459E0] px-3 py-1.5 font-medium text-white hover:bg-[#1D49BD]"
          >
            {locale === 'bn' ? 'একত্র করুন' : 'Merge Carts'}
          </button>
          <button
            type="button"
            onClick={() => resolveGuestCartMerge('keep_account')}
            className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 font-medium text-[var(--text-primary)]"
          >
            {locale === 'bn' ? 'অ্যাকাউন্ট কার্ট রাখুন' : 'Keep Account Cart'}
          </button>
        </div>
      </div>
    </div>
  );
};

const RouteView: React.FC = () => {
  const { pathname } = useRouter();
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  if (clean === '/') return <HomePage />;
  if (clean === '/services') return <ServicesPage />;
  if (clean.startsWith('/services/')) {
    const slug = decodeURIComponent(clean.slice('/services/'.length));
    if (slug && !slug.includes('/')) return <ServiceDetailPage slug={slug} />;
  }
  if (clean === '/solutions') return <SolutionsPage />;
  if (clean === '/plans') return <PlansPage />;
  if (clean === '/search') return <SearchPage />;
  if (clean === '/preview/launchsite') return <LaunchSitePreviewPage />;

  if (clean === '/cart') return <CartPage />;
  if (clean === '/quotes/new') return <QuoteNewPage />;
  if (clean === '/checkout') return <CheckoutPage />;
  if (clean.startsWith('/checkout/')) {
    const orderId = decodeURIComponent(clean.slice('/checkout/'.length));
    if (orderId && !orderId.includes('/')) return <PaymentSubmissionPage orderId={orderId} />;
  }

  if (clean === '/login') return <LoginPage mode="login" />;
  if (clean === '/register') return <LoginPage mode="register" />;
  if (clean === '/reset') return <LoginPage mode="reset" />;
  if (clean === '/auth/callback') return <LoginPage mode="callback" />;

  if (clean.startsWith('/app')) {
    return (
      <Suspense fallback={<LazyFallback />}>
        {clean === '/app' ? (
          <WorkspaceOverview />
        ) : clean === '/app/business' ? (
          <BusinessProfilePage />
        ) : clean === '/app/products' ? (
          <BusinessProductsPage />
        ) : clean === '/app/assets' ? (
          <BusinessAssetsPage />
        ) : clean === '/app/orders' ? (
          <CustomerOrdersPage />
        ) : clean.startsWith('/app/orders/') && !clean.slice('/app/orders/'.length).includes('/') ? (
          <OrderDetailPage orderId={decodeURIComponent(clean.slice('/app/orders/'.length))} />
        ) : clean === '/app/subscriptions' ? (
          <SubscriptionsPage />
        ) : clean === '/app/billing' ? (
          <BillingPage />
        ) : clean === '/app/files' ? (
          <FilesPage />
        ) : clean === '/app/support' ? (
          <SupportPage />
        ) : clean === '/app/notifications' ? (
          <NotificationsPage />
        ) : (
          <NotFoundPage />
        )}
      </Suspense>
    );
  }

  if (clean.startsWith('/admin')) {
    return (
      <Suspense fallback={<LazyFallback admin />}>
        {clean === '/admin' ? (
          <AdminDashboardPage />
        ) : clean === '/admin/orders' ? (
          <AdminOrdersPage />
        ) : clean === '/admin/payments' ? (
          <AdminPaymentsPage />
        ) : clean === '/admin/customers' ? (
          <AdminCustomersPage />
        ) : clean === '/admin/catalog' ? (
          <AdminCatalogPage />
        ) : clean === '/admin/prices' ? (
          <AdminPricesPage />
        ) : clean === '/admin/plans' ? (
          <AdminPlansPage />
        ) : clean === '/admin/content' ? (
          <AdminContentPage />
        ) : clean === '/admin/deliveries' ? (
          <AdminDeliveriesPage />
        ) : clean === '/admin/subscriptions' ? (
          <AdminSubscriptionsPage />
        ) : clean === '/admin/settings' ? (
          <AdminSettingsPage />
        ) : clean === '/admin/audit' ? (
          <AdminAuditPage />
        ) : (
          <NotFoundPage />
        )}
      </Suspense>
    );
  }

  return <NotFoundPage />;
};

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <RouterProvider>
          <div className="min-h-screen flex flex-col bg-[var(--surface-canvas)] text-[var(--text-primary)]">
            <TopNav />
            <OfflineBanner />
            <GuestCartMergePrompt />
            <main id="main-content" className="flex-1 min-w-0">
              <RouteView />
            </main>
            <Footer />
          </div>
        </RouterProvider>
      </AppProvider>
    </MotionConfig>
  );
}
