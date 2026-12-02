/**
 * MongoDB-backed store for express-rate-limit, so limits are shared by every serverless instance
 * (an in-memory store would give each short-lived Vercel instance its own counters).
 * One document per key: { _id: "<prefix><key>", hits, resetAt }, removed by a TTL index after the window.
 */
import mongoose from 'mongoose';

let indexReady = null;
const collection = () => mongoose.connection.db.collection('ratelimits');

export class MongoRateLimitStore {
  constructor(prefix) {
    this.prefix = `${prefix}:`;
    this.localKeys = false;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  async increment(key) {
    if (!indexReady) indexReady = collection().createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 }).catch(() => (indexReady = null));
    const now = new Date();
    const fresh = new Date(now.getTime() + this.windowMs);
    // Atomic: start a new window if the old one has expired, otherwise count this hit.
    const doc = await collection().findOneAndUpdate(
      { _id: this.prefix + key },
      [
        {
          $set: {
            hits: { $cond: [{ $gt: ['$resetAt', now] }, { $add: ['$hits', 1] }, 1] },
            resetAt: { $cond: [{ $gt: ['$resetAt', now] }, '$resetAt', fresh] },
          },
        },
      ],
      { upsert: true, returnDocument: 'after' },
    );
    return { totalHits: doc.hits, resetTime: doc.resetAt };
  }

  async decrement(key) {
    await collection().updateOne({ _id: this.prefix + key, hits: { $gt: 0 } }, { $inc: { hits: -1 } });
  }

  async resetKey(key) {
    await collection().deleteOne({ _id: this.prefix + key });
  }
}
