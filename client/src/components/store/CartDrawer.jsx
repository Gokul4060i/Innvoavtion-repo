import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { ShoppingBag, Trash2, AlertTriangle } from 'lucide-react';
import { Drawer, Button, EmptyState, ProductImage, QuantityStepper } from '@/components/ui';
import { useCart } from '@/features/cart/useCart';
import { useGetPublicSettingsQuery } from '@/features/settings/settingsApi';
import { useToast } from '@/hooks/useToast';
import { errorMessage } from '@/services/api';
import { formatPrice } from '@/utils/format';

export function FreeShippingMeter({ subtotal }) {
  const { data: settings } = useGetPublicSettingsQuery();
  const threshold = settings?.shipping.freeShippingThreshold ?? 999;
  const left = Math.max(0, threshold - subtotal);
  const pct = Math.min(100, (subtotal / threshold) * 100);
  return (
    <div>
      <p className="text-sm text-ink-soft">
        {left > 0 ? <>Add <strong className="text-gold-600">{formatPrice(left)}</strong> more for free shipping</> : <>You've unlocked <strong className="text-gold-600">free shipping</strong></>}
      </p>
      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to free shipping">
        <div className="h-full rounded-full bg-gradient-to-r from-gold-400 to-gold-hover transition-all duration-700 ease-[var(--ease-luxe)]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const ISSUE = { unavailable: 'No longer available — remove to continue', out_of_stock: 'Out of stock — remove to continue', insufficient_stock: (n) => `Only ${n} left — lower the quantity` };

export function CartLine({ item, compact }) {
  const cart = useCart();
  const toast = useToast();
  const close = () => cart.closeDrawer();
  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      toast.error('Could not update your cart', errorMessage(e));
    }
  };
  const issue = item.issue === 'insufficient_stock' ? ISSUE.insufficient_stock(item.stock) : ISSUE[item.issue];
  return (
    <li className="flex gap-4 py-4">
      <Link to={`/products/${item.slug}`} className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-line bg-sunken sm:h-24 sm:w-24" onClick={close}>
        <ProductImage src={item.image} tone={item.tone} kind="stack" label={item.name} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex justify-between gap-3">
          <div className="min-w-0">
            <Link to={`/products/${item.slug}`} onClick={close} className="display text-[15px] font-medium text-ink transition-colors hover:text-gold-600">{item.name}</Link>
            <p className="text-xs text-ink-muted">{item.variantLabel}</p>
            {issue && <p className="mt-1 flex items-center gap-1 text-xs text-danger-fg"><AlertTriangle className="h-3.5 w-3.5" /> {issue}</p>}
          </div>
          <p className="text-sm font-semibold text-gold-600 tabular-nums">{formatPrice(item.price * item.quantity)}</p>
        </div>
        <div className="mt-auto flex items-center justify-between pt-2">
          <QuantityStepper size="sm" value={item.quantity} max={Math.max(1, Math.min(20, item.stock ?? 20))} onChange={(q) => run(() => cart.setQuantity(item.variantId, q))} label={`Quantity of ${item.name}`} />
          <button type="button" onClick={() => run(() => cart.remove(item.variantId))} className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-danger-fg" aria-label={`Remove ${item.name}`}>
            <Trash2 className="h-3.5 w-3.5" /> {!compact && 'Remove'}
          </button>
        </div>
      </div>
    </li>
  );
}

export function CartDrawer() {
  const open = useSelector((s) => s.cart.drawerOpen);
  const cart = useCart();
  const close = () => cart.closeDrawer();

  return (
    <Drawer
      open={open}
      onClose={close}
      title={`Your cart${cart.count ? ` (${cart.count})` : ''}`}
      footer={
        cart.items.length > 0 && (
          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">Subtotal</span>
              <span className="display text-xl font-medium text-gold-600 tabular-nums">{formatPrice(cart.subtotal)}</span>
            </div>
            <p className="text-xs text-ink-muted">Shipping and discounts calculated at checkout.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" to="/cart" onClick={close}>View cart</Button>
              <Button to="/checkout" onClick={close} disabled={cart.quote?.hasIssues}>Checkout</Button>
            </div>
          </div>
        )
      }
    >
      {cart.items.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="Your cart is empty" description="Start with our bestselling cloth bundle." action={<Button to="/shop" onClick={close}>Browse products</Button>} />
      ) : (
        <div className="px-5">
          <div className="py-4"><FreeShippingMeter subtotal={cart.subtotal} /></div>
          <ul className="divide-y divide-line border-t border-line">
            {cart.items.map((it) => <CartLine key={it.variantId} item={it} compact />)}
          </ul>
        </div>
      )}
    </Drawer>
  );
}
