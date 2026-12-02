/**
 * Product imagery: uploaded photos when a product has them, otherwise an SVG illustration
 * in the product's colour so the catalogue never shows broken images.
 */
import { cn } from '@/utils/format';
import { assetUrl } from '@/utils/config';

/**
 * Web-only luxury rendering of the four catalogue tones (the keys are stored on products, so they
 * stay; the shared package keeps the original colours for the mobile app). Each tone is a metallic
 * or neutral cloth photographed on a dark charcoal set.
 */
export const TONES = {
  sage: { cloth: '#e6d8b5', shade: '#bfae84', bg: '#1d1b17', accent: '#d4af37' }, // champagne
  sand: { cloth: '#d4af37', shade: '#a8892a', bg: '#1a1813', accent: '#111111' }, // gold
  slate: { cloth: '#5c5c5c', shade: '#3f3f3f', bg: '#1f1f1f', accent: '#d4af37' }, // graphite
  clay: { cloth: '#f5f1e8', shade: '#d6cdb9', bg: '#1c1a17', accent: '#b8962e' }, // ivory
};

function Stack({ t }) {
  return (
    <g>
      <ellipse cx="200" cy="318" rx="128" ry="14" fill="#000" opacity="0.55" />
      {[0, 1, 2, 3].map((i) => {
        const y = 270 - i * 34;
        const colours = [t.cloth, '#f5f1e8', t.shade, t.cloth];
        return (
          <g key={i}>
            <rect x={86 + i * 3} y={y} width={228 - i * 6} height={40} rx={14} fill={colours[i]} />
            <rect x={86 + i * 3} y={y + 28} width={228 - i * 6} height={12} rx={6} fill="#000" opacity="0.18" />
            <path d={`M${104 + i * 3} ${y + 14} h${190 - i * 6}`} stroke="#fff" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="2 6" />
          </g>
        );
      })}
      <rect x="168" y="146" width="64" height="36" rx="6" fill="#f5f1e8" />
      <rect x="178" y="158" width="44" height="4" rx="2" fill={t.accent} />
      <rect x="178" y="167" width="28" height="4" rx="2" fill={t.accent} opacity="0.5" />
    </g>
  );
}

function Fold({ t }) {
  return (
    <g>
      <ellipse cx="200" cy="300" rx="120" ry="14" fill="#000" opacity="0.55" />
      <path d="M90 140 L300 120 L320 280 L110 296 Z" fill={t.cloth} />
      <path d="M90 140 L300 120 L250 200 L80 214 Z" fill={t.shade} opacity="0.55" />
      <path d="M110 296 L320 280 L310 262 L104 276 Z" fill="#000" opacity="0.55" />
      {Array.from({ length: 9 }).map((_, i) => (
        <path key={i} d={`M${110 + i * 22} ${160 - i * 2} L${124 + i * 22} ${282 - i * 2}`} stroke="#fff" strokeOpacity="0.18" strokeWidth="1.5" />
      ))}
      <path d="M98 142 L296 123" stroke="#fff" strokeOpacity="0.4" strokeWidth="2" strokeDasharray="3 7" />
    </g>
  );
}

function Texture({ t, id }) {
  return (
    <g>
      <defs>
        <pattern id={`weave-${id}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill={t.cloth} />
          <path d="M0 8 Q4 4 8 8 T16 8" fill="none" stroke={t.shade} strokeWidth="2" />
          <path d="M0 0 Q4 -4 8 0 T16 0 M0 16 Q4 12 8 16 T16 16" fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="1.5" />
        </pattern>
        <radialGradient id={`lens-${id}`}>
          <stop offset="0.7" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.4" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="400" height="400" fill={`url(#weave-${id})`} />
      <circle cx="200" cy="200" r="110" fill="none" stroke="#fffaf0" strokeWidth="6" />
      <circle cx="200" cy="200" r="107" fill={`url(#lens-${id})`} />
    </g>
  );
}

function Lifestyle({ t }) {
  return (
    <g>
      <rect x="0" y="250" width="400" height="150" fill="#1a1a1a" />
      <rect x="0" y="244" width="400" height="10" fill="#3a3a3a" />
      <rect x="40" y="60" width="140" height="150" rx="2" fill="none" stroke="#d4af37" strokeOpacity="0.7" strokeWidth="3" />
      <rect x="52" y="72" width="116" height="126" rx="1" fill="#262626" />
      {/* spray bottle */}
      <rect x="250" y="150" width="54" height="96" rx="12" fill="#f5f1e8" />
      <rect x="262" y="128" width="30" height="26" rx="4" fill={t.accent} />
      <path d="M292 132 h22 v8 h-22z" fill={t.accent} />
      <rect x="262" y="180" width="30" height="34" rx="4" fill={t.cloth} />
      {/* draped cloth */}
      <path d="M110 230 Q150 214 200 232 L220 252 Q170 272 96 258 Z" fill={t.cloth} />
      <path d="M110 230 Q150 214 200 232" stroke="#fff" strokeOpacity="0.4" strokeWidth="2" fill="none" />
    </g>
  );
}

/** Uploads are stored as /uploads/<id>-lg.webp (1600px) with a 600px sibling /uploads/<id>-sm.webp. */
const SIZED = /^(\/uploads\/[a-f0-9]{32})-lg\.webp$/;

/**
 * `sizes` tells the browser how wide the image will be shown so it can pick the 600px or 1600px file.
 * Cards and thumbnails can keep the default; the product page's main image passes a wider value.
 * Set `priority` for the first visible image on a page (loads eagerly instead of lazily).
 */
export function ProductImage({ image, src, tone = 'sage', kind = 'stack', className, label, sizes = '(min-width: 1024px) 25vw, 50vw', priority = false }) {
  const url = src || image?.url;
  if (url) {
    const m = SIZED.exec(url);
    return (
      <img
        src={assetUrl(url)}
        srcSet={m ? `${assetUrl(`${m[1]}-sm.webp`)} 600w, ${assetUrl(url)} 1600w` : undefined}
        sizes={m ? sizes : undefined}
        alt={label ?? image?.alt ?? ''}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className={cn('block h-full w-full object-cover', className)}
      />
    );
  }
  const k = image?.kind && image.kind !== 'photo' ? image.kind : kind;
  const t = TONES[image?.tone || tone] || TONES.sage;
  const id = `${image?.id || tone + k}`.replace(/[^a-z0-9-]/gi, '');
  return (
    <svg
      viewBox="0 0 400 400"
      className={cn('block h-full w-full', className)}
      role="img"
      aria-label={label || image?.alt || 'Product illustration'}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <radialGradient id={`spot-${id}`} cx="50%" cy="38%" r="70%">
          <stop offset="0" stopColor="#3a3426" />
          <stop offset="0.55" stopColor={t.bg} />
          <stop offset="1" stopColor="#0d0d0d" />
        </radialGradient>
      </defs>
      <rect width="400" height="400" fill={`url(#spot-${id})`} />
      {k === 'stack' && <Stack t={t} />}
      {k === 'fold' && <Fold t={t} />}
      {k === 'texture' && <Texture t={t} id={id} />}
      {k === 'lifestyle' && <Lifestyle t={t} />}
    </svg>
  );
}
