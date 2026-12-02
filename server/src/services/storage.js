/**
 * Image storage. Two drivers, chosen with STORAGE_DRIVER:
 *
 *  local  (default) files in UPLOAD_DIR. Needs a persistent disk in production.
 *  gridfs           files inside MongoDB (GridFS bucket "uploads"). Works on hosts with ephemeral disks
 *                   (Render/Railway/Fly without a volume) and is included in Atlas backups.
 *
 * Both serve at /uploads/<name> with long-lived immutable caching (names are random and never reused).
 */
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import express from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env.js';

export const uploadDir = path.resolve(env.UPLOAD_DIR);
const NAME = /^[a-f0-9]{32}(-(lg|sm))?\.(webp|jpg|png)$/;
const TYPES = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });

export async function saveFile(name, buffer) {
  if (!NAME.test(name)) throw new Error('invalid upload name');
  if (env.STORAGE_DRIVER === 'gridfs') {
    await new Promise((resolve, reject) => {
      const up = bucket().openUploadStream(name, { metadata: { contentType: TYPES[name.split('.').pop()] } });
      up.once('finish', resolve).once('error', reject).end(buffer);
    });
    return;
  }
  await fs.mkdir(uploadDir, { recursive: true });
  await fs.writeFile(path.join(uploadDir, name), buffer, { flag: 'wx' });
}

/** Express handler for /uploads. */
export function serveUploads() {
  const local = express.static(uploadDir, { fallthrough: env.STORAGE_DRIVER === 'gridfs', index: false, dotfiles: 'deny', maxAge: '365d', immutable: true });
  if (env.STORAGE_DRIVER !== 'gridfs') return local;
  const router = express.Router();
  router.use(local); // files written before switching drivers still work if the folder exists
  router.get('/:name', async (req, res, next) => {
    const { name } = req.params;
    if (!NAME.test(name)) return res.status(404).end();
    try {
      const file = await mongoose.connection.db.collection('uploads.files').findOne({ filename: name });
      if (!file) return res.status(404).end();
      const etag = `"${file._id}"`;
      res.set({ 'Content-Type': TYPES[name.split('.').pop()], 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable', ETag: etag, 'Content-Length': String(file.length) });
      if (req.get('if-none-match') === etag) return res.status(304).end();
      return bucket().openDownloadStream(file._id).on('error', next).pipe(res);
    } catch (err) {
      return next(err);
    }
  });
  return router;
}

/** For tests and the backup script: read a stored file back. */
export async function readFile(name) {
  if (env.STORAGE_DRIVER === 'gridfs') {
    const chunks = [];
    for await (const c of bucket().openDownloadStreamByName(name)) chunks.push(c);
    return Buffer.concat(chunks);
  }
  const stream = createReadStream(path.join(uploadDir, name));
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
}
