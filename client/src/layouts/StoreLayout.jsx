import { useState, useEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Search, Heart, User, ShoppingBag, Menu, LogOut, Mail, Phone } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Logo } from '@/components/store/Logo';
import { InstagramIcon, FacebookIcon, YoutubeIcon } from '@/components/store/SocialIcons';
import { CartDrawer } from '@/components/store/CartDrawer';
import { Drawer, Button, IconButton, NotificationsBell, ThemeToggle } from '@/components/ui';
import { useCart, PENDING_COUPON_KEY } from '@/features/cart/useCart';
import { useWishlist } from '@/features/wishlist/wishlistSlice';
import { logout } from '@/features/auth/authSlice';
import { useAuth } from '@/features/auth/permissions';
import { useGetHomeContentQuery, useTaxInfo } from '@/features/settings/settingsApi';
import { useGetProfileQuery, useUpdateProfileMutation } from '@/features/customers/customersApi';
import { storeNav, footerNav } from '@/routes/navigation';
import { useToast } from '@/hooks/useToast';
import { config } from '@/utils/config';
import { cn } from '@/utils/format';
import { analyticsConfigured } from '@/services/analytics';
import { openConsent } from '@/components/store/ConsentBanner';

function CountBadge({ n }) {
  if (!n) return null;
  return <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gold px-1 text-[10px] font-semibold text-on-gold">{n > 99 ? '99+' : n}</span>;
}

function SearchForm({ onDone, autoFocus }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(q.trim() ? `/shop?q=${encodeURIComponent(q.trim())}` : '/shop');
        onDone?.();
      }}
      className="relative"
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus={autoFocus}
        placeholder="Search cloths, brushes, refills…"
        aria-label="Search products"
        className="h-10 w-full rounded-full border border-line bg-sunken pl-9 pr-4 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-300 hover:border-line-strong focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20"
      />
    </form>
  );
}

function Header() {
  const dispatch = useDispatch();
  const cart = useCart();
  const cartCount = cart.count;
  const wishCount = useWishlist().ids.length;
  const { user, isCustomer } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const loc = useLocation();
  const { data: content } = useGetHomeContentQuery();

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [loc.pathname, loc.search]);

  const accountTo = isCustomer ? '/account' : user?.type === 'staff' ? (user.area === 'admin' ? '/admin' : '/staff') : '/login';
  const isActive = (to) => {
    const [path, qs] = to.split('?');
    return loc.pathname === path && (qs ? loc.search.includes(qs) : !loc.search.includes('category='));
  };

  return (
    <>
      {content?.announcement?.enabled && (
        <div className="theme-dark border-b border-gold-300/40 bg-onyx px-4 py-2 text-center text-[11px] font-medium uppercase tracking-[0.22em] text-gold-600 sm:text-xs">{content.announcement.text}</div>
      )}
      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/95 backdrop-blur-md transition-colors duration-300 supports-[backdrop-filter]:bg-canvas/80">
        <div className="container-page flex h-[4.5rem] items-center gap-3">
          <IconButton label="Open menu" icon={Menu} className="-ml-2 lg:hidden" onClick={() => setMenuOpen(true)} />
          <Logo />
          <nav aria-label="Main" className="ml-6 hidden items-center gap-0.5 lg:flex xl:ml-10 xl:gap-1">
            {storeNav.map((l) => (
              <Link key={l.to} to={l.to} className={cn('relative px-2.5 py-2 text-[13px] font-medium uppercase tracking-[0.14em] whitespace-nowrap transition-colors duration-300 after:absolute after:inset-x-2.5 xl:px-3 xl:after:inset-x-3 after:-bottom-0.5 after:h-px after:origin-left after:bg-gold after:transition-transform after:duration-300', isActive(l.to) ? 'text-gold-600 after:scale-x-100' : 'text-ink-soft after:scale-x-0 hover:text-gold-600 hover:after:scale-x-100')} aria-current={isActive(l.to) ? 'page' : undefined}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto hidden w-64 md:block lg:w-52 xl:w-72"><SearchForm /></div>
          <div className="ml-auto flex items-center md:ml-2">
            <IconButton label="Search" icon={Search} className="md:hidden" onClick={() => setSearchOpen((v) => !v)} aria-expanded={searchOpen} />
            <Link to="/wishlist" className="relative hidden h-9 w-9 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600 sm:flex" aria-label={`Wishlist, ${wishCount} items`}>
              <Heart className="h-[18px] w-[18px]" />
              <CountBadge n={wishCount} />
            </Link>
            <ThemeToggle />
            {isCustomer && <NotificationsBell />}
            <Link to={accountTo} className="flex h-9 w-9 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600" aria-label={user ? 'Your account' : 'Sign in'}>
              <User className="h-[18px] w-[18px]" />
            </Link>
            <button type="button" onClick={() => cart.openDrawer()} className="relative flex h-9 w-9 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600" aria-label={`Open cart, ${cartCount} items`}>
              <ShoppingBag className="h-[18px] w-[18px]" />
              <CountBadge n={cartCount} />
            </button>
          </div>
        </div>
        {searchOpen && <div className="container-page pb-3 md:hidden"><SearchForm autoFocus onDone={() => setSearchOpen(false)} /></div>}
      </header>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} side="left" title="Menu" width="max-w-xs">
        <nav aria-label="Mobile" className="flex flex-col p-3">
          {storeNav.map((l) => (
            <Link key={l.to} to={l.to} className={cn('display rounded-md px-3 py-3 text-xl transition-colors hover:text-gold-600', isActive(l.to) ? 'text-gold-600' : 'text-ink')} aria-current={isActive(l.to) ? 'page' : undefined}>{l.label}</Link>
          ))}
          <hr className="my-3 border-line" />
          <Link to="/wishlist" className="rounded-md px-3 py-3 text-[15px] text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600">Wishlist ({wishCount})</Link>
          <Link to={accountTo} className="rounded-md px-3 py-3 text-[15px] text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600">{user ? 'My account' : 'Sign in / Register'}</Link>
          <Link to="/contact" className="rounded-md px-3 py-3 text-[15px] text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600">Help & contact</Link>
          <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-line px-3 py-3">
            <span className="text-[13px] text-ink-soft">Appearance</span>
            <ThemeToggle variant="segmented" />
          </div>
          {user && (
            <button type="button" onClick={() => { dispatch(logout()); setMenuOpen(false); }} className="flex items-center gap-2 rounded-md px-3 py-3 text-left text-[15px] text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          )}
        </nav>
      </Drawer>
    </>
  );
}

const newsletterSchema = z.object({ email: z.string().trim().email('Enter a valid email') });

function Newsletter() {
  const toast = useToast();
  const navigate = useNavigate();
  const { isCustomer } = useAuth();
  const [update, { isLoading }] = useUpdateProfileMutation();
  const { data: profile } = useGetProfileQuery(undefined, { skip: !isCustomer });
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(newsletterSchema) });
  const onSubmit = handleSubmit(async ({ email }) => {
    if (!isCustomer) {
      navigate(`/register?email=${encodeURIComponent(email)}&tips=1`);
      return;
    }
    const ok = await toast.run(update({ name: profile.name, phone: profile.phone, marketingOptIn: true }), "You're subscribed", 'Cleaning tips will go to the email on your account.');
    if (ok) reset();
  });
  return (
    <form noValidate onSubmit={onSubmit} className="w-full max-w-md">
      <label htmlFor="newsletter" className="sr-only">Email address</label>
      <div className="flex gap-2">
        <input id="newsletter" type="email" placeholder="Your email address" defaultValue={profile?.email} {...register('email')} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'newsletter-err' : undefined}
          className="h-12 min-w-0 flex-1 rounded-md border border-line bg-sunken px-4 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-300 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20" />
        <Button type="submit" size="lg" loading={isLoading}>Subscribe</Button>
      </div>
      {errors.email && <p id="newsletter-err" role="alert" className="mt-1.5 text-xs text-danger-fg">{errors.email.message}</p>}
    </form>
  );
}

const SOCIAL = [
  { label: 'Instagram', icon: InstagramIcon, href: config.social.instagram },
  { label: 'Facebook', icon: FacebookIcon, href: config.social.facebook },
  { label: 'YouTube', icon: YoutubeIcon, href: config.social.youtube },
].filter((s) => s.href);

function Footer() {
  const tax = useTaxInfo();
  return (
    <footer className="theme-dark mt-28 border-t border-line bg-onyx text-ink-soft">
      {/* Newsletter band */}
      <div className="border-b border-line">
        <div className="container-page flex flex-col items-start justify-between gap-8 py-14 lg:flex-row lg:items-center">
          <div className="max-w-lg">
            <p className="eyebrow flex items-center gap-3"><span className="gold-rule" aria-hidden />The {config.storeName} letter</p>
            <h2 className="display mt-3 text-3xl font-medium text-ink sm:text-4xl">Considered care, <span className="italic text-gold-600">once a month.</span></h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">Early access to new collections, care rituals and members-only offers. No noise.</p>
          </div>
          <Newsletter />
        </div>
      </div>

      <div className="container-page grid grid-cols-2 gap-10 py-16 md:grid-cols-[1.6fr_repeat(3,1fr)]">
        <div className="col-span-2 space-y-6 md:col-span-1">
          <Logo size="lg" tagline />
          <p className="max-w-xs text-sm leading-relaxed text-ink-muted">Reusable cloths and plant-based refills, crafted for a home that needs less throwing away.</p>
          <ul className="space-y-2 text-sm">
            <li><a href={`mailto:${config.supportEmail}`} className="inline-flex items-center gap-2.5 transition-colors hover:text-gold-600"><Mail className="h-4 w-4 text-gold-600" aria-hidden />{config.supportEmail}</a></li>
            <li><a href={`tel:${String(config.supportPhone).replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-2.5 transition-colors hover:text-gold-600"><Phone className="h-4 w-4 text-gold-600" aria-hidden />{config.supportPhone}</a></li>
          </ul>
          {SOCIAL.length > 0 && <ul className="flex gap-2" aria-label="Social media">
            {SOCIAL.map(({ label, icon: Icon, href }) => (
              <li key={label}>
                <a href={href} target="_blank" rel="noreferrer noopener" aria-label={label} className="flex h-10 w-10 items-center justify-center rounded-full border border-line text-ink-soft transition-colors duration-300 hover:border-gold hover:bg-gold hover:text-on-gold">
                  <Icon className="h-4 w-4" aria-hidden />
                </a>
              </li>
            ))}
          </ul>}
        </div>
        {footerNav.map((col) => (
          <div key={col.title}>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gold-600">{col.title}</h2>
            <ul className="mt-5 space-y-3 text-sm">
              {col.links.map((l) => (
                <li key={l.to}><Link to={l.to} className="text-ink-muted transition-colors duration-300 hover:text-gold-600">{l.label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="container-page flex flex-col gap-2 py-6 text-xs text-ink-muted sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} {config.storeName}. All rights reserved. {tax.note && `Prices ${tax.inclusive ? 'include' : 'exclude'} ${tax.label}.`}</p>
          <p className="flex flex-wrap gap-x-4">
            <span className="tracking-[0.18em] uppercase">Crafted with care in India</span>
            {analyticsConfigured && <button type="button" className="underline-offset-4 hover:text-gold-600 hover:underline" onClick={openConsent}>Cookie preferences</button>}
          </p>
        </div>
      </div>
    </footer>
  );
}

/** Campaign links like /?coupon=WELCOME10 — remember the code and apply it when the cart has items. */
function CouponFromLink() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const code = params.get('coupon');
  useEffect(() => {
    if (!code || !/^[A-Za-z0-9_-]{3,20}$/.test(code)) return;
    try {
      sessionStorage.setItem(PENDING_COUPON_KEY, code.toUpperCase());
    } catch {
      return;
    }
    toast.info(`Code ${code.toUpperCase()} saved`, 'It will be applied in your cart.');
    const next = new URLSearchParams(params);
    next.delete('coupon');
    setParams(next, { replace: true });
  }, [code]);
  return null;
}

export default function StoreLayout() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-gold focus:px-4 focus:py-2 focus:text-on-gold focus:shadow">Skip to content</a>
      <CouponFromLink />
      <Header />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
    </div>
  );
}

