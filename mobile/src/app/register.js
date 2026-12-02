import { useState } from 'react';
import { Linking } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import { zodFieldErrors, fieldErrors } from '@brightnest/shared';
import { register } from '../lib/session';
import { schemas } from '../lib/schemas';
import { config } from '../lib/config';
import { Screen, Text, Button, Field, Checkbox, Notice } from '../components/ui';
import { useToast } from '../components/Toast';
import { safeNext } from '../lib/links';
import { GoogleButton } from '../components/GoogleButton';
import { googleAvailable, resolveWebClientId } from '../lib/google';
import { useGetPublicSettingsQuery } from '../lib/api';

export default function Register() {
  const { next } = useLocalSearchParams();
  const router = useRouter();
  const dispatch = useDispatch();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirmPassword: '', marketingOptIn: false, terms: false });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const settings = useGetPublicSettingsQuery();
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    const errs = zodFieldErrors(schemas.registerSchema.safeParse(form));
    setErrors(errs);
    setMessage(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    const res = await dispatch(register({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password, marketingOptIn: form.marketingOptIn }));
    setBusy(false);
    if (res.error) {
      setErrors(fieldErrors(res.payload));
      setMessage(res.payload?.data?.error?.message || 'Could not create your account. Please try again.');
      return;
    }
    toast.success('Account created');
    router.dismissTo(safeNext(next));
  }

  return (
    <Screen testID="register-screen">
      <Text variant="display" style={{ marginBottom: 16 }}>Create account</Text>
      {message && <Notice tone="danger" testID="register-error">{message}</Notice>}
      <GoogleButton
        onError={setMessage}
        onSignedIn={() => {
          toast.success('Signed in with Google');
          router.dismissTo(safeNext(next));
        }}
      />
      {googleAvailable(resolveWebClientId(settings.data)) && <Text variant="muted" style={{ marginTop: -8, marginBottom: 16, textAlign: 'center' }}>By continuing with Google you accept the terms and privacy policy.</Text>}
      <Field label="Full name" value={form.name} onChangeText={set('name')} error={errors.name} autoComplete="name" testID="register-name" />
      <Field label="Email" value={form.email} onChangeText={set('email')} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" testID="register-email" />
      <Field label="Phone (optional)" value={form.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" autoComplete="tel" />
      <Field label="Password" value={form.password} onChangeText={set('password')} error={errors.password} secure hint="At least 8 characters, with a letter and a number" autoComplete="new-password" testID="register-password" />
      <Field label="Confirm password" value={form.confirmPassword} onChangeText={set('confirmPassword')} error={errors.confirmPassword} secure autoComplete="new-password" testID="register-confirm" />
      <Checkbox checked={form.marketingOptIn} onChange={set('marketingOptIn')} label="Send me offers and cleaning tips (optional)" />
      <Checkbox checked={form.terms} onChange={set('terms')} label="I accept the terms and privacy policy" error={errors.terms} testID="register-terms" />
      <Button title="Read the terms" variant="ghost" size="sm" style={{ alignSelf: 'flex-start', marginBottom: 12 }} onPress={() => Linking.openURL(`${config.websiteUrl}/terms`)} />
      <Button title="Create account" onPress={submit} loading={busy} testID="register-submit" />
    </Screen>
  );
}
