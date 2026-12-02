import {
  LayoutDashboard, Package, FolderTree, ShoppingBag, Users, UserCog, Boxes, TicketPercent, LayoutTemplate,
  MessageSquareText, BarChart3, Settings, ShieldCheck, ScrollText, ListChecks, PackageCheck, Undo2, LifeBuoy, History, UserRound,
} from 'lucide-react';

/** Store header links. */
export const storeNav = [
  { label: 'Shop all', to: '/shop' },
  { label: 'Cloths', to: '/shop?category=cleaning-cloths' },
  { label: 'Kitchen', to: '/shop?category=kitchen-care' },
  { label: 'Bathroom', to: '/shop?category=bathroom-care' },
  { label: 'Our story', to: '/about' },
];

export const footerNav = [
  {
    title: 'Shop',
    links: [
      { label: 'All products', to: '/shop' },
      { label: 'Cleaning cloths', to: '/shop?category=cleaning-cloths' },
      { label: 'Refills', to: '/shop?category=refills' },
      { label: 'Wishlist', to: '/wishlist' },
    ],
  },
  {
    title: 'Help',
    links: [
      { label: 'Contact us', to: '/contact' },
      { label: 'FAQ', to: '/faq' },
      { label: 'Shipping', to: '/shipping' },
      { label: 'Returns', to: '/returns' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'Our story', to: '/about' },
      { label: 'Privacy policy', to: '/privacy' },
      { label: 'Terms of service', to: '/terms' },
      { label: 'Staff sign-in', to: '/staff/login' },
    ],
  },
];

export const accountNav = [
  { label: 'Orders', to: '/account/orders' },
  { label: 'Addresses', to: '/account/addresses' },
  { label: 'Returns', to: '/account/returns' },
  { label: 'Reviews', to: '/account/reviews' },
  { label: 'Wishlist', to: '/wishlist' },
  { label: 'Settings', to: '/account', end: true },
];

/** Admin sidebar — each item lists the permission needed to see it. */
export const adminNav = [
  { label: 'Overview', to: '/admin', icon: LayoutDashboard, permission: 'dashboard.view', end: true },
  {
    section: 'Catalogue',
    children: [
      { label: 'Products', to: '/admin/products', icon: Package, permission: ['products.view', 'products.manage'] },
      { label: 'Categories', to: '/admin/categories', icon: FolderTree, permission: 'categories.manage' },
      { label: 'Inventory', to: '/admin/inventory', icon: Boxes, permission: 'inventory.view' },
      { label: 'Homepage content', to: '/admin/content', icon: LayoutTemplate, permission: 'content.manage' },
    ],
  },
  {
    section: 'Sales',
    children: [
      { label: 'Orders', to: '/admin/orders', icon: ShoppingBag, permission: 'orders.view' },
      { label: 'Customers', to: '/admin/customers', icon: Users, permission: 'customers.view' },
      { label: 'Coupons', to: '/admin/coupons', icon: TicketPercent, permission: 'coupons.manage' },
      { label: 'Reviews', to: '/admin/reviews', icon: MessageSquareText, permission: 'reviews.moderate' },
      { label: 'Reports', to: '/admin/reports', icon: BarChart3, permission: 'reports.view' },
    ],
  },
  {
    section: 'Administration',
    children: [
      { label: 'Employees', to: '/admin/employees', icon: UserCog, permission: 'employees.manage' },
      { label: 'Roles & permissions', to: '/admin/roles', icon: ShieldCheck, permission: 'roles.manage' },
      { label: 'Audit log', to: '/admin/audit-log', icon: ScrollText, permission: 'audit.view' },
      { label: 'Settings', to: '/admin/settings', icon: Settings, permission: 'settings.manage' },
    ],
  },
];

/** Employee workspace sidebar. */
export const staffNav = [
  { label: 'My tasks', to: '/staff', icon: ListChecks, permission: 'tasks.view', end: true },
  { label: 'Orders to process', to: '/staff/orders', icon: PackageCheck, permission: 'orders.process' },
  { label: 'Inventory', to: '/staff/inventory', icon: Boxes, permission: 'inventory.view' },
  { label: 'Returns queue', to: '/staff/returns', icon: Undo2, permission: 'returns.manage' },
  { label: 'Support queue', to: '/staff/support', icon: LifeBuoy, permission: 'support.manage' },
  { label: 'Activity history', to: '/staff/activity', icon: History, permission: 'tasks.view' },
  { label: 'My profile', to: '/staff/profile', icon: UserRound },
];
