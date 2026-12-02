/**
 * OWNORA brand mark, as vector geometry, so every logo on the website, the mobile app and the
 * generated icons comes from one source. Pure strings (no DOM / React), usable from Node scripts.
 *
 * Emblem: a rounded-square ring split on its diagonal, with gold top-right and bottom-left corners.
 * Wordmark: geometric capitals "OWNORA"; the final A has no crossbar and a gold triangle at its foot.
 */

export const BRAND = {
  name: 'OWNORA',
  tagline: 'Wear your identity.',
  gold: '#d4af37',
  white: '#ffffff',
  onyx: '#111111',
};

/* ---------- Emblem (viewBox 0 0 100 100) ---------- */
const RING = 'M28 6H72A22 22 0 0 1 94 28V72A22 22 0 0 1 72 94H28A22 22 0 0 1 6 72V28A22 22 0 0 1 28 6Z M32 22A10 10 0 0 0 22 32V68A10 10 0 0 0 32 78H68A10 10 0 0 0 78 68V32A10 10 0 0 0 68 22Z';
// Gold corners use a squarer radius and sit a hair outside the ring, like the original artwork.
const GOLD_RING = 'M24 4H80A16 16 0 0 1 96 20V76A16 16 0 0 1 80 92H24A16 16 0 0 1 8 76V20A16 16 0 0 1 24 4Z M32 22A10 10 0 0 0 22 32V68A10 10 0 0 0 32 78H68A10 10 0 0 0 78 68V32A10 10 0 0 0 68 22Z';
const CLIP_MIDDLE = '0,0 50,0 100,50 100,100 50,100 0,50';
const CLIP_TOP_RIGHT = '55,0 100,0 100,45';
const CLIP_BOTTOM_LEFT = '0,55 0,100 45,100';

/** Emblem drawing (no <svg> wrapper) in a 100×100 box. `uid` keeps clipPath ids unique per page. */
export function emblemBody({ ink = BRAND.white, gold = BRAND.gold, uid = 'ow' } = {}) {
  return `<defs>
    <clipPath id="${uid}-m"><polygon points="${CLIP_MIDDLE}"/></clipPath>
    <clipPath id="${uid}-tr"><polygon points="${CLIP_TOP_RIGHT}"/></clipPath>
    <clipPath id="${uid}-bl"><polygon points="${CLIP_BOTTOM_LEFT}"/></clipPath>
  </defs>
  <path d="${RING}" fill="${ink}" fill-rule="evenodd" clip-path="url(#${uid}-m)"/>
  <path d="${GOLD_RING}" fill="${gold}" fill-rule="evenodd" clip-path="url(#${uid}-tr)" transform="translate(2 -2)"/>
  <path d="${GOLD_RING}" fill="${gold}" fill-rule="evenodd" clip-path="url(#${uid}-bl)" transform="translate(-2 2)"/>`;
}

/* ---------- Wordmark (viewBox 0 0 W 72; caps 60 high, stroke 11) ---------- */
const S = 11; // stroke weight
const H = 6; // centre line at cap height (outer edge at 0.5)
const B = 66; // centre line at baseline (outer edge at 71.5)
// Strokes run past cap height and baseline and are clipped flat there, like a geometric typeface.
const glyphs = [
  // [width, svg using x offset]
  [74, (x) => `<ellipse cx="${x + 37}" cy="36" rx="31.5" ry="30" fill="none" stroke="INK" stroke-width="${S}"/>`],
  [84, (x) => `<polyline points="${x + 0.5},-6 ${x + 22},${B + 6} ${x + 42},${H + 8} ${x + 62},${B + 6} ${x + 83.5},-6" fill="none" stroke="INK" stroke-width="${S}" stroke-linejoin="miter" stroke-miterlimit="10"/>`],
  [58, (x) => `<polyline points="${x + 5.5},${B + 10} ${x + 5.5},${H} ${x + 52.5},${B} ${x + 52.5},-10" fill="none" stroke="INK" stroke-width="${S}" stroke-linejoin="miter" stroke-miterlimit="10"/>`],
  [74, (x) => `<ellipse cx="${x + 37}" cy="36" rx="31.5" ry="30" fill="none" stroke="INK" stroke-width="${S}"/>`],
  [56, (x) => `<path d="M${x + 5.5} ${B + 0.5}V${H + 0.5}H${x + 30}A15.5 15.5 0 0 1 ${x + 30} ${H + 31.5}H${x + 5.5}M${x + 28} ${H + 31}L${x + 55.5} ${B + 6}" fill="none" stroke="INK" stroke-width="${S}" stroke-linejoin="miter" stroke-miterlimit="10"/>`],
  [72, (x) => `<polyline points="${x - 1.3},${B + 6} ${x + 36},${H - 2} ${x + 55},${H + 33}" fill="none" stroke="INK" stroke-width="${S}" stroke-linejoin="miter" stroke-miterlimit="10"/>
  <polygon points="${x + 41},${B} ${x + 56},${H + 36} ${x + 71},${B}" fill="GOLD"/>`],
];
const GAP = 13;
export const WORDMARK_WIDTH = glyphs.reduce((w, [gw]) => w + gw, 0) + GAP * (glyphs.length - 1);
export const WORDMARK_HEIGHT = 72;

/** Wordmark drawing (no <svg> wrapper) in a WORDMARK_WIDTH × 72 box. */
export function wordmarkBody({ ink = BRAND.white, gold = BRAND.gold, uid = 'ow' } = {}) {
  let x = 0;
  const letters = glyphs
    .map(([w, draw]) => {
      const out = draw(x).replaceAll('INK', ink).replaceAll('GOLD', gold);
      x += w + GAP;
      return out;
    })
    .join('');
  return `<defs><clipPath id="${uid}-caps"><rect x="-4" y="0.5" width="${WORDMARK_WIDTH + 8}" height="71"/></clipPath></defs><g clip-path="url(#${uid}-caps)">${letters}</g>`;
}

/**
 * Full lockup as a standalone SVG string: emblem │ wordmark, optional tagline between gold rules.
 * Used for generated images; the website renders the same pieces inline.
 */
export function logoSvg({ ink = BRAND.white, gold = BRAND.gold, background = null, tagline = true, uid = 'ow' } = {}) {
  const emblemSize = 150;
  const divX = emblemSize + 34;
  const wx = divX + 36;
  const scale = 1.25; // wordmark height 90
  const ww = WORDMARK_WIDTH * scale;
  const width = Math.ceil(wx + ww + 10);
  const height = 170;
  const tag = tagline
    ? `<g font-family="Inter, 'Helvetica Neue', Arial, sans-serif" font-weight="600" font-size="19" letter-spacing="5.5" fill="${ink}">
        <line x1="${wx + 40}" x2="${wx + 112}" y1="142" y2="142" stroke="${gold}" stroke-width="3"/>
        <text x="${wx + ww / 2}" y="149" text-anchor="middle">${BRAND.tagline.toUpperCase()}</text>
        <line x1="${wx + ww - 112}" x2="${wx + ww - 40}" y1="142" y2="142" stroke="${gold}" stroke-width="3"/>
      </g>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  ${background ? `<rect width="100%" height="100%" fill="${background}"/>` : ''}
  <g transform="translate(0 ${tagline ? 6 : 10})"><svg width="${emblemSize}" height="${emblemSize}" viewBox="0 0 100 100">${emblemBody({ ink, gold, uid })}</svg></g>
  <rect x="${divX}" y="${tagline ? 12 : 16}" width="3" height="${tagline ? 146 : 138}" fill="${ink}"/>
  <g transform="translate(${wx} ${tagline ? 18 : 40}) scale(${scale})">${wordmarkBody({ ink, gold, uid })}</g>
  ${tag}
</svg>`;
}

/** Square emblem as a standalone SVG string, with optional background and padding (0–0.4 of size). */
export function emblemSvg({ ink = BRAND.white, gold = BRAND.gold, background = null, padding = 0, size = 1024, radius = 0, uid = 'ow' } = {}) {
  const inset = size * padding;
  const inner = size - inset * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  ${background ? `<rect width="${size}" height="${size}" rx="${radius}" fill="${background}"/>` : ''}
  <svg x="${inset}" y="${inset}" width="${inner}" height="${inner}" viewBox="0 0 100 100">${emblemBody({ ink, gold, uid })}</svg>
</svg>`;
}
