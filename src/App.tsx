import React, { Suspense, useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { resolveRouteSeo } from './domain/seo';
import { RouterProvider, useRouter } from './router';
import { TopNav } from './components/ui/TopNav';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { Footer } from './components/ui/Footer';
import { ConsoleSkeleton } from './components/ui/Skeleton';
import { BusinessConcierge } from './components/concierge/BusinessConcierge';

// Eager Landing Page (kept in initial bundle for fast LCP)
import { HomePage } from './pages/public/HomePage';

// Lazy-loaded Secondary Public Pages (Route code splitting)
const ServicesPage = React.lazy(() =>
  import('./pages/public/ServicesPage').then((m) => ({ default: m.ServicesPage })),
);
const ServiceDetailPage = React.lazy(() =>
  import('./pages/public/ServiceDetailPage').then((m) => ({ default: m.ServiceDetailPage })),
);
const SolutionsPage = React.lazy(() =>
  import('./pages/public/SolutionsPlansSearchPages').then((m) => ({ default: m.SolutionsPage })),
);
const PlansPage = React.lazy(() =>
  import('./pages/public/SolutionsPlansSearchPages').then((m) => ({ default: m.PlansPage })),
);
const SearchPage = React.lazy(() =>
  import('./pages/public/SolutionsPlansSearchPages').then((m) => ({ default: m.SearchPage })),
);
const LaunchSitePreviewPage = React.lazy(() =>
  import('./pages/public/SolutionsPlansSearchPages').then((m) => ({ default: m.LaunchSitePreviewPage })),
);
const NotFoundPage = React.lazy(() =>
  import('./pages/public/SolutionsPlansSearchPages').then((m) => ({ default: m.NotFoundPage })),
);

// Lazy-loaded Commerce & Auth Pages (Route code splitting)
const CartPage = React.lazy(() =>
  import('./pages/commerce/CartPage').then((m) => ({ default: m.CartPage })),
);
const QuoteNewPage = React.lazy(() =>
  import('./pages/commerce/QuoteNewPage').then((m) => ({ default: m.QuoteNewPage })),
);
const CheckoutPage = React.lazy(() =>
  import('./pages/commerce/CheckoutPage').then((m) => ({ default: m.CheckoutPage })),
);
const PaymentSubmissionPage = React.lazy(() =>
  import('./pages/commerce/PaymentSubmissionPage').then((m) => ({ default: m.PaymentSubmissionPage })),
);
const LoginPage = React.lazy(() =>
  import('./pages/commerce/AuthPages').then((m) => ({ default: m.LoginPage })),
);

// Lazy-loaded Customer Workspace Pages (Route code splitting)
const AccountSecurityPage = React.lazy(() => import('./pages/app/AccountSecurityPage').then(m => ({ default: m.AccountSecurityPage })));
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
    <div
      style={{
        borderColor: 'var(--border-gold)',
        backgroundColor: 'var(--semantic-amber-bg)',
      }}
      className="border-b px-4 sm:px-6 py-3"
    >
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
            className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-medium text-white hover:bg-[var(--accent-primary-hover)]"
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

  // A malformed bookmarked path should still render the localized 404.
  let decodedSegment: string;
  try {
    decodedSegment = decodeURIComponent(clean.slice(clean.lastIndexOf('/') + 1));
  } catch {
    return <Suspense fallback={<LazyFallback />}><NotFoundPage /></Suspense>;
  }

  if (clean === '/') return <HomePage />;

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

  return (
    <Suspense fallback={<LazyFallback />}>
      {clean === '/services' ? (
        <ServicesPage />
      ) : clean.startsWith('/services/') && !clean.slice('/services/'.length).includes('/') ? (
        <ServiceDetailPage slug={decodedSegment} />
      ) : clean === '/solutions' ? (
        <SolutionsPage />
      ) : clean === '/plans' ? (
        <PlansPage />
      ) : clean === '/search' ? (
        <SearchPage />
      ) : clean === '/preview/launchsite' ? (
        <LaunchSitePreviewPage />
      ) : clean === '/cart' ? (
        <CartPage />
      ) : clean === '/quotes/new' ? (
        <QuoteNewPage />
      ) : clean === '/checkout' ? (
        <CheckoutPage />
      ) : clean.startsWith('/checkout/') && !clean.slice('/checkout/'.length).includes('/') ? (
        <PaymentSubmissionPage orderId={decodedSegment} />
      ) : clean === '/login' ? (
        <LoginPage mode="login" />
      ) : clean === '/register' ? (
        <LoginPage mode="register" />
      ) : clean === '/reset' ? (
        <LoginPage mode="reset" />
      ) : clean === '/auth/callback' ? (
        <LoginPage mode="callback" />
      ) : clean === '/app' ? (
        <WorkspaceOverview />
      ) : clean === '/app/security' ? (
        <AccountSecurityPage />
      ) : clean === '/app/business' ? (
        <BusinessProfilePage />
      ) : clean === '/app/products' ? (
        <BusinessProductsPage />
      ) : clean === '/app/assets' ? (
        <BusinessAssetsPage />
      ) : clean === '/app/orders' ? (
        <CustomerOrdersPage />
      ) : clean.startsWith('/app/orders/') && !clean.slice('/app/orders/'.length).includes('/') ? (
        <OrderDetailPage orderId={decodedSegment} />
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
};

const upsertMetaTag = (attr: 'name' | 'property', key: string, content: string) => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

const RouteSeoEffect: React.FC = () => {
  const { pathname } = useRouter();
  const { catalog, locale, contentSettings } = useApp();

  useEffect(() => {
    const seo = resolveRouteSeo(pathname, catalog, locale, contentSettings);
    document.title = seo.title;
    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('name', 'robots', seo.robots);
    upsertMetaTag('property', 'og:title', seo.title);
    upsertMetaTag('property', 'og:description', seo.description);
    upsertMetaTag('property', 'og:type', seo.ogType);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', seo.canonicalUrl);

    const existingJsonLd = document.head.querySelector('#msit-route-jsonld');
    if (seo.jsonLd.length === 0) {
      existingJsonLd?.remove();
    } else {
      const script =
        existingJsonLd instanceof HTMLScriptElement
          ? existingJsonLd
          : Object.assign(document.createElement('script'), {
              id: 'msit-route-jsonld',
              type: 'application/ld+json',
            });
      script.textContent = JSON.stringify(seo.jsonLd.length === 1 ? seo.jsonLd[0] : seo.jsonLd);
      if (!existingJsonLd) {
        document.head.appendChild(script);
      }
    }
  }, [pathname, catalog, locale, contentSettings]);

  return null;
};

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <RouterProvider>
          <RouteSeoEffect />
          <div className="min-h-screen flex flex-col bg-[var(--surface-canvas)] text-[var(--text-primary)]">
            <TopNav />
            <OfflineBanner />
            <GuestCartMergePrompt />
            <main id="main-content" className="flex-1 min-w-0">
              <RouteView />
            </main>
            <Footer />
            <BusinessConcierge />
          </div>
        </RouterProvider>
      </AppProvider>
    </MotionConfig>
  );
}
