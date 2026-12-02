import { useState } from 'react';
import { useTaxInfo, useGetPublicSettingsQuery } from '@/features/settings/settingsApi';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, Mail, Phone, MapPin, ShieldCheck, Recycle, HeartHandshake, Leaf, CheckCircle2, Compass, Droplets } from 'lucide-react';
import { Button, Card, Field, Input, Textarea, Notice, ProductImage, EmptyState } from '@/components/ui';
import { useSubmitContactMutation } from '@/features/customers/customersApi';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useToast } from '@/hooks/useToast';
import { errorMessage } from '@/services/api';
import { contactSchema } from '@/validations';
import { config } from '@/utils/config';
import { cn } from '@/utils/format';
import { analyticsConfigured } from '@/services/analytics';
import { openConsent } from '@/components/store/ConsentBanner';

function PageShell({ eyebrow, title, intro, children, wide }) {
  useDocumentTitle(title, intro);
  return (
    <div className={cn('container-page py-10 sm:py-16', !wide && 'max-w-3xl')}>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 className="display mt-3 text-3xl font-medium sm:text-5xl">{title}</h1>
      {intro && <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">{intro}</p>}
      <div className="mt-10">{children}</div>
    </div>
  );
}

// Reminder for the store owner while developing; never shown in production builds.
const LegalNote = () => (import.meta.env.DEV ? <Notice className="mb-8">Template policy text — have it reviewed by a lawyer and adapted to your business before launch.</Notice> : null);

const ABOUT_VALUES = [
  [Recycle, 'Made to be reused', 'Every cloth is rated for 300+ washes, and we test each product through hundreds of wash cycles before it goes on sale. If it can’t last, we don’t sell it.'],
  [Droplets, 'Water first, sprays second', 'Split microfibre lifts dust, grease and fingerprints with plain water. For the tougher jobs, one 100 ml refill makes two litres of plant-based spray.'],
  [Leaf, 'Honest materials', 'We list exactly what each product is made from, and why we chose it: FSC beechwood, bamboo, plant fibre, cellulose and cotton, and microfibre where nothing else does the job as well.'],
  [HeartHandshake, 'Fair to the people who make it', 'We work with two family-run units and visit each of them every quarter. We know the people who make our products, and we pay for work done properly.'],
];

const ABOUT_PROCESS = [
  ['Start with one job', 'Every product begins with a single, specific task: streak-free glass, clean grout lines, limescale on a tap. If an existing product already does it well, we don’t make another one.'],
  ['Test it at home', 'New designs go into our own kitchens and bathrooms first. They have to earn their place over weeks of everyday use before we think about selling them.'],
  ['Wash it hundreds of times', 'Cloths go through hundreds of machine washes at 60°C. We check for shedding, thinning, and anything that stops them cleaning the way they did on day one.'],
  ['Make it with people we know', 'Production happens at two family-run units we visit every quarter. Small batches let us check quality ourselves and change things quickly when something isn’t right.'],
  ['Ship it without plastic', 'Orders leave in kraft boxes sealed with paper tape. No bubble wrap, no plastic sleeves, and nothing you need to separate before recycling.'],
];

const ABOUT_END_OF_LIFE = [
  ['Sponge cloths', 'Made from cellulose and cotton. When they’re worn out, cut them up and put them in your home compost.'],
  ['Microfibre cloths', 'When they’re past their best in the kitchen, move them to floors, the garage or the car. Long-lasting fibres deserve a long second life.'],
  ['Brushes', 'The beechwood dish brush takes a replaceable plant-fibre head, so you only replace the part that wears out. The wooden handle is made to last for years.'],
  ['Refills', 'Keep your spray bottle and refill it. Each 100 ml concentrate makes two litres of cleaner, so you aren’t buying a new bottle every time you run out.'],
];

export function AboutPage() {
  return (
    <PageShell
      eyebrow="Our story"
      title="Less throwing away, one cloth at a time"
      intro="We started with a simple question: why does cleaning a kitchen create so much rubbish? The answer became a cloth that lasts for years, and a small range of home-care products built the same way."
      wide
    >
      {/* Where it started */}
      <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="aspect-[4/3] overflow-hidden rounded-3xl"><ProductImage tone="sage" kind="lifestyle" label="Cloth and refill bottle on a kitchen counter" /></div>
        <div className="space-y-4 leading-relaxed text-ink-soft">
          <p className="eyebrow">Where it started</p>
          <h2 className="display text-2xl font-medium text-ink sm:text-3xl">It began in our own kitchen</h2>
          <p>Like most homes, ours went through a roll of paper towels every few days, a new sponge every couple of weeks, and a cupboard of half-used sprays. Every week the bin filled with things we had used for a few seconds.</p>
          <p>So we started trying alternatives. Many of them shed lint on glass, smelled after a few damp days, or wore thin in the wash. Dense, split microfibre held up. Giving each room its own colour meant nobody wiped the kitchen counter with the bathroom cloth.</p>
          <p>{config.storeName} is a small household-care brand from the coast of Tamil Nadu. That colour-coded microfibre bundle replaced paper towels in our own homes before it replaced them in anyone else’s, and it is still the first thing we recommend to anyone making the switch.</p>
        </div>
      </section>

      {/* What we believe */}
      <section className="mt-20">
        <p className="eyebrow">What we believe</p>
        <h2 className="display mt-3 max-w-2xl text-2xl font-medium sm:text-3xl">Four promises behind everything we make</h2>
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ABOUT_VALUES.map(([Icon, t, d]) => (
            <Card key={t} className="p-6">
              <Icon className="h-6 w-6 text-gold-500" aria-hidden />
              <h3 className="mt-4 font-medium">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{d}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* By the numbers */}
      <section className="mt-20 grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line lg:grid-cols-4" aria-label="By the numbers">
        {[
          ['300+', 'washes each cloth is rated for'],
          ['15×', 'its own weight: what a sponge cloth absorbs'],
          ['2 L', 'of surface spray from one 100 ml refill'],
          ['0', 'plastic in our packaging'],
        ].map(([n, l]) => (
          <div key={l} className="bg-canvas p-6 sm:p-8">
            <p className="display text-4xl font-medium text-gold-600 sm:text-5xl">{n}</p>
            <p className="mt-2 text-sm text-ink-soft">{l}</p>
          </div>
        ))}
      </section>

      {/* How we make things */}
      <section className="mt-20 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
        <div>
          <p className="eyebrow">How we make things</p>
          <h2 className="display mt-3 text-2xl font-medium sm:text-3xl">Slow to launch, built to last</h2>
          <p className="mt-4 leading-relaxed text-ink-soft">We keep the range small on purpose. Every product goes through the same five steps, and plenty of ideas never make it past the second one.</p>
        </div>
        <ol className="space-y-6">
          {ABOUT_PROCESS.map(([t, d], i) => (
            <li key={t} className="flex gap-5 border-b border-line pb-6 last:border-0 last:pb-0">
              <span className="display w-10 shrink-0 text-3xl italic text-gold-600">0{i + 1}</span>
              <div>
                <h3 className="font-medium">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* End of life */}
      <section className="mt-20">
        <p className="eyebrow">When something wears out</p>
        <h2 className="display mt-3 max-w-2xl text-2xl font-medium sm:text-3xl">Nothing lasts forever, so we plan for the end too</h2>
        <p className="mt-4 max-w-2xl leading-relaxed text-ink-soft">Every product comes with a plan for what happens after its working life. Here’s what to do with each one.</p>
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          {ABOUT_END_OF_LIFE.map(([t, d]) => (
            <div key={t} className="rounded-2xl border border-line p-6">
              <h3 className="font-medium">{t}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Closing */}
      <section className="mt-20 rounded-3xl bg-gold-50 px-6 py-12 text-center sm:px-12">
        <Compass className="mx-auto h-7 w-7 text-gold-600" aria-hidden />
        <h2 className="display mt-4 text-2xl font-medium sm:text-3xl">Where we’re going</h2>
        <p className="mx-auto mt-4 max-w-2xl leading-relaxed text-ink-soft">
          We’re still a small team, and we plan to stay careful. Every new product has to pass one test: will it still be in use a year after you buy it? If you have an idea, a question, or a cleaning problem we haven’t solved yet, we’d like to hear from you.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button to="/shop">Shop the range</Button>
          <Button to="/contact" variant="outline">Get in touch</Button>
        </div>
      </section>
    </PageShell>
  );
}

export function ContactPage() {
  const store = useStoreSettings();
  const biz = store.business || {};
  const [submit, { isLoading }] = useSubmitContactMutation();
  const [sent, setSent] = useState(null);
  const toast = useToast();
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(contactSchema) });
  const onSubmit = handleSubmit(async (v) => {
    try {
      const res = await submit(v).unwrap();
      setSent(res.number);
      reset();
    } catch (e) {
      toast.error('Message not sent', errorMessage(e));
    }
  });
  return (
    <PageShell eyebrow="Help" title="Contact us" intro="Questions about an order, a product or a bulk enquiry — we usually reply within one working day." wide>
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_320px]">
        <Card className="p-6 sm:p-8">
          {sent ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-success-fg" />
              <h2 className="mt-4 display text-2xl font-medium">Message received</h2>
              <p className="mt-1 text-sm text-ink-soft">Reference {sent}. We usually reply within one working day.</p>
              <Button variant="outline" className="mt-6" onClick={() => setSent(null)}>Send another message</Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Name" error={errors.name?.message} required><Input autoComplete="name" {...register('name')} /></Field>
              <Field label="Email" error={errors.email?.message} required><Input type="email" autoComplete="email" {...register('email')} /></Field>
              <Field label="Subject" error={errors.subject?.message} className="sm:col-span-2" required><Input {...register('subject')} placeholder="e.g. Order BN-10540" /></Field>
              <Field label="Message" error={errors.message?.message} className="sm:col-span-2" required><Textarea rows={6} {...register('message')} /></Field>
              <div className="sm:col-span-2"><Button type="submit" loading={isLoading}>Send message</Button></div>
            </form>
          )}
        </Card>
        <div className="space-y-5 text-sm">
          {[
            [Mail, 'Email', store.supportEmail || config.supportEmail],
            [Phone, 'Phone', `${store.supportPhone || config.supportPhone} · Mon–Sat, 10am–6pm`],
            ...(biz.address ? [[MapPin, 'Registered address', `${biz.legalName ? `${biz.legalName}, ` : ''}${biz.address}${biz.state ? `, ${biz.state}` : ''}`]] : []),
            ...(biz.grievanceName ? [[ShieldCheck, 'Grievance officer', `${biz.grievanceName}${biz.grievanceEmail ? ` · ${biz.grievanceEmail}` : ''} — we acknowledge complaints within 48 hours and resolve them within one month.`]] : []),
          ].map(([Icon, t, d]) => (
            <div key={t} className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-50 text-gold-600"><Icon className="h-4 w-4" /></span>
              <div><p className="font-medium">{t}</p><p className="text-ink-soft">{d}</p></div>
            </div>
          ))}
          <p className="text-ink-muted">Looking for a quick answer? Try the <Link to="/faq" className="text-gold-600 underline">FAQ</Link>.</p>
        </div>
      </div>
    </PageShell>
  );
}

const FAQS = [
  ['How many paper towels does one cloth replace?', 'Used daily and washed weekly, a single microfibre cloth typically replaces several hundred paper towels over its life. The 12-pack covers a household for years.'],
  ['How should I wash microfibre?', 'Machine wash up to 60°C with regular detergent. Skip fabric softener and bleach — they clog the fibres. Wash separately from cotton towels to avoid lint.'],
  ['Do I need a cleaning spray?', 'For most dust, grease and fingerprints, water is enough. For tougher jobs, our plant-based concentrate makes two litres of spray from one refill.'],
  ['Are the sponge cloths really compostable?', 'Yes. They are cellulose and cotton. Cut a worn cloth into strips and add it to a home compost.'],
  ['How long does delivery take?', (s) => `Orders ship within ${s.shipping.processingDays || 1}–${(s.shipping.processingDays || 1) + 1} working days.${s.shipping.zones?.length ? ` Delivery: ${s.shipping.zones.map((z) => `${z.name} ${z.etaDays} days`).join(', ')}.` : ''}`],
  ['Can I return an item?', (s) => (s.returns.windowDays ? `Unused items can be returned within ${s.returns.windowDays} days of delivery. Start a return from your account or contact us.` : 'We do not accept returns of opened items. Contact us if something arrives damaged.')],
  ['Do you offer bulk or office orders?', 'Yes — use the contact form with your quantities and we will send a quote.'],
];

const FALLBACK_SETTINGS = { shipping: { freeShippingThreshold: 999, flatRate: 79, expressRate: 149, processingDays: 2, zones: [] }, returns: { windowDays: 30 }, payment: { codEnabled: true } };
function useStoreSettings() {
  const { data } = useGetPublicSettingsQuery();
  return data || FALLBACK_SETTINGS;
}

export function FaqPage() {
  const s = useStoreSettings();
  const [open, setOpen] = useState(0);
  return (
    <PageShell eyebrow="Help" title="Frequently asked questions">
      <div className="divide-y divide-line border-y border-line">
        {FAQS.map(([q, a], i) => (
          <div key={q}>
            <h2>
              <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i} aria-controls={`faq-${i}`} className="flex w-full items-center justify-between gap-4 py-5 text-left font-medium">
                {q}
                <ChevronDown className={cn('h-5 w-5 shrink-0 text-ink-muted transition-transform', open === i && 'rotate-180')} />
              </button>
            </h2>
            <div id={`faq-${i}`} hidden={open !== i} className="pb-5 leading-relaxed text-ink-soft">{typeof a === 'function' ? a(s) : a}</div>
          </div>
        ))}
      </div>
      <p className="mt-8 text-ink-soft">Still stuck? <Link to="/contact" className="text-gold-600 underline">Contact us</Link>.</p>
    </PageShell>
  );
}

export function ShippingPage() {
  const s = useStoreSettings();
  const sh = s.shipping;
  return (
    <PageShell eyebrow="Help" title="Shipping">
      <LegalNote />
      <div className="prose-page">
        <h2>Processing time</h2>
        <p>Orders are packed within {sh.processingDays} working day{sh.processingDays === 1 ? '' : 's'}. Orders placed on Sundays or public holidays are processed the next working day.</p>
        <h2>Delivery times and rates</h2>
        <ul>
          <li>Standard delivery: {sh.flatRate ? `₹${sh.flatRate}` : 'free'}{sh.flatRate && sh.freeShippingThreshold ? `, free on orders over ₹${sh.freeShippingThreshold}` : ''}.</li>
          <li>Express delivery: ₹{sh.expressRate}.</li>
          {sh.zones?.map((z) => <li key={z.name}>{z.name}: {z.etaDays} working days.</li>)}
          {s.payment?.codEnabled && <li>Cash on delivery is available{s.payment.codFee ? ` for a ₹${s.payment.codFee} handling fee` : ''}{s.payment.codMaxOrder ? ` on orders up to ₹${s.payment.codMaxOrder}` : ''}.</li>}
        </ul>
        <h2>Tracking</h2>
        <p>Once your order ships you'll receive a tracking number. You can also follow it from <Link to="/account/orders" className="text-gold-600 underline">your orders</Link>.</p>
        <h2>Packaging</h2>
        <p>We ship in recycled kraft boxes sealed with paper tape. No plastic fillers.</p>
      </div>
    </PageShell>
  );
}

export function ReturnsPolicyPage() {
  const days = useStoreSettings().returns.windowDays;
  return (
    <PageShell eyebrow="Help" title="Returns & refunds">
      <LegalNote />
      <div className="prose-page">
        <h2>{days ? `${days}-day returns` : 'Returns'}</h2>
        <p>{days ? `If something isn't right, you can return unused items in their original packaging within ${days} days of delivery.` : 'We do not accept returns of opened items. Damaged or incorrect items are always replaced (see below).'}</p>
        <h2>Cancellations</h2>
        <p>You can cancel an order from your account until it is packed. Paid online orders are refunded automatically to the original payment method.</p>
        <h2>How to start a return</h2>
        <ul>
          <li>Go to <Link to="/account/returns" className="text-gold-600 underline">Account → Returns</Link> and choose the order and item.</li>
          <li>Tell us the reason and whether you'd like a refund or a replacement.</li>
          <li>We'll confirm within one working day and arrange a pickup where available.</li>
        </ul>
        <h2>Refunds</h2>
        <p>Refunds are issued to the original payment method within 5–7 working days of the return reaching us. Cash-on-delivery orders are refunded by bank transfer.</p>
        <h2>Damaged items</h2>
        <p>If an item arrives damaged, contact us within 48 hours with a photo and we'll send a replacement.</p>
      </div>
    </PageShell>
  );
}

export function PrivacyPage() {
  return (
    <PageShell eyebrow="Legal" title="Privacy policy">
      <LegalNote />
      <div className="prose-page">
        <p>This policy explains what personal information we collect when you use this website and how we use it.</p>
        <h2>What we collect</h2>
        <ul>
          <li>Account details: name, email, phone number and saved addresses.</li>
          <li>Order details: items purchased, delivery address and payment status. Card details are handled by our payment provider and never stored by us.</li>
          <li>Basic usage data needed to keep the site working, such as your cart.</li>
        </ul>
        <h2>How we use it</h2>
        <p>To process and deliver orders, provide customer support, and — only if you opt in — send occasional emails.</p>
        <h2>Your choices</h2>
        <p>You can update your details in your account, unsubscribe at any time, or ask us to delete your account by contacting {config.supportEmail}.</p>
        <h2>Cookies and storage</h2>
        <p>We use one essential, secure cookie to keep you signed in. If you shop without an account, your cart and wishlist are kept in your browser's local storage until you sign in.</p>
        <h2 id="analytics">Analytics</h2>
        {analyticsConfigured ? (
          <>
            <p>
              Only if you choose “Allow analytics”, we measure which pages and products are viewed, items added to carts, and completed purchases (order number, items and value). We never send your name, email, phone number or address to analytics, and we do not use it for advertising. If your browser sends a “Do Not Track” or Global Privacy Control signal, analytics stays off.
            </p>
            <p><button type="button" className="text-gold-600 underline" onClick={openConsent}>Change your analytics choice</button></p>
          </>
        ) : (
          <p>We do not use analytics or advertising trackers on this site.</p>
        )}
        <h2>Payments</h2>
        <p>Online payments are processed by Razorpay, which receives your payment details directly. We receive only the payment status and reference.</p>
        <h2>Retention</h2>
        <p>We keep order and invoice records for as long as Indian tax and company law require (generally six to eight years). Account details are deleted on request unless they are needed for an open order, a legal obligation or a dispute.</p>
      </div>
    </PageShell>
  );
}

export function TermsPage() {
  const tax = useTaxInfo();
  const store = useStoreSettings();
  return (
    <PageShell eyebrow="Legal" title="Terms of service">
      <LegalNote />
      <div className="prose-page">
        <h2>Using this site</h2>
        <p>By placing an order you confirm that the information you provide is accurate and that you are authorised to use the payment method.</p>
        <h2>Prices and availability</h2>
        <p>Prices are in Indian rupees{tax.enabled ? ` and ${tax.inclusive ? 'include' : 'exclude'} ${tax.label}${tax.inclusive ? '' : ', which is added at checkout'}` : ''}. We may correct pricing errors and cancel affected orders with a full refund.</p>
        <h2>Orders</h2>
        <p>An order is accepted when we send a dispatch confirmation. We may decline orders that look fraudulent or exceed reasonable household quantities.</p>
        <h2>Liability</h2>
        <p>Use products as directed. Our liability is limited to the value of the order to the extent permitted by law.</p>
        <h2>Governing law</h2>
        <p>These terms are governed by the laws of India.</p>
        <h2>Complaints and grievances</h2>
        <p>
          Contact us first at {store.supportEmail || config.supportEmail}.{' '}
          {store.business?.grievanceName ? `If you're not satisfied, write to our grievance officer, ${store.business.grievanceName}${store.business.grievanceEmail ? ` (${store.business.grievanceEmail})` : ''}. We acknowledge complaints within 48 hours and resolve them within one month.` : ''}
        </p>
        {store.business?.legalName && <p>This store is operated by {store.business.legalName}{store.business.address ? `, ${store.business.address}` : ''}{store.business.gstin ? ` (GSTIN ${store.business.gstin})` : ''}.</p>}
      </div>
    </PageShell>
  );
}

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <div className="container-page py-20">
      <EmptyState
        icon={Compass}
        title="We couldn't find that page"
        description="The link may be old, or the page may have moved."
        action={<div className="flex flex-wrap justify-center gap-2"><Button to="/">Go home</Button><Button variant="outline" to="/shop">Browse products</Button></div>}
      />
    </div>
  );
}
