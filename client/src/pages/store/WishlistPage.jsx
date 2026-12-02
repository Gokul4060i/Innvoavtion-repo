import { Heart } from 'lucide-react';
import { Button, EmptyState, ErrorState } from '@/components/ui';
import { ProductGrid } from '@/components/store/ProductCard';
import { useWishlist } from '@/features/wishlist/wishlistSlice';
import { useGetProductsByIdsQuery } from '@/features/products/productsApi';
import { useAuth } from '@/features/auth/permissions';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function WishlistPage() {
  useDocumentTitle('Wishlist');
  const { isCustomer } = useAuth();
  const wishlist = useWishlist();
  const ids = wishlist.ids;
  const guest = useGetProductsByIdsQuery({ ids }, { skip: isCustomer || !ids.length });
  const products = isCustomer ? wishlist.products || [] : (guest.data || []).filter((p) => ids.includes(p.id));
  const loading = isCustomer ? wishlist.isLoading : guest.isLoading;

  return (
    <div className="container-page py-8 sm:py-12">
      <h1 className="display text-3xl font-medium sm:text-4xl">Wishlist</h1>
      <p className="mt-2 text-ink-soft">{isCustomer ? 'Saved to your account.' : 'Saved on this device — sign in to keep it across devices.'}</p>
      <div className="mt-8">
        {!ids.length && !loading ? (
          <EmptyState icon={Heart} title="Nothing saved yet" description="Save products you're considering and come back to them later." action={<Button to="/shop">Browse products</Button>} className="card" />
        ) : guest.isError ? (
          <ErrorState error={guest.error} onRetry={guest.refetch} />
        ) : (
          <ProductGrid products={products} loading={loading} count={Math.max(1, Math.min(ids.length, 4))} />
        )}
      </div>
    </div>
  );
}
