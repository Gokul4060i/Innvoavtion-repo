import { useWindowDimensions, View, Pressable } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useGetFeaturedProductsQuery, useGetCategoriesQuery, useGetHomeContentQuery } from '../../lib/api';
import { Screen, Text, Button, Loading, ErrorState, Card, C } from '../../components/ui';
import { ProductCard } from '../../components/ProductCard';
import { appHref } from '../../lib/links';
import { TONES } from '@brightnest/shared';

export default function Home() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const content = useGetHomeContentQuery();
  const featured = useGetFeaturedProductsQuery();
  const categories = useGetCategoriesQuery();
  const cardWidth = (Math.min(width, 720) - 16 * 2 - 12) / 2;

  if (content.isLoading) return <Loading />;
  if (content.isError) return <ErrorState onRetry={content.refetch} />;
  const c = content.data || {};
  const hero = c.hero || {};

  return (
    <Screen testID="home-screen">
      {c.announcement?.enabled && !!c.announcement.text && (
        <View style={{ backgroundColor: C.pine700, borderRadius: 12, padding: 10, marginBottom: 14 }}>
          <Text style={{ color: '#fff', textAlign: 'center', fontSize: 13 }}>{c.announcement.text}</Text>
        </View>
      )}
      <View style={{ backgroundColor: C.pine50, borderRadius: 20, padding: 20, marginBottom: 24 }}>
        {!!hero.eyebrow && <Text variant="label" style={{ color: C.pine600 }}>{hero.eyebrow.toUpperCase()}</Text>}
        <Text variant="display" accessibilityRole="header">{hero.title || 'Clean home, less waste.'}</Text>
        {!!hero.subtitle && <Text variant="soft" style={{ marginTop: 8 }}>{hero.subtitle}</Text>}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          <Button title={hero.ctaLabel || 'Shop now'} onPress={() => router.push(appHref(hero.ctaHref))} />
          {!!hero.secondaryLabel && <Button title={hero.secondaryLabel} variant="outline" onPress={() => router.push(appHref(hero.secondaryHref))} />}
        </View>
      </View>

      {!!categories.data?.length && (
        <>
          <Text variant="h2" accessibilityRole="header" style={{ marginBottom: 10 }}>Shop by category</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 }}>
            {categories.data.map((cat) => (
              <Link key={cat.id} href={`/shop?category=${cat.slug}`} asChild>
                <Pressable accessibilityRole="link" style={{ backgroundColor: (TONES[cat.tone] || TONES.sage).bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <Text variant="strong">{cat.name}</Text>
                </Pressable>
              </Link>
            ))}
          </View>
        </>
      )}

      <Text variant="h2" accessibilityRole="header" style={{ marginBottom: 12 }}>Bestsellers</Text>
      {featured.isLoading ? (
        <Loading />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {(featured.data || []).map((p) => (
            <ProductCard key={p.id} product={p} width={cardWidth} />
          ))}
        </View>
      )}

      {(c.banners || []).filter((b) => b.active !== false).map((b) => (
        <Card key={b.id || b.title} style={{ backgroundColor: (TONES[b.tone] || TONES.sage).bg, borderWidth: 0, marginTop: 8, marginBottom: 12 }}>
          <Text variant="h3">{b.title}</Text>
          {!!b.text && <Text variant="soft" style={{ marginTop: 4 }}>{b.text}</Text>}
          <Button title={b.ctaLabel} variant="secondary" size="sm" style={{ alignSelf: 'flex-start', marginTop: 12 }} onPress={() => router.push(appHref(b.href))} />
        </Card>
      ))}

      {!!c.benefits?.length && (
        <View style={{ marginTop: 12, gap: 10 }}>
          {c.benefits.map((b) => (
            <View key={b.title} style={{ flexDirection: 'row', gap: 10 }}>
              <Text style={{ color: C.pine600 }}>●</Text>
              <View style={{ flex: 1 }}>
                <Text variant="strong">{b.title}</Text>
                <Text variant="muted">{b.text}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}
