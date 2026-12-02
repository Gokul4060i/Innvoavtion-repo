import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { LogOut } from 'lucide-react';
import { accountNav } from '@/routes/navigation';
import { useAuth } from '@/features/auth/permissions';
import { logout } from '@/features/auth/authSlice';
import { cn } from '@/utils/format';

export default function AccountLayout() {
  const { user } = useAuth();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  return (
    <div className="container-page py-10 sm:py-16">
      <div className="mb-10 border-b border-line pb-8">
        <p className="eyebrow flex items-center gap-3"><span className="gold-rule" aria-hidden />My account</p>
        <h1 className="display mt-3 text-4xl font-medium sm:text-5xl">Hello, {user?.name?.split(' ')[0]}</h1>
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[230px_1fr] lg:gap-12">
        <aside className="min-w-0">
          <nav aria-label="Account" className="scrollbar-thin -mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
            {accountNav.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  cn('shrink-0 rounded-md border px-3.5 py-2.5 text-sm transition-colors duration-200 lg:border-0 lg:border-l-2 lg:rounded-none lg:rounded-r-md', isActive ? 'border-gold bg-gold-50 font-medium text-gold-600' : 'border-line text-ink-muted hover:bg-overlay hover:text-ink lg:border-transparent')
                }
              >
                {l.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => {
                dispatch(logout());
                navigate('/');
              }}
              className="flex shrink-0 items-center gap-2 rounded-md px-3.5 py-2.5 text-left text-sm text-ink-muted transition-colors hover:text-danger-fg lg:mt-6 lg:border-t lg:border-line lg:pt-5"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </nav>
        </aside>
        <section className="min-w-0">
          <Outlet />
        </section>
      </div>
    </div>
  );
}
