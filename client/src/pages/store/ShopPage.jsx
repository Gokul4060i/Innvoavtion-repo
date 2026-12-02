import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, SearchX } from 'lucide-react';
import { Button, Select, Pagination, EmptyState, ErrorState, Drawer, Checkbox, Breadcrumbs } from '@/components/ui';
import { ProductGrid } from '@/components/store/ProductCard';
import { useGetProductsQuery, SORTS } from '@/features/products/productsApi';
import { useGetCategoriesQuery } from '@/features/categories/categoriesApi';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { cn } from '@/utils/format';

const PRICE_BANDS = [
  { label: 'Under ₹300', min: '', max: '299' },
  { label: '₹300 – ₹700', min: '300', max: '700' },
  { label: '₹700 and above', min: '700', max: '' },
];

function Filters({ params, set, categories }) {
  const category = params.get('category') || '';
  const minPrice = params.get('minPrice') || '';
  const maxPrice = params.get('maxPrice') || '';
  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">Category</legend>
        <ul className="space-y-1">
          {[{ slug: '', name: 'All products' }, ...categories].map((c) => (
            <li key={c.slug}>
              <button
                type="button"
                onClick={() => set({ category: c.slug })}
                aria-pressed={category === c.slug}
                className={cn('flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm', category === c.slug ? 'bg-gold-50 font-medium text-gold-700' : 'text-ink-soft hover:bg-sunken')}
              >
                {c.name}
                {c.productCount != null && <span className="text-xs text-ink-muted">{c.productCount}</span>}
              </button>
            </li>
          ))}
        </ul>
      </fieldset>
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">Price</legend>
        <div className="space-y-2">
          {PRICE_BANDS.map((b) => {
            const active = minPrice === b.min && maxPrice === b.max;
            return (
              <Checkbox key={b.label} label={b.label} checked={active} onChange={() => set(active ? { minPrice: '', maxPrice: '' } : { minPrice: b.min, maxPrice: b.max })} />
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">Availability & rating</legend>
        <div className="space-y-2">
          <Checkbox label="In stock only" checked={params.get('inStock') === '1'} onChange={(e) => set({ inStock: e.target.checked ? '1' : '' })} />
          <Checkbox label="4 stars & up" checked={params.get('minRating') === '4'} onChange={(e) => set({ minRating: e.target.checked ? '4' : '' })} />
        </div>
      </fieldset>
    </div>
  );
}

export default function ShopPage() {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { data: categories = [] } = useGetCategoriesQuery();

  const args = {
    q: params.get('q') || '',
    category: params.get('category') || '',
    sort: params.get('sort') || 'featured',
    page: Number(params.get('page') || 1),
    minPrice: params.get('minPrice') || '',
    maxPrice: params.get('maxPrice') || '',
    inStock: params.get('inStock') === '1',
    minRating: params.get('minRating') || '',
  };
  const { data, isLoading, isFetching, isError, error, refetch } = useGetProductsQuery(args);
  const activeCategory = categories.find((c) => c.slug === args.category);
  useDocumentTitle(activeCategory?.name || (args.q ? `Search: ${args.q}` : 'Shop'), activeCategory?.description || 'Reusable microfibre cloths, kitchen and glass cloths, refills and gift sets.');

  const set = (patch, resetPage = true) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (resetPage) next.delete('page');
    setParams(next);
  };
  const clearAll = () => setParams(args.q ? { q: args.q } : {});

  const chips = [
    args.q && { key: 'q', label: `“${args.q}”` },
    activeCategory && { key: 'category', label: activeCategory.name },
    (args.minPrice || args.maxPrice) && { key: 'price', label: PRICE_BANDS.find((b) => b.min === args.minPrice && b.max === args.maxPrice)?.label || 'Price' },
    args.inStock && { key: 'inStock', label: 'In stock' },
    args.minRating && { key: 'minRating', label: '4★ & up' },
  ].filter(Boolean);

  return (
    <div className="container-page py-8 sm:py-12">
      <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Shop', to: activeCategory ? '/shop' : undefined }, ...(activeCategory ? [{ label: activeCategory.name }] : [])]} />
      <div className="mt-4 mb-8">
        <h1 className="display text-3xl font-medium sm:text-4xl">{args.q ? `Results for “${args.q}”` : activeCategory?.name || 'All products'}</h1>
        <p className="mt-2 max-w-xl text-ink-soft">{activeCategory?.description || 'Reusable cloths, brushes and refills that replace the disposables.'}</p>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block" aria-label="Filters">
          <Filters params={params} set={set} categories={categories} />
        </aside>

        <div className="min-w-0">
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" icon={SlidersHorizontal} className="lg:hidden" onClick={() => setFiltersOpen(true)}>
              Filters{chips.length ? ` (${chips.length})` : ''}
            </Button>
            <p className="text-sm text-ink-muted" aria-live="polite">{data ? `${data.total} product${data.total === 1 ? '' : 's'}` : ' '}</p>
            <div className="ml-auto flex items-center gap-2">
              <label htmlFor="sort" className="hidden text-sm text-ink-muted sm:block">Sort by</label>
              <Select id="sort" className="w-44" value={args.sort} onChange={(e) => set({ sort: e.target.value === 'featured' ? '' : e.target.value })} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
            </div>
          </div>

          {chips.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <button key={c.key} type="button" onClick={() => set(c.key === 'price' ? { minPrice: '', maxPrice: '' } : { [c.key]: '' })} className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface px-3 py-1 text-xs hover:border-ink-muted" aria-label={`Remove filter ${c.label}`}>
                  {c.label} <X className="h-3 w-3" />
                </button>
              ))}
              <button type="button" onClick={() => setParams({})} className="text-xs text-ink-muted underline-offset-2 hover:underline">Clear all</button>
            </div>
          )}

          {isError ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : !isLoading && data?.items.length === 0 ? (
            <EmptyState icon={SearchX} title="No products match" description="Try removing a filter or searching for something broader." action={<Button variant="outline" onClick={() => setParams({})}>Clear filters</Button>} />
          ) : (
            <div className={cn('transition-opacity', isFetching && !isLoading && 'opacity-60')}>
              <ProductGrid products={data?.items || []} loading={isLoading} count={6} columns={3} />
            </div>
          )}

          {data && (
            <Pagination
              className="mt-12"
              page={data.page}
              pages={data.pages}
              onChange={(p) => {
                set({ page: p > 1 ? String(p) : '' }, false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </div>
      </div>

      <Drawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filters"
        side="left"
        width="max-w-sm"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={clearAll}>Clear</Button>
            <Button onClick={() => setFiltersOpen(false)}>Show {data?.total ?? ''} results</Button>
          </div>
        }
      >
        <div className="p-5"><Filters params={params} set={set} categories={categories} /></div>
      </Drawer>
    </div>
  );
}
