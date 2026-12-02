/**
 * Image upload for products and homepage content.
 *
 * - The file's real type is checked from its bytes (magic numbers); the client's MIME type and file
 *   name are ignored. SVG is refused (it can carry scripts).
 * - Every image is decoded and re-encoded with sharp: auto-rotated, resized to two sizes (1600px for
 *   product pages, 600px for cards and thumbnails) and saved as WebP. Re-encoding strips metadata such
 *   as camera GPS location and neutralises crafted files; very large images (decompression bombs) are refused.
 * - Files get random names, so user input never reaches a filesystem path.
 *
 * Response: { url: "/uploads/<id>-lg.webp", thumbUrl: "/uploads/<id>-sm.webp", width, height, size }
 */
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import { env } from '../../config/env.js';
import { requirePermission } from '../../middleware/auth.js';
import { audit } from '../../services/audit.js';
import { saveFile } from '../../services/storage.js';
import { ApiError, handler, created } from '../../utils/http.js';

export { uploadDir } from '../../services/storage.js';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PIXELS = 40_000_000; // ~40 megapixels
sharp.cache(false);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 2 },
  fileFilter: (_req, file, cb) => (ALLOWED.has(file.mimetype) ? cb(null, true) : cb(new ApiError(400, 'UNSUPPORTED_FILE', 'Upload a JPEG, PNG or WebP image.'))),
});

async function encode(buffer, size) {
  return sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    .rotate()
    .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: size > 1000 ? 80 : 76, effort: 4 })
    .toBuffer({ resolveWithObject: true });
}

const r = Router();

r.post(
  '/images',
  requirePermission('products.manage', 'content.manage'),
  upload.single('file'),
  handler(async (req, res) => {
    if (!req.file) throw ApiError.badRequest('Attach an image in the "file" field.');
    const type = await fileTypeFromBuffer(req.file.buffer);
    if (!type || !ALLOWED.has(type.mime)) throw new ApiError(400, 'UNSUPPORTED_FILE', 'That file is not a valid JPEG, PNG or WebP image.');
    let large;
    let small;
    try {
      const meta = await sharp(req.file.buffer, { limitInputPixels: MAX_PIXELS }).metadata();
      if (!meta.width || !meta.height) throw new Error('no dimensions');
      if (meta.width < 200 || meta.height < 200) throw new ApiError(400, 'IMAGE_TOO_SMALL', 'Use an image at least 200 × 200 pixels.');
      [large, small] = await Promise.all([encode(req.file.buffer, 1600), encode(req.file.buffer, 600)]);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(400, 'UNSUPPORTED_FILE', /pixel limit/i.test(err.message) ? 'That image is too large. Use one under 40 megapixels.' : 'That image could not be read. Try exporting it again as JPEG or PNG.');
    }
    const id = crypto.randomBytes(16).toString('hex');
    await Promise.all([saveFile(`${id}-lg.webp`, large.data), saveFile(`${id}-sm.webp`, small.data)]);
    const url = `/uploads/${id}-lg.webp`;
    await audit(req, { action: 'uploaded', entity: 'image', label: url, detail: `${Math.round(req.file.size / 1024)} KB ${type.mime} → ${Math.round(large.info.size / 1024)} KB WebP` });
    created(res, { url, thumbUrl: `/uploads/${id}-sm.webp`, width: large.info.width, height: large.info.height, size: large.info.size, type: 'image/webp' });
  }),
);

export default r;
