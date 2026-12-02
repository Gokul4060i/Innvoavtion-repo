import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import { requirePermission } from '../../middleware/auth.js';
import { saveFile } from '../../services/storage.js';
import { env } from '../../config/env.js';
import { ApiError, handler, created } from '../../utils/http.js';

/**
 * POST /uploads/images — product and homepage photos (see API.md → Uploads).
 *
 * The file is held in memory (never written as received), identified by its bytes rather than its
 * name or MIME type, and re-encoded to WebP at two sizes with all metadata dropped. Only the
 * re-encoded copies are stored, under random names, so nothing the client sent is ever served back.
 */

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MIN_SIDE = 200;
const MAX_PIXELS = 40_000_000;
const SIZES = { lg: 1600, sm: 600 };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024), files: 1, fields: 5 },
});

const unsupported = (message = 'Upload a JPEG, PNG or WebP image.') => new ApiError(400, 'UNSUPPORTED_FILE', message);

const render = (input, size) =>
  sharp(input, { limitInputPixels: MAX_PIXELS })
    .rotate() // apply EXIF orientation before the metadata is dropped
    .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

const r = Router();

r.post(
  '/images',
  requirePermission('products.manage', 'content.manage'),
  upload.single('file'),
  handler(async (req, res) => {
    const buf = req.file?.buffer;
    if (!buf?.length) throw new ApiError(400, 'UPLOAD_ERROR', 'Choose an image to upload (form field "file").');

    const type = await fileTypeFromBuffer(buf);
    if (!type || !ALLOWED.has(type.mime)) throw unsupported();

    let meta;
    try {
      meta = await sharp(buf, { limitInputPixels: false }).metadata();
    } catch {
      throw unsupported('This image could not be read. Try saving it again as JPEG or PNG.');
    }
    const { width, height } = meta;
    if (!width || !height) throw unsupported('This image could not be read. Try saving it again as JPEG or PNG.');
    if (width * height > MAX_PIXELS) throw unsupported('Image is too large (over 40 megapixels). Resize it and try again.');
    if (width < MIN_SIDE || height < MIN_SIDE) throw new ApiError(400, 'IMAGE_TOO_SMALL', `Images must be at least ${MIN_SIDE}×${MIN_SIDE} pixels.`);

    let lg, sm;
    try {
      [lg, sm] = await Promise.all([render(buf, SIZES.lg), render(buf, SIZES.sm)]);
    } catch {
      throw unsupported('This image could not be read. Try saving it again as JPEG or PNG.');
    }

    const id = crypto.randomBytes(16).toString('hex');
    await saveFile(`${id}-lg.webp`, lg.data);
    await saveFile(`${id}-sm.webp`, sm.data);

    return created(res, {
      url: `/uploads/${id}-lg.webp`,
      thumbUrl: `/uploads/${id}-sm.webp`,
      width: lg.info.width,
      height: lg.info.height,
      size: lg.info.size,
      type: 'image/webp',
    });
  }),
);

export default r;
