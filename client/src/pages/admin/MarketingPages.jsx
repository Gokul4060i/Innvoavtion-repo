import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Pencil, Trash2, Copy, ExternalLink, Check, X, BadgeCheck, ImagePlus, ArrowUp, ArrowDown } from 'lucide-react';
import {
  PageHeader, DataTable, Button, IconButton, StatusBadge, Modal, ConfirmDialog, Field, Input, Select, Textarea, Switch, Card, CardHeader,
  Tabs, Rating, Skeleton, ErrorState, ProductImage, Badge,
} from '@/components/ui';
import { useGetCouponsQuery, useSaveCouponMutation, useDeleteCouponMutation } from '@/features/coupons/couponsApi';
import { useGetHomeContentQuery, useSaveHomeContentMutation } from '@/features/settings/settingsApi';
import { useUploadImageMutation } from '@/features/products/productsApi';
import { errorMessage } from '@/services/api';
import { useGetReviewsQuery, useModerateReviewMutation, useDeleteReviewMutation } from '@/features/reviews/reviewsApi';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { couponSchema, heroSchema, bannerSchema, roomSchema } from '@/validations';
import { formatPrice, formatDate, timeAgo } from '@/utils/format';
import { TONES } from '@/components/ui/ProductImage';

/* ------------------------------------------------------------------ */
/* Coupons                                                             */
/* ------------------------------------------------------------------ */
const couponState = (c) => {
  const now = Date.now();
  if (!c.active) return 'inactive';
  if (c.endsAt && new Date(c.endsAt).getTime() < now) return 'expired';
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return 'scheduled';
  if (c.usageLimit && c.used >= c.usageLimit) return 'expired';
  return 'active';
};
const describe = (c) => (c.type === 'percent' ? `${c.value}% off` : c.type === 'fixed' ? `${formatPrice(c.value)} off` : 'Free shipping');
const day = (iso) => (iso ? iso.slice(0, 10) : '');

function CouponForm({ open, onClose, coupon }) {
  const toast = useToast();
  const [save, { isLoading }] = useSaveCouponMutation();
  const { register, control, handleSubmit, reset, watch, formState: { errors } } = useForm({ resolver: zodResolver(couponSchema) });
  useEffect(() => {
    if (!open) return;
    reset(
      coupon
        ? { ...coupon, usageLimit: coupon.usageLimit ?? '', perCustomerLimit: coupon.perCustomerLimit ?? '', startsAt: day(coupon.startsAt), endsAt: day(coupon.endsAt) }
        : { code: '', description: '', type: 'percent', value: 10, minOrder: 0, usageLimit: '', perCustomerLimit: 1, startsAt: day(new Date().toISOString()), endsAt: '', active: true },
    );
  }, [open, coupon, reset]);
  const type = watch('type');
  const submit = handleSubmit(async (v) => {
    const payload = {
      ...v,
      value: v.type === 'free_shipping' ? 0 : v.value,
      usageLimit: v.usageLimit === '' ? null : v.usageLimit,
      perCustomerLimit: v.perCustomerLimit === '' || v.perCustomerLimit == null ? null : v.perCustomerLimit,
      startsAt: new Date(v.startsAt).toISOString(),
      endsAt: v.endsAt ? new Date(`${v.endsAt}T23:59:59`).toISOString() : null,
    };
    if (await toast.run(save(payload), coupon ? 'Coupon saved' : 'Coupon created')) onClose();
  });
  return (
    <Modal open={open} onClose={onClose} title={coupon ? `Edit ${coupon.code}` : 'New coupon'} size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>Save coupon</Button></>}>
      <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Code" error={errors.code?.message} hint="Customers type this at checkout." required><Input className="uppercase" {...register('code')} /></Field>
        <Field label="Type">
          <Select {...register('type')} options={[{ value: 'percent', label: 'Percentage off' }, { value: 'fixed', label: 'Fixed amount off' }, { value: 'free_shipping', label: 'Free shipping' }]} />
        </Field>
        <Field label="Description" error={errors.description?.message} className="sm:col-span-2" required><Input {...register('description')} /></Field>
        {type !== 'free_shipping' && (
          <Field label={type === 'percent' ? 'Percent off' : 'Amount off'} error={errors.value?.message} required>
            <Input inputMode="decimal" prefix={type === 'fixed' ? '₹' : undefined} suffix={type === 'percent' ? '%' : undefined} {...register('value')} />
          </Field>
        )}
        <Field label="Minimum order" error={errors.minOrder?.message}><Input inputMode="decimal" prefix="₹" {...register('minOrder')} /></Field>
        <Field label="Total uses" error={errors.usageLimit?.message} hint="Blank = unlimited"><Input inputMode="numeric" {...register('usageLimit')} /></Field>
        <Field label="Uses per customer" error={errors.perCustomerLimit?.message} hint="Blank = unlimited"><Input inputMode="numeric" {...register('perCustomerLimit')} /></Field>
        <Field label="Starts" error={errors.startsAt?.message} required><Input type="date" {...register('startsAt')} /></Field>
        <Field label="Ends" error={errors.endsAt?.message} hint="Optional"><Input type="date" {...register('endsAt')} /></Field>
        <div className="sm:col-span-2"><Controller control={control} name="active" render={({ field }) => <Switch label="Active" description="Inactive codes are rejected at checkout." checked={field.value} onChange={field.onChange} />} /></div>
      </form>
    </Modal>
  );
}

export function CouponsPage() {
  useDocumentTitle('Coupons');
  const toast = useToast();
  const { data = [], isLoading, isError, error, refetch } = useGetCouponsQuery();
  const [remove, { isLoading: removing }] = useDeleteCouponMutation();
  const [save] = useSaveCouponMutation();
  const form = useDisclosure();
  const confirm = useDisclosure();
  const rows = data.map((c) => ({ ...c, state: couponState(c) }));
  return (
    <>
      <PageHeader title="Coupons & discounts" description="Codes customers can apply at checkout." actions={<Button icon={Plus} onClick={() => form.open(null)}>New coupon</Button>} />
      <DataTable
        data={rows}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        searchKeys={['code', 'description']}
        filters={[{ key: 'state', label: 'All states', options: ['active', 'scheduled', 'expired', 'inactive'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })) }]}
        emptyTitle="No coupons yet"
        columns={[
          {
            key: 'code', header: 'Code', sortable: true,
            cell: (c) => (
              <div>
                <button type="button" className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold hover:text-gold-600" title="Copy code" onClick={() => { navigator.clipboard?.writeText(c.code).catch(() => {}); toast.info(`Copied ${c.code}`); }}>
                  {c.code} <Copy className="h-3 w-3 text-ink-muted" />
                </button>
                <p className="text-xs text-ink-muted">{c.description}</p>
              </div>
            ),
          },
          { key: 'type', header: 'Discount', cell: (c) => <>{describe(c)}{c.minOrder > 0 && <p className="text-xs text-ink-muted">Min {formatPrice(c.minOrder)}</p>}</> },
          { key: 'used', header: 'Used', align: 'right', sortable: true, cell: (c) => `${c.used}${c.usageLimit ? ` / ${c.usageLimit}` : ''}` },
          { key: 'endsAt', header: 'Valid', hideBelow: 'md', cell: (c) => <span className="text-xs">{formatDate(c.startsAt)} – {c.endsAt ? formatDate(c.endsAt) : 'no end'}</span> },
          { key: 'state', header: 'Status', cell: (c) => <StatusBadge status={c.state} /> },
          {
            key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
            cell: (c) => (
              <div className="flex items-center justify-end gap-1">
                <Switch checked={c.active} onChange={(v) => toast.run(save({ ...c, endsAt: c.endsAt || null, active: v }), v ? `${c.code} activated` : `${c.code} deactivated`)} ariaLabel={`${c.code} active`} id={`active-${c.id}`} />
                <IconButton
                  label="Copy share link (applies the code automatically)"
                  icon={ExternalLink}
                  size="icon-sm"
                  onClick={() => {
                    const link = `${window.location.origin}/?coupon=${encodeURIComponent(c.code)}`;
                    navigator.clipboard?.writeText(link).then(() => toast.info('Share link copied', link), () => toast.info('Share link', link));
                  }}
                />
                <IconButton label="Edit" icon={Pencil} size="icon-sm" onClick={() => form.open(c)} />
                <IconButton label="Delete" icon={Trash2} size="icon-sm" variant="danger-ghost" onClick={() => confirm.open(c)} />
              </div>
            ),
          },
        ]}
      />
      <CouponForm open={form.isOpen} onClose={form.close} coupon={form.data} />
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={removing}
        title={`Delete ${confirm.data?.code}?`}
        description="Customers will no longer be able to use this code. Orders that already used it are unaffected."
        onConfirm={async () => { if (await toast.run(remove({ id: confirm.data.id }), 'Coupon deleted')) confirm.close(); }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Homepage content & banners                                          */
/* ------------------------------------------------------------------ */
function BannerForm({ open, onClose, banner, onSave }) {
  const { register, control, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(bannerSchema) });
  useEffect(() => {
    if (open) reset(banner || { title: '', text: '', ctaLabel: 'Shop now', href: '/shop', tone: 'sage', active: true });
  }, [open, banner, reset]);
  const submit = handleSubmit(async (v) => {
    if (await onSave(v)) onClose();
  });
  return (
    <Modal open={open} onClose={onClose} title={banner ? 'Edit banner' : 'New banner'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit}>Save banner</Button></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Title" error={errors.title?.message} required><Input {...register('title')} /></Field>
        <Field label="Text" error={errors.text?.message}><Textarea rows={2} {...register('text')} /></Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Button label" error={errors.ctaLabel?.message} required><Input {...register('ctaLabel')} /></Field>
          <Field label="Link" error={errors.href?.message} hint="e.g. /shop?category=refills" required><Input {...register('href')} /></Field>
        </div>
        <Field label="Colour"><Select {...register('tone')} options={Object.keys(TONES).map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))} /></Field>
        <Controller control={control} name="active" render={({ field }) => <Switch label="Show on homepage" checked={field.value} onChange={field.onChange} />} />
      </form>
    </Modal>
  );
}

// The storefront hero is a single full-screen background photo. (imageLeft/imageRight are still stored but no longer shown.)
const HERO_IMAGE_SLOTS = [
  { urlField: 'imageUrl', altField: 'imageAlt', name: 'Background image', tone: 'sand', kind: 'stack', wide: true },
];

function ImageField({ slot, value, onChange, onBusyChange, children }) {
  const toast = useToast();
  const input = useRef(null);
  const [upload, { isLoading: uploading }] = useUploadImageMutation();
  const pick = async (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast.error('Unsupported file', 'Use a JPEG, PNG or WebP image.');
    if (file.size > 2 * 1024 * 1024) return toast.error('File too large', 'Images must be 2 MB or smaller.');
    onBusyChange(1);
    try {
      const { url } = await upload(file).unwrap();
      onChange(url);
    } catch (e) {
      toast.error('Upload failed', errorMessage(e));
    } finally {
      onBusyChange(-1);
    }
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink">{slot.name}</p>
      <div className={slot.wide ? 'aspect-video w-full max-w-md overflow-hidden rounded-xl border border-line' : 'aspect-[4/5] w-full max-w-40 overflow-hidden rounded-xl border border-line'}>
        <ProductImage src={value} tone={slot.tone} kind={slot.kind} label={value ? `Current ${slot.name.toLowerCase()}` : `Default ${slot.name.toLowerCase()} illustration`} sizes={slot.wide ? '448px' : '160px'} />
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} aria-label={`Upload ${slot.name.toLowerCase()}`} />
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" icon={ImagePlus} loading={uploading} aria-label={`${value ? 'Replace' : 'Upload'} ${slot.name.toLowerCase()}`} onClick={() => input.current?.click()}>{value ? 'Replace' : 'Upload'}</Button>
        {value && <IconButton label={`Remove ${slot.name.toLowerCase()}`} icon={Trash2} size="icon-sm" variant="danger-ghost" disabled={uploading} onClick={() => onChange('')} />}
      </div>
      {children}
    </div>
  );
}

const MAX_ROOMS = 8;

function RoomForm({ open, onClose, room, onSave }) {
  const { register, control, handleSubmit, reset, setValue, formState: { errors } } = useForm({ resolver: zodResolver(roomSchema) });
  const [uploads, setUploads] = useState(0);
  useEffect(() => {
    if (open) reset(room || { title: '', description: '', imageUrl: '', imageAlt: '', href: '/shop', active: true });
  }, [open, room, reset]);
  const submit = handleSubmit(async (v) => {
    if (await onSave(v)) onClose();
  });
  return (
    <Modal open={open} onClose={onClose} title={room ? 'Edit room' : 'New room'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={uploads > 0} onClick={submit}>Save room</Button></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Title" error={errors.title?.message} hint="e.g. Kitchen" required><Input maxLength={40} {...register('title')} /></Field>
        <Field label="Description" error={errors.description?.message} hint="Keep it short: up to 120 characters."><Textarea rows={2} maxLength={120} {...register('description')} /></Field>
        <Field label="Link" error={errors.href?.message} hint="Where the card goes, e.g. /shop?category=kitchen-care" required><Input {...register('href')} /></Field>
        <Controller
          control={control}
          name="imageUrl"
          render={({ field }) => (
            <ImageField
              slot={{ name: 'Room image', tone: 'sage', kind: 'lifestyle' }}
              value={field.value}
              onBusyChange={(d) => setUploads((n) => n + d)}
              onChange={(url) => {
                field.onChange(url);
                if (!url) setValue('imageAlt', '');
              }}
            >
              {field.value && <Field label="Room image description" hint="Read out by screen readers." error={errors.imageAlt?.message}><Input maxLength={140} {...register('imageAlt')} /></Field>}
              <p className="text-xs text-ink-muted">JPEG, PNG or WebP up to 2 MB. Cropped to fit the card, with the title and description over the bottom of the photo, so keep the subject centred or high. Without an image the store shows an illustration.</p>
            </ImageField>
          )}
        />
        <Controller control={control} name="active" render={({ field }) => <Switch label="Show on homepage" checked={field.value} onChange={field.onChange} />} />
      </form>
    </Modal>
  );
}

export function ContentPage() {
  useDocumentTitle('Homepage content');
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useGetHomeContentQuery();
  const [save, { isLoading: saving }] = useSaveHomeContentMutation();
  const [announcement, setAnnouncement] = useState({ enabled: true, text: '' });
  const bannerForm = useDisclosure();
  const confirm = useDisclosure();
  const roomForm = useDisclosure();
  const confirmRoom = useDisclosure();
  const hero = useForm({ resolver: zodResolver(heroSchema) });
  const [heroUploads, setHeroUploads] = useState(0);

  useEffect(() => {
    if (!data) return;
    hero.reset(data.hero);
    setAnnouncement(data.announcement);
  }, [data]);  

  if (isLoading) return <Skeleton className="h-[600px] w-full" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;

  const saveBanners = (banners, msg) => toast.run(save({ banners }), msg);
  const saveRooms = (rooms, msg) => toast.run(save({ rooms }), msg);
  const moveRoom = (i, d) => {
    const next = [...data.rooms];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    return saveRooms(next, 'Order updated');
  };
  const he = hero.formState.errors;

  return (
    <>
      <PageHeader title="Homepage content" description="Edit the hero, announcement bar, Shop by room and promotional banners." actions={<Button variant="outline" icon={ExternalLink} to="/" target="_blank">Preview store</Button>} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Hero section" />
          <form noValidate onSubmit={hero.handleSubmit((v) => toast.run(save({ hero: v }), 'Hero published', 'Visible on the storefront now.'))} className="space-y-4 p-5">
            <Field label="Eyebrow" error={he.eyebrow?.message}><Input {...hero.register('eyebrow')} /></Field>
            <Field label="Headline" error={he.title?.message} required><Textarea rows={2} {...hero.register('title')} /></Field>
            <Field label="Subheading" error={he.subtitle?.message}><Textarea rows={2} {...hero.register('subtitle')} /></Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Primary button" error={he.ctaLabel?.message} required><Input {...hero.register('ctaLabel')} /></Field>
              <Field label="Primary link" error={he.ctaHref?.message} required><Input {...hero.register('ctaHref')} /></Field>
              <Field label="Secondary button" error={he.secondaryLabel?.message}><Input {...hero.register('secondaryLabel')} /></Field>
              <Field label="Secondary link" error={he.secondaryHref?.message}><Input {...hero.register('secondaryHref')} /></Field>
            </div>
            <div>
              <div className="grid grid-cols-1 gap-4">
                {HERO_IMAGE_SLOTS.map((slot) => (
                  <Controller
                    key={slot.urlField}
                    name={slot.urlField}
                    control={hero.control}
                    render={({ field }) => (
                      <ImageField
                        slot={slot}
                        value={field.value}
                        onBusyChange={(d) => setHeroUploads((n) => n + d)}
                        onChange={(url) => {
                          field.onChange(url);
                          if (!url) hero.setValue(slot.altField, '', { shouldDirty: true });
                        }}
                      >
                        {field.value && (
                          <Field label={`${slot.name} description`} error={he[slot.altField]?.message}>
                            <Input maxLength={140} {...hero.register(slot.altField)} />
                          </Field>
                        )}
                      </ImageField>
                    )}
                  />
                ))}
              </div>
              <p className="mt-3 text-xs text-ink-muted">JPEG, PNG or WebP up to 2 MB. Fills the whole hero behind the headline: use a dark, landscape photo (at least 1600 × 900) with the subject on the right — the left side is darkened for the text. The description is read out by screen readers. Changes go live when you publish.</p>
            </div>
            <div className="flex gap-2">
              <Button type="submit" loading={saving} disabled={!hero.formState.isDirty || heroUploads > 0}>Publish hero</Button>
              {hero.formState.isDirty && <Button variant="ghost" disabled={heroUploads > 0} onClick={() => hero.reset(data.hero)}>Discard</Button>}
            </div>
          </form>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Announcement bar" />
            <div className="space-y-4 p-5">
              <Switch label="Show announcement bar" checked={announcement.enabled} onChange={(v) => setAnnouncement((a) => ({ ...a, enabled: v }))} />
              <Field label="Text"><Input value={announcement.text} maxLength={120} onChange={(e) => setAnnouncement((a) => ({ ...a, text: e.target.value }))} /></Field>
              <div className="theme-dark rounded-md border border-gold-300/40 bg-onyx px-4 py-2 text-center text-[11px] font-medium uppercase tracking-[0.22em] text-gold-600" aria-label="Preview">{announcement.text || 'Preview'}</div>
              <Button loading={saving} disabled={!announcement.text.trim()} onClick={() => toast.run(save({ announcement }), 'Announcement saved')}>Save announcement</Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="Promotional banners" description="Shown below Shop by room on the homepage." action={<Button size="sm" variant="secondary" icon={Plus} onClick={() => bannerForm.open(null)}>Add banner</Button>} />
            <ul className="divide-y divide-line">
              {data.banners.length === 0 && <li className="p-5 text-sm text-ink-muted">No banners.</li>}
              {data.banners.map((b) => (
                <li key={b.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage tone={b.tone} kind="stack" label="" /></span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{b.title}</p><p className="truncate text-xs text-ink-muted">{b.href}</p></div>
                  <Switch ariaLabel={`Show ${b.title}`} id={`banner-${b.id}`} checked={b.active} onChange={(v) => saveBanners(data.banners.map((x) => (x.id === b.id ? { ...x, active: v } : x)), v ? 'Banner shown' : 'Banner hidden')} />
                  <IconButton label="Edit banner" icon={Pencil} size="icon-sm" onClick={() => bannerForm.open(b)} />
                  <IconButton label="Delete banner" icon={Trash2} size="icon-sm" variant="danger-ghost" onClick={() => confirm.open(b)} />
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card className="xl:col-span-2">
          <CardHeader
            title="Shop by room"
            description={`Cards on the homepage, in this order. Up to ${MAX_ROOMS} rooms.`}
            action={<Button size="sm" variant="secondary" icon={Plus} disabled={data.rooms.length >= MAX_ROOMS} onClick={() => roomForm.open(null)}>Add room</Button>}
          />
          <ul className="divide-y divide-line">
            {data.rooms.length === 0 && <li className="p-5 text-sm text-ink-muted">No rooms yet. Until you add one, this homepage section lists your product categories.</li>}
            {data.rooms.map((r, i) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="aspect-[4/5] w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage src={r.imageUrl} tone="sage" kind="lifestyle" label={r.imageAlt} sizes="48px" /></span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium">{r.title}</p>
                  {r.description && <p className="truncate text-xs text-ink-soft">{r.description}</p>}
                  <p className="truncate text-xs text-ink-muted">{r.href}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Switch ariaLabel={`Show ${r.title}`} id={`room-${r.id}`} checked={r.active} disabled={saving} onChange={(v) => saveRooms(data.rooms.map((x) => (x.id === r.id ? { ...x, active: v } : x)), v ? 'Room shown' : 'Room hidden')} />
                  <IconButton label={`Move ${r.title} up`} icon={ArrowUp} size="icon-sm" disabled={saving || i === 0} onClick={() => moveRoom(i, -1)} />
                  <IconButton label={`Move ${r.title} down`} icon={ArrowDown} size="icon-sm" disabled={saving || i === data.rooms.length - 1} onClick={() => moveRoom(i, 1)} />
                  <IconButton label={`Edit ${r.title}`} icon={Pencil} size="icon-sm" onClick={() => roomForm.open(r)} />
                  <IconButton label={`Delete ${r.title}`} icon={Trash2} size="icon-sm" variant="danger-ghost" onClick={() => confirmRoom.open(r)} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <RoomForm
        open={roomForm.isOpen}
        onClose={roomForm.close}
        room={roomForm.data}
        onSave={(v) => saveRooms(
          v.id ? data.rooms.map((x) => (x.id === v.id ? { ...x, ...v } : x)) : [...data.rooms, { ...v, id: `rm-${Date.now()}` }],
          v.id ? 'Room updated' : 'Room added',
        )}
      />
      <ConfirmDialog
        open={confirmRoom.isOpen}
        onClose={confirmRoom.close}
        title="Delete this room?"
        description={`“${confirmRoom.data?.title}” will be removed from the homepage.`}
        onConfirm={async () => { if (await saveRooms(data.rooms.filter((x) => x.id !== confirmRoom.data.id), 'Room deleted')) confirmRoom.close(); }}
      />
      <BannerForm
        open={bannerForm.isOpen}
        onClose={bannerForm.close}
        banner={bannerForm.data}
        onSave={(v) => saveBanners(
          v.id ? data.banners.map((x) => (x.id === v.id ? { ...x, ...v } : x)) : [...data.banners, { ...v, id: `bn-${Date.now()}` }],
          v.id ? 'Banner updated' : 'Banner added',
        )}
      />
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        title="Delete this banner?"
        description={`“${confirm.data?.title}” will be removed from the homepage.`}
        onConfirm={async () => { if (await saveBanners(data.banners.filter((x) => x.id !== confirm.data.id), 'Banner deleted')) confirm.close(); }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Review moderation                                                   */
/* ------------------------------------------------------------------ */
export function ReviewsPage() {
  useDocumentTitle('Reviews');
  const toast = useToast();
  const [tab, setTab] = useState('pending');
  const [params, setParams] = useState({ page: 1 });
  const { data: res, isLoading, isError, error, refetch } = useGetReviewsQuery({ ...params, status: tab, limit: 15 });
  const [moderate] = useModerateReviewMutation();
  const [remove, { isLoading: removing }] = useDeleteReviewMutation();
  const confirm = useDisclosure();
  const count = (s) => res?.counts?.[s] || 0;
  const rows = res?.items || [];

  return (
    <>
      <PageHeader title="Review moderation" description="Approve reviews before they appear on product pages." />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: 'pending', label: 'Pending', count: count('pending') }, { value: 'approved', label: 'Approved', count: count('approved') }, { value: 'rejected', label: 'Rejected', count: count('rejected') }]} />
      <DataTable
        key={tab}
        remote
        total={res?.total || 0}
        onQueryChange={setParams}
        pageSize={15}
        data={rows}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        searchKeys={['title']}
        filters={[{ key: 'rating', label: 'Any rating', options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} stars` })) }]}
        emptyTitle={tab === 'pending' ? 'All caught up' : `No ${tab} reviews`}
        emptyDescription={tab === 'pending' ? 'New reviews will appear here for approval.' : undefined}
        columns={[
          {
            key: 'review', header: 'Review',
            cell: (r) => (
              <div className="max-w-md">
                <div className="flex items-center gap-2"><Rating value={r.rating} size="xs" /><span className="font-medium">{r.title}</span></div>
                <p className="mt-1 line-clamp-2 text-ink-soft">{r.body}</p>
                <p className="mt-1 text-xs text-ink-muted">{r.customerName} {r.verified && <BadgeCheck className="inline h-3.5 w-3.5 text-success-fg" aria-label="Verified buyer" />} · {timeAgo(r.createdAt)}</p>
              </div>
            ),
          },
          { key: 'productName', header: 'Product', hideBelow: 'md', cell: (r) => <Link to={`/admin/products/${r.productId}/edit`} className="hover:text-gold-600">{r.productName}</Link> },
          { key: 'verified', header: 'Buyer', hideBelow: 'lg', cell: (r) => (r.verified ? <Badge tone="success">Verified</Badge> : <Badge>Unverified</Badge>) },
          {
            key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
            cell: (r) => (
              <div className="flex justify-end gap-1">
                {r.status !== 'approved' && <Button size="xs" variant="secondary" icon={Check} onClick={() => toast.run(moderate({ id: r.id, status: 'approved' }), 'Review approved', 'Now visible on the product page.')}>Approve</Button>}
                {r.status !== 'rejected' && <Button size="xs" variant="ghost" icon={X} onClick={() => toast.run(moderate({ id: r.id, status: 'rejected' }), 'Review rejected')}>Reject</Button>}
                <IconButton label="Delete review" icon={Trash2} size="icon-sm" variant="danger-ghost" onClick={() => confirm.open(r)} />
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={removing}
        title="Delete this review permanently?"
        description="Rejecting hides a review but keeps a record. Deleting removes it entirely."
        onConfirm={async () => { if (await toast.run(remove({ id: confirm.data.id }), 'Review deleted')) confirm.close(); }}
      />
    </>
  );
}
