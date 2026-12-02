/**
 * /api/v1/internal/jobs/:job — triggered by Vercel Cron (or any scheduler / curl).
 * Auth: "Authorization: Bearer <CRON_SECRET>". Without CRON_SECRET configured the endpoint is disabled.
 */
import { Router } from 'express';
import { env } from '../../config/env.js';
import { safeEqual } from '../../services/tokens.js';
import { JOBS, runJob } from '../../services/jobs.js';
import { ApiError, handler, ok } from '../../utils/http.js';

export const internal = Router();

const authorize = (req) => {
  const expected = env.CRON_SECRET;
  const given = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!expected || !given || !safeEqual(given, expected)) throw ApiError.unauthorized('Invalid job credentials.');
};

const run = handler(async (req, res) => {
  authorize(req);
  const name = req.params.job;
  if (!Object.hasOwn(JOBS, name)) throw ApiError.notFound('Job');
  const result = await runJob(name);
  ok(res, { job: name, result });
});

// Vercel Cron sends GET; POST is accepted for other schedulers.
internal.get('/jobs/:job', run);
internal.post('/jobs/:job', run);
