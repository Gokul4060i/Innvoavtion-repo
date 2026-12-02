import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Recycle, Droplets, Leaf, Truck, Quote } from 'lucide-react';
import { Button, ProductImage, Rating, Skeleton, ErrorState } from '@/components/ui';
import { Hero, HeroSkeleton } from '@/components/store/HomeHero';
import { ProductGrid } from '@/components/store/ProductCard';
import { useGetFeaturedProductsQuery, useGetProductsQuery } from '@/features/products/productsApi';
import { useGetCategoriesQuery } from '@/features/categories/categoriesApi';
import { useGetHomeContentQuery } from '@/features/settings/settingsApi';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { TONES } from '@/components/ui/ProductImage';
import { cn } from '@/utils/format';
import { config } from '@/utils/config';
import craftFabric from '@/assets/craft-fabric.jpg';

const ICONS = { Recycle, Droplets, Leaf, Truck };
const EASE = [0.22, 1, 0.36, 1];
/** Scroll-triggered entrance used by every section block. */
const inView = (delay = 0) => ({
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-80px' },
  transition: { duration: 0.8, delay, ease: EASE },
});

const ROOM_COLUMNS = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-3', 7: 'lg:grid-cols-4', 8: 'lg:grid-cols-4' };
const ROOM_ART = [['sand', 'lifestyle'], ['sage', 'stack'], ['clay', 'fold'], ['slate', 'lifestyle']];

/** Editorial tile: image, dark fade, serif title and a gold "explore" cue that slides in on hover. */
function CollectionTile({ to, title, subtitle, tone, kind, imageUrl, imageAlt, sizes, className }) {
  return (
    <Link to={to} className={cn('group relative block h-full overflow-hidden bg-charcoal', className)} style={{ background: TONES[tone]?.bg }}>
      <ProductImage src={imageUrl} tone={tone} kind={kind} label={imageAlt ?? title} sizes={sizes} className="transition-transform duration-[1200ms] ease-[var(--ease-luxe)] group-hover:scale-[1.06]" />
      {/* Dark enough behind the text to stay readable on the palest photo, with a long fade so it has no visible top edge. */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 via-45% to-transparent" />
      <div className="absolute inset-0 border border-transparent transition-colors duration-500 group-hover:border-gold/60" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
        <p className="display text-xl font-medium text-white sm:text-2xl">{title}</p>
        {subtitle && <p className="mt-1 line-clamp-2 text-xs text-white/70 sm:text-sm">{subtitle}</p>}
        <span className="mt-3 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-600 opacity-80 transition-[opacity,gap] duration-500 group-hover:gap-3 group-hover:opacity-100">
          Explore <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </div>
    </Link>
  );
}

function RoomGrid({ rooms }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 sm:gap-4', ROOM_COLUMNS[rooms.length])}>
      {rooms.map((room, i) => {
        const [tone, kind] = ROOM_ART[i % ROOM_ART.length];
        // An odd last card takes the whole row on phones.
        const wide = rooms.length % 2 === 1 && i === rooms.length - 1;
        return (
          <motion.div
            key={room.id}
            {...inView(i * 0.06)}
            className={cn(wide && 'col-span-2 lg:col-span-1', wide ? 'aspect-[16/10]' : 'aspect-[4/5]', rooms.length === 1 ? 'lg:aspect-[21/9]' : rooms.length === 2 ? 'lg:aspect-[16/9]' : 'lg:aspect-[3/4]')}
          >
            <CollectionTile to={room.href} title={room.title} subtitle={room.description} tone={tone} kind={kind} imageUrl={room.imageUrl} imageAlt={room.imageAlt} sizes={rooms.length <= 2 ? '100vw' : '(min-width: 1024px) 40vw, 100vw'} />
          </motion.div>
        );
      })}
    </div>
  );
}

function SectionHeading({ eyebrow, title, description, link, align = 'left' }) {
  const center = align === 'center';
  return (
    <motion.div {...inView()} className={cn('mb-10 flex gap-6 sm:mb-12', center ? 'flex-col items-center text-center' : 'items-end justify-between')}>
      <div className={cn(center && 'flex flex-col items-center')}>
        {eyebrow && (
          <p className="eyebrow flex items-center gap-3">
            <span className="gold-rule" aria-hidden />
            {eyebrow}
            {center && <span className="gold-rule rotate-180" aria-hidden />}
          </p>
        )}
        <h2 className="display mt-3 text-3xl font-medium sm:text-[2.6rem] sm:leading-tight">{title}</h2>
        {description && <p className={cn('mt-3 max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base', center && 'mx-auto')}>{description}</p>}
      </div>
      {link && !center && (
        <Link to={link.to} className="group hidden shrink-0 items-center gap-2 border-b border-gold/40 pb-1 text-[12px] font-semibold uppercase tracking-[0.2em] text-gold-600 transition-colors hover:border-gold sm:inline-flex">
          {link.label} <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
        </Link>
      )}
    </motion.div>
  );
}

function ProductSection({ id, eyebrow, title, description, query, link, mobileCta }) {
  const items = query.data?.items ?? query.data;
  if (!query.isLoading && !query.isError && !items?.length) return null;
  return (
    <section id={id} className="container-page pt-24 sm:pt-28">
      <SectionHeading eyebrow={eyebrow} title={title} description={description} link={link} />
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : <ProductGrid products={items || []} loading={query.isLoading} count={4} />}
      {mobileCta && <div className="mt-10 sm:hidden"><Button variant="secondary" to={link.to} className="w-full">{mobileCta}</Button></div>}
    </section>
  );
}

export default function HomePage() {
  useDocumentTitle();
  const content = useGetHomeContentQuery();
  const featured = useGetFeaturedProductsQuery();
  const newest = useGetProductsQuery({ sort: 'newest', pageSize: 4 });
  const trending = useGetProductsQuery({ sort: 'rating', pageSize: 4 });
  const cats = useGetCategoriesQuery();
  const c = content.data;
  // Categories fill this section until the first room is added; hiding every room hides the section.
  const hasRooms = c?.rooms?.length > 0;
  const liveRooms = hasRooms ? c.rooms.filter((r) => r.active) : [];
  const banners = c?.banners?.filter((b) => b.active) ?? [];

  return (
    <>
      {content.isLoading ? <HeroSkeleton /> : content.isError ? <ErrorState error={content.error} onRetry={content.refetch} /> : <Hero hero={c.hero} />}

      {/* Benefits ribbon */}
      {c && c.benefits?.length > 0 && (
        <section aria-label="Why shop with us" className="border-b border-line bg-canvas">
          <div className="container-page grid grid-cols-2 gap-y-8 py-10 lg:grid-cols-4 lg:divide-x lg:divide-line">
            {c.benefits.map((b, i) => {
              const Icon = ICONS[b.icon] || Leaf;
              return (
                <motion.div key={b.title} {...inView(i * 0.08)} className="flex flex-col items-center gap-3 px-4 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-gold/40 text-gold-600"><Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden /></span>
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-ink">{b.title}</p>
                    <p className="mt-1 text-xs text-ink-muted sm:text-sm">{b.text}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      )}

      {/* Featured collections */}
      {(!hasRooms || liveRooms.length > 0) && (
        <section id="home-collections" className="container-page scroll-mt-24 pt-24 sm:pt-28">
          <SectionHeading eyebrow="Featured collections" title="Curated for every surface" description="Each collection is edited for a room of the home — a few exceptional pieces rather than a crowded shelf." align="center" />
          {hasRooms ? <RoomGrid rooms={liveRooms} /> : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
              {content.isLoading || cats.isLoading
                ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="aspect-[3/4]" />)
                : (cats.data || []).map((cat, i) => (
                    <motion.div key={cat.id} {...inView(i * 0.06)} className={cn('aspect-[3/4]', i === 4 && 'col-span-2 aspect-[16/10] lg:col-span-1 lg:aspect-[3/4]')}>
                      <CollectionTile to={`/shop?category=${cat.slug}`} title={cat.name} subtitle={`${cat.productCount} pieces`} tone={cat.tone} kind={['fold', 'stack', 'lifestyle', 'fold', 'stack'][i % 5]} />
                    </motion.div>
                  ))}
            </div>
          )}
        </section>
      )}

      {/* Best sellers */}
      <ProductSection
        eyebrow="Best sellers"
        title="The essentials, perfected"
        query={featured}
        link={{ to: '/shop', label: 'Shop all' }}
        mobileCta="Shop all products"
      />

      {/* Promotional banners */}
      {banners.length > 0 && (
        <section className={cn('container-page grid grid-cols-1 gap-4 pt-24 sm:pt-28', banners.length > 1 && 'md:grid-cols-2')}>
          {banners.map((b, i) => (
            <motion.div key={b.id} {...inView(i * 0.1)} className="group relative flex min-h-72 overflow-hidden border border-line bg-surface p-8 sm:p-10">
              <div className="absolute inset-y-0 right-0 w-[55%] transition-transform duration-[1200ms] ease-[var(--ease-luxe)] group-hover:scale-105">
                <ProductImage tone={b.tone} kind="stack" label="" />
                <div className="absolute inset-0 bg-gradient-to-r from-surface via-surface/40 to-transparent" />
              </div>
              <div className="relative z-10 flex max-w-[62%] flex-col items-start">
                <p className="eyebrow">Limited edition</p>
                <h3 className="display mt-3 text-[1.75rem] font-medium leading-tight sm:text-3xl">{b.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">{b.text}</p>
                <Button className="mt-auto" size="sm" variant="secondary" to={b.href} iconRight={ArrowRight}>{b.ctaLabel}</Button>
              </div>
            </motion.div>
          ))}
        </section>
      )}

      {/* New arrivals */}
      <ProductSection
        eyebrow="New arrivals"
        title="Just landed"
        description="The latest additions to the collection, freshly released."
        query={newest}
        link={{ to: '/shop?sort=newest', label: 'View new in' }}
      />

      {/* Brand story — champagne ivory band */}
      <section className="pt-24 sm:pt-28">
        <div className="theme-ivory">
          <div className="container-page grid grid-cols-1 gap-14 py-20 sm:py-24 lg:grid-cols-[1fr_1.2fr] lg:items-center lg:gap-20">
            <motion.div {...inView()} className="relative mx-auto aspect-[4/5] w-full max-w-md lg:max-w-none">
              <div className="absolute inset-0 -translate-x-4 translate-y-4 border border-gold-600/50" aria-hidden />
              <div className="relative h-full overflow-hidden bg-onyx">
                <img src={craftFabric} alt="Close-up of soft, ribbed fabric in a warm sand colour" loading="lazy" decoding="async" width={1090} height={970} className="block h-full w-full object-cover" />
              </div>
            </motion.div>
            <div>
              <motion.div {...inView()}>
                <p className="eyebrow flex items-center gap-3"><span className="gold-rule" aria-hidden />Our craft</p>
                <h2 className="display mt-4 text-3xl font-medium leading-tight sm:text-5xl">
                  Fibres 100× finer than a hair, <span className="italic text-gold-700">doing the work sprays used to.</span>
                </h2>
                <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-soft">
                  Every {config.storeName} cloth is woven from split microfibre that lifts dust, grease and fingerprints with nothing but water. Fewer bottles under the sink, fewer rolls in the bin — and a finish that lasts hundreds of washes.
                </p>
              </motion.div>
              <ol className="mt-10 grid grid-cols-1 gap-8 border-t border-line pt-10 sm:grid-cols-3">
                {[
                  ['Wet it', 'Just water for everyday dust, grease and fingerprints.'],
                  ['Wipe it', 'Split fibres grab grime instead of pushing it around.'],
                  ['Wash it', 'Up to 60°C, no softener. Ready again tomorrow.'],
                ].map(([t, d], i) => (
                  <motion.li key={t} {...inView(0.1 + i * 0.1)}>
                    <span className="display text-4xl italic text-gold-600">0{i + 1}</span>
                    <p className="mt-3 text-sm font-semibold uppercase tracking-[0.16em] text-ink">{t}</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{d}</p>
                  </motion.li>
                ))}
              </ol>
              <motion.div {...inView(0.3)} className="mt-10">
                <Link to="/about" className="group inline-flex items-center gap-2 border-b border-ink pb-1 text-[12px] font-semibold uppercase tracking-[0.2em] text-ink transition-colors hover:border-gold-700 hover:text-gold-700">
                  Discover our story <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* Trending */}
      <ProductSection
        eyebrow="Trending now"
        title="Most loved"
        description="The pieces our customers rate highest."
        query={trending}
        link={{ to: '/shop?sort=rating', label: 'See top rated' }}
      />

      {/* Testimonials */}
      {c && c.testimonials?.length > 0 && (
        <section className="container-page pt-24 sm:pt-28">
          <SectionHeading eyebrow="In their words" title="A small swap, a noticeable difference" align="center" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {c.testimonials.map((t, i) => (
              <motion.figure key={t.id} {...inView(i * 0.1)} className="card card-hover flex flex-col p-8">
                <Quote className="h-7 w-7 text-gold-600" strokeWidth={1.25} aria-hidden />
                <blockquote className="display mt-5 flex-1 text-lg leading-relaxed text-ink-soft italic">{t.text}</blockquote>
                <figcaption className="mt-8 flex items-center justify-between border-t border-line pt-5">
                  <span className="text-sm font-medium text-ink">{t.name} <span className="font-normal text-ink-muted">· {t.city}</span></span>
                  <Rating value={t.rating} size="xs" />
                </figcaption>
              </motion.figure>
            ))}
          </div>
          <p className="mt-4 text-center text-xs text-ink-muted">Testimonials are sample content for this preview.</p>
        </section>
      )}
    </>
  );
}
