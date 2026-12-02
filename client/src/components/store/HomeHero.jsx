/**
 * Storefront hero — full-screen background photo with copy over a left-side black fade. Copy and imagery come from Marketing → Homepage
 * content, so the layout has to hold up for any headline and for missing photos (the product
 * illustration fills in). Entrances and pointer parallax use framer-motion; ambient loops are CSS
 * (`motion-safe`) so they stop entirely under prefers-reduced-motion.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { animate, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { ArrowRight, ArrowDown } from 'lucide-react';
import { Rating } from '@/components/ui';
import { cn } from '@/utils/format';
import { assetUrl, config } from '@/utils/config';

const EASE = [0.22, 1, 0.36, 1];
const WASHES = 300;

const rise = {
  hidden: { opacity: 0, y: 22 },
  show: (delay = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.9, delay, ease: EASE } }),
};
const wordRise = {
  hidden: { y: '115%' },
  show: (i) => ({ y: '0%', transition: { duration: 0.9, delay: 0.15 + i * 0.06, ease: EASE } }),
};
const lineIn = {
  hidden: { scaleX: 0 },
  show: (delay = 0) => ({ scaleX: 1, transition: { duration: 1.2, delay, ease: EASE } }),
};

function WashCount() {
  const reduce = useReducedMotion();
  const count = useMotionValue(reduce ? WASHES : 0);
  const rounded = useTransform(count, (v) => Math.round(v));
  useEffect(() => {
    if (reduce) return undefined;
    const controls = animate(count, WASHES, { duration: 1.8, delay: 1.1, ease: EASE });
    return () => controls.stop();
  }, [count, reduce]);
  return (
    <>
      <span className="sr-only">{WASHES}+</span>
      <span aria-hidden><motion.span className="tabular-nums">{rounded}</motion.span>+</span>
    </>
  );
}

function Headline({ title }) {
  const words = title.trim().split(/\s+/);
  // The closing phrase takes the gold italic accent; short headlines stay plain.
  const accentFrom = words.length >= 4 ? words.length - 2 : words.length;
  return (
    <h1 className="display mt-7 text-[2.9rem] leading-[1.02] font-normal text-ink [text-shadow:0_2px_30px_rgb(0_0_0/0.5)] sm:text-[4.25rem] xl:text-[5.5rem]">
      {words.map((word, i) => (
        <span key={`${word}-${i}`}>
          {/* Padding gives descenders and italic overhang room inside the mask; negative margin cancels it in layout. */}
          <span className="-mx-[0.08em] -mb-[0.16em] inline-block overflow-hidden px-[0.08em] pb-[0.16em] align-bottom">
            <motion.span variants={wordRise} custom={i} className={cn('inline-block', i >= accentFrom && 'text-gold-gradient italic [text-shadow:none]')}>
              {word}
            </motion.span>
          </span>
          {i < words.length - 1 && ' '}
        </span>
      ))}
    </h1>
  );
}

/** Uploads are stored as /uploads/<id>-lg.webp (1600px) with a 600px sibling for phones. */
const SIZED = /^(\/uploads\/[a-f0-9]{32})-lg\.webp$/;

/**
 * Full-bleed background photo. Uses the hero's main image from Marketing → Homepage content, else
 * VITE_HERO_IMAGE (a full-resolution file shipped in client/public), else an atmospheric gold-lit backdrop.
 */
function Backdrop({ hero, px, py }) {
  const reduce = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const url = hero.imageUrl || config.heroImage;
  const m = url && SIZED.exec(url);
  const x = useTransform(px, (v) => v * -14);
  const y = useTransform(py, (v) => v * -10);
  return (
    <div aria-hidden={!hero.imageUrl} className="absolute inset-0 -z-10 overflow-hidden">
      {/* Atmosphere: always painted, so a missing or slow photo never leaves a flat black box. */}
      <div className="absolute inset-0 bg-onyx">
        <div className="absolute -top-1/4 right-[-5%] h-[120%] w-[65%] rounded-full bg-[radial-gradient(closest-side,rgb(212_175_55/0.18),transparent)] motion-safe:animate-hero-drift" />
        <div className="absolute inset-0 opacity-[0.05] [background-image:repeating-linear-gradient(90deg,#fff_0_1px,transparent_1px_160px)]" />
      </div>
      {url && !failed && (
        <motion.div style={{ x, y }} className="absolute -inset-6">
          <motion.img
            src={assetUrl(url)}
            srcSet={m ? `${assetUrl(`${m[1]}-sm.webp`)} 600w, ${assetUrl(url)} 1600w` : undefined}
            sizes={m ? '100vw' : undefined}
            alt={hero.imageUrl ? hero.imageAlt || '' : ''}
            fetchPriority="high"
            decoding="async"
            onError={() => setFailed(true)}
            initial={reduce ? false : { scale: 1.14, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 2.4, ease: EASE }}
            className="h-full w-full object-cover object-[68%_center]"
          />
        </motion.div>
      )}
      {/* Legibility: black from the left behind the copy, fading out to reveal the subject on the right. */}
      <div className="absolute inset-0 bg-gradient-to-r from-onyx via-onyx/85 via-35% to-onyx/10 lg:via-onyx/70 lg:via-40% lg:to-transparent" />
      <div className="absolute inset-0 bg-onyx/40 lg:bg-transparent" />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-onyx/70 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-onyx to-transparent" />
    </div>
  );
}

export function Hero({ hero }) {
  const reduce = useReducedMotion();
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const px = useSpring(pointerX, { stiffness: 40, damping: 20 });
  const py = useSpring(pointerY, { stiffness: 40, damping: 20 });

  const handlePointerMove = (e) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const box = e.currentTarget.getBoundingClientRect();
    pointerX.set((e.clientX - box.left) / box.width - 0.5);
    pointerY.set((e.clientY - box.top) / box.height - 0.5);
  };
  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <motion.section
      initial={reduce ? false : 'hidden'}
      animate="show"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="theme-dark relative isolate flex min-h-[calc(100svh-4.5rem)] items-center overflow-hidden border-b border-line"
    >
      <Backdrop hero={hero} px={px} py={py} />

      <div className="container-page relative z-10 py-24 sm:py-28">
        <div className="max-w-2xl">
          {hero.eyebrow && (
            <motion.p variants={rise} custom={0} className="eyebrow flex items-center gap-3">
              <motion.span variants={lineIn} custom={0.1} className="gold-rule origin-left" aria-hidden />
              {hero.eyebrow}
            </motion.p>
          )}
          <Headline title={hero.title} />
          {hero.subtitle && (
            <motion.p variants={rise} custom={0.6} className="mt-7 max-w-lg text-base leading-relaxed text-ink-soft sm:text-lg">
              {hero.subtitle}
            </motion.p>
          )}
          <motion.div variants={rise} custom={0.75} className="mt-10 flex flex-wrap items-center gap-3">
            <Link
              to={hero.ctaHref}
              className="group inline-flex h-14 items-center gap-3 rounded-md bg-gold px-8 text-[15px] font-semibold tracking-wide whitespace-nowrap text-on-gold shadow-[0_0_30px_rgb(212_175_55/0.25)] transition-[background-color,box-shadow] duration-300 hover:bg-gold-hover hover:shadow-[0_0_40px_rgb(212_175_55/0.45)] active:brightness-95"
            >
              {hero.ctaLabel}
              <ArrowRight className="h-4 w-4 transition-transform duration-300 ease-out group-hover:translate-x-1" aria-hidden />
            </Link>
            {hero.secondaryLabel && (
              <Link
                to={hero.secondaryHref || '/shop'}
                className="inline-flex h-14 items-center rounded-md border border-gold bg-onyx/30 px-8 text-[15px] font-medium tracking-wide whitespace-nowrap text-gold-600 shadow-[0_0_24px_rgb(212_175_55/0.18),inset_0_0_12px_rgb(212_175_55/0.08)] backdrop-blur-sm transition-colors duration-300 hover:bg-gold hover:text-on-gold"
              >
                {hero.secondaryLabel}
              </Link>
            )}
          </motion.div>
          <motion.dl variants={rise} custom={0.9} className="mt-14 grid max-w-lg grid-cols-3 divide-x divide-white/10 border-t border-white/10 pt-6">
            <div className="pr-4">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-muted">Rated for</dt>
              <dd className="display mt-1 text-2xl text-ink"><WashCount /> <span className="text-sm italic text-gold-600">washes</span></dd>
            </div>
            <div className="px-4">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-muted">Rating</dt>
              <dd className="mt-2"><Rating value={4.7} size="xs" /></dd>
            </div>
            <div className="pl-4">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-muted">Returns</dt>
              <dd className="display mt-1 text-2xl text-ink">30 days</dd>
            </div>
          </motion.dl>
        </div>
      </div>

      <motion.a
        href="#home-collections"
        variants={rise}
        custom={1.3}
        className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-ink-muted transition-colors hover:text-gold-600 lg:flex"
      >
        Discover
        <ArrowDown className="h-4 w-4 motion-safe:animate-hero-float" aria-hidden />
      </motion.a>
    </motion.section>
  );
}

export function HeroSkeleton() {
  // Same colour and footprint as the hero, so nothing flashes or jumps when the content arrives.
  return (
    <div aria-hidden className="theme-dark flex min-h-[calc(100svh-4.5rem)] items-center border-b border-line bg-onyx">
      <div className="container-page space-y-5">
        <div className="h-3 w-40 rounded bg-charcoal motion-safe:animate-pulse" />
        <div className="h-16 w-full max-w-xl rounded bg-charcoal motion-safe:animate-pulse" />
        <div className="h-16 w-3/4 max-w-md rounded bg-charcoal motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
