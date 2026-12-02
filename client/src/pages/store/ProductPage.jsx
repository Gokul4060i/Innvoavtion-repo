import { useState, useMemo, useEffect } from 'react';
import { useTaxInfo } from '@/features/settings/settingsApi';
import { useParams, Link, useLocation } from 'react-router-dom';
import { ColorSwatches, ColorPicker } from '@/components/store/ColorSwatches';
import { COLOR_OPTION, imagesForColor } from '@brightnest/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Heart, ShoppingBag, Check, Truck, RotateCcw, ShieldCheck, PackageX, BadgeCheck } from 'lucide-react';
import {
  Button, ProductImage, Price, Rating, RatingInput, Badge, QuantityStepper, Tabs, Breadcrumbs, Skeleton, ErrorState,
  EmptyState, Modal, Field, Input, Textarea,
} from '@/components/ui';
import { ProductGrid } from '@/components/store/ProductCard';
import { useCart, cartLine } from '@/features/cart/useCart';
import { useWishlist } from '@/features/wishlist/wishlistSlice';
import { useGetProductQuery } from '@/features/products/productsApi';
import { useGetProductReviewsQuery, useCreateReviewMutation } from '@/features/reviews/reviewsApi';
import { useAuth } from '@/features/auth/permissions';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { useSeo } from '@/hooks/useDocumentTitle';
import { config, assetUrl } from '@/utils/config';
import { reviewSchema } from '@/validations';
import { cn, formatDate } from '@/utils/format';
import { errorMessage } from '@/services/api';
import { track } from '@/services/analytics';

/**
 * Product photos. With a colour selected, shows that colour's photos first (then the all-colour ones)
 * and resets to its cover photo, crossfading so the switch reads as the product changing colour.
 */
function Gallery({ images: all, name, color }) {
  const images = useMemo(() => imagesForColor(all, color), [all, color]);
  const [active, setActive] = useState(0);
  const [shownColor, setShownColor] = useState(color);
  if (shownColor !== color) {
    // Reset during render (not in an effect) so the old colour's photo never flashes.
    setShownColor(color);
    setActive(0);
  }
  const current = images[Math.min(active, images.length - 1)];
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row">
      <div className="flex gap-3 sm:flex-col" role="tablist" aria-label={`${name} images`}>
        {images.length > 1 && images.map((img, i) => (
          <button
            key={`${color}-${img.id}`}
            type="button"
            role="tab"
            aria-selected={active === i}
            aria-label={`View image ${i + 1}: ${img.kind}`}
            onClick={() => setActive(i)}
            className={cn('h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition sm:h-20 sm:w-20', active === i ? 'border-gold-600' : 'border-transparent opacity-70 hover:opacity-100')}
          >
            <ProductImage image={img} tone={img.tone} kind={img.kind} label="" sizes="96px" />
          </button>
        ))}
      </div>
      <div className="relative aspect-square min-w-0 flex-1 self-start overflow-hidden rounded-3xl bg-sunken" role="tabpanel" aria-live="polite">
        <AnimatePresence initial={false}>
          <motion.div
            key={current?.id || 'empty'}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <ProductImage image={current} tone={current?.tone} kind={current?.kind} label={current?.url ? current.alt : undefined} sizes="(min-width: 1024px) 50vw, 100vw" priority />
          </motion.div>
        </AnimatePresence>
        {color && current?.color && <span className="sr-only">Showing {color}</span>}
      </div>
    </div>
  );
}

function useVariantPicker(product) {
  // Union of option names across variants, Colour first (so its swatches sit above the other choices).
  const optionNames = useMemo(() => {
    if (!product) return [];
    const names = [...new Set(product.variants.flatMap((v) => Object.keys(v.options)))];
    return names.includes(COLOR_OPTION) ? [COLOR_OPTION, ...names.filter((n) => n !== COLOR_OPTION)] : names;
  }, [product]);
  const [selected, setSelected] = useState({});
  useEffect(() => {
    if (!product) return;
    const first = product.variants.find((v) => v.stock > 0) || product.variants[0];
    setSelected({ ...first.options });
  }, [product]);
  const variant = product?.variants.find((v) => optionNames.every((n) => v.options[n] === selected[n])) || null;
  const values = (name) => [...new Set(product.variants.map((v) => v.options[name]))];
  const isAvailable = (name, value) => product.variants.some((v) => v.options[name] === value && v.stock > 0 && optionNames.every((n) => n === name || v.options[n] === selected[n]));
  /** Select a value; if that combination doesn't exist, jump to the closest variant that has it (in stock first). */
  const choose = (name, value) => {
    const next = { ...selected, [name]: value };
    const exact = product.variants.find((v) => optionNames.every((n) => v.options[n] === next[n]));
    if (exact) return setSelected(next);
    const candidates = product.variants.filter((v) => v.options[name] === value);
    const best = candidates.find((v) => v.stock > 0) || candidates[0];
    if (best) setSelected({ ...best.options });
    return undefined;
  };
  return { optionNames, selected, setSelected, choose, variant, values, isAvailable };
}

function StockStatus({ variant }) {
  if (!variant) return null;
  if (variant.stock === 0) return <p className="flex items-center gap-2 text-sm text-danger-fg"><PackageX className="h-4 w-4" /> Out of stock in this option</p>;
  if (variant.stock <= (variant.lowStockThreshold ?? 15)) return <p className="flex items-center gap-2 text-sm text-warning"><span className="h-2 w-2 rounded-full bg-warning" /> Only {variant.stock} left</p>;
  return <p className="flex items-center gap-2 text-sm text-success-fg"><Check className="h-4 w-4" /> In stock — ships in 1–2 days</p>;
}

function WriteReview({ productId, open, onClose }) {
  const toast = useToast();
  const [create, { isLoading }] = useCreateReviewMutation();
  const { register, control, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(reviewSchema), defaultValues: { rating: 0, title: '', body: '' } });
  const submit = handleSubmit(async (values) => {
    const ok = await toast.run(create({ productId, ...values }), 'Review submitted', 'It will appear once a moderator approves it.');
    // Reviews are limited to customers whose order of this product has been delivered.
    if (ok) {
      reset();
      onClose();
    }
  });
  return (
    <Modal open={open} onClose={onClose} title="Write a review" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>Submit review</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Your rating" error={errors.rating?.message} required>
          <Controller control={control} name="rating" render={({ field }) => <RatingInput value={field.value} onChange={field.onChange} />} />
        </Field>
        <Field label="Title" error={errors.title?.message} required><Input {...register('title')} placeholder="Sum it up in a few words" /></Field>
        <Field label="Review" error={errors.body?.message} required><Textarea {...register('body')} placeholder="How has it worked for you?" /></Field>
      </form>
    </Modal>
  );
}

function Reviews({ product }) {
  const { isCustomer } = useAuth();
  const loc = useLocation();
  const dialog = useDisclosure();
  const { data, isLoading, isError, error, refetch } = useGetProductReviewsQuery({ productId: product.id });
  const [showAll, setShowAll] = useState(false);
  const total = data?.items.length || 0;
  const shown = showAll ? data?.items : data?.items.slice(0, 4);

  return (
    <section id="reviews" className="scroll-mt-24 border-t border-line pt-12" aria-labelledby="reviews-heading">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[280px_1fr]">
        <div>
          <h2 id="reviews-heading" className="display text-2xl font-medium">Customer reviews</h2>
          <div className="mt-4 flex items-center gap-3">
            <span className="display text-4xl">{product.rating || '—'}</span>
            <div><Rating value={product.rating} /><p className="mt-0.5 text-xs text-ink-muted">Based on {product.reviewCount} reviews</p></div>
          </div>
          {data && (
            <ul className="mt-5 space-y-1.5">
              {data.distribution.map((d) => (
                <li key={d.star} className="flex items-center gap-2 text-xs">
                  <span className="w-6 text-ink-muted">{d.star}★</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full bg-gold-400" style={{ width: `${total ? (d.count / total) * 100 : 0}%` }} /></span>
                  <span className="w-6 text-right text-ink-muted">{d.count}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6">
            {isCustomer ? (
              <Button variant="outline" className="w-full" onClick={() => dialog.open()}>Write a review</Button>
            ) : (
              <Button variant="outline" className="w-full" to={`/login?next=${encodeURIComponent(loc.pathname + '#reviews')}`}>Sign in to write a review</Button>
            )}
          </div>
        </div>
        <div>
          {isLoading ? (
            <div className="space-y-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
          ) : isError ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : total === 0 ? (
            <EmptyState title="No reviews yet" description="Be the first to share how it works in your home." />
          ) : (
            <>
              <ul className="divide-y divide-line">
                {shown.map((r) => (
                  <li key={r.id} className="py-5 first:pt-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Rating value={r.rating} size="xs" />
                      <p className="text-sm font-medium">{r.title}</p>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-ink-soft">{r.body}</p>
                    <p className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
                      {r.customerName} · {formatDate(r.createdAt)}
                      {r.verified && <span className="inline-flex items-center gap-1 text-success-fg"><BadgeCheck className="h-3.5 w-3.5" /> Verified buyer</span>}
                    </p>
                  </li>
                ))}
              </ul>
              {total > 4 && <Button variant="ghost" className="mt-2" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show fewer' : `Show all ${total} reviews`}</Button>}
            </>
          )}
        </div>
      </div>
      <WriteReview productId={product.id} open={dialog.isOpen} onClose={dialog.close} />
    </section>
  );
}

export default function ProductPage() {
  const tax = useTaxInfo();
  const { slug } = useParams();
  const toast = useToast();
  const cart = useCart();
  const wishlist = useWishlist();
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError, error, refetch } = useGetProductQuery({ slug });
  const product = data?.product;
  const picker = useVariantPicker(product);
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState('details');
  const wished = wishlist.has(product?.id);
  const photo = product?.images.find((i) => i.url)?.url;
  useSeo({
    title: product ? product.seoTitle || product.name : 'Product',
    description: product ? product.seoDescription || product.shortDescription : undefined,
    image: photo,
    type: product ? 'product' : 'website',
    noindex: isError,
    jsonLd: product && {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description: product.shortDescription,
      sku: product.sku,
      image: product.images.filter((i) => i.url).map((i) => new URL(assetUrl(i.url), window.location.origin).href),
      brand: { '@type': 'Brand', name: config.storeName },
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'INR',
        lowPrice: Math.min(...product.variants.map((v) => v.price)),
        highPrice: Math.max(...product.variants.map((v) => v.price)),
        offerCount: product.variants.length,
        availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
      ...(product.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating, reviewCount: product.reviewCount } } : {}),
    },
  });
  useEffect(() => {
    setQty(1);
  }, [picker.variant?.id]);
  useEffect(() => {
    if (product) track('view_item', { sku: product.sku, variantId: product.variants[0]?.id, name: product.name, price: product.price });
  }, [product]);

  if (isLoading) {
    return (
      <div className="container-page grid grid-cols-1 gap-10 py-10 lg:grid-cols-2">
        <Skeleton className="aspect-square w-full rounded-3xl" />
        <div className="space-y-4"><Skeleton className="h-4 w-24" /><Skeleton className="h-10 w-3/4" /><Skeleton className="h-6 w-32" /><Skeleton className="h-24 w-full" /><Skeleton className="h-12 w-full" /></div>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="container-page py-16">
        {error?.status === 404 ? (
          <EmptyState icon={PackageX} title="Product not found" description="It may have been renamed or removed." action={<Button to="/shop">Browse all products</Button>} />
        ) : (
          <ErrorState error={error} onRetry={refetch} />
        )}
      </div>
    );
  }

  const v = picker.variant;
  const add = async () => {
    setAdding(true);
    try {
      await cart.add(cartLine(product, v, qty));
    } catch (e) {
      toast.error('Could not add to cart', errorMessage(e));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: product.category?.name || 'Shop', to: product.category ? `/shop?category=${product.category.slug}` : '/shop' }, { label: product.name }]} />

      <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-14">
        <Gallery images={product.images} name={product.name} color={picker.selected[COLOR_OPTION]} />

        <div>
          <div className="flex flex-wrap gap-2">
            {product.isNew && <Badge tone="brand">New</Badge>}
            {product.tags?.includes('bestseller') && <Badge tone="accent">Bestseller</Badge>}
          </div>
          <h1 className="display mt-3 text-3xl font-medium sm:text-4xl">{product.name}</h1>
          {product.reviewCount > 0 && (
            <a href="#reviews" className="mt-3 inline-flex items-center gap-2 text-sm text-ink-soft hover:text-ink">
              <Rating value={product.rating} /> {product.rating} · {product.reviewCount} reviews
            </a>
          )}
          <div className="mt-5"><Price value={v?.price ?? product.price} compareAt={v?.compareAtPrice} size="lg" /></div>
          {tax.note && <p className="mt-1 text-xs text-ink-muted">{tax.note}</p>}
          <p className="mt-5 leading-relaxed text-ink-soft">{product.shortDescription}</p>

          <div className="mt-7 space-y-5">
            {product.colors?.length > 0 && !picker.optionNames.includes(COLOR_OPTION) && (
              <div>
                <p className="mb-3 text-sm font-medium">
                  {product.colors.length === 1 ? 'Colour' : `Available in ${product.colors.length} colours`}:{' '}
                  <span className="font-normal text-ink-soft">{product.colors.map((c) => c.name).join(' · ')}</span>
                </p>
                <ColorSwatches colors={product.colors} />
              </div>
            )}
            {picker.optionNames.map((name) => name === COLOR_OPTION ? (
              <ColorPicker key={name} product={product} picker={picker} />
            ) : (
              <fieldset key={name}>
                <legend className="mb-2 text-sm font-medium">{name}: <span className="font-normal text-ink-soft">{picker.selected[name]}</span></legend>
                <div className="flex flex-wrap gap-2">
                  {picker.values(name).map((value) => {
                    const on = picker.selected[name] === value;
                    const available = picker.isAvailable(name, value);
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => picker.choose(name, value)}
                        className={cn(
                          'rounded-lg border px-4 py-2 text-sm transition',
                          on ? 'border-gold-600 bg-gold-50 font-medium text-gold-700 ring-1 ring-gold-600' : 'border-line-strong bg-surface hover:border-ink-muted',
                          !available && 'text-ink-muted line-through decoration-ink-muted/60',
                        )}
                      >
                        {value}
                        {!available && <span className="sr-only"> (out of stock)</span>}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          <div className="mt-6"><StockStatus variant={v} /></div>

          <div className="mt-5 flex flex-wrap gap-3">
            <QuantityStepper value={qty} onChange={setQty} max={Math.max(1, Math.min(20, v?.stock || 1))} />
            <Button size="lg" className="h-10 flex-1 sm:flex-none sm:px-10" icon={ShoppingBag} onClick={add} loading={adding} disabled={!v || v.stock === 0}>
              {v?.stock === 0 ? 'Sold out' : 'Add to cart'}
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10"
              aria-pressed={wished}
              aria-label={wished ? 'Remove from wishlist' : 'Save to wishlist'}
              onClick={() => {
                wishlist.toggle(product.id);
                toast.info(wished ? 'Removed from wishlist' : 'Saved to wishlist');
              }}
            >
              <Heart className={cn('h-4 w-4', wished && 'fill-gold-500 text-gold-500')} />
            </Button>
          </div>
          {v && <p className="mt-3 text-xs text-ink-muted">SKU {v.sku}</p>}

          <ul className="mt-7 grid grid-cols-1 gap-3 rounded-2xl border border-line bg-surface p-4 text-sm sm:grid-cols-3">
            <li className="flex items-center gap-2"><Truck className="h-4 w-4 text-gold-500" /> Free over ₹999</li>
            <li className="flex items-center gap-2"><RotateCcw className="h-4 w-4 text-gold-500" /> 30-day returns</li>
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-gold-500" /> 300-wash promise</li>
          </ul>

          <div className="mt-8">
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'details', label: 'Details' }, { value: 'specs', label: 'Specifications' }, { value: 'care', label: 'Shipping & returns' }]} />
            <div className="pt-5 text-sm leading-relaxed text-ink-soft" role="tabpanel">
              {tab === 'details' && (
                <>
                  <p>{product.description}</p>
                  {product.highlights?.length > 0 && (
                    <ul className="mt-4 space-y-2">
                      {product.highlights.map((h) => <li key={h} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-gold-500" />{h}</li>)}
                    </ul>
                  )}
                </>
              )}
              {tab === 'specs' && (
                <dl className="divide-y divide-line">
                  {product.specifications.map((s) => (
                    <div key={s.label} className="grid grid-cols-[140px_1fr] gap-4 py-2.5"><dt className="text-ink-muted">{s.label}</dt><dd className="text-ink">{s.value}</dd></div>
                  ))}
                </dl>
              )}
              {tab === 'care' && (
                <div className="space-y-3">
                  <p>Orders are packed within 1–2 working days. Delivery takes 2–7 days depending on your PIN code. Shipping is free on orders over ₹999.</p>
                  <p>Unused items can be returned within 30 days of delivery. See our <Link to="/returns" className="text-gold-600 underline">returns policy</Link>.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-16"><Reviews product={product} /></div>

      {data.related.length > 0 && (
        <section className="mt-16 border-t border-line pt-12">
          <h2 className="display mb-8 text-2xl font-medium">You might also like</h2>
          <ProductGrid products={data.related} />
        </section>
      )}
    </div>
  );
}
