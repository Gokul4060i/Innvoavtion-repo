import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Menu, LogOut, Store, ChevronDown } from 'lucide-react';
import { Logo } from '@/components/store/Logo';
import { Drawer, IconButton, Avatar, NotificationsBell, ThemeToggle } from '@/components/ui';
import { useAuth, filterNav } from '@/features/auth/permissions';
import { logout } from '@/features/auth/authSlice';
import { cn } from '@/utils/format';

function NavItems({ items, onNavigate }) {
  const link = (it) => (
    <NavLink
      key={it.to}
      to={it.to}
      end={it.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'relative flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors duration-200',
          isActive
            ? 'bg-gold-50 font-medium text-gold-600 before:absolute before:inset-y-1.5 before:-left-3 before:w-0.5 before:rounded-full before:bg-gold'
            : 'text-ink-muted hover:bg-overlay hover:text-ink',
        )
      }
    >
      {it.icon && <it.icon className="h-4 w-4 shrink-0" aria-hidden />}
      {it.label}
    </NavLink>
  );
  return (
    <nav aria-label="Dashboard" className="space-y-6">
      {items.map((it, i) =>
        it.section ? (
          <div key={it.section}>
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-gold-400">{it.section}</p>
            <div className="space-y-0.5">{it.children.map(link)}</div>
          </div>
        ) : (
          <div key={it.to || i} className="space-y-0.5">{link(it)}</div>
        ),
      )}
    </nav>
  );
}

function Sidebar({ items, area, onNavigate }) {
  const { user } = useAuth();
  return (
    <div className="theme-dark flex h-full flex-col border-r border-line bg-onyx">
      <div className="flex h-16 shrink-0 items-center border-b border-line px-5">
        <Logo to={area === 'admin' ? '/admin' : '/staff'} size="sm" suffix={area === 'admin' ? 'Admin' : 'Staff'} />
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto px-3 py-4">
        <NavItems items={items} onNavigate={onNavigate} />
      </div>
      <div className="flex items-center gap-3 border-t border-line p-4">
        <Avatar name={user?.name} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{user?.name}</p>
          <p className="truncate text-[11px] uppercase tracking-[0.14em] text-gold-400">{user?.roleName}</p>
        </div>
      </div>
    </div>
  );
}

function UserMenu() {
  const { user } = useAuth();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const item = 'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600';
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2 rounded-full p-1 pr-2 transition-colors hover:bg-overlay">
        <Avatar name={user?.name} size="sm" />
        <span className="hidden text-sm font-medium sm:block">{user?.name?.split(' ')[0]}</span>
        <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)]">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium">{user?.name}</p>
            <p className="truncate text-xs text-ink-muted">{user?.email}</p>
          </div>
          <hr className="my-1 border-line" />
          {user?.area === 'staff' && (
            <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); navigate('/staff/profile'); }}>My profile</button>
          )}
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); navigate('/'); }}>
            <Store className="h-4 w-4" /> View storefront
          </button>
          <button role="menuitem" type="button" className={item} onClick={async () => { await dispatch(logout()); navigate('/staff/login'); }}>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** Shared shell for the admin dashboard and the employee workspace. */
export default function DashboardLayout({ nav, area }) {
  const { user } = useAuth();
  const items = filterNav(nav, user);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="min-h-dvh bg-canvas">
      <a href="#dash-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-gold focus:px-4 focus:py-2 focus:text-on-gold focus:shadow">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <Sidebar items={items} area={area} />
      </aside>
      <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} side="left" title="Navigation" width="max-w-[17rem]">
        <div className="h-full"><Sidebar items={items} area={area} onNavigate={() => setMobileOpen(false)} /></div>
      </Drawer>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur-md sm:px-6">
          <IconButton label="Open navigation" icon={Menu} className="-ml-2 lg:hidden" onClick={() => setMobileOpen(true)} />
          <p className="hidden text-[11px] font-semibold uppercase tracking-[0.24em] text-ink-muted sm:block">{area === 'admin' ? 'Admin dashboard' : 'Employee workspace'}</p>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <NotificationsBell />
            <UserMenu />
          </div>
        </header>
        <main id="dash-main" className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
