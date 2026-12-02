import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Pencil, Trash2, ExternalLink, FolderTree, X, Eye, EyeOff, ImagePlus, ArrowLeft, ArrowRight, Palette } from 'lucide-react';
import {
  PageHeader, DataTable, Button, IconButton, StatusBadge, ProductImage, ConfirmDialog, Modal, Field, Input, Textarea, Select,
  Switch, Card, CardHeader, Skeleton, ErrorState, Breadcrumbs,
} from '@/components/ui';
import {
  useGetAdminProductsQuery, useGetAdminProductQuery, useSaveProductMutation, useDeleteProductMutation, useSetProductStatusMutation, useUploadImageMutation,
} from '@/features/products/productsApi';
import { useGetCategoriesQuery, useSaveCategoryMutation, useDeleteCategoryMutation } from '@/features/categories/categoriesApi';
import { useAuth } from '@/features/auth/permissions';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { productSchema, categorySchema } from '@/validations';
import { ColorsField } from '@/components/dashboard/ColorsField';
import { COLOR_OPTION, withColorFirst, colorHex } from '@brightnest/shared';
import { errorMessage, fieldErrors } from '@/services/api';
import { formatPrice, formatNumber, slugify, formatDate, cn } from '@/utils/format';
import { TONES } from '@/components/ui/ProductImage';

const TONE_OPTIONS = Object.keys(TONES).map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }));

/* ------------------------------------------------------------------ */
/* Products list (server-paginated)                                    */
/* ------------------------------------------------------------------ */
export function ProductsPage() {
  useDocumentTitle('Products');
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can('products.manage');
  const [params, setParams] = useState({ page: 1 });
  const { data, isLoading, isFetching, isError, error, refetch } = useGetAdminProductsQuery({ ...params, limit: 15 });
  const { data: categories = [] } = useGetCategoriesQuery({ includeInactive: true });
  const [remove, { isLoading: removing }] = useDeleteProductMutation();
  const [setStatus] = useSetProductStatusMutation();
  const confirm = useDisclosure();

  const columns = [
    {
      key: 'name', header: 'Product', sortable: true,
      cell: (p) => (
        <div className="flex items-center gap-3">
          <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg"><ProductImage image={p.images.find((i) => i.url) || p.images[0]} tone={p.tone} label="" /></span>
          <div className="min-w-0">
            {canManage ? <Link to={`/admin/products/${p.id}/edit`} className="font-medium hover:text-gold-600">{p.name}</Link> : <span className="font-medium">{p.name}</span>}
            <p className="text-xs text-ink-muted">{p.sku} · {p.variants.length} variant{p.variants.length > 1 ? 's' : ''}</p>
          </div>
        </div>
      ),
    },
    { key: 'category', header: 'Category', hideBelow: 'md', cell: (p) => p.category?.name || '—' },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    { key: 'price', header: 'Price', sortable: true, align: 'right', cell: (p) => <span className="tabular-nums">{formatPrice(p.price)}</span> },
    { key: 'stock', header: 'Stock', sortable: true, align: 'right', hideBelow: 'sm', cell: (p) => <span className={p.stock === 0 ? 'text-danger-fg' : p.stock < 30 ? 'text-warning' : ''}>{formatNumber(p.stock)}</span> },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
      cell: (p) => (
        <div className="flex justify-end gap-0.5">
          {p.status === 'active' && <IconButton label="View in store" icon={ExternalLink} size="icon-sm" to={`/products/${p.slug}`} />}
          {canManage && (
            <>
              <IconButton label={p.status === 'active' ? 'Unpublish (set to draft)' : 'Publish'} icon={p.status === 'active' ? EyeOff : Eye} size="icon-sm" onClick={() => toast.run(setStatus({ id: p.id, status: p.status === 'active' ? 'draft' : 'active' }), p.status === 'active' ? 'Product unpublished' : 'Product published')} />
              <IconButton label="Edit" icon={Pencil} size="icon-sm" to={`/admin/products/${p.id}/edit`} />
              <IconButton label="Archive" icon={Trash2} size="icon-sm" variant="danger-ghost" onClick={() => confirm.open(p)} />
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Products" description={data ? `${data.total} products in the catalogue.` : 'Your catalogue.'} actions={canManage && <Button icon={Plus} to="/admin/products/new">Add product</Button>} />
      <DataTable
        remote
        total={data?.total || 0}
        onQueryChange={setParams}
        data={data?.items || []}
        columns={columns}
        pageSize={15}
        loading={isLoading || (isFetching && !data)}
        error={isError && error}
        onRetry={refetch}
        searchKeys={['name']}
        searchPlaceholder="Search name or SKU"
        filters={[
          { key: 'status', label: 'All statuses', options: ['active', 'draft', 'archived'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })) },
          { key: 'categoryId', label: 'All categories', options: categories.map((c) => ({ value: c.id, label: c.name })) },
        ]}
        emptyTitle="No products yet"
        emptyAction={canManage && <Button icon={Plus} to="/admin/products/new">Add your first product</Button>}
        caption="Products"
      />
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={removing}
        title={`Archive “${confirm.data?.name}”?`}
        description="It disappears from the store and this list. Past orders keep their details and stock history is preserved."
        confirmLabel="Archive"
        onConfirm={async () => {
          if (await toast.run(remove({ id: confirm.data.id }), 'Product archived')) confirm.close();
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Image manager                                                       */
/* ------------------------------------------------------------------ */
const MAX_IMAGES = 24;

function ImageManager({ images, onChange, tone, colors = [] }) {
  const toast = useToast();
  const [upload, { isLoading }] = useUploadImageMutation();
  const input = useRef(null);
  const [color, setColor] = useState('');
  /** Upload one or more files; new photos get the colour chosen in "Tag new uploads as". */
  const add = async (fileList) => {
    const files = [...(fileList || [])].slice(0, MAX_IMAGES - images.length);
    let next = images;
    for (const file of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        toast.error('Unsupported file', `${file.name}: use a JPEG, PNG or WebP image.`);
        continue;
      }
      if (file.size > 2 * 1024 * 1024) {
        toast.error('File too large', `${file.name}: images must be 2 MB or smaller.`);
        continue;
      }
      try {
        const { url } = await upload(file).unwrap();
        next = [...next, { url, alt: '', color }];
        onChange(next);
      } catch (e) {
        toast.error('Upload failed', errorMessage(e));
      }
    }
  };
  const colorOptions = (value) => [
    { value: '', label: 'All colours' },
    ...colors.map((c) => ({ value: c.name, label: c.name })),
    ...(value && !colors.some((c) => c.name === value) ? [{ value, label: `${value} (removed)` }] : []),
  ];
  const move = (i, d) => {
    const next = [...images];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div>
      {images.length === 0 ? (
        <div className="grid grid-cols-4 gap-2">
          {['stack', 'fold', 'texture', 'lifestyle'].map((k) => <span key={k} className="aspect-square overflow-hidden rounded-lg"><ProductImage tone={tone} kind={k} label="" /></span>)}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {images.map((img, i) => (
            <li key={img.url} className="rounded-lg border border-line p-2">
              <div className="aspect-square overflow-hidden rounded-md"><ProductImage src={img.url} label={img.alt} /></div>
              <Input className="mt-2 h-8 text-xs" placeholder="Alt text (describe the photo)" value={img.alt} aria-label={`Alt text for image ${i + 1}`} onChange={(e) => onChange(images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} />
              {(colors.length > 0 || img.color) && (
                <div className="relative mt-1.5">
                  {img.color && <span className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3 w-3 -translate-y-1/2 rounded-full shadow-[inset_0_0_0_1px_var(--color-line-strong)]" style={{ background: colorHex({ colors }, img.color) }} aria-hidden />}
                  <Select
                    className={cn('text-xs [&_select]:h-8 [&_select]:text-xs', img.color && '[&_select]:pl-7')}
                    aria-label={`Colour shown in image ${i + 1}`}
                    value={img.color || ''}
                    options={colorOptions(img.color)}
                    onChange={(e) => onChange(images.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}
                  />
                </div>
              )}
              <div className="mt-1 flex justify-between">
                <div className="flex">
                  <IconButton label="Move earlier" icon={ArrowLeft} size="icon-sm" disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconButton label="Move later" icon={ArrowRight} size="icon-sm" disabled={i === images.length - 1} onClick={() => move(i, 1)} />
                </div>
                <IconButton label="Remove image" icon={X} size="icon-sm" variant="danger-ghost" onClick={() => onChange(images.filter((_, j) => j !== i))} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ''; }} aria-label="Upload product images" />
      {colors.length > 0 && (
        <Field label="Tag new uploads as" className="mt-3">
          <Select value={color} onChange={(e) => setColor(e.target.value)} options={colorOptions('')} />
        </Field>
      )}
      <Button className="mt-3 w-full" variant="outline" icon={ImagePlus} loading={isLoading} disabled={images.length >= MAX_IMAGES} onClick={() => input.current?.click()}>Upload images</Button>
      <p className="mt-2 text-xs text-ink-muted">
        JPEG, PNG or WebP up to 2 MB each, up to {MAX_IMAGES} · the first image is the cover.
        {colors.length > 0 ? ' Tag each photo with the colour it shows: when a shopper picks that colour, the product page switches to its photos. “All colours” photos (details, lifestyle) show for every colour.' : ' Without photos the store shows an illustration in the chosen colour.'}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Product create / edit                                               */
/* ------------------------------------------------------------------ */
const emptyProduct = {
  name: '', slug: '', sku: '', categoryId: '', shortDescription: '', description: '', status: 'draft', tone: 'sage', featured: false, isNew: true,
  highlightsText: '', tagsText: '', specifications: [{ label: 'Material', value: '' }], colors: [], taxRate: '', hsn: '', seoTitle: '', seoDescription: '',
  variants: [{ label: 'Default', color: '', sku: '', price: '', compareAtPrice: '', stock: 0 }],
};

const toForm = (p) => ({
  name: p.name,
  slug: p.slug,
  sku: p.sku,
  categoryId: p.categoryId,
  shortDescription: p.shortDescription,
  description: p.description || '',
  status: p.status,
  tone: p.tone,
  featured: !!p.featured,
  isNew: !!p.isNew,
  highlightsText: (p.highlights || []).join('\n'),
  tagsText: (p.tags || []).join(', '),
  specifications: p.specifications || [],
  colors: (p.colors || []).map(({ name, hex }) => ({ name, hex })),
  taxRate: p.taxRate ?? '',
  hsn: p.hsn || '',
  seoTitle: p.seoTitle || '',
  seoDescription: p.seoDescription || '',
  variants: p.variants.map((v) => {
    const { [COLOR_OPTION]: color = '', ...rest } = v.options || {};
    return { id: v.id, label: Object.values(rest).join(' / ') || 'Default', color, sku: v.sku, price: v.price, compareAtPrice: v.compareAtPrice ?? '', stock: v.stock, options: v.options };
  }),
});

/** Colour picker for one variant row: the product's colours, with the chosen swatch shown. */
function VariantColorSelect({ i, register, watch, colors, error }) {
  const value = watch(`variants.${i}.color`);
  return (
    <Field
      label={
        <span className="inline-flex items-center gap-2">
          Colour
          {value && <span className="h-3 w-3 rounded-full ring-1 ring-line-strong" style={{ background: colorHex({ colors }, value) }} aria-hidden />}
        </span>
      }
      error={error}
    >
      <Select
        placeholder="Choose…"
        options={[...colors.map((c) => ({ value: c.name, label: c.name })), ...(value && !colors.some((c) => c.name === value) ? [{ value, label: `${value} (removed)` }] : [])]}
        {...register(`variants.${i}.color`)}
      />
    </Field>
  );
}

export function ProductFormPage() {
  const { id } = useParams();
  const isEdit = !!id;
  useDocumentTitle(isEdit ? 'Edit product' : 'New product');
  const navigate = useNavigate();
  const toast = useToast();
  const existing = useGetAdminProductQuery({ id }, { skip: !isEdit });
  const { data: categories = [] } = useGetCategoriesQuery({ includeInactive: true });
  const [save, { isLoading: saving }] = useSaveProductMutation();
  const [images, setImages] = useState([]);
  const [imagesDirty, setImagesDirty] = useState(false);
  const { register, control, handleSubmit, reset, watch, getValues, setError, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(productSchema), defaultValues: emptyProduct });
  const variants = useFieldArray({ control, name: 'variants' });
  const specs = useFieldArray({ control, name: 'specifications' });
  const colorList = (watch('colors') || []).filter((c) => c?.name?.trim());
  // Keep the colour column visible while any variant still uses a colour (e.g. one just removed from the list), so it can be fixed.
  const showColor = colorList.length > 0 || (watch('variants') || []).some((v) => v.color);

  /** Fill in a variant for every colour × variant name: blank variants get a colour first, then copies are added (stock 0). */
  const createColorVariants = () => {
    const colours = (getValues('colors') || []).filter((c) => c?.name?.trim());
    const rows = getValues('variants').map((r) => ({ ...r }));
    const code = (n) => n.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase() || 'CLR';
    const skus = new Set(rows.map((r) => (r.sku || '').toUpperCase()));
    const uniqueSku = (base) => {
      let sku = base;
      for (let n = 2; skus.has(sku.toUpperCase()); n++) sku = `${base}-${n}`;
      skus.add(sku.toUpperCase());
      return sku;
    };
    const nameOf = (r) => (r.label || '').trim() || 'Default';
    let assigned = 0;
    let added = 0;
    for (const label of [...new Set(rows.map(nameOf))]) {
      const group = () => rows.filter((r) => nameOf(r) === label);
      for (const c of colours) {
        if (group().some((r) => r.color === c.name)) continue;
        const blank = group().find((r) => !r.color);
        if (blank) {
          blank.color = c.name;
          assigned++;
          continue;
        }
        const base = group()[0];
        const root = base.color && base.sku?.toUpperCase().endsWith(`-${code(base.color)}`) ? base.sku.slice(0, -(code(base.color).length + 1)) : base.sku || getValues('sku') || 'SKU';
        rows.push({ label: base.label, color: c.name, sku: uniqueSku(`${root}-${code(c.name)}`), price: base.price, compareAtPrice: base.compareAtPrice, stock: 0 });
        added++;
      }
    }
    variants.replace(rows);
    toast.success(added || assigned ? 'Colour variants ready' : 'Every colour already has a variant', added || assigned ? `${assigned ? `${assigned} given a colour` : ''}${assigned && added ? ', ' : ''}${added ? `${added} added — set their stock and SKUs` : ''}.` : undefined);
  };

  useEffect(() => {
    if (!existing.data) return;
    reset(toForm(existing.data));
    setImages(existing.data.images.filter((i) => i.url).map(({ url, alt, color }) => ({ url, alt, color: color || '' })));
    setImagesDirty(false);
  }, [existing.data, reset]);

  const name = watch('name');
  const tone = watch('tone');

  const onSubmit = handleSubmit(async (v) => {
    const colourNames = new Set((v.colors || []).map((c) => c.name.trim().toLowerCase()));
    const stale = images.filter((img) => img.color && !colourNames.has(img.color.toLowerCase()));
    if (stale.length) {
      toast.error('Check the image colours', `${stale.length} photo${stale.length > 1 ? 's are' : ' is'} tagged with a colour that's no longer in the list (“${stale[0].color}”). Re-tag ${stale.length > 1 ? 'them' : 'it'} under Images.`);
      return;
    }
    const original = getValues('variants');
    const payload = {
      id: isEdit ? id : undefined,
      name: v.name,
      slug: v.slug || slugify(v.name),
      sku: v.sku,
      categoryId: v.categoryId,
      shortDescription: v.shortDescription,
      description: v.description || '',
      status: v.status,
      tone: v.tone,
      featured: !!v.featured,
      isNew: !!v.isNew,
      highlights: (v.highlightsText || '').split('\n').map((s) => s.trim()).filter(Boolean),
      tags: (v.tagsText || '').split(',').map((s) => s.trim()).filter(Boolean),
      specifications: v.specifications,
      colors: (v.colors || []).map((c) => ({ name: c.name.trim(), hex: c.hex.trim().toLowerCase() })),
      taxRate: v.taxRate === '' || v.taxRate == null ? null : Number(v.taxRate),
      hsn: v.hsn || '',
      seoTitle: v.seoTitle || '',
      seoDescription: v.seoDescription || '',
      images: images.map(({ url, alt, color }) => ({ url, alt: alt || '', color: color || '' })),
      variants: v.variants.map((x, i) => {
        const prev = original[i];
        // Non-colour options: keep the stored ones while the name is unchanged, else the name becomes "Pack size".
        const { [COLOR_OPTION]: _oldColor, ...prevRest } = prev?.options || {};
        const keepOptions = prev?.options && Object.values(prevRest).join(' / ') === x.label;
        const plainDefault = x.color && (x.label || '').trim().toLowerCase() === 'default';
        const rest = keepOptions ? prevRest : plainDefault ? {} : { 'Pack size': x.label };
        return {
          ...(x.id ? { id: x.id } : {}),
          sku: x.sku,
          options: withColorFirst({ ...(x.color ? { [COLOR_OPTION]: x.color } : {}), ...rest }),
          price: Number(x.price),
          compareAtPrice: x.compareAtPrice === '' || x.compareAtPrice == null ? null : Number(x.compareAtPrice),
          ...(x.id ? {} : { stock: Number(x.stock) || 0 }),
        };
      }),
    };
    try {
      await save(payload).unwrap();
      toast.success(isEdit ? 'Product saved' : 'Product created');
      navigate('/admin/products');
    } catch (e) {
      Object.entries(fieldErrors(e)).forEach(([k, m]) => setError(k === 'categoryId' ? 'categoryId' : k, { message: m }));
      toast.error('Could not save product', errorMessage(e));
    }
  });

  if (isEdit && existing.isLoading) return <Skeleton className="h-[600px] w-full" />;
  if (isEdit && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  const dirty = isDirty || imagesDirty;

  return (
    <form onSubmit={onSubmit} noValidate>
      <PageHeader
        title={isEdit ? existing.data?.name : 'New product'}
        actions={
          <>
            <Button variant="outline" to="/admin/products">Cancel</Button>
            <Button type="submit" loading={saving} disabled={isEdit && !dirty}>{isEdit ? 'Save changes' : 'Create product'}</Button>
          </>
        }
      >
        <Breadcrumbs className="mb-2" items={[{ label: 'Products', to: '/admin/products' }, { label: isEdit ? 'Edit' : 'New' }]} />
      </PageHeader>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Basics" />
            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <Field label="Product name" error={errors.name?.message} className="sm:col-span-2" required><Input {...register('name')} /></Field>
              <Field label="URL slug" error={errors.slug?.message} hint={`/products/${watch('slug') || slugify(name || '') || '…'}`}>
                <Input {...register('slug')} placeholder={slugify(name || '') || 'auto-generated'} />
              </Field>
              <Field label="Base SKU" error={errors.sku?.message} required><Input {...register('sku')} placeholder="BN-XXX" /></Field>
              <Field label="Short description" error={errors.shortDescription?.message} className="sm:col-span-2" hint="Shown on product cards and at the top of the page." required><Textarea rows={2} {...register('shortDescription')} /></Field>
              <Field label="Full description" error={errors.description?.message} className="sm:col-span-2"><Textarea rows={5} {...register('description')} /></Field>
              <Field label="Highlights" hint="One per line." className="sm:col-span-2"><Textarea rows={3} {...register('highlightsText')} /></Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Colours" description="The shades this product comes in (up to 12). Then give each variant below a colour so shoppers can choose it." />
            <div className="p-5">
              <ColorsField control={control} register={register} errors={errors} />
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Variants & pricing"
              description={colorList.length ? 'Each variant has its own SKU, price and stock. Give each one a colour so shoppers can pick it.' : 'Each variant has its own SKU, price and stock record.'}
              action={
                <div className="flex flex-wrap gap-2">
                  {colorList.length > 0 && <Button size="sm" variant="outline" icon={Palette} onClick={createColorVariants}>Create a variant for each colour</Button>}
                  <Button size="sm" variant="secondary" icon={Plus} onClick={() => variants.append({ label: variants.fields.length ? '' : 'Default', color: '', sku: '', price: '', compareAtPrice: '', stock: 0 })}>Add variant</Button>
                </div>
              }
            />
            <div className="space-y-3 p-5">
              {errors.variants?.root?.message && <p className="text-sm text-danger-fg">{errors.variants.root.message}</p>}
              {variants.fields.map((f, i) => {
                const saved = !!getValues(`variants.${i}.id`);
                return (
                  <div key={f.id} className={cn('grid grid-cols-1 gap-3 rounded-xl border border-line p-4 sm:items-start', showColor ? 'sm:grid-cols-[1fr_1fr_1.35fr_0.8fr_0.8fr_0.75fr_auto]' : 'sm:grid-cols-[1.4fr_1fr_0.8fr_0.8fr_0.6fr_auto]')}>
                    {showColor && <VariantColorSelect i={i} register={register} watch={watch} colors={colorList} error={errors.variants?.[i]?.color?.message} />}
                    <Field label="Name" error={errors.variants?.[i]?.label?.message}><Input {...register(`variants.${i}.label`)} placeholder="e.g. 12 cloths" /></Field>
                    <Field label="SKU" error={errors.variants?.[i]?.sku?.message}><Input {...register(`variants.${i}.sku`)} /></Field>
                    <Field label="Price (₹)" error={errors.variants?.[i]?.price?.message}><Input inputMode="numeric" {...register(`variants.${i}.price`)} /></Field>
                    <Field label="Compare at" error={errors.variants?.[i]?.compareAtPrice?.message}><Input inputMode="numeric" {...register(`variants.${i}.compareAtPrice`)} /></Field>
                    <Field label={saved ? 'On hand' : 'Opening stock'} error={errors.variants?.[i]?.stock?.message} hint={saved ? 'Change via Inventory' : undefined}><Input inputMode="numeric" {...register(`variants.${i}.stock`)} readOnly={saved} /></Field>
                    <div className="sm:pt-7"><IconButton label="Remove variant" icon={X} size="icon-sm" variant="danger-ghost" disabled={variants.fields.length === 1} onClick={() => variants.remove(i)} /></div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader title="Specifications" action={<Button size="sm" variant="secondary" icon={Plus} onClick={() => specs.append({ label: '', value: '' })}>Add row</Button>} />
            <div className="space-y-2 p-5">
              {specs.fields.length === 0 && <p className="text-sm text-ink-muted">No specifications.</p>}
              {specs.fields.map((f, i) => (
                <div key={f.id} className="grid grid-cols-[1fr_1.6fr_auto] items-start gap-2">
                  <Field error={errors.specifications?.[i]?.label?.message}><Input aria-label="Specification label" placeholder="Label" {...register(`specifications.${i}.label`)} /></Field>
                  <Field error={errors.specifications?.[i]?.value?.message}><Input aria-label="Specification value" placeholder="Value" {...register(`specifications.${i}.value`)} /></Field>
                  <IconButton label="Remove row" icon={X} size="icon" variant="danger-ghost" onClick={() => specs.remove(i)} />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Publishing" />
            <div className="space-y-4 p-5">
              <Field label="Status" error={errors.status?.message}>
                <Select {...register('status')} options={[{ value: 'active', label: 'Active — visible in store' }, { value: 'draft', label: 'Draft — hidden' }, { value: 'archived', label: 'Archived' }]} />
              </Field>
              <Field label="Category" error={errors.categoryId?.message} required>
                <Select placeholder="Choose…" {...register('categoryId')} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
              </Field>
              <Field label="Tags" hint="Comma-separated."><Input {...register('tagsText')} /></Field>
              <Controller control={control} name="featured" render={({ field }) => <Switch label="Featured on homepage" checked={field.value} onChange={field.onChange} />} />
              <Controller control={control} name="isNew" render={({ field }) => <Switch label="Show “New” badge" checked={field.value} onChange={field.onChange} />} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Tax" description="Leave the rate empty to use the default in Settings → Tax." />
            <div className="grid grid-cols-2 gap-4 p-5">
              <Field label="GST rate" error={errors.taxRate?.message}><Input inputMode="decimal" suffix="%" placeholder="Default" {...register('taxRate')} /></Field>
              <Field label="HSN code" error={errors.hsn?.message}><Input inputMode="numeric" placeholder="e.g. 6307" {...register('hsn')} /></Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Search & sharing" description="Optional. Used for Google results and link previews; defaults to the name and short description." />
            <div className="space-y-4 p-5">
              <Field label="Page title" error={errors.seoTitle?.message} hint={`${(watch('seoTitle') || '').length}/70`}><Input placeholder={name || 'Product name'} {...register('seoTitle')} /></Field>
              <Field label="Meta description" error={errors.seoDescription?.message} hint={`${(watch('seoDescription') || '').length}/160`}><Textarea rows={3} placeholder={watch('shortDescription') || ''} {...register('seoDescription')} /></Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Images" />
            <div className="p-5">
              <ImageManager images={images} tone={tone} colors={colorList} onChange={(next) => { setImages(next); setImagesDirty(true); }} />
              <Field label="Illustration colour" className="mt-4" hint="Used for illustrations and accents when there are no photos.">
                <Select {...register('tone')} options={TONE_OPTIONS} />
              </Field>
            </div>
          </Card>
          {isEdit && existing.data && (
            <Card className="p-5 text-sm">
              <p className="text-ink-muted">Created {formatDate(existing.data.createdAt)}</p>
              <p className="mt-1 text-ink-muted">{existing.data.reviewCount} approved reviews · {existing.data.rating || '—'}★</p>
              {existing.data.status === 'active' && <Button variant="link" className="mt-2" to={`/products/${existing.data.slug}`} iconRight={ExternalLink}>View in store</Button>}
            </Card>
          )}
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2 xl:hidden">
        <Button variant="outline" to="/admin/products">Cancel</Button>
        <Button type="submit" loading={saving}>{isEdit ? 'Save changes' : 'Create product'}</Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Categories                                                          */
/* ------------------------------------------------------------------ */
function CategoryForm({ open, onClose, category }) {
  const toast = useToast();
  const [save, { isLoading }] = useSaveCategoryMutation();
  const { register, control, handleSubmit, reset, watch, formState: { errors } } = useForm({ resolver: zodResolver(categorySchema) });
  useEffect(() => {
    if (open) reset(category ? { id: category.id, name: category.name, slug: category.slug, description: category.description, tone: category.tone, active: category.active } : { name: '', slug: '', description: '', tone: 'sage', active: true });
  }, [open, category, reset]);
  const submit = handleSubmit(async (v) => {
    if (await toast.run(save({ ...v, slug: v.slug || slugify(v.name) }), category ? 'Category saved' : 'Category created')) onClose();
  });
  return (
    <Modal open={open} onClose={onClose} title={category ? 'Edit category' : 'New category'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>Save</Button></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Name" error={errors.name?.message} required><Input {...register('name')} /></Field>
        <Field label="Slug" error={errors.slug?.message} hint={`/shop?category=${watch('slug') || slugify(watch('name') || '')}`}><Input {...register('slug')} /></Field>
        <Field label="Description" error={errors.description?.message}><Textarea rows={2} {...register('description')} /></Field>
        <Field label="Colour"><Select {...register('tone')} options={TONE_OPTIONS} /></Field>
        <Controller control={control} name="active" render={({ field }) => <Switch label="Visible in store" checked={field.value} onChange={field.onChange} />} />
      </form>
    </Modal>
  );
}

export function CategoriesPage() {
  useDocumentTitle('Categories');
  const toast = useToast();
  const { data = [], isLoading, isError, error, refetch } = useGetCategoriesQuery({ includeInactive: true });
  const [remove, { isLoading: removing }] = useDeleteCategoryMutation();
  const form = useDisclosure();
  const confirm = useDisclosure();
  return (
    <>
      <PageHeader title="Categories" description="Group products so customers can browse by room or use." actions={<Button icon={Plus} onClick={() => form.open(null)}>Add category</Button>} />
      <DataTable
        data={data}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        searchKeys={['name', 'slug']}
        emptyTitle="No categories"
        emptyAction={<Button icon={FolderTree} onClick={() => form.open(null)}>Create a category</Button>}
        columns={[
          { key: 'name', header: 'Category', sortable: true, cell: (c) => <div className="flex items-center gap-3"><span className="h-9 w-9 overflow-hidden rounded-lg"><ProductImage tone={c.tone} kind="fold" label="" /></span><div><p className="font-medium">{c.name}</p><p className="text-xs text-ink-muted">/{c.slug}</p></div></div> },
          { key: 'description', header: 'Description', hideBelow: 'lg', cell: (c) => <span className="line-clamp-1 text-ink-soft">{c.description}</span> },
          { key: 'productCount', header: 'Products', align: 'right', sortable: true },
          { key: 'active', header: 'Status', cell: (c) => <StatusBadge status={c.active ? 'active' : 'inactive'} /> },
          { key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', cell: (c) => <div className="flex justify-end gap-0.5"><IconButton label="Edit" icon={Pencil} size="icon-sm" onClick={() => form.open(c)} /><IconButton label="Delete" icon={Trash2} size="icon-sm" variant="danger-ghost" onClick={() => confirm.open(c)} /></div> },
        ]}
      />
      <CategoryForm open={form.isOpen} onClose={form.close} category={form.data} />
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={removing}
        title={`Delete “${confirm.data?.name}”?`}
        description="Categories that still contain products can't be deleted — move those products first."
        onConfirm={async () => {
          if (await toast.run(remove({ id: confirm.data.id }), 'Category deleted')) confirm.close();
        }}
      />
    </>
  );
}
