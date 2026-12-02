import { Notification, User } from '../models/index.js';
import { logger } from '../config/logger.js';
import { sendEmail } from './email.js';
import { keepAlive } from '../utils/background.js';

/** In-app notification (+ optional email). Never throws; kept alive after the response on Vercel. */
export function notify(userId, payload, email) {
  return keepAlive(notifyNow(userId, payload, email));
}

async function notifyNow(userId, { type, title, body = '', link = '' }, email) {
  try {
    if (userId) await Notification.create({ user: userId, type, title, body, link });
    if (email) {
      const to = email.to || (await User.findById(userId).select('email').lean())?.email;
      if (to) sendEmail(to, email.template, email.data);
    }
  } catch (err) {
    logger.error({ err, type }, 'notification failed');
  }
}

/** Notify every active staff member who holds a permission (e.g. new order → packers). */
export function notifyStaff(permission, payload) {
  return keepAlive(notifyStaffNow(permission, payload));
}

async function notifyStaffNow(permission, payload) {
  try {
    const { EmployeeProfile, StaffRole } = await import('../models/index.js');
    const roles = await StaffRole.find({ permissions: permission }).select('_id').lean();
    const profiles = await EmployeeProfile.find({ staffRole: { $in: roles.map((r) => r._id) } }).select('user').lean();
    const admins = await User.find({ role: 'admin', status: 'active' }).select('_id').lean();
    const ids = [...new Set([...profiles.map((p) => String(p.user)), ...admins.map((a) => String(a._id))])];
    if (ids.length) await Notification.insertMany(ids.map((user) => ({ user, ...payload })));
  } catch (err) {
    logger.error({ err }, 'staff notification failed');
  }
}
