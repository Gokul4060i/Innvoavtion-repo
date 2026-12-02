import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { zodFieldErrors, fieldErrors, errorMessage } from '@brightnest/shared';
import { useGetProfileQuery, useUpdateProfileMutation } from '../lib/api';
import { changePassword, sessionActions } from '../lib/session';
import { schemas } from '../lib/schemas';
import { Screen, Text, Button, Field, Checkbox, Card, Loading, Notice, ErrorState } from '../components/ui';
import { RequireAuth } from '../components/RequireAuth';
import { useToast } from '../components/Toast';

function Profile({ profile }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [update, { isLoading: saving }] = useUpdateProfileMutation();
  const [form, setForm] = useState({ name: profile.name || '', phone: profile.phone || '', marketingOptIn: Boolean(profile.marketingOptIn) });
  const [errors, setErrors] = useState({});
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwErrors, setPwErrors] = useState({});
  const [pwMessage, setPwMessage] = useState(null);
  const [changing, setChanging] = useState(false);

  async function saveProfile() {
    const errs = zodFieldErrors(schemas.profileSchema.safeParse(form));
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      const u = await update(form).unwrap();
      dispatch(sessionActions.userUpdated({ name: u?.name || form.name }));
      toast.success('Profile saved');
    } catch (e) {
      setErrors(fieldErrors(e));
      toast.error(errorMessage(e));
    }
  }

  async function savePassword() {
    const errs = zodFieldErrors(schemas.changePasswordSchema.safeParse(pw));
    setPwErrors(errs);
    setPwMessage(null);
    if (Object.keys(errs).length) return;
    setChanging(true);
    const res = await dispatch(changePassword({ currentPassword: pw.currentPassword, newPassword: pw.newPassword }));
    setChanging(false);
    if (res.error) {
      setPwErrors(fieldErrors(res.payload));
      setPwMessage(res.payload?.data?.error?.message || 'Could not change your password.');
      return;
    }
    setPw({ currentPassword: '', newPassword: '', confirmPassword: '' });
    toast.success('Password changed. Other devices have been signed out.');
  }

  return (
    <Screen>
      <Card style={{ marginBottom: 16 }}>
        <Text variant="h3" style={{ marginBottom: 12 }}>Your details</Text>
        <Field label="Name" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} error={errors.name} />
        <Field label="Email" value={profile.email || ''} editable={false} hint="Contact us to change your email address." />
        <Field label="Phone" value={form.phone} onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))} error={errors.phone} keyboardType="phone-pad" />
        <Checkbox checked={form.marketingOptIn} onChange={(v) => setForm((f) => ({ ...f, marketingOptIn: v }))} label="Send me offers and cleaning tips" />
        <Button title="Save details" onPress={saveProfile} loading={saving} />
      </Card>
      <Card>
        <Text variant="h3" style={{ marginBottom: 12 }}>Change password</Text>
        {!!pwMessage && <Notice tone="danger">{pwMessage}</Notice>}
        <Field label="Current password" value={pw.currentPassword} onChangeText={(v) => setPw((p) => ({ ...p, currentPassword: v }))} error={pwErrors.currentPassword} secure autoComplete="current-password" />
        <Field label="New password" value={pw.newPassword} onChangeText={(v) => setPw((p) => ({ ...p, newPassword: v }))} error={pwErrors.newPassword} secure autoComplete="new-password" hint="At least 8 characters, with a letter and a number" />
        <Field label="Confirm new password" value={pw.confirmPassword} onChangeText={(v) => setPw((p) => ({ ...p, confirmPassword: v }))} error={pwErrors.confirmPassword} secure autoComplete="new-password" />
        <Button title="Change password" variant="outline" onPress={savePassword} loading={changing} />
      </Card>
    </Screen>
  );
}

function LoadProfile() {
  const { data, isLoading, isError, refetch } = useGetProfileQuery();
  if (isLoading) return <Loading />;
  if (isError) return <ErrorState onRetry={refetch} />;
  return <Profile profile={data} />;
}

export default function ProfileScreen() {
  return (
    <RequireAuth>
      <LoadProfile />
    </RequireAuth>
  );
}
