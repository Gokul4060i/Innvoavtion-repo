/**
 * Customer-facing form schemas. `createSchemas(z)` takes the app's own zod, so this package has no
 * dependencies. The API re-validates everything; these only give instant feedback.
 *
 * Pass only the builders used here, not the whole `z` namespace: handing over the namespace as a value
 * stops the bundler from tree-shaking zod (about +300 KB in the website's main bundle).
 *   createSchemas({ string: z.string, object: z.object, literal: z.literal, boolean: z.boolean, number: z.number })
 */
export function createSchemas(z) {
  const email = z.string().trim().min(1, 'Email is required').email('Enter a valid email address');
  const phone = z
    .string()
    .trim()
    .regex(/^(\+?\d[\d\s-]{8,14}\d)?$/, 'Enter a valid phone number');
  const requiredText = (label, max = 120) => z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
  const newPassword = z
    .string()
    .min(8, 'Use at least 8 characters')
    .regex(/[A-Za-z]/, 'Include at least one letter')
    .regex(/\d/, 'Include at least one number');

  const loginSchema = z.object({
    email,
    password: z.string().min(1, 'Password is required'),
    remember: z.boolean().optional(),
  });

  const registerSchema = z
    .object({
      name: requiredText('Name', 80),
      email,
      phone: phone.optional().or(z.literal('')),
      password: newPassword,
      confirmPassword: z.string(),
      marketingOptIn: z.boolean().optional(),
      terms: z.literal(true, { error: 'Please accept the terms to continue' }),
    })
    .refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

  const forgotPasswordSchema = z.object({ email });

  const addressSchema = z.object({
    id: z.string().optional(),
    label: z.string().trim().max(30).optional(),
    name: requiredText('Full name', 80),
    phone: phone.refine((v) => v.length > 0, 'Phone is required for delivery updates'),
    line1: requiredText('Address line 1', 120),
    line2: z.string().trim().max(120).optional(),
    city: requiredText('City', 60),
    state: requiredText('State', 60),
    postalCode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit PIN code'),
    isDefault: z.boolean().optional(),
  });

  const profileSchema = z.object({
    name: requiredText('Name', 80),
    phone: phone.optional().or(z.literal('')),
    marketingOptIn: z.boolean().optional(),
  });

  const changePasswordSchema = z
    .object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword, confirmPassword: z.string() })
    .refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

  const contactSchema = z.object({
    name: requiredText('Name', 80),
    email,
    subject: requiredText('Subject', 120),
    message: z.string().trim().min(20, 'Please add a little more detail (20+ characters)').max(2000),
  });

  const reviewSchema = z.object({
    rating: z.number({ error: 'Choose a rating' }).int().min(1, 'Choose a rating').max(5),
    title: requiredText('Title', 80),
    body: z.string().trim().min(10, 'Tell others a little more (10+ characters)').max(1000),
  });

  return { email, phone, requiredText, newPassword, loginSchema, registerSchema, forgotPasswordSchema, addressSchema, profileSchema, changePasswordSchema, contactSchema, reviewSchema };
}

/** Flatten a zod error into { field: message } for simple forms. */
export function zodFieldErrors(result) {
  if (result.success) return {};
  const out = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.');
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
