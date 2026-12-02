import { FlatList } from 'react-native';
import { useGetMyReturnsQuery } from '../lib/api';
import { formatPrice, formatDate } from '../lib/format';
import { Text, Card, Badge, Loading, ErrorState, EmptyState, Row, C } from '../components/ui';
import { RequireAuth } from '../components/RequireAuth';

function Returns() {
  const { data, isLoading, isError, refetch, isFetching } = useGetMyReturnsQuery();
  if (isLoading) return <Loading />;
  if (isError) return <ErrorState onRetry={refetch} />;
  const list = Array.isArray(data) ? data : data?.items || [];
  return (
    <FlatList
      style={{ backgroundColor: C.canvas }}
      contentContainerStyle={{ padding: 16, flexGrow: 1 }}
      data={list}
      keyExtractor={(r) => r.id}
      refreshing={isFetching}
      onRefresh={refetch}
      ListEmptyComponent={<EmptyState icon="return-down-back-outline" title="No returns" description="Delivered orders can be returned from the order page, within the return window." />}
      renderItem={({ item: r }) => (
        <Card style={{ marginBottom: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="strong">{r.number}</Text>
            <Badge status={r.status} />
          </Row>
          <Text variant="muted" style={{ marginTop: 6 }}>Order {r.orderNumber} · {r.reason} · {r.resolution}</Text>
          <Text variant="muted">Requested {formatDate(r.createdAt)}{r.status === 'refunded' ? ` · ${formatPrice(r.refundAmount)} refunded` : ''}</Text>
        </Card>
      )}
    />
  );
}

export default function ReturnsScreen() {
  return (
    <RequireAuth>
      <Returns />
    </RequireAuth>
  );
}
