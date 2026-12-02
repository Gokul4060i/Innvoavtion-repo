import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, MailCheck, KeyRound } from 'lucide-react';
import { Button, Card, Field, Input, Checkbox, ProductImage } from '@/components/ui';
import { Logo } from '@/components/store/Logo';
import { login, register as registerUser, googleSignIn, resetPassword, requestPasswordReset, clearAuthError } from '@/features/auth/authSlice';
import { GoogleButton } from '@/components/store/GoogleButton';
import { loginSchema, registerSchema, forgotPasswordSchema } from '@/validations';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useToast } from '@/hooks/useToast';
import { config } from '@/utils/config';

/** Only follow same-site relative redirects (prevents open-redirects via ?next=). */
const safeNext = (next, fallback) => (next && next.startsWith('/') && !next.startsWith('//') ? next : fallback);

function AuthCard({ title, subtitle, children, footer }) {
  return (
    <div className="container-page py-10 sm:py-16">
      <div className="grid overflow-hidden rounded-[var(--radius-card)] border border-line lg:grid-cols-[1fr_1.05fr]">
        {/* Editorial panel */}
        <div className="relative hidden min-h-[40rem] bg-onyx lg:block" aria-hidden>
          <ProductImage tone="sand" kind="fold" label="" sizes="50vw" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/10" />
          <div className="absolute inset-x-0 bottom-0 p-10 xl:p-12">
            <span className="gold-rule" />
            <p className="display mt-5 max-w-sm text-3xl leading-snug text-white italic">“Fewer things, chosen well, cared for longer.”</p>
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.28em] text-gold-600">The {config.storeName} house</p>
          </div>
        </div>
        {/* Form */}
        <div className="flex items-center justify-center bg-surface px-5 py-12 sm:px-12 sm:py-16">
          <div className="w-full max-w-md">
            <p className="eyebrow text-center">Members</p>
            <h1 className="display mt-3 text-center text-4xl font-medium">{title}</h1>
            {subtitle && <p className="mt-3 text-center text-sm text-ink-muted">{subtitle}</p>}
            <div className="mt-10">{children}</div>
            {footer && <p className="mt-8 border-t border-line pt-6 text-center text-sm text-ink-muted">{footer}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function PasswordInput(props) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? 'text' : 'password'} className="pr-10" {...props} />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-ink-muted transition-colors hover:text-gold-600" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function useAuthError() {
  const dispatch = useDispatch();
  const error = useSelector((s) => s.auth.error);
  const loading = useSelector((s) => s.auth.status === 'loading');
  useEffect(() => () => dispatch(clearAuthError()), [dispatch]);
  return { error, loading };
}

const ErrorBox = ({ children }) => (children ? <p role="alert" className="mb-4 rounded-md border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm text-danger-fg">{children}</p> : null);

const homeFor = (user) => (user.type === 'customer' ? '/' : user.area === 'admin' ? '/admin' : '/staff');

export function LoginPage() {
  useDocumentTitle('Sign in');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const { error, loading } = useAuthError();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const onSubmit = handleSubmit(async (v) => {
    const res = await dispatch(login(v));
    if (!res.error) navigate(safeNext(params.get('next'), homeFor(res.payload)), { replace: true });
  });
  const onGoogle = async (credential) => {
    const res = await dispatch(googleSignIn({ credential }));
    if (!res.error) navigate(safeNext(params.get('next'), '/'), { replace: true });
  };

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to track orders and check out faster." footer={<>New here? <Link to={`/register${params.get('next') ? `?next=${encodeURIComponent(params.get('next'))}` : ''}`} className="font-medium text-gold-600 hover:underline">Create an account</Link></>}>
      {state?.reason === 'staff' && <p className="mb-4 rounded-lg bg-info-soft px-3 py-2 text-sm text-info">You're signed in as staff. Sign in with a customer account to view this page.</p>}
      {params.get('next') === '/checkout' && <p className="mb-4 rounded-lg bg-info-soft px-3 py-2 text-sm text-info">Sign in or create an account to check out — your cart comes with you.</p>}
      <ErrorBox>{error}</ErrorBox>
      <GoogleButton onCredential={onGoogle} text="signin_with" />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Email" error={errors.email?.message} required><Input type="email" autoComplete="email" {...register('email')} /></Field>
        <Field label="Password" error={errors.password?.message} required><PasswordInput autoComplete="current-password" {...register('password')} /></Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-sm text-gold-600 hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={loading}>Sign in</Button>
      </form>
    </AuthCard>
  );
}

export function RegisterPage() {
  useDocumentTitle('Create account');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const { error, loading } = useAuthError();
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: params.get('email') || '', marketingOptIn: params.get('tips') === '1' },
  });

  const onSubmit = handleSubmit(async (v) => {
    const res = await dispatch(registerUser(v));
    if (!res.error) {
      toast.success(`Welcome to ${config.storeName}`, 'Your account is ready.');
      navigate(safeNext(params.get('next'), '/'), { replace: true });
    }
  });
  const onGoogle = async (credential) => {
    const res = await dispatch(googleSignIn({ credential }));
    if (!res.error) {
      toast.success(`Welcome to ${config.storeName}`, 'You are signed in with Google.');
      navigate(safeNext(params.get('next'), '/'), { replace: true });
    }
  };

  return (
    <AuthCard title="Create your account" subtitle="Save addresses, track orders and leave reviews." footer={<>Already have an account? <Link to={`/login${params.get('next') ? `?next=${encodeURIComponent(params.get('next'))}` : ''}`} className="font-medium text-gold-600 hover:underline">Sign in</Link></>}>
      <ErrorBox>{error}</ErrorBox>
      <GoogleButton onCredential={onGoogle} text="signup_with" note={<>By continuing with Google you agree to the <Link to="/terms" className="underline">terms</Link> and <Link to="/privacy" className="underline">privacy policy</Link>.</>} />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Full name" error={errors.name?.message} required><Input autoComplete="name" {...register('name')} /></Field>
        <Field label="Email" error={errors.email?.message} required><Input type="email" autoComplete="email" {...register('email')} /></Field>
        <Field label="Phone" error={errors.phone?.message} hint="Optional — for delivery updates."><Input type="tel" autoComplete="tel" {...register('phone')} /></Field>
        <Field label="Password" error={errors.password?.message} hint="At least 8 characters with a letter and a number." required><PasswordInput autoComplete="new-password" {...register('password')} /></Field>
        <Field label="Confirm password" error={errors.confirmPassword?.message} required><PasswordInput autoComplete="new-password" {...register('confirmPassword')} /></Field>
        <Checkbox label="Send me cleaning tips and offers (monthly)" {...register('marketingOptIn')} />
        <div>
          <Checkbox label={<>I agree to the <Link to="/terms" className="underline">terms</Link> and <Link to="/privacy" className="underline">privacy policy</Link></>} {...register('terms')} />
          {errors.terms && <p role="alert" className="mt-1 text-xs text-danger-fg">{errors.terms.message}</p>}
        </div>
        <Button type="submit" className="w-full" size="lg" loading={loading}>Create account</Button>
      </form>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  useDocumentTitle('Reset password');
  const [sentTo, setSentTo] = useState(null);
  const [failure, setFailure] = useState(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(forgotPasswordSchema) });
  const onSubmit = handleSubmit(async (v) => {
    setFailure(null);
    try {
      await requestPasswordReset(v.email);
      setSentTo(v.email);
    } catch (e) {
      setFailure(e.message);
    }
  });
  return (
    <AuthCard title="Reset your password" subtitle="We'll email you a link to choose a new one." footer={<Link to="/login" className="font-medium text-gold-600 hover:underline">Back to sign in</Link>}>
      {sentTo ? (
        <div className="text-center">
          <MailCheck className="mx-auto h-10 w-10 text-success-fg" />
          <p className="mt-4 font-medium">Check your inbox</p>
          <p className="mt-1 text-sm text-ink-soft">If an account exists for {sentTo}, a reset link is on its way. It expires in 30 minutes.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <ErrorBox>{failure}</ErrorBox>
          <Field label="Email" error={errors.email?.message} required><Input type="email" autoComplete="email" {...register('email')} /></Field>
          <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>Send reset link</Button>
        </form>
      )}
    </AuthCard>
  );
}

const resetSchema = z
  .object({
    password: z.string().min(8, 'Use at least 8 characters').regex(/[A-Za-z]/, 'Include at least one letter').regex(/\d/, 'Include at least one number'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

/** Handles both password-reset emails and staff invitation links (?invite=1). */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const invite = params.get('invite') === '1';
  useDocumentTitle(invite ? 'Set your password' : 'Choose a new password');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  // Keep the one-time token in memory and take it out of the address bar, so it doesn't linger in
  // browser history, get copied with the URL, or reach analytics.
  const [token] = useState(() => params.get('token'));
  useEffect(() => {
    if (params.get('token')) window.history.replaceState(window.history.state, '', invite ? '/reset-password?invite=1' : '/reset-password');
  }, [params, invite]);
  const { error, loading } = useAuthError();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(resetSchema) });

  const onSubmit = handleSubmit(async ({ password }) => {
    const res = await dispatch(resetPassword({ token, password }));
    if (!res.error) {
      toast.success(invite ? 'Welcome aboard' : 'Password updated', "You're signed in.");
      navigate(homeFor(res.payload), { replace: true });
    }
  });

  if (!token) {
    return (
      <AuthCard title="Link incomplete" footer={<Link to="/forgot-password" className="font-medium text-gold-600 hover:underline">Request a new link</Link>}>
        <p className="text-sm text-ink-soft">This page needs the link from your email. Open the email again and tap the button, or request a new link.</p>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={invite ? 'Set your password' : 'Choose a new password'} subtitle={invite ? 'Finish setting up your staff account.' : 'Signing in with the new password will sign you out everywhere else.'}>
      <ErrorBox>{error && <>{error} <Link to="/forgot-password" className="underline">Request a new link</Link></>}</ErrorBox>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="New password" error={errors.password?.message} hint="At least 8 characters with a letter and a number." required><PasswordInput autoComplete="new-password" {...register('password')} /></Field>
        <Field label="Confirm password" error={errors.confirmPassword?.message} required><PasswordInput autoComplete="new-password" {...register('confirmPassword')} /></Field>
        <Button type="submit" icon={KeyRound} className="w-full" size="lg" loading={loading}>{invite ? 'Set password and sign in' : 'Update password'}</Button>
      </form>
    </AuthCard>
  );
}

/** Staff sign-in. The account's role decides whether they land in the admin dashboard or the workspace. */
export function StaffLoginPage() {
  useDocumentTitle('Staff sign-in');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { error, loading } = useAuthError();
  const [notStaff, setNotStaff] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit(async (v) => {
    setNotStaff(false);
    const res = await dispatch(login(v));
    if (res.error) return;
    if (res.payload.type !== 'staff') {
      setNotStaff(true);
      return;
    }
    const home = homeFor(res.payload);
    const next = safeNext(params.get('next'), home);
    navigate(next.startsWith(home) ? next : home, { replace: true });
  });

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="container-page flex h-[4.5rem] items-center justify-between border-b border-line">
        <Logo suffix="Staff" />
        <Link to="/" className="text-[12px] font-semibold uppercase tracking-[0.2em] text-ink-muted transition-colors hover:text-gold-600">Back to store</Link>
      </header>
      <main className="container-page flex flex-1 justify-center py-10 sm:py-16">
        <div className="w-full max-w-md">
          <p className="eyebrow">Team access</p>
          <h1 className="display mt-3 text-4xl font-medium">Staff sign-in</h1>
          <p className="mt-2 text-ink-muted">For the admin dashboard and the employee workspace.</p>
          <Card className="mt-8 p-6 sm:p-8">
            <ErrorBox>{error}</ErrorBox>
            {notStaff && <ErrorBox>That's a customer account. <Link to="/account" className="underline">Go to your account</Link>.</ErrorBox>}
            <form onSubmit={onSubmit} noValidate className="space-y-4">
              <Field label="Work email" error={errors.email?.message} required><Input type="email" autoComplete="username" {...register('email')} /></Field>
              <Field label="Password" error={errors.password?.message} required><PasswordInput autoComplete="current-password" {...register('password')} /></Field>
              <div className="flex justify-end"><Link to="/forgot-password" className="text-sm text-gold-600 hover:underline">Forgot password?</Link></div>
              <Button type="submit" className="w-full" size="lg" loading={loading}>Sign in</Button>
            </form>
          </Card>
          <p className="mt-6 text-sm text-ink-muted">New team member? Use the link in your invitation email to set a password.</p>
        </div>
      </main>
    </div>
  );
}
