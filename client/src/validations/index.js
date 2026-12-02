import { COLOR_OPTION, colorVariantIssues } from '@brightnest/shared';
/**
 * Zod schemas for forms. The API re-validates everything with its own schemas — these exist
 * only to give instant feedback in the browser.
 */
import { z } from 'zod';
import { createSchemas } from '@brightnest/shared';

// Customer-facing schemas are shared with the mobile app (packages/shared/src/validation.js).
const shared = createSchemas({ string: z.string, object: z.object, literal: z.literal, boolean: z.boolean, number: z.number });
const { email, phone, requiredText } = shared;
export const { loginSchema, registerSchema, forgotPasswordSchema, addressSchema, profileSchema, contactSchema, reviewSchema } = shared;
const money = (label) => z.coerce.number({ error: `${label} must be a number` }).min(0, `${label} can't be negative`);

/* ---------- auth ---------- */
export const staffLoginSchema = z.object({ email, password: z.string().min(1, 'Password is required') });

/* ---------- addresses & checkout ---------- */
export const checkoutSchema = z.object({
  email,
  address: addressSchema.omit({ id: true, label: true, isDefault: true }),
  shippingMethod: z.enum(['standard', 'express']),
  paymentMethod: z.enum(['UPI', 'Card', 'COD'], { error: 'Choose a payment method' }),
  notes: z.string().max(300).optional(),
  saveAddress: z.boolean().optional(),
});

/* ---------- customer ---------- */
export const returnSchema = z.object({
  variantId: z.string().min(1, 'Choose an item'),
  reason: z.string().min(1, 'Choose a reason'),
  resolution: z.enum(['refund', 'replacement']),
  details: z.string().max(500).optional(),
});

/* ---------- admin ---------- */
export const variantSchema = z.object({
  id: z.string().optional(),
  label: requiredText('Variant name', 60),
  sku: requiredText('SKU', 40),
  price: money('Price').min(1, 'Price must be at least ₹1'),
  // '' must be matched first: z.coerce.number() would turn an empty field into 0.
  compareAtPrice: z.union([z.literal(''), money('Compare-at price')]).optional(),
  stock: z.coerce.number().int('Whole numbers only').min(0, "Stock can't be negative"),
  color: z.string().optional(),
});

export const productSchema = z
  .object({
  id: z.string().optional(),
  name: requiredText('Product name', 100),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$|^$/, 'Lowercase letters, numbers and hyphens only'),
  sku: requiredText('Base SKU', 30),
  categoryId: z.string().min(1, 'Choose a category'),
  shortDescription: requiredText('Short description', 200),
  description: z.string().trim().max(3000).optional(),
  status: z.enum(['active', 'draft', 'archived']),
  tone: z.enum(['sage', 'sand', 'slate', 'clay']),
  featured: z.boolean().optional(),
  isNew: z.boolean().optional(),
  highlightsText: z.string().optional(),
  tagsText: z.string().optional(),
  specifications: z.array(z.object({ label: requiredText('Label', 40), value: requiredText('Value', 120) })),
  colors: z
    .array(z.object({ name: requiredText('Colour name', 30), hex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #D4AF37') }))
    .max(12, 'Up to 12 colours')
    .superRefine((list, ctx) => {
      const seen = new Set();
      list.forEach((c, i) => {
        const key = c.name.trim().toLowerCase();
        if (key && seen.has(key)) ctx.addIssue({ code: 'custom', path: [i, 'name'], message: 'This colour name is already used' });
        seen.add(key);
      });
    })
    .optional(),
  variants: z.array(variantSchema).min(1, 'Add at least one variant'),
  taxRate: z.union([z.literal(''), z.coerce.number().min(0, 'Use 0–40%').max(40, 'Use 0–40%')]).optional(),
  hsn: z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})?$/, 'HSN codes are 4, 6 or 8 digits').optional(),
  seoTitle: z.string().trim().max(70, 'Keep it under 70 characters').optional(),
  seoDescription: z.string().trim().max(160, 'Keep it under 160 characters').optional(),
  })
  // Colour on variants: from this product's colours, on every variant or none, and no duplicate colour + name.
  .superRefine((v, ctx) => {
    const variants = (v.variants || []).map((x) => ({ options: { ...(x.color ? { [COLOR_OPTION]: x.color } : {}), 'Pack size': (x.label || '').trim().toLowerCase() } }));
    for (const { index, message } of colorVariantIssues(v.colors || [], variants)) ctx.addIssue({ code: 'custom', path: ['variants', Math.max(0, index), 'color'], message });
  });


export const categorySchema = z.object({
  id: z.string().optional(),
  name: requiredText('Name', 60),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$|^$/, 'Lowercase letters, numbers and hyphens only'),
  description: z.string().trim().max(200).optional(),
  tone: z.enum(['sage', 'sand', 'slate', 'clay']),
  active: z.boolean(),
});

export const couponSchema = z
  .object({
    id: z.string().optional(),
    code: z.string().trim().min(3, 'At least 3 characters').max(20).regex(/^[A-Za-z0-9_-]+$/, 'Letters, numbers, - and _ only'),
    description: requiredText('Description', 120),
    type: z.enum(['percent', 'fixed', 'free_shipping']),
    value: money('Value'),
    minOrder: money('Minimum order'),
    usageLimit: z.union([z.coerce.number().int().min(1), z.literal('')]).optional(),
    perCustomerLimit: z.union([z.coerce.number().int().min(1), z.literal('')]).optional(),
    startsAt: z.string().min(1, 'Start date is required'),
    endsAt: z.string().optional(),
    active: z.boolean(),
  })
  .refine((d) => d.type !== 'percent' || (d.value > 0 && d.value <= 90), { path: ['value'], message: 'Percent must be between 1 and 90' })
  .refine((d) => d.type !== 'fixed' || d.value > 0, { path: ['value'], message: 'Enter an amount' })
  .refine((d) => !d.endsAt || d.endsAt >= d.startsAt, { path: ['endsAt'], message: 'End date must be after the start date' });

export const employeeSchema = z.object({
  id: z.string().optional(),
  name: requiredText('Name', 80),
  email,
  phone: phone.optional().or(z.literal('')),
  title: requiredText('Job title', 60),
  roleId: z.string().min(1, 'Choose a role'),
  status: z.enum(['active', 'inactive']),
});

export const roleSchema = z.object({
  id: z.string().optional(),
  name: requiredText('Role name', 40),
  description: z.string().trim().max(160).optional(),
  area: z.enum(['admin', 'staff']),
});

export const taskSchema = z.object({
  title: requiredText('Title', 120),
  description: z.string().trim().max(500).optional(),
  type: z.string().min(1),
  assigneeId: z.string().min(1, 'Choose who this is for'),
  priority: z.enum(['low', 'normal', 'high']),
  dueAt: z.string().min(1, 'Due date is required'),
});

export const stockAdjustSchema = z.object({
  type: z.enum(['restock', 'adjustment', 'damage', 'return']),
  quantity: z.coerce.number().int('Whole numbers only').refine((n) => n !== 0, 'Quantity cannot be zero'),
  note: z.string().trim().min(3, 'Add a short reason for the audit trail').max(200),
});

export const businessSettingsSchema = z.object({
  storeName: requiredText('Store name', 60),
  legalName: requiredText('Legal name', 120),
  gstin: z.string().trim().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d])?$/, 'Enter a valid 15-character GSTIN'),
  email,
  phone,
  address: requiredText('Address', 200),
  state: z.string().trim().max(60).optional(),
  grievanceName: z.string().trim().max(80).optional(),
  grievanceEmail: z.union([z.literal(''), email]).optional(),
  lowStockThreshold: z.coerce.number().int().min(0),
});

export const taxSettingsSchema = z.object({
  enabled: z.boolean(),
  label: requiredText('Tax label', 20),
  pricesIncludeTax: z.boolean(),
  defaultRate: z.coerce.number().min(0, 'Use 0–40%').max(40, 'Use 0–40%'),
  shippingRate: z.coerce.number().min(0, 'Use 0–40%').max(40, 'Use 0–40%'),
});

export const courierSchema = z.object({
  name: requiredText('Courier name', 40),
  trackingUrl: z.string().trim().max(300).regex(/^(https:\/\/\S+)?$/, 'Use a full https:// link'),
});

export const shippingSettingsSchema = z.object({
  freeShippingThreshold: money('Threshold'),
  flatRate: money('Flat rate'),
  expressRate: money('Express rate'),
  processingDays: z.coerce.number().int().min(0).max(14),
});

export const authSettingsSchema = z.object({
  googleClientId: z.union([z.literal(''), z.string().trim().regex(/^[\w-]+\.apps\.googleusercontent\.com$/, 'Paste the Web client ID, e.g. 1234-abc.apps.googleusercontent.com')]),
});

export const paymentSettingsSchema = z.object({
  onlineEnabled: z.boolean(),
  onlineMethods: z.array(z.enum(['upi', 'card', 'netbanking', 'wallet'])).min(1, 'Keep at least one online method').optional(),
  codEnabled: z.boolean(),
  codFee: money('COD fee'),
  codMaxOrder: money('COD limit'),
});

export const returnsSettingsSchema = z.object({
  windowDays: z.coerce.number().int().min(0, 'Use 0–90 days').max(90, 'Use 0–90 days'),
});

export const heroSchema = z.object({
  eyebrow: z.string().trim().max(40),
  title: requiredText('Headline', 90),
  subtitle: z.string().trim().max(200),
  ctaLabel: requiredText('Button label', 30),
  ctaHref: z.string().trim().regex(/^\//, 'Use an internal link starting with /'),
  secondaryLabel: z.string().trim().max(30),
  secondaryHref: z.string().trim().regex(/^(\/.*)?$/, 'Use an internal link starting with /'),
  imageUrl: z.string().default(''),
  imageAlt: z.string().trim().max(140).default(''),
  imageLeftUrl: z.string().default(''),
  imageLeftAlt: z.string().trim().max(140).default(''),
  imageRightUrl: z.string().default(''),
  imageRightAlt: z.string().trim().max(140).default(''),
});

export const roomSchema = z.object({
  id: z.string().optional(),
  title: requiredText('Title', 40),
  description: z.string().trim().max(120),
  imageUrl: z.string().default(''),
  imageAlt: z.string().trim().max(140).default(''),
  href: z.string().trim().regex(/^\/(?!\/)/, 'Use an internal link starting with /'),
  active: z.boolean(),
});

export const bannerSchema = z.object({
  id: z.string().optional(),
  title: requiredText('Title', 60),
  text: z.string().trim().max(140),
  ctaLabel: requiredText('Button label', 30),
  href: z.string().trim().regex(/^\//, 'Use an internal link starting with /'),
  tone: z.enum(['sage', 'sand', 'slate', 'clay']),
  active: z.boolean(),
});
