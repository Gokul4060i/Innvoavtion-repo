import { Pressable, View } from 'react-native';
import { Link } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { discountPercent } from '@brightnest/shared';
import { Text, ProductImage, C } from './ui';
import { formatPrice } from '../lib/format';
import { useWishlist } from '../lib/hooks';

/** Grid card: photo (or tone placeholder), name, price and a wishlist heart. */
export function ProductCard({ product, width }) {
  const wishlist = useWishlist();
  const saved = wishlist.has(product.id);
  const off = discountPercent(product.price, product.compareAtPrice);
  const outOfStock = product.stock === 0;
  return (
    <View style={{ width, marginBottom: 16 }}>
      <Link href={`/product/${product.slug}`} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={`${product.name}, ${formatPrice(product.price)}`} testID={`product-${product.slug}`}>
          <ProductImage src={product.images?.find((i) => i.url)?.url} tone={product.tone} label={product.name} />
          <Text variant="strong" numberOfLines={2} style={{ marginTop: 8 }}>{product.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
            <Text variant="price" style={{ fontSize: 15 }}>{formatPrice(product.price)}</Text>
            {off > 0 && <Text variant="muted" style={{ textDecorationLine: 'line-through' }}>{formatPrice(product.compareAtPrice)}</Text>}
          </View>
          {outOfStock ? <Text variant="muted" style={{ color: C.danger }}>Out of stock</Text> : product.rating ? <Text variant="muted">★ {product.rating.toFixed(1)} ({product.reviewCount})</Text> : null}
        </Pressable>
      </Link>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        accessibilityState={{ selected: saved }}
        onPress={() => wishlist.toggle(product.id)}
        hitSlop={6}
        style={{ position: 'absolute', top: 8, right: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name={saved ? 'heart' : 'heart-outline'} size={20} color={saved ? C.clay500 : C.ink} />
      </Pressable>
    </View>
  );
}
