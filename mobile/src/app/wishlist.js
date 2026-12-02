import { useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGetProductsByIdsQuery } from '../lib/api';
import { useWishlist } from '../lib/hooks';
import { Screen, Loading, EmptyState, Button } from '../components/ui';
import { ProductCard } from '../components/ProductCard';

/** Works signed in (server list) and signed out (saved on this device, merged at sign-in). */
export default function Wishlist() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wishlist = useWishlist();
  const guestProducts = useGetProductsByIdsQuery({ ids: wishlist.ids }, { skip: Boolean(wishlist.products) || wishlist.ids.length === 0 });
  const products = wishlist.products || guestProducts.data || [];
  const cardWidth = (Math.min(width, 720) - 16 * 2 - 12) / 2;
  if (wishlist.isLoading || guestProducts.isLoading) return <Loading />;
  return (
    <Screen testID="wishlist-screen">
      {!wishlist.ids.length || !products.length ? (
        <EmptyState icon="heart-outline" title="Nothing saved yet" description="Tap the heart on any product to keep it here." action={<Button title="Browse products" onPress={() => router.push('/shop')} />} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {products.filter((p) => wishlist.ids.includes(p.id)).map((p) => <ProductCard key={p.id} product={p} width={cardWidth} />)}
        </View>
      )}
    </Screen>
  );
}
