import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { config, assetUrl } from '@/utils/config';

const DEFAULT_TITLE = `${config.storeName} — Wear your identity.`;
const DEFAULT_DESCRIPTION = 'Reusable microfibre cloths and low-waste cleaning essentials for Indian homes.';
/** Pages that should never appear in search results. */
const PRIVATE = /^\/(admin|staff|account|checkout|cart|wishlist|order-confirmation|login|register|forgot-password|reset-password)(\/|$)/;

function setMeta(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (content == null || content === '') {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!href) return el?.remove();
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  el.href = href;
  return undefined;
}

function setJsonLd(data) {
  const id = 'page-jsonld';
  let el = document.getElementById(id);
  if (!data) return el?.remove();
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
  return undefined;
}

/**
 * Title, description, canonical URL, Open Graph/Twitter tags and optional JSON-LD for the current page.
 * Google runs JavaScript and reads these; link-preview bots get the same tags from the API's /seo pages.
 */
export function useSeo({ title, description, image, type = 'website', jsonLd, noindex = false } = {}) {
  const { pathname } = useLocation();
  const jsonKey = jsonLd ? JSON.stringify(jsonLd) : '';
  useEffect(() => {
    const fullTitle = title ? `${title} · ${config.storeName}` : DEFAULT_TITLE;
    const desc = description || DEFAULT_DESCRIPTION;
    const url = `${window.location.origin}${pathname}`;
    const img = image ? new URL(assetUrl(image), window.location.origin).href : `${window.location.origin}/og-default.png`;
    const hidden = noindex || PRIVATE.test(pathname);
    document.title = fullTitle;
    setMeta('name', 'description', desc);
    setMeta('name', 'robots', hidden ? 'noindex, nofollow' : null);
    setCanonical(hidden ? null : url);
    setMeta('property', 'og:title', title || DEFAULT_TITLE);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:image', img);
    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', title || DEFAULT_TITLE);
    setMeta('name', 'twitter:description', desc);
    setMeta('name', 'twitter:image', img);
    setJsonLd(jsonKey ? JSON.parse(jsonKey) : null);
  }, [title, description, image, type, jsonKey, noindex, pathname]);
  useEffect(() => () => setJsonLd(null), []);
}

/** Back-compatible shorthand used by most pages. */
export function useDocumentTitle(title, description) {
  useSeo({ title, description });
}
