import { AuditLog } from '../models/index.js';
import { logger } from '../config/logger.js';

/**
 * Record a sensitive operation. Never throws — an audit write failure is logged loudly
 * but does not undo the business action that already succeeded.
 */
export async function audit(req, { action, entity, entityId, label, detail }, session) {
  try {
    await AuditLog.create(
      [
        {
          actor: req?.user?.id || null,
          actorName: req?.user?.name || 'System',
          actorRole: req?.user?.roleName || req?.user?.role,
          action,
          entity,
          entityId: entityId ? String(entityId) : undefined,
          entityLabel: label ? String(label).slice(0, 140) : undefined,
          detail: detail ? String(detail).slice(0, 400) : undefined,
          ip: req?.ip,
          userAgent: req?.get?.('user-agent')?.slice(0, 200),
        },
      ],
      session ? { session } : undefined,
    );
  } catch (err) {
    logger.error({ err, action, entity }, 'audit log write failed');
  }
}
