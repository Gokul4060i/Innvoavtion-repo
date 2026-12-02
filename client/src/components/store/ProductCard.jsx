import { Link } from 'react-router-dom';
import { Heart, ShoppingBag } from 'lucide-react';
import { ProductImage, Price, Rating, Badge, Skeleton } from '@/components/ui';
import { useWishlist } from '@/features/wishlist/wishlistSlice';
import { useCart, cartLine } from '@/features/cart/useCart';
import { useToast } from '@/hooks/useToast';
import { errorMessage } from '@/services/api';
import { cn } from '@/utils/format';

export { cartLine };

export function ProductCard({ product }) {
  const toast = useToast();
  const wishlist = useWishlist();
  const cart = useCart();
  const wished = wishlist.has(product.id);
  const firstInStock = product.variants.find((v) => v.stock > 0);
  const singleVariant = product.variants.length === 1;
  const cover = product.images.find((i) => i.url) || product.images[0];

  const quickAdd = async () => {
    try {
      await cart.add(cartLine(product, firstInStock));
    } catch (e) {
      toast.error('Could not add to cart', errorMessage(e));
    }
  };

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface transition-[border-color,box-shadow,transform] duration-500 ease-[var(--ease-luxe)] hover:-translate-y-1 hover:border-gold/50 hover:shadow-[var(--shadow-card),var(--shadow-gold)]">
      <div className="relative aspect-[4/5] overflow-hidden bg-sunken">
        <Link to={`/products/${product.slug}`} className="block h-full" tabIndex={-1} aria-hidden>
          <ProductImage image={cover} tone={product.tone} label="" className="transition-transform duration-[1200ms] ease-[var(--ease-luxe)] group-hover:scale-[1.06]" />
        </Link>
        <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {product.isNew && <Badge tone="ivory">New</Badge>}
          {product.compareAtPrice > product.price && <Badge tone="accent">Sale</Badge>}
          {!firstInStock && <Badge tone="dark">Sold out</Badge>}
        </div>
        <button
          type="button"
          onClick={() => {
            wishlist.toggle(product.id);
            toast.info(wished ? 'Removed from wishlist' : 'Saved to wishlist', product.name);
          }}
          aria-pressed={wished}
          aria-label={wished ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-onyx/60 text-white/85 backdrop-blur-md transition-colors duration-300 hover:border-gold hover:text-gold-600"
        >
          <Heart className={cn('h-4 w-4', wished && 'fill-gold text-gold-600')} />
        </button>
        {firstInStock && singleVariant && (
          <button
            type="button"
            onClick={quickAdd}
            aria-label={`Add ${product.name} to cart`}
            className="absolute inset-x-3 bottom-3 z-10 hidden h-11 translate-y-3 items-center justify-center gap-2 rounded-md bg-gold text-[13px] font-semibold tracking-wide text-on-gold opacity-0 transition-[opacity,transform,background-color] duration-500 ease-[var(--ease-luxe)] hover:bg-gold-hover group-hover:translate-y-0 group-hover:opacity-100 focus:translate-y-0 focus:opacity-100 sm:flex"
          >
            <ShoppingBag className="h-4 w-4" /> Add to cart
          </button>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-muted">{product.category?.name}</p>
        <h3 className="display mt-1.5 text-[1.05rem] leading-snug font-medium sm:text-lg">
          <Link to={`/products/${product.slug}`} className="text-ink transition-colors duration-300 after:absolute after:inset-0 after:content-[''] hover:text-gold-600 focus:outline-none">
            {product.name}
          </Link>
        </h3>
        {product.reviewCount > 0 && <Rating value={product.rating} count={product.reviewCount} size="xs" className="relative mt-2" />}
        <div className="mt-auto pt-3">
          <Price value={product.price} compareAt={product.compareAtPrice} />
          {product.variants.length > 1 && <span className="ml-1 text-xs text-ink-muted">· {product.variants.length} options</span>}
        </div>
      </div>
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
      <Skeleton className="aspect-[4/5] w-full rounded-none" />
      <div className="p-4 sm:p-5">
        <Skeleton className="h-2.5 w-1/3" />
        <Skeleton className="mt-3 h-4 w-3/4" />
        <Skeleton className="mt-4 h-4 w-1/4" />
      </div>
    </div>
  );
}

export function ProductGrid({ products, loading, count = 8, columns = 4, className }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 sm:gap-5', columns === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4', className)}>
      {loading ? Array.from({ length: count }).map((_, i) => <ProductCardSkeleton key={i} />) : products.map((p) => <ProductCard key={p.id} product={p} />)}
    </div>
  );
}
