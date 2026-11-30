import React from 'react';
import { MotionConfig } from 'motion/react';
import { AppProvider } from './context/AppContext';
import { RouterProvider, useRouter } from './router';
import { TopNav } from './components/ui/TopNav';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { Footer } from './components/ui/Footer';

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

// Customer Workspace
import { WorkspaceOverview } from './pages/app/WorkspaceOverview';
import { BusinessAssetsPage, BusinessProductsPage, BusinessProfilePage } from './pages/app/BusinessAssetsProducts';
import { CustomerOrdersPage } from './pages/app/CustomerOrders';
import { OrderDetailPage } from './pages/app/OrderDetail';
import {
  BillingPage,
  FilesPage,
  NotificationsPage,
  SubscriptionsPage,
  SupportPage,
} from './pages/app/WorkspaceOpsPages';

// Founder Admin Console
import { AdminDashboardPage } from './pages/admin/AdminDashboard';
import {
  AdminDeliveriesPage,
  AdminOrdersPage,
  AdminPaymentsPage,
  AdminSubscriptionsPage,
} from './pages/admin/AdminOperationsPages';
import {
  AdminAuditPage,
  AdminCatalogPage,
  AdminContentPage,
  AdminCustomersPage,
  AdminPlansPage,
  AdminPricesPage,
  AdminSettingsPage,
} from './pages/admin/AdminCatalogAndSettingsPages';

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

  if (clean === '/app') return <WorkspaceOverview />;
  if (clean === '/app/business') return <BusinessProfilePage />;
  if (clean === '/app/products') return <BusinessProductsPage />;
  if (clean === '/app/assets') return <BusinessAssetsPage />;
  if (clean === '/app/orders') return <CustomerOrdersPage />;
  if (clean.startsWith('/app/orders/')) {
    const orderId = decodeURIComponent(clean.slice('/app/orders/'.length));
    if (orderId && !orderId.includes('/')) return <OrderDetailPage orderId={orderId} />;
  }
  if (clean === '/app/subscriptions') return <SubscriptionsPage />;
  if (clean === '/app/billing') return <BillingPage />;
  if (clean === '/app/files') return <FilesPage />;
  if (clean === '/app/support') return <SupportPage />;
  if (clean === '/app/notifications') return <NotificationsPage />;

  if (clean === '/admin') return <AdminDashboardPage />;
  if (clean === '/admin/orders') return <AdminOrdersPage />;
  if (clean === '/admin/payments') return <AdminPaymentsPage />;
  if (clean === '/admin/customers') return <AdminCustomersPage />;
  if (clean === '/admin/catalog') return <AdminCatalogPage />;
  if (clean === '/admin/prices') return <AdminPricesPage />;
  if (clean === '/admin/plans') return <AdminPlansPage />;
  if (clean === '/admin/content') return <AdminContentPage />;
  if (clean === '/admin/deliveries') return <AdminDeliveriesPage />;
  if (clean === '/admin/subscriptions') return <AdminSubscriptionsPage />;
  if (clean === '/admin/settings') return <AdminSettingsPage />;
  if (clean === '/admin/audit') return <AdminAuditPage />;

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
