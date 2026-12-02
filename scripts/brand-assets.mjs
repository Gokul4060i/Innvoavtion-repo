#!/usr/bin/env node
/**
 * Regenerates every logo, icon and splash image (website + mobile app) from the vector artwork in
 * packages/shared/src/brand.js. Run after changing the logo:
 *
 *   node scripts/brand-assets.mjs
 *
 * Uses `sharp` from the server's dependencies (no extra install).
 */
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND, logoSvg, emblemSvg } from '../packages/shared/src/brand.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(path.join(root, 'server/package.json'))('sharp');
const { onyx, white, gold } = BRAND;
const out = (...p) => path.join(root, ...p);
const written = [];

async function save(file, svg, { width, height, format = 'png' } = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  let img = sharp(Buffer.from(svg), { density: 300 });
  if (width || height) img = img.resize({ width, height, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  await (format === 'webp' ? img.webp({ quality: 95 }) : img.png({ compressionLevel: 9 })).toFile(file);
  written.push(path.relative(root, file));
}
async function saveSvg(file, svg) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${svg.trim()}\n`);
  written.push(path.relative(root, file));
}

/* ---------------- Source SVGs (for print, social, partners) ---------------- */
await saveSvg(out('client/public/brand/ownora-logo.svg'), logoSvg({ ink: white }));
await saveSvg(out('client/public/brand/ownora-logo-dark.svg'), logoSvg({ ink: onyx }));
await saveSvg(out('client/public/brand/ownora-mark.svg'), emblemSvg({ ink: white, size: 512 }));

/* ---------------- Website ---------------- */
await saveSvg(out('client/public/favicon.svg'), emblemSvg({ background: onyx, padding: 0.14, size: 64, radius: 14 }));
await save(out('client/public/apple-touch-icon.png'), emblemSvg({ background: onyx, padding: 0.2, size: 1024 }), { width: 180 });
{
  // Link-preview card: lockup centred on onyx with a thin gold frame.
  const lockup = logoSvg({ ink: white }).replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const w = 1200;
  const h = 630;
  const lw = Number(/viewBox="0 0 (\d+)/.exec(logoSvg())[1]);
  const scale = 900 / lw;
  const og = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><radialGradient id="g" cx="72%" cy="20%" r="80%"><stop offset="0" stop-color="#2a2414"/><stop offset="0.6" stop-color="${onyx}"/></radialGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/>
    <rect x="28" y="28" width="${w - 56}" height="${h - 56}" fill="none" stroke="${gold}" stroke-opacity="0.45" stroke-width="2"/>
    <g transform="translate(${(w - 900) / 2} ${(h - 170 * scale) / 2}) scale(${scale})">${lockup}</g>
  </svg>`;
  await save(out('client/public/og-default.png'), og);
}

/* ---------------- Mobile app (Expo assets) ---------------- */
const icon = emblemSvg({ background: onyx, padding: 0.2, size: 1024 });
await save(out('mobile/assets/icon.png'), icon);
await save(out('mobile/assets/favicon.png'), emblemSvg({ background: onyx, padding: 0.12, size: 1024, radius: 180 }), { width: 48 });
// Android adaptive icon: the emblem must sit inside the 66dp safe circle of the 108dp canvas.
const foreground = emblemSvg({ padding: 0.29, size: 1024 });
const background = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${onyx}"/></svg>`;
const monochrome = emblemSvg({ ink: white, gold: white, padding: 0.29, size: 1024 });
await save(out('mobile/assets/android-icon-foreground.png'), foreground, { width: 512 });
await save(out('mobile/assets/android-icon-background.png'), background, { width: 512 });
await save(out('mobile/assets/android-icon-monochrome.png'), monochrome, { width: 432 });
// Splash: emblem on onyx (the background colour is set in app.json / native config).
const splash = emblemSvg({ padding: 0.3, size: 1024 });
await save(out('mobile/assets/splash-icon.png'), splash);
// In-app header lockup for the app's light screens (onyx ink, gold accents), @3x for a 28pt-tall header.
await save(out('mobile/assets/logo-header.png'), logoSvg({ ink: onyx, tagline: false }), { height: 84 });

/* ---------------- Mobile app (native projects, already prebuilt) ---------------- */
await save(out('mobile/ios/Brightnest/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png'), icon);
for (const [scale, size] of [['', 200], ['@2x', 400], ['@3x', 600]]) {
  await save(out(`mobile/ios/Brightnest/Images.xcassets/SplashScreen.imageset/splash${scale}.png`), emblemSvg({ size: 1024 }), { width: size });
}
await writeFile(
  out('mobile/ios/Brightnest/Images.xcassets/SplashScreen.imageset/Contents.json'),
  `${JSON.stringify({ images: [1, 2, 3].map((s) => ({ idiom: 'universal', filename: `splash${s === 1 ? '' : `@${s}x`}.png`, scale: `${s}x` })), info: { version: 1, author: 'expo' } }, null, 2)}\n`,
);
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const res = (d, f) => out(`mobile/android/app/src/main/res/${d}/${f}`);
const roundIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><circle cx="512" cy="512" r="512" fill="${onyx}"/>${emblemSvg({ padding: 0.26, size: 1024 }).replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')}</svg>`;
for (const [d, k] of Object.entries(densities)) {
  await save(res(`mipmap-${d}`, 'ic_launcher.webp'), icon, { width: 48 * k, format: 'webp' });
  await save(res(`mipmap-${d}`, 'ic_launcher_round.webp'), roundIcon, { width: 48 * k, format: 'webp' });
  await save(res(`mipmap-${d}`, 'ic_launcher_foreground.webp'), foreground, { width: 108 * k, format: 'webp' });
  await save(res(`mipmap-${d}`, 'ic_launcher_background.webp'), background, { width: 108 * k, format: 'webp' });
  await save(res(`mipmap-${d}`, 'ic_launcher_monochrome.webp'), monochrome, { width: 108 * k, format: 'webp' });
  await save(res(`drawable-${d}`, 'splashscreen_logo.png'), splash, { width: 288 * k });
}

console.log(`Wrote ${written.length} files:\n  ${written.join('\n  ')}`);
