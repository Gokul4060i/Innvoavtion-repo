import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { zodFieldErrors, fieldErrors, errorMessage } from '@brightnest/shared';
import { useGetAddressesQuery, useSaveAddressMutation } from '../lib/api';
import { schemas } from '../lib/schemas';
import { Screen, Button, Field, Checkbox, Notice, Row, Loading } from '../components/ui';
import { RequireAuth } from '../components/RequireAuth';
import { useToast } from '../components/Toast';

const EMPTY = { label: 'Home', name: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', isDefault: false };

function AddressForm({ id, initial }) {
  const router = useRouter();
  const toast = useToast();
  // Shared cache key: checkout reads the result to select the address that was just added.
  const [save, { isLoading }] = useSaveAddressMutation({ fixedCacheKey: 'address-form' });
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    const body = { ...form, id: id || undefined };
    const errs = zodFieldErrors(schemas.addressSchema.safeParse(body));
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await save(body).unwrap();
      toast.success('Address saved');
      router.back();
    } catch (e) {
      setErrors(fieldErrors(e));
      setMessage(errorMessage(e));
    }
  }

  return (
    <Screen testID="address-form">
      {!!message && <Notice tone="danger">{message}</Notice>}
      <Field label="Label" value={form.label} onChangeText={set('label')} error={errors.label} placeholder="Home, Office…" />
      <Field label="Full name" value={form.name} onChangeText={set('name')} error={errors.name} autoComplete="name" testID="address-name" />
      <Field label="Phone" value={form.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" autoComplete="tel" testID="address-phone" />
      <Field label="Address line 1" value={form.line1} onChangeText={set('line1')} error={errors.line1} autoComplete="street-address" testID="address-line1" />
      <Field label="Address line 2 (optional)" value={form.line2} onChangeText={set('line2')} error={errors.line2} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="City" value={form.city} onChangeText={set('city')} error={errors.city} style={{ flex: 1 }} testID="address-city" />
        <Field label="State" value={form.state} onChangeText={set('state')} error={errors.state} style={{ flex: 1 }} testID="address-state" />
      </Row>
      <Field label="PIN code" value={form.postalCode} onChangeText={set('postalCode')} error={errors.postalCode} keyboardType="number-pad" maxLength={6} autoComplete="postal-code" testID="address-pin" />
      <Checkbox checked={form.isDefault} onChange={set('isDefault')} label="Use as my default address" />
      <Button title="Save address" onPress={submit} loading={isLoading} testID="address-save" />
    </Screen>
  );
}

function LoadAddress() {
  const { id } = useLocalSearchParams();
  const { data, isLoading } = useGetAddressesQuery();
  if (isLoading) return <Loading />;
  const existing = id ? data?.find((x) => x.id === id) : null;
  const initial = existing ? { ...EMPTY, ...existing } : { ...EMPTY, isDefault: !data?.length };
  return <AddressForm key={existing?.id || 'new'} id={existing?.id} initial={initial} />;
}

export default function AddressEditScreen() {
  return (
    <RequireAuth>
      <LoadAddress />
    </RequireAuth>
  );
}
