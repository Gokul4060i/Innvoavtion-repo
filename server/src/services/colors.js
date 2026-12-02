/**
 * Selectable colours (mirrors packages/shared/src/colors.js; the server is deployed on its own, so it
 * keeps a copy). Variants may carry a "Colour" option that must match one of the product's colours.
 */
export const COLOR_OPTION = 'Colour';
const variantColor = (v) => v?.options?.[COLOR_OPTION] || '';

/** Photo for a variant: the first photo tagged with its colour, else the product's first photo. */
export function imageForVariant(product, variant) {
  const photos = (product?.images || []).filter((i) => i.url);
  const color = String(variantColor(variant)).toLowerCase();
  return (color && photos.find((i) => String(i.color || '').toLowerCase() === color)?.url) || photos[0]?.url || null;
}

/** Variant options with Colour first, so labels read "Gold · Kit". */
export function withColorFirst(options = {}) {
  const { [COLOR_OPTION]: color, ...rest } = options;
  return color ? { [COLOR_OPTION]: color, ...rest } : rest;
}

/** Problems with how variants use a product's colours (empty array = fine). */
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
  const seen = new Set();
  variants.forEach((v, index) => {
    const key = JSON.stringify(Object.entries(v.options || {}).map(([k, x]) => [k, String(x).toLowerCase()]).sort());
    if (seen.has(key)) issues.push({ index, message: 'Another variant already has this colour and name.' });
    else seen.add(key);
  });
  return issues;
}
