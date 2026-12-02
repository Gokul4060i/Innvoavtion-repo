/**
 * Selectable colours. A product lists its colours ({ name, hex }) and each variant may carry one of
 * them as the option "Colour" (alongside e.g. "Pack size"), so every colour has its own SKU, price and
 * stock and flows through cart, checkout and orders like any other variant option.
 */
export const COLOR_OPTION = 'Colour';

/** The colour name a variant carries, or ''. */
export const variantColor = (variant) => variant?.options?.[COLOR_OPTION] || '';

/** Hex for a colour name on a product (falls back to a neutral grey for unknown names). */
export function colorHex(product, name) {
  const c = (product?.colors || []).find((x) => x.name.toLowerCase() === String(name || '').toLowerCase());
  return c?.hex || '#9a9a9a';
}

/**
 * Photos to show for a colour: that colour's photos first, then untagged (all-colour) photos.
 * A colour with no photos of its own shows the untagged ones; with none of those either, everything.
 */
export function imagesForColor(images = [], color = '') {
  const key = String(color || '').toLowerCase();
  const tagged = key ? images.filter((i) => String(i.color || '').toLowerCase() === key) : [];
  const shared = images.filter((i) => !i.color);
  if (tagged.length) return [...tagged, ...shared];
  if (shared.length) return shared;
  return images;
}

/** Photo URL for a variant: its colour's first photo, else the product's first photo. */
export function imageForVariant(product, variant) {
  const photos = (product?.images || []).filter((i) => i.url);
  return imagesForColor(photos, variantColor(variant))[0]?.url || photos[0]?.url || null;
}

/** Variant options with Colour first, so labels read "Gold · Kit". */
export function withColorFirst(options = {}) {
  const { [COLOR_OPTION]: color, ...rest } = options;
  return color ? { [COLOR_OPTION]: color, ...rest } : rest;
}

/** Problems with how variants use a product's colours (empty array = fine). Shared by the admin form and the API. */
export function colorVariantIssues(colors = [], variants = []) {
  const names = new Set(colors.map((c) => c.name.toLowerCase()));
  const issues = [];
  const withColor = variants.filter((v) => variantColor(v));
  if (withColor.length && withColor.length !== variants.length) {
    issues.push({ index: variants.findIndex((v) => !variantColor(v)), message: 'Choose a colour for every variant (or for none).' });
  }
  variants.forEach((v, index) => {
    const c = variantColor(v);
    if (c && !names.has(c.toLowerCase())) issues.push({ index, message: `“${c}” isn't in this product's colours.` });
  });
  const seen = new Map();
  variants.forEach((v, index) => {
    const key = JSON.stringify(Object.entries(v.options || {}).map(([k, x]) => [k, String(x).toLowerCase()]).sort());
    if (seen.has(key)) issues.push({ index, message: 'Another variant already has this colour and name.' });
    else seen.set(key, index);
  });
  return issues;
}
