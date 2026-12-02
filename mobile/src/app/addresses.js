import { useState } from 'react';
import { useRouter } from 'expo-router';
import { errorMessage } from '@brightnest/shared';
import { useGetAddressesQuery, useDeleteAddressMutation, useSaveAddressMutation } from '../lib/api';
import { Screen, Text, Button, Card, Loading, ErrorState, EmptyState, Row } from '../components/ui';
import { RequireAuth } from '../components/RequireAuth';
import { useToast } from '../components/Toast';

function Addresses() {
  const router = useRouter();
  const toast = useToast();
  const { data, isLoading, isError, refetch } = useGetAddressesQuery();
  const [remove] = useDeleteAddressMutation();
  const [save] = useSaveAddressMutation();
  const [confirmId, setConfirmId] = useState(null);
  if (isLoading) return <Loading />;
  if (isError) return <ErrorState onRetry={refetch} />;
  const run = async (p, ok) => {
    try {
      await p.unwrap();
      toast.success(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Screen testID="addresses-screen">
      {!data?.length && <EmptyState icon="location-outline" title="No saved addresses" description="Add one now to check out faster." />}
      {data?.map((a) => (
        <Card key={a.id} style={{ marginBottom: 10 }}>
          <Text variant="strong">{a.label || 'Address'}{a.isDefault ? ' · Default' : ''}</Text>
          <Text variant="soft" style={{ marginTop: 4 }}>{a.name} · {a.phone}{'\n'}{a.line1}{a.line2 ? `, ${a.line2}` : ''}{'\n'}{a.city}, {a.state} {a.postalCode}</Text>
          {confirmId === a.id ? (
            <Row style={{ marginTop: 10 }}>
              <Text style={{ flex: 1 }}>Remove this address?</Text>
              <Button title="Keep" variant="outline" size="sm" onPress={() => setConfirmId(null)} />
              <Button title="Remove" variant="danger" size="sm" onPress={() => run(remove({ id: a.id }), 'Address removed')} />
            </Row>
          ) : (
            <Row style={{ marginTop: 10, flexWrap: 'wrap' }}>
              <Button title="Edit" variant="secondary" size="sm" onPress={() => router.push(`/address-edit?id=${a.id}`)} />
              {!a.isDefault && <Button title="Make default" variant="ghost" size="sm" onPress={() => run(save({ ...a, isDefault: true }), 'Default address updated')} />}
              <Button title="Remove" variant="ghost" size="sm" onPress={() => setConfirmId(a.id)} />
            </Row>
          )}
        </Card>
      ))}
      <Button title="Add address" icon="add" onPress={() => router.push('/address-edit')} style={{ marginTop: 8 }} testID="add-address" />
    </Screen>
  );
}

export default function AddressesScreen() {
  return (
    <RequireAuth>
      <Addresses />
    </RequireAuth>
  );
}
