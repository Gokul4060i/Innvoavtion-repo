import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { Spinner } from '@/components/ui';
import StoreLayout from '@/layouts/StoreLayout';
import AccountLayout from '@/layouts/AccountLayout';
import DashboardLayout from '@/layouts/DashboardLayout';
import { RequireCustomer, RequireStaff, RequirePermission, GuestOnly } from './guards';
import { adminNav, staffNav } from './navigation';

import HomePage from '@/pages/store/HomePage';
import ShopPage from '@/pages/store/ShopPage';
import ProductPage from '@/pages/store/ProductPage';
import CartPage from '@/pages/store/CartPage';
import WishlistPage from '@/pages/store/WishlistPage';
import CheckoutPage from '@/pages/store/CheckoutPage';
import OrderConfirmationPage from '@/pages/store/OrderConfirmationPage';
import { AboutPage, ContactPage, FaqPage, ShippingPage, ReturnsPolicyPage, PrivacyPage, TermsPage, NotFoundPage } from '@/pages/store/InfoPages';
import { LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage, StaffLoginPage } from '@/pages/auth/AuthPages';
import { ProfilePage, AddressesPage, OrdersPage, OrderDetailPage, ReturnsPage, MyReviewsPage } from '@/pages/account/AccountPages';

// Dashboards are code-split so shoppers never download admin code.
const named = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));
const loadAdmin = () => import('@/pages/admin');
const loadStaff = () => import('@/pages/staff');
const InvoicePage = lazy(() => import('@/pages/store/InvoicePage'));

const AdminProducts = named(loadAdmin, 'ProductsPage');
const AdminProductForm = named(loadAdmin, 'ProductFormPage');
const AdminCategories = named(loadAdmin, 'CategoriesPage');
const AdminOrders = named(loadAdmin, 'OrdersPage');
const AdminOrderDetail = named(loadAdmin, 'OrderDetailPage');
const AdminCustomers = named(loadAdmin, 'CustomersPage');
const AdminCustomerDetail = named(loadAdmin, 'CustomerDetailPage');
const AdminEmployees = named(loadAdmin, 'EmployeesPage');
const AdminInventory = named(loadAdmin, 'InventoryPage');
const AdminCoupons = named(loadAdmin, 'CouponsPage');
const AdminContent = named(loadAdmin, 'ContentPage');
const AdminReviews = named(loadAdmin, 'ReviewsPage');
const AdminReports = named(loadAdmin, 'ReportsPage');
const AdminSettings = named(loadAdmin, 'SettingsPage');
const AdminRoles = named(loadAdmin, 'RolesPage');
const AdminAudit = named(loadAdmin, 'AuditLogPage');
const AdminHome = named(loadAdmin, 'AdminHomeRedirect');

const StaffTasks = named(loadStaff, 'TasksPage');
const StaffTaskDetail = named(loadStaff, 'TaskDetailPage');
const StaffOrders = named(loadStaff, 'OrderQueuePage');
const StaffPack = named(loadStaff, 'PackOrderPage');
const StaffInventory = named(loadStaff, 'StaffInventoryPage');
const StaffReturns = named(loadStaff, 'ReturnsQueuePage');
const StaffSupport = named(loadStaff, 'SupportQueuePage');
const StaffActivity = named(loadStaff, 'ActivityPage');
const StaffProfile = named(loadStaff, 'StaffProfilePage');

const page = (el) => <Suspense fallback={<Spinner />}>{el}</Suspense>;
const guard = (permission, el, home) => <RequirePermission permission={permission} home={home}>{page(el)}</RequirePermission>;
const A = (perm, el) => guard(perm, el, '/admin');
const S = (perm, el) => guard(perm, el, '/staff');

export default function AppRoutes() {
  return (
    <Routes>
      {/* ---------------- Printable invoices (no site chrome) ---------------- */}
      <Route element={<RequireCustomer />}>
        <Route path="account/orders/:id/invoice" element={page(<InvoicePage />)} />
      </Route>
      <Route element={<RequireStaff area="admin" />}>
        <Route path="admin/orders/:id/invoice" element={A('orders.view', <InvoicePage staff />)} />
      </Route>

      {/* ---------------- Public store ---------------- */}
      <Route element={<StoreLayout />}>
        <Route index element={<HomePage />} />
        <Route path="shop" element={<ShopPage />} />
        <Route path="products/:slug" element={<ProductPage />} />
        <Route path="categories/:slug" element={<CategoryRedirect />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="wishlist" element={<WishlistPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="faq" element={<FaqPage />} />
        <Route path="shipping" element={<ShippingPage />} />
        <Route path="returns" element={<ReturnsPolicyPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />

        {/* Customer account */}
        <Route element={<RequireCustomer />}>
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="order-confirmation/:id" element={<OrderConfirmationPage />} />
          <Route path="account" element={<AccountLayout />}>
            <Route index element={<ProfilePage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="addresses" element={<AddressesPage />} />
            <Route path="returns" element={<ReturnsPage />} />
            <Route path="reviews" element={<MyReviewsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* ---------------- Staff sign-in ---------------- */}
      <Route path="staff/login" element={<StaffLoginPage />} />
      <Route path="admin/login" element={<Navigate to="/staff/login" replace />} />

      {/* ---------------- Admin dashboard ---------------- */}
      <Route element={<RequireStaff area="admin" />}>
        <Route path="admin" element={<DashboardLayout nav={adminNav} area="admin" />}>
          <Route index element={page(<AdminHome />)} />
          <Route path="products" element={A(['products.view', 'products.manage'], <AdminProducts />)} />
          <Route path="products/new" element={A('products.manage', <AdminProductForm />)} />
          <Route path="products/:id/edit" element={A('products.manage', <AdminProductForm />)} />
          <Route path="categories" element={A('categories.manage', <AdminCategories />)} />
          <Route path="orders" element={A('orders.view', <AdminOrders />)} />
          <Route path="orders/:id" element={A('orders.view', <AdminOrderDetail />)} />
          <Route path="customers" element={A('customers.view', <AdminCustomers />)} />
          <Route path="customers/:id" element={A('customers.view', <AdminCustomerDetail />)} />
          <Route path="employees" element={A('employees.manage', <AdminEmployees />)} />
          <Route path="inventory" element={A('inventory.view', <AdminInventory />)} />
          <Route path="coupons" element={A('coupons.manage', <AdminCoupons />)} />
          <Route path="content" element={A('content.manage', <AdminContent />)} />
          <Route path="reviews" element={A('reviews.moderate', <AdminReviews />)} />
          <Route path="reports" element={A('reports.view', <AdminReports />)} />
          <Route path="settings" element={A('settings.manage', <AdminSettings />)} />
          <Route path="roles" element={A('roles.manage', <AdminRoles />)} />
          <Route path="audit-log" element={A('audit.view', <AdminAudit />)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      {/* ---------------- Employee workspace ---------------- */}
      <Route element={<RequireStaff area="staff" />}>
        <Route path="staff" element={<DashboardLayout nav={staffNav} area="staff" />}>
          <Route index element={S('tasks.view', <StaffTasks />)} />
          <Route path="tasks/:id" element={S('tasks.view', <StaffTaskDetail />)} />
          <Route path="orders" element={S('orders.process', <StaffOrders />)} />
          <Route path="orders/:id" element={S('orders.process', <StaffPack />)} />
          <Route path="inventory" element={S('inventory.view', <StaffInventory />)} />
          <Route path="returns" element={S('returns.manage', <StaffReturns />)} />
          <Route path="support" element={S('support.manage', <StaffSupport />)} />
          <Route path="activity" element={S('tasks.view', <StaffActivity />)} />
          <Route path="profile" element={page(<StaffProfile />)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}

function CategoryRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/shop?category=${slug}`} replace />;
}
