/**
 * Vercel Function entry (re-exported by /api/index.js at the repository root).
 *
 * - No app.listen(): Vercel calls this handler with Node's (req, res) per request.
 * - The Express app and the MongoDB connection are created once per instance and reused by later
 *   requests (and concurrent ones, with Fluid compute).
 * - attachDatabasePool lets idle MongoDB connections close before Vercel suspends the instance,
 *   so connections don't pile up on Atlas.
 * - Set NODEJS_HELPERS=0 (Vercel environment variable) so Express gets plain Node req/res objects.
 *   If Vercel's helpers are added anyway, removeHelpers() deletes them: they would shadow Express's
 *   own res.json/res.send/res.status and req.query/req.body.
 * - normaliseUrl() rebuilds the original URL from the `__bn` marker that every rewrite in vercel.json
 *   adds, and removes the marker plus any rewrite parameters Vercel appends to the query string.
 */
import { IncomingMessage } from 'node:http';
import { PassThrough } from 'node:stream';
import mongoose from 'mongoose';
import { attachDatabasePool } from '@vercel/functions';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { logger } from './config/logger.js';

const app = createApp();
let poolAttached = false;

export function normaliseUrl(rawUrl) {
  const url = new URL(rawUrl || '/', 'http://function.local');
  const markers = url.searchParams.getAll('__bn');
  if (!markers.length) return rawUrl;
  // Vercel normally passes the original path; if it passes the function's own path instead, the
  // marker written by our rewrite (appended last) holds the original path without its leading slash.
  // Either way the result is only ever a path inside this Express app, which enforces its own auth.
  const original = url.pathname === '/api/index' ? `/${markers.at(-1).replace(/^\/+/, '')}` : url.pathname;
  const entries = [...url.searchParams.entries()].filter(([k]) => k !== '__bn');
  // Remove the named rewrite parameter Vercel may append (the last occurrence only, so a real
  // ?page=2 sent by the browser is kept).
  const appended = rewriteParam(original);
  if (appended) {
    const i = entries.findLastIndex(([k]) => k === appended);
    if (i >= 0) entries.splice(i, 1);
  }
  const qs = new URLSearchParams(entries).toString();
  return `${original}${qs ? `?${qs}` : ''}`;
}

// The named parameter captured by the rewrite that matched this path (see client/scripts/hosting.mjs).
function rewriteParam(pathname) {
  if (/^\/(api|uploads|health)(\/|$)/.test(pathname)) return 'path';
  if (pathname.startsWith('/products/')) return 'slug';
  if (/^\/[a-z]+$/.test(pathname)) return 'page';
  return null;
}

/**
 * Undo @vercel/node's helpers (added when NODEJS_HELPERS=0 is missing from the build environment).
 * They read the whole body before our code runs, so Express's body parsers would see a finished
 * stream and skip parsing, and the Razorpay webhook would lose its raw bytes. The helpers keep a
 * replayable copy behind req.on('data'/'end'); we read it, hand Express a fresh replay of the exact
 * bytes, and remove the helpers' own req/res properties that would shadow Express's.
 */
export async function removeHelpers(req, res) {
  const helpersAdded = Object.hasOwn(req, 'body') || Object.hasOwn(res, 'json');
  for (const k of ['status', 'redirect', 'send', 'json']) if (Object.hasOwn(res, k)) delete res[k];
  if (!helpersAdded) return false;
  for (const k of ['query', 'body', 'cookies']) if (Object.hasOwn(req, k)) delete req[k];
  if (Object.hasOwn(req, 'read')) {
    const raw = await new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(Buffer.from(c)));
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
    const replay = new PassThrough();
    const on = replay.on.bind(replay);
    const originalOn = IncomingMessage.prototype.on.bind(req);
    const forward = new Set(['data', 'end', 'readable']);
    req.read = replay.read.bind(replay);
    req.on = req.addListener = (name, cb) => (forward.has(name) ? on(name, cb) : originalOn(name, cb));
    req.once = (name, cb) => (forward.has(name) ? replay.once(name, cb) : IncomingMessage.prototype.once.call(req, name, cb));
    req.pause = () => (replay.pause(), req);
    req.resume = () => (replay.resume(), req);
    req.unpipe = () => req;
    // Make the request look unread again, so body parsers don't skip it.
    Object.defineProperty(req, 'readable', { configurable: true, get: () => !replay.readableEnded });
    Object.defineProperty(req, 'complete', { configurable: true, writable: true, value: false });
    replay.end(raw);
    replay.on('end', () => {
      req.complete = true;
    });
  }
  return true;
}

export default async function handler(req, res) {
  try {
    await connectDb();
  } catch (err) {
    logger.error({ err }, 'database connection failed');
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'The store is temporarily unavailable. Please try again in a moment.' } }));
    return;
  }
  if (!poolAttached) {
    try {
      attachDatabasePool(mongoose.connection.getClient());
    } catch (err) {
      logger.warn({ err: err.message }, 'could not attach database pool to Vercel lifecycle');
    }
    poolAttached = true;
  }
  if (await removeHelpers(req, res)) logger.warn('Vercel Node helpers are enabled: set NODEJS_HELPERS=0 in the project environment variables');
  req.url = normaliseUrl(req.url);
  app(req, res);
}
