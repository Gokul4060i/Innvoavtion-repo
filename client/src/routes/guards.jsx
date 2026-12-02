/**
 * Route guards keep people on screens that make sense for their role. They are a UX layer:
 * the API enforces every permission itself, so bypassing a guard only yields 401/403 responses.
 */
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';
import { useAuth } from '@/features/auth/permissions';
import { Button, EmptyState, Spinner } from '@/components/ui';

export function RequireCustomer() {
  const { user, isCustomer, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner label="Checking your session" />;
  if (!isCustomer) {
    return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace state={{ reason: user ? 'staff' : 'signin' }} />;
  }
  return <Outlet />;
}

export function RequireStaff({ area }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner label="Checking your session" />;
  if (user?.type !== 'staff') return <Navigate to={`/staff/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (user.area !== area) return <Navigate to={user.area === 'admin' ? '/admin' : '/staff'} replace />;
  return <Outlet />;
}

export function Forbidden({ home = '/' }) {
  return (
    <EmptyState
      icon={ShieldOff}
      title="You don't have access to this page"
      description="Your role doesn't include the permission this screen needs. Ask the store owner if you think that's wrong."
      action={<Button variant="outline" to={home}>Back to dashboard</Button>}
      className="card py-20"
    />
  );
}

export function RequirePermission({ permission, home, children }) {
  const { can } = useAuth();
  if (!can(permission)) return <Forbidden home={home} />;
  return children ?? <Outlet />;
}

/** Keep signed-in users out of the sign-in screens. */
export function GuestOnly({ children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner label="Checking your session" />;
  const next = new URLSearchParams(loc.search).get('next');
  if (user?.type === 'customer') return <Navigate to={next || '/'} replace />;
  return children;
}
