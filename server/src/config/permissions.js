/**
 * Permission catalogue. Admin users implicitly hold every permission.
 * ADMIN_ONLY permissions can never be granted to an employee role, which prevents an
 * employee (or a compromised manager account) from escalating their own privileges.
 */
export const PERMISSION_GROUPS = [
  { group: 'Dashboard', items: [{ key: 'dashboard.view', label: 'View admin overview' }] },
  {
    group: 'Catalogue',
    items: [
      { key: 'products.view', label: 'View products' },
      { key: 'products.manage', label: 'Create / edit products' },
      { key: 'categories.manage', label: 'Manage categories' },
      { key: 'content.manage', label: 'Edit homepage & banners' },
    ],
  },
  {
    group: 'Orders',
    items: [
      { key: 'orders.view', label: 'View all orders' },
      { key: 'orders.manage', label: 'Edit / cancel / refund orders' },
      { key: 'orders.process', label: 'Pack & dispatch assigned orders' },
    ],
  },
  {
    group: 'Inventory',
    items: [
      { key: 'inventory.view', label: 'View stock levels' },
      { key: 'inventory.update', label: 'Adjust stock' },
    ],
  },
  {
    group: 'Customers & support',
    items: [
      { key: 'customers.view', label: 'View customers' },
      { key: 'customers.manage', label: 'Block / unblock customers' },
      { key: 'returns.manage', label: 'Handle returns' },
      { key: 'support.manage', label: 'Handle support tickets' },
      { key: 'reviews.moderate', label: 'Moderate reviews' },
    ],
  },
  {
    group: 'Marketing & reports',
    items: [
      { key: 'coupons.manage', label: 'Manage coupons' },
      { key: 'reports.view', label: 'View reports' },
      { key: 'audit.view', label: 'View audit log' },
    ],
  },
  {
    group: 'Administration (admin only)',
    items: [
      { key: 'employees.manage', label: 'Manage employees' },
      { key: 'roles.manage', label: 'Manage roles & permissions' },
      { key: 'settings.manage', label: 'Business, shipping & payment settings' },
    ],
  },
  { group: 'Workspace', items: [{ key: 'tasks.view', label: 'Use employee task workspace' }] },
];

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));
export const ADMIN_ONLY_PERMISSIONS = ['employees.manage', 'roles.manage', 'settings.manage'];
export const DELEGABLE_PERMISSIONS = ALL_PERMISSIONS.filter((p) => !ADMIN_ONLY_PERMISSIONS.includes(p));
