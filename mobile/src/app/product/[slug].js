import { useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { cartLine, discountPercent, errorMessage, taxInfo, imagesForColor, COLOR_OPTION } from '@brightnest/shared';
import { useGetProductQuery, useGetProductReviewsQuery, useGetPublicSettingsQuery } from '../../lib/api';
import { useCart, useWishlist } from '../../lib/hooks';
import { formatPrice, formatDate } from '../../lib/format';
import { Screen, Text, Button, Loading, ErrorState, EmptyState, ProductImage, Stepper, Card, Row, Divider, C } from '../../components/ui';
import { ProductCard } from '../../components/ProductCard';
import { useToast } from '../../components/Toast';

/** Option names in the order they appear, e.g. ["Pack size", "Colour"]. */
const optionNames = (variants) => [...new Set(variants.flatMap((v) => Object.keys(v.options || {})))];

export default function ProductScreen() {
  const { slug } = useLocalSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { data, isLoading, isError, error, refetch } = useGetProductQuery({ slug });
  const settings = useGetPublicSettingsQuery();
  const cart = useCart();
  const wishlist = useWishlist();
  const [picked, setPicked] = useState({});
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const [shownColour, setShownColour] = useState(undefined);

  const p = data?.product;
  const variants = useMemo(() => (p?.variants || []).filter((v) => v.active !== false), [p]);
  const names = useMemo(() => optionNames(variants), [variants]);
  // Start from the first in-stock variant; the shopper's picks override it option by option.
  const defaults = (variants.find((v) => v.stock > 0) || variants[0])?.options || {};
  const choice = { ...defaults, ...picked };
  const variant = variants.find((v) => names.every((n) => v.options?.[n] === choice[n])) || null;
  // Photos follow the chosen colour; switching colour returns the carousel to that colour's first photo.
  const colour = choice[COLOR_OPTION] || '';
  if (shownColour !== colour) {
    setShownColour(colour);
    setImageIndex(0);
  }
  const reviews = useGetProductReviewsQuery({ productId: p?.id }, { skip: !p });

  if (isLoading) return <Loading />;
  if (isError) return error?.status === 404 ? <EmptyState icon="alert-circle-outline" title="Product not found" action={<Button title="Back to shop" onPress={() => router.replace('/shop')} />} /> : <ErrorState onRetry={refetch} />;

  const images = p.images?.length ? imagesForColor(p.images, colour) : [{ url: null }];
  const off = variant ? discountPercent(variant.price, variant.compareAtPrice) : 0;
  const saved = wishlist.has(p.id);
  const tax = taxInfo(settings.data);
  const maxQty = Math.max(1, Math.min(20, variant?.stock || 1));
  const cardWidth = (Math.min(width, 720) - 16 * 2 - 12) / 2;

  async function add() {
    if (!variant) return;
    setAdding(true);
    try {
      await cart.add(cartLine(p, variant, qty));
      toast.success(`Added to cart · ${p.name}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setAdding(false);
    }
  }

  return (
    <Screen testID="product-screen">
      <Stack.Screen options={{ title: '' }} />
      <ScrollView key={colour || 'all'} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setImageIndex(Math.round(e.nativeEvent.contentOffset.x / (Math.min(width, 720) - 32)))}>
        {images.map((img, i) => (
          <View key={img.id || i} style={{ width: Math.min(width, 720) - 32 }}>
            <ProductImage src={img.url} tone={img.tone || p.tone} label={img.alt || p.name} rounded={16} />
          </View>
        ))}
      </ScrollView>
      {images.length > 1 && (
        <Row style={{ justifyContent: 'center', marginTop: 8 }} gap={6}>
          {images.map((_, i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === imageIndex ? C.pine600 : C.lineStrong }} />)}
        </Row>
      )}

      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 16 }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          {!!p.category && <Text variant="muted">{p.category.name}</Text>}
          <Text variant="h2" accessibilityRole="header" testID="product-name">{p.name}</Text>
          {p.reviewCount > 0 && <Text variant="muted">★ {p.rating.toFixed(1)} · {p.reviewCount} reviews</Text>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Remove from wishlist' : 'Save to wishlist'} accessibilityState={{ selected: saved }} onPress={() => wishlist.toggle(p.id)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} testID="wishlist-toggle">
          <Ionicons name={saved ? 'heart' : 'heart-outline'} size={26} color={saved ? C.clay500 : C.ink} />
        </Pressable>
      </Row>

      {variant && (
        <Row style={{ alignItems: 'baseline', marginTop: 8 }}>
          <Text variant="price" style={{ fontSize: 22 }} testID="product-price">{formatPrice(variant.price)}</Text>
          {off > 0 && <Text variant="muted" style={{ textDecorationLine: 'line-through' }}>{formatPrice(variant.compareAtPrice)}</Text>}
          {off > 0 && <Text style={{ color: C.clay500, fontWeight: '600' }}>{off}% off</Text>}
        </Row>
      )}
      {!!tax.note && <Text variant="muted">{tax.note}</Text>}
      <Text variant="soft" style={{ marginTop: 10 }}>{p.shortDescription}</Text>

      {names.map((name) => (
        <View key={name} style={{ marginTop: 16 }}>
          <Text variant="label">{name}</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {[...new Set(variants.map((v) => v.options?.[name]).filter(Boolean))].map((value) => {
              const active = choice[name] === value;
              const exists = variants.some((v) => v.options?.[name] === value && names.every((n) => n === name || v.options?.[n] === choice[n]));
              return (
                <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: active }} aria-checked={active} accessibilityLabel={`${name}: ${value}`} onPress={() => setPicked((c) => ({ ...choice, ...c, [name]: value }))} style={{ minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: active ? C.pine700 : C.line, backgroundColor: active ? C.pine50 : C.surface, opacity: exists ? 1 : 0.45 }}>
                  <Text style={{ fontWeight: active ? '600' : '400' }}>{value}</Text>
                </Pressable>
              );
            })}
          </Row>
        </View>
      ))}

      <View style={{ marginTop: 18 }}>
        {!variant ? (
          <Text variant="error">This combination isn’t available.</Text>
        ) : variant.stock === 0 ? (
          <Text variant="error" testID="out-of-stock">Out of stock</Text>
        ) : (
          <Text variant="muted">{variant.stock <= (variant.lowStockThreshold || 10) ? `Only ${variant.stock} left` : 'In stock'} · SKU {variant.sku}</Text>
        )}
        <Row style={{ marginTop: 10 }} gap={12}>
          <Stepper value={qty} max={maxQty} onChange={setQty} />
          <Button title="Add to cart" icon="bag-add-outline" style={{ flex: 1 }} onPress={add} loading={adding} disabled={!variant || variant.stock === 0} testID="add-to-cart" />
        </Row>
      </View>

      {!!p.highlights?.length && (
        <Card style={{ marginTop: 20 }}>
          {p.highlights.map((h) => (
            <Row key={h} style={{ marginBottom: 4, alignItems: 'flex-start' }}>
              <Ionicons name="checkmark-circle" size={18} color={C.success} />
              <Text style={{ flex: 1 }}>{h}</Text>
            </Row>
          ))}
        </Card>
      )}
      {!!p.description && (
        <View style={{ marginTop: 20 }}>
          <Text variant="h3">About this product</Text>
          <Text variant="soft" style={{ marginTop: 6 }}>{p.description}</Text>
        </View>
      )}
      {!!p.specifications?.length && (
        <View style={{ marginTop: 16 }}>
          {p.specifications.map((s) => (
            <Row key={s.label} style={{ justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
              <Text variant="muted">{s.label}</Text>
              <Text style={{ flex: 1, textAlign: 'right', marginLeft: 12 }}>{s.value}</Text>
            </Row>
          ))}
        </View>
      )}

      <Divider />
      <Text variant="h3" style={{ marginBottom: 8 }}>Reviews</Text>
      {reviews.data?.items?.length ? (
        reviews.data.items.slice(0, 5).map((r) => (
          <View key={r.id} style={{ marginBottom: 14 }}>
            <Text variant="strong">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}  {r.title}</Text>
            <Text variant="soft">{r.body}</Text>
            <Text variant="muted">{r.customerName} · {formatDate(r.createdAt)}{r.verified ? ' · Verified purchase' : ''}</Text>
          </View>
        ))
      ) : (
        <Text variant="muted">No reviews yet. Bought this? You can review it from your delivered orders.</Text>
      )}

      {!!data.related?.length && (
        <>
          <Divider />
          <Text variant="h3" style={{ marginBottom: 12 }}>You may also like</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            {data.related.slice(0, 4).map((r) => <ProductCard key={r.id} product={r} width={cardWidth} />)}
          </View>
        </>
      )}
    </Screen>
  );
}
