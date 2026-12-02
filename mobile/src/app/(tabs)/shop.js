import { useState } from 'react';
import { FlatList, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useGetCategoriesQuery, useGetProductFeedQuery } from '../../lib/api';
import { Text, Loading, ErrorState, EmptyState, Button, C } from '../../components/ui';
import { ProductCard } from '../../components/ProductCard';

const SORTS = [
  ['featured', 'Featured'],
  ['newest', 'Newest'],
  ['price-asc', 'Price ↑'],
  ['price-desc', 'Price ↓'],
  ['rating', 'Top rated'],
];

function Chip({ label, active, onPress, testID }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} testID={testID} style={{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: active ? C.pine700 : C.line, backgroundColor: active ? C.pine700 : C.surface, marginRight: 8 }}>
      <Text style={{ color: active ? '#fff' : C.ink, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export default function Shop() {
  // Search, category and sort live in the URL, so home-screen links and deep links open a filtered shop.
  const params = useLocalSearchParams();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const search = typeof params.q === 'string' ? params.q : '';
  const category = typeof params.category === 'string' ? params.category : '';
  const sort = typeof params.sort === 'string' ? params.sort : 'featured';
  const [q, setQ] = useState(search);
  const filterKey = `${search}|${category}|${sort}`;
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const setFilter = (next) => router.setParams(next);

  const categories = useGetCategoriesQuery();
  const res = useGetProductFeedQuery({ q: search, category, sort, page, pageSize: 12 });
  const items = res.data?.items || [];

  const columns = width >= 700 ? 3 : 2;
  const cardWidth = (Math.min(width, 900) - 16 * 2 - 12 * (columns - 1)) / columns;
  const hasMore = Boolean(res.data && res.data.page < res.data.pages);
  const loadMore = () => hasMore && !res.isFetching && setPaging({ key: filterKey, page: page + 1 });

  const header = (
      <View style={{ paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.lineStrong, borderRadius: 12, paddingHorizontal: 12, marginBottom: 12 }}>
          <Ionicons name="search" size={18} color={C.inkMuted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => setFilter({ q: q.trim() || undefined })}
            placeholder="Search cloths, sponges, kits…"
            placeholderTextColor={C.inkMuted}
            returnKeyType="search"
            accessibilityLabel="Search products"
            testID="search-input"
            style={{ flex: 1, minHeight: 46, paddingHorizontal: 8, fontSize: 16, color: C.ink }}
          />
          {!!q && (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => { setQ(''); setFilter({ q: undefined }); }} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={C.inkMuted} />
            </Pressable>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
          <Chip label="All" active={!category} onPress={() => setFilter({ category: undefined })} testID="category-all" />
          {(categories.data || []).map((c) => (
            <Chip key={c.id} label={c.name} active={category === c.slug} onPress={() => setFilter({ category: c.slug })} testID={`category-${c.slug}`} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {SORTS.map(([value, label]) => (
            <Chip key={value} label={label} active={sort === value} onPress={() => setFilter({ sort: value === 'featured' ? undefined : value })} testID={`sort-${value}`} />
          ))}
        </ScrollView>
        {res.data && <Text variant="muted" style={{ marginTop: 10 }} testID="result-count">{res.data.total} {res.data.total === 1 ? 'product' : 'products'}{search ? ` for “${search}”` : ''}</Text>}
      </View>
  );

  if (res.isError && !items.length) return <ErrorState onRetry={res.refetch} />;
  const loadingFirstPage = res.isFetching && page === 1;
  return (
    <FlatList
      testID="shop-screen"
      key={columns}
      data={loadingFirstPage ? [] : items}
      numColumns={columns}
      keyExtractor={(p) => p.id}
      columnWrapperStyle={{ gap: 12 }}
      contentContainerStyle={{ padding: 16, backgroundColor: C.canvas, flexGrow: 1 }}
      style={{ backgroundColor: C.canvas }}
      ListHeaderComponent={header}
      renderItem={({ item }) => <ProductCard product={item} width={cardWidth} />}
      ListEmptyComponent={res.isFetching ? <Loading /> : <EmptyState icon="search-outline" title="No products found" description="Try a different search or category." />}
      ListFooterComponent={hasMore ? <Button title="Load more" variant="outline" loading={res.isFetching} onPress={loadMore} testID="load-more" /> : null}
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      keyboardShouldPersistTaps="handled"
    />
  );
}
