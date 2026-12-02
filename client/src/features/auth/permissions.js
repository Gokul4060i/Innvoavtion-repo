/**
 * Client-side permission helpers. These only shape what the UI shows — every check is
 * enforced again by the API, which reads permissions from the database on each request.
 */
import { useSelector } from 'react-redux';
import { selectUser } from './authSlice';

export function can(user, permission) {
  if (!permission) return true;
  const perms = user?.permissions || [];
  return Array.isArray(permission) ? permission.some((p) => perms.includes(p)) : perms.includes(permission);
}

export function useAuth() {
  const user = useSelector(selectUser);
  const ready = useSelector((s) => s.auth.ready);
  return {
    user,
    ready,
    isCustomer: user?.type === 'customer',
    isAdmin: user?.type === 'staff' && user.area === 'admin',
    isEmployee: user?.type === 'staff' && user.area === 'staff',
    can: (p) => can(user, p),
  };
}

/** Filter a nav config down to the items the user may see. */
export const filterNav = (items, user) =>
  items
    .map((item) => (item.children ? { ...item, children: filterNav(item.children, user) } : item))
    .filter((item) => can(user, item.permission) && (!item.children || item.children.length));
