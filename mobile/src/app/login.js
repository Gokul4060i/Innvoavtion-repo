import { useState } from 'react';
import { View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import { zodFieldErrors, fieldErrors } from '@brightnest/shared';
import { signIn } from '../lib/session';
import { schemas } from '../lib/schemas';
import { Screen, Text, Button, Field, Notice } from '../components/ui';
import { useToast } from '../components/Toast';
import { safeNext } from '../lib/links';
import { useSession } from '../lib/hooks';
import { GoogleButton } from '../components/GoogleButton';

export default function Login() {
  const { next } = useLocalSearchParams();
  const router = useRouter();
  const dispatch = useDispatch();
  const toast = useToast();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const { isSignedIn } = useSession();

  async function submit() {
    const errs = zodFieldErrors(schemas.loginSchema.safeParse(form));
    setErrors(errs);
    setMessage(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    const res = await dispatch(signIn({ email: form.email.trim(), password: form.password }));
    if (res.error) {
      setBusy(false);
      const e = res.payload;
      setErrors(fieldErrors(e));
      setMessage(e?.data?.error?.message || (e?.status === 'FETCH_ERROR' ? "Can't reach the server. Check your connection." : 'Sign-in failed. Please try again.'));
      return;
    }
    toast.success(`Welcome back, ${res.payload.name.split(' ')[0]}`);
    router.dismissTo(safeNext(next));
  }

  // Already signed in (e.g. a stale link): go straight on. Not while a sign-in is finishing.
  if (isSignedIn && !busy) return <Redirect href={safeNext(next)} />;
  return (
    <Screen edges={['bottom']} testID="login-screen">
      <Text variant="display" style={{ marginBottom: 6 }}>Sign in</Text>
      <Text variant="muted" style={{ marginBottom: 20 }}>Your cart and wishlist come with you.</Text>
      {message && <Notice tone="danger" testID="login-error">{message}</Notice>}
      <GoogleButton
        onStart={() => setBusy(true)} // keeps the "already signed in" redirect from racing this navigation
        onError={(m) => {
          setMessage(m);
          if (m) setBusy(false);
        }}
        onSignedIn={(user) => {
          toast.success(`Welcome, ${user.name.split(' ')[0]}`);
          router.dismissTo(safeNext(next));
        }}
      />
      <Field label="Email" value={form.email} onChangeText={set('email')} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" testID="login-email" />
      <Field label="Password" value={form.password} onChangeText={set('password')} error={errors.password} secure autoComplete="current-password" textContentType="password" onSubmitEditing={submit} testID="login-password" />
      <Button title="Sign in" onPress={submit} loading={busy} testID="login-submit" />
      <View style={{ marginTop: 16, gap: 4 }}>
        <Button title="Forgot your password?" variant="ghost" onPress={() => router.push('/forgot-password')} />
        <Button title="New here? Create an account" variant="ghost" onPress={() => router.replace(`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`)} testID="go-register" />
      </View>
    </Screen>
  );
}
