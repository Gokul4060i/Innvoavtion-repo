
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import crypto from 'node:crypto';
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { loadUser } from './middleware/auth.js';
import {
  sanitizeInput,
  originCheck,
  apiLimiter,
} from './middleware/security.js';
import {
  notFound,
  errorHandler,
} from './middleware/errors.js';
import { webhook } from './modules/payments/payments.routes.js';
import { serveUploads } from './services/storage.js';
import {
  opportunisticJobs,
  opportunisticEnabled,
} from './services/jobs.js';
import { v1 } from './routes.js';
import { seo } from './modules/seo/seo.routes.js';

// MongoDB Atlas DNS fix for local development.
// Resolves querySrv EBADRESP DNS errors when public DNS is reachable.
if (!env.isProd) {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
}

// Application version
const VERSION = (
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.RENDER_GIT_COMMIT ||
  process.env.RAILWAY_GIT_COMMIT_SHA ||
  process.env.FLY_IMAGE_REF ||
  process.env.GIT_COMMIT ||
  'dev'
).slice(0, 12);

export function createApp() {
  const app = express();

  // Application configuration
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  // HTTP request logging
  app.use(
    pinoHttp({
      logger,

      genReqId: (req, res) => {
        const given = req.get('x-request-id');

        const id =
          given && /^[\w.-]{1,64}$/.test(given)
            ? given
            : crypto.randomUUID();

        res.setHeader('x-request-id', id);

        return id;
      },

      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500
          ? 'error'
          : res.statusCode >= 400
            ? 'warn'
            : 'info',

      // Avoid logging sensitive query parameters.
      serializers: {
        req: (r) => ({
          id: r.id,
          method: r.method,
          path: r.url.split('?')[0],
        }),

        res: (r) => ({
          statusCode: r.statusCode,
        }),
      },

      autoLogging: {
        ignore: (req) => req.url.startsWith('/health'),
      },
    }),
  );

  // Security headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          imgSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },

      crossOriginResourcePolicy: {
        policy: 'cross-origin',
      },

      hsts: env.isProd
        ? {
            maxAge: 31536000,
            includeSubDomains: true,
          }
        : false,
    }),
  );

  // CORS configuration
  app.use(
    cors({
      origin: env.CLIENT_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      maxAge: 600,
    }),
  );

  // Application health check
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      db:
        mongoose.connection.readyState === 1
          ? 'up'
          : 'down',
      version: VERSION,
    });
  });

  // Database readiness check
  app.get('/health/ready', async (_req, res) => {
    try {
      await mongoose.connection.db
        .admin()
        .ping({ maxTimeMS: 2000 });

      res.set('Cache-Control', 'no-store').json({
        status: 'ready',
        version: VERSION,
        uptimeSeconds: Math.round(process.uptime()),
      });
    } catch {
      res
        .status(503)
        .set('Cache-Control', 'no-store')
        .json({
          status: 'unavailable',
          reason: 'database unreachable',
        });
    }
  });

  // Static uploaded files
  app.use('/uploads', serveUploads());

  // Public SEO routes
  // /sitemap.xml, /robots.txt, /seo/*
  app.use(seo);

  // Payment webhooks require the raw request body.
  // Must be mounted before express.json().
  app.use('/api/v1/webhooks', webhook);

  // Request parsing middleware
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Input sanitization
  app.use(sanitizeInput);

  // Background jobs
  if (opportunisticEnabled()) {
    app.use('/api/v1', opportunisticJobs);
  }

  // API security and authentication
  app.use(
    '/api',
    apiLimiter,
    originCheck,
    loadUser,
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    },
  );

  // API version 1 routes
  app.use('/api/v1', v1);

  // Error handling
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
