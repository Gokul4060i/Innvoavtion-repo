import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, Heart, Tag, X } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, Input, ProductImage, Price, Skeleton } from '@/components/ui';
import { CartLine, FreeShippingMeter } from '@/components/store/CartDrawer';
import { useCart, cartLine, PENDING_COUPON_KEY } from '@/features/cart/useCart';
import { useWishlist } from '@/features/wishlist/wishlistSlice';
import { useGetProductsByIdsQuery } from '@/features/products/productsApi';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { errorMessage } from '@/services/api';
import { formatPrice } from '@/utils/format';

/**
 * Totals come from the server quote (GET /cart or POST /cart/quote). This component never
 * calculates discounts or shipping itself. It is not a <form> because checkout embeds it
 * inside its own form, and forms can't nest.
 */
export function OrderSummary({ shippingMethod, paymentMethod, editableCoupon = true, children }) {
  const toast = useToast();
  const cart = useCart({ shippingMethod, paymentMethod });
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const q = cart.quote;

  // Apply a code saved from a campaign link (/?coupon=CODE) once the cart is priced.
  const { applyCoupon } = cart;
  const ready = !!q && cart.items.length > 0 && !cart.couponCode;
  useEffect(() => {
    if (!ready || !editableCoupon) return;
    let pending = null;
    try {
      pending = sessionStorage.getItem(PENDING_COUPON_KEY);
      if (pending) sessionStorage.removeItem(PENDING_COUPON_KEY);
    } catch {
      /* storage unavailable */
    }
    if (!pending) return;
    applyCoupon(pending).then((err) => {
      if (err) {
        setCode(pending);
        setCodeError(err);
      } else toast.success(`Code ${pending} applied`);
    });
  }, [ready, editableCoupon, applyCoupon, toast]);

  const apply = async (e) => {
    e?.preventDefault();
    if (!code.trim()) return setCodeError('Enter a code');
    const err = await cart.applyCoupon(code.trim());
    if (err) setCodeError(err);
    else {
      setCode('');
      setCodeError('');
      toast.success(`Code ${code.trim().toUpperCase()} applied`);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-base font-semibold">Order summary</h2>
      {editableCoupon &&
        (cart.couponCode ? (
          <div className="mt-4 flex items-center justify-between rounded-lg bg-gold-50 px-3 py-2 text-sm">
            <span className="flex items-center gap-2 font-medium text-gold-700"><Tag className="h-4 w-4" /> {cart.couponCode}</span>
            <button type="button" onClick={() => cart.removeCoupon()} className="text-ink-muted hover:text-ink" aria-label="Remove coupon"><X className="h-4 w-4" /></button>
          </div>
        ) : (
          <div className="mt-4">
            <label htmlFor="coupon" className="text-sm text-ink-soft">Discount code</label>
            <div className="mt-1.5 flex gap-2">
              <Input id="coupon" value={code} onChange={(e) => { setCode(e.target.value); setCodeError(''); }} onKeyDown={(e) => e.key === 'Enter' && apply(e)} placeholder="Enter code" invalid={!!codeError} aria-describedby={codeError ? 'coupon-err' : undefined} />
              <Button type="button" variant="outline" loading={cart.applyingCoupon} onClick={apply}>Apply</Button>
            </div>
            {codeError && <p id="coupon-err" role="alert" className="mt-1.5 text-xs text-danger-fg">{codeError}</p>}
          </div>
        ))}
      {q?.couponError && (
        <p role="alert" className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          {q.couponError} <button type="button" className="ml-1 underline" onClick={() => cart.removeCoupon()}>Remove code</button>
        </p>
      )}
      <dl className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm">
        {!q ? (
          <><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-full" /><Skeleton className="h-5 w-full" /></>
        ) : (
          <>
            <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd className="tabular-nums">{formatPrice(q.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Shipping</dt><dd className="tabular-nums">{q.shipping === 0 ? 'Free' : formatPrice(q.shipping)}</dd></div>
            {q.codFee > 0 && <div className="flex justify-between"><dt className="text-ink-soft">Cash on delivery fee</dt><dd className="tabular-nums">{formatPrice(q.codFee)}</dd></div>}
            {q.discount > 0 && <div className="flex justify-between text-success-fg"><dt>Discount</dt><dd className="tabular-nums">−{formatPrice(q.discount)}</dd></div>}
            {q.tax > 0 && !q.taxInclusive && <div className="flex justify-between"><dt className="text-ink-soft">{q.taxLabel}</dt><dd className="tabular-nums">{formatPrice(q.tax)}</dd></div>}
            <div className="flex justify-between border-t border-line pt-3 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatPrice(q.total)}</dd></div>
          </>
        )}
      </dl>
      {cart.error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger-fg">{errorMessage(cart.error)}</p>}
      {q?.hasIssues && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger-fg">Some items need attention before you can check out.</p>}
      <p className="mt-3 text-xs text-ink-muted">{!q ? '\u00a0' : q.tax > 0 ? (q.taxInclusive ? `Includes ${formatPrice(q.tax)} ${q.taxLabel}.` : `${q.taxLabel} is added to the prices shown.`) : ''}</p>
      {children && <div className="mt-5">{children({ quote: q, blocked: !q || q.hasIssues || !!cart.error })}</div>}
    </Card>
  );
}

function SavedForLater() {
  const toast = useToast();
  const cart = useCart();
  const wishlist = useWishlist();
  const ids = wishlist.ids;
  const local = useGetProductsByIdsQuery({ ids }, { skip: !ids.length || !!wishlist.products });
  const products = (wishlist.products || local.data || []).filter((p) => !cart.items.some((i) => i.productId === p.id));
  if (!products.length) return null;
  return (
    <section className="mt-12">
      <h2 className="mb-4 flex items-center gap-2 text-base font-semibold"><Heart className="h-4 w-4" /> From your wishlist</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {products.slice(0, 4).map((p) => {
          const v = p.variants.find((x) => x.stock > 0);
          return (
            <li key={p.id} className="card flex items-center gap-3 p-3">
              <Link to={`/products/${p.slug}`} className="h-16 w-16 shrink-0 overflow-hidden rounded-lg"><ProductImage image={p.images.find((i) => i.url) || p.images[0]} tone={p.tone} label="" /></Link>
              <div className="min-w-0 flex-1">
                <Link to={`/products/${p.slug}`} className="block truncate text-sm font-medium hover:text-gold-600">{p.name}</Link>
                <Price value={p.price} />
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={!v}
                onClick={async () => {
                  try {
                    await cart.add(cartLine(p, v), { openDrawer: false });
                    wishlist.remove(p.id);
                  } catch (e) {
                    toast.error('Could not add to cart', errorMessage(e));
                  }
                }}
              >
                {v ? 'Move to cart' : 'Sold out'}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function CartPage() {
  useDocumentTitle('Cart');
  const cart = useCart();

  return (
    <div className="container-page py-8 sm:py-12">
      <h1 className="display text-3xl font-medium sm:text-4xl">Your cart</h1>
      {cart.isLoading ? (
        <Skeleton className="mt-8 h-64 w-full" />
      ) : cart.error && cart.isServer ? (
        <ErrorState error={cart.error} onRetry={cart.refetch} />
      ) : cart.items.length === 0 ? (
        <>
          <EmptyState icon={ShoppingBag} title="Your cart is empty" description="Looks like you haven't added anything yet." action={<Button to="/shop">Start shopping</Button>} className="card mt-8" />
          <SavedForLater />
        </>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_380px]">
          <div>
            <div className="card px-5 py-4"><FreeShippingMeter subtotal={cart.subtotal} /></div>
            <ul className="card mt-4 divide-y divide-line px-5">
              {cart.items.map((it) => <CartLine key={it.variantId} item={it} />)}
            </ul>
            <div className="mt-4 flex justify-between">
              <Button variant="ghost" to="/shop">← Continue shopping</Button>
              <Button variant="danger-ghost" onClick={() => cart.clear()}>Clear cart</Button>
            </div>
            <SavedForLater />
          </div>
          <div className="lg:sticky lg:top-24 lg:self-start">
            <OrderSummary>
              {({ blocked }) => <Button size="lg" className="w-full" to={blocked ? undefined : '/checkout'} disabled={blocked}>Proceed to checkout</Button>}
            </OrderSummary>
          </div>
        </div>
      )}
    </div>
  );
}

