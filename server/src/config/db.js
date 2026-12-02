import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let transactionsSupported = false;

/**
 * Connect once per process and reuse the connection. Serverless instances (Vercel) keep the module
 * alive between requests, so the cached promise is shared by every invocation on that instance and
 * concurrent cold-start requests wait for the same connection instead of opening their own.
 */
const cache = (globalThis.__brightnestDb ||= { promise: null });

async function open(uri) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    // Index builds on every cold start would slow serverless requests; indexes are synced by
    // `npm run db:indexes` / the seed script instead (SYNC_INDEXES=false on Vercel).
    autoIndex: env.SYNC_INDEXES,
    maxPoolSize: env.onVercel ? 10 : 50,
    minPoolSize: 0,
    maxIdleTimeMS: env.onVercel ? 60_000 : 0,
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  transactionsSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  if (!transactionsSupported) {
    logger.warn('MongoDB is a standalone server: multi-document transactions are disabled. Use a replica set (Atlas is one) in production.');
  }
  if (env.SYNC_INDEXES) await mongoose.syncIndexes();
  logger.info({ transactions: transactionsSupported, syncedIndexes: env.SYNC_INDEXES }, 'MongoDB connected');
  return mongoose.connection;
}

export function connectDb(uri = env.MONGODB_URI) {
  // Reuse the in-flight or open connection; reconnect if it was closed (readyState 0).
  if (cache.promise && cache.owner === mongoose && mongoose.connection.readyState !== 0) return cache.promise;
  cache.owner = mongoose;
  cache.promise = open(uri).catch((err) => {
    cache.promise = null; // let the next request retry instead of caching the failure
    throw err;
  });
  return cache.promise;
}

/** Create/update every collection's indexes (run on deploy, or by the seed script). */
export async function syncIndexes() {
  await mongoose.syncIndexes();
}

export const disconnectDb = async () => {
  cache.promise = null;
  await mongoose.disconnect();
};
export const supportsTransactions = () => transactionsSupported;

/**
 * Run `fn(session)` inside a MongoDB transaction (retried automatically on transient write
 * conflicts). `fn` may run more than once, so it must not send emails or call external APIs —
 * do those after this resolves. On standalone servers it runs without a session; every stock
 * update is still a single-document conditional write, so stock can never go negative.
 */
export async function withTransaction(fn) {
  if (!transactionsSupported) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' },
    );
    return result;
  } finally {
    await session.endSession();
  }
}
