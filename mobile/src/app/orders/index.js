import { useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ORDER_GROUPS, ORDER_STATUS_LABELS, itemCount, titleCase } from '@brightnest/shared';
import { useGetMyOrdersQuery } from '../../lib/api';
import { formatPrice, formatDate } from '../../lib/format';
import { Text, Card, Badge, Loading, ErrorState, EmptyState, Button, ProductImage, Row, C } from '../../components/ui';
import { RequireAuth } from '../../components/RequireAuth';

function Orders() {
  const router = useRouter();
  const { data, isLoading, isError, refetch, isFetching } = useGetMyOrdersQuery();
  const [filter, setFilter] = useState('all');
  if (isLoading) return <Loading />;
  if (isError) return <ErrorState onRetry={refetch} />;
  const orders = data?.items || [];
  const list = orders.filter(ORDER_GROUPS[filter]);
  return (
    <FlatList
      testID="orders-screen"
      style={{ backgroundColor: C.canvas }}
      contentContainerStyle={{ padding: 16, flexGrow: 1 }}
      data={list}
      keyExtractor={(o) => o.id}
      refreshing={isFetching}
      onRefresh={refetch}
      ListHeaderComponent={
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {Object.keys(ORDER_GROUPS).map((f) => (
            <Pressable key={f} accessibilityRole="button" accessibilityState={{ selected: filter === f }} onPress={() => setFilter(f)} style={{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 999, marginRight: 8, backgroundColor: filter === f ? C.pine700 : C.surface, borderWidth: 1, borderColor: filter === f ? C.pine700 : C.line }}>
              <Text style={{ color: filter === f ? '#fff' : C.ink }}>{titleCase(f)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      }
      ListEmptyComponent={<EmptyState icon="receipt-outline" title={orders.length ? 'No orders in this view' : 'No orders yet'} description={orders.length ? 'Try another filter.' : 'When you place an order it will appear here.'} action={!orders.length && <Button title="Start shopping" onPress={() => router.push('/shop')} />} />}
      renderItem={({ item: o }) => (
        <Pressable accessibilityRole="link" accessibilityLabel={`Order ${o.number}, ${ORDER_STATUS_LABELS[o.status]}, ${formatPrice(o.total)}`} onPress={() => router.push(`/orders/${o.id}`)} testID={`order-${o.number}`}>
          <Card style={{ marginBottom: 10 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="strong">{o.number}</Text>
              <Badge status={o.status} label={ORDER_STATUS_LABELS[o.status]} />
            </Row>
            <Row style={{ marginTop: 10 }}>
              {o.items.slice(0, 3).map((it) => (
                <View key={it.variantId} style={{ width: 44 }}>
                  <ProductImage src={it.image} tone={it.tone} rounded={8} />
                </View>
              ))}
              <View style={{ flex: 1, marginLeft: 6 }}>
                <Text variant="muted">{itemCount(o)} items · {formatDate(o.placedAt)}</Text>
              </View>
              <Text variant="strong">{formatPrice(o.total)}</Text>
            </Row>
          </Card>
        </Pressable>
      )}
    />
  );
}

export default function OrdersScreen() {
  return (
    <RequireAuth>
      <Orders />
    </RequireAuth>
  );
}
