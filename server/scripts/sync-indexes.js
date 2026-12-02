/**
 * Create or update every MongoDB index defined in the models. On Vercel indexes aren't synced at cold
 * start (SYNC_INDEXES=false), so run this after deploys that change models:
 *   MONGODB_URI=... node scripts/sync-indexes.js        (or: npm run db:indexes)
 */
import mongoose from 'mongoose';
import { connectDb, syncIndexes, disconnectDb } from '../src/config/db.js';
import '../src/models/index.js';

await connectDb();
await syncIndexes();
for (const name of mongoose.modelNames()) {
  const idx = await mongoose.model(name).listIndexes();
  console.log(`✓ ${mongoose.model(name).collection.collectionName}: ${idx.length} indexes`);
}
await disconnectDb();
