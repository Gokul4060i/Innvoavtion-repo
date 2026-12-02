import { Router } from 'express';
import { z } from 'zod';
import { User, EmployeeProfile, StaffRole, Task, SupportTicket, AuditLog, Order, ReturnRequest, nextNumber } from '../../models/index.js';
import { requireAdmin, requireStaff, requirePermission, can } from '../../middleware/auth.js';
import { validate, idParam, objectId, email, phone, requiredText, paginationQuery } from '../../middleware/validate.js';
import { DELEGABLE_PERMISSIONS, PERMISSION_GROUPS } from '../../config/permissions.js';
import { createResetToken } from '../../services/tokens.js';
import { sendEmail } from '../../services/email.js';
import { notify } from '../../services/notify.js';
import { audit } from '../../services/audit.js';
import { formLimiter } from '../../middleware/security.js';
import { ApiError, handler, ok, created, paging, pageMeta, escapeRegex } from '../../utils/http.js';

/* =================================================================== */
/* Employees — admin only (employees.manage can't be delegated)         */
/* =================================================================== */
export const employees = Router();

async function employeeJson(user, profile, openTasks) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    title: profile?.title || (user.role === 'admin' ? 'Administrator' : ''),
    roleId: profile?.staffRole?._id ? String(profile.staffRole._id) : null,
    role: profile?.staffRole ? { id: String(profile.staffRole._id), name: profile.staffRole.name, area: profile.staffRole.area } : user.role === 'admin' ? { id: null, name: 'Owner', area: 'admin' } : null,
    isAdmin: user.role === 'admin',
    joinedAt: profile?.joinedAt || user.createdAt,
    lastActiveAt: user.lastLoginAt || null,
    openTasks: openTasks ?? 0,
  };
}

employees.get(
  '/',
  requirePermission('employees.manage', 'orders.manage', 'returns.manage'),
  handler(async (req, res) => {
    const users = await User.find({ role: { $in: ['employee', 'admin'] } }).sort({ role: 1, name: 1 }).lean();
    const profiles = await EmployeeProfile.find({ user: { $in: users.map((u) => u._id) } }).populate('staffRole').lean();
    const tasks = await Task.aggregate([{ $match: { status: { $ne: 'done' } } }, { $group: { _id: '$assignee', n: { $sum: 1 } } }]);
    const pMap = new Map(profiles.map((p) => [String(p.user), p]));
    const tMap = new Map(tasks.map((t) => [String(t._id), t.n]));
    const list = await Promise.all(users.map((u) => employeeJson(u, pMap.get(String(u._id)), tMap.get(String(u._id)))));
    // Non-admin managers get a directory for assignment only — no contact details.
    ok(res, can(req, 'employees.manage') ? list : list.filter((e) => e.status === 'active').map(({ id, name, role, title }) => ({ id, name, role, title })));
  }),
);

employees.get(
  '/:id',
  requireStaff,
  validate({ params: idParam }),
  handler(async (req, res) => {
    // Staff can read their own profile; reading others requires employees.manage.
    if (req.params.id !== req.user.id && !can(req, 'employees.manage')) throw ApiError.forbidden();
    const user = await User.findOne({ _id: req.params.id, role: { $in: ['employee', 'admin'] } }).lean();
    if (!user) throw ApiError.notFound('Employee');
    const profile = await EmployeeProfile.findOne({ user: user._id }).populate('staffRole').lean();
    ok(res, await employeeJson(user, profile, await Task.countDocuments({ assignee: user._id, status: { $ne: 'done' } })));
  }),
);

const employeeBody = z.object({
  name: requiredText('Name', 80),
  email,
  phone: phone.optional().default(''),
  title: requiredText('Job title', 60),
  roleId: objectId,
  status: z.enum(['active', 'inactive']).default('active'),
});

/** Creates the account in "invited" state and emails a one-time set-password link (72h). */
employees.post(
  '/',
  requireAdmin,
  validate({ body: employeeBody }),
  handler(async (req, res) => {
    const role = await StaffRole.findById(req.body.roleId);
    if (!role) throw ApiError.badRequest('Choose a valid role.');
    if (await User.exists({ email: req.body.email })) throw ApiError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
    const { token, tokenHash } = createResetToken();
    const user = await User.create({ name: req.body.name, email: req.body.email, phone: req.body.phone, role: 'employee', status: 'invited', passwordReset: { tokenHash, expiresAt: new Date(Date.now() + 72 * 3600 * 1000) } });
    const profile = await EmployeeProfile.create({ user: user._id, staffRole: role._id, title: req.body.title });
    sendEmail(user.email, 'staffInvite', { name: user.name, token });
    await audit(req, { action: 'created', entity: 'employee', entityId: user._id, label: user.name, detail: `Invited as ${role.name}` });
    created(res, await employeeJson(user, { ...profile.toObject(), staffRole: role }));
  }),
);

employees.put(
  '/:id',
  requireAdmin,
  validate({ params: idParam, body: employeeBody }),
  handler(async (req, res) => {
    const user = await User.findOne({ _id: req.params.id, role: 'employee' }).select('+tokenVersion');
    if (!user) throw ApiError.notFound('Employee');
    const role = await StaffRole.findById(req.body.roleId);
    if (!role) throw ApiError.badRequest('Choose a valid role.');
    if (req.body.email !== user.email && (await User.exists({ email: req.body.email }))) throw ApiError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
    const deactivating = req.body.status === 'inactive' && user.status !== 'inactive';
    Object.assign(user, { name: req.body.name, email: req.body.email, phone: req.body.phone });
    if (user.status !== 'invited') user.status = req.body.status;
    if (deactivating) user.tokenVersion += 1; // end their sessions now
    await user.save();
    const profile = await EmployeeProfile.findOneAndUpdate({ user: user._id }, { staffRole: role._id, title: req.body.title }, { returnDocument: 'after', upsert: true });
    await audit(req, { action: deactivating ? 'deactivated' : 'updated', entity: 'employee', entityId: user._id, label: user.name, detail: `Role ${role.name}, ${user.status}` });
    ok(res, await employeeJson(user, { ...profile.toObject(), staffRole: role }));
  }),
);

employees.delete(
  '/:id',
  requireAdmin,
  validate({ params: idParam }),
  handler(async (req, res) => {
    const user = await User.findOne({ _id: req.params.id, role: 'employee' }).select('+tokenVersion');
    if (!user) throw ApiError.notFound('Employee');
    // Accounts with history are disabled, not deleted, so the audit trail stays meaningful.
    user.status = 'inactive';
    user.tokenVersion += 1;
    await user.save();
    await Task.updateMany({ assignee: user._id, status: { $ne: 'done' } }, { assignee: null });
    await Order.updateMany({ assignedTo: user._id, status: { $in: ['pending', 'processing', 'packed'] } }, { assignedTo: null });
    await ReturnRequest.updateMany({ assignee: user._id, status: { $in: ['requested', 'approved', 'received'] } }, { assignee: null });
    await audit(req, { action: 'disabled', entity: 'employee', entityId: user._id, label: user.name, detail: 'Access removed; open work unassigned' });
    res.status(204).end();
  }),
);

employees.post(
  '/:id/resend-invite',
  requireAdmin,
  validate({ params: idParam }),
  handler(async (req, res) => {
    const user = await User.findOne({ _id: req.params.id, role: 'employee', status: 'invited' });
    if (!user) throw ApiError.notFound('Pending invitation');
    const { token, tokenHash } = createResetToken();
    user.passwordReset = { tokenHash, expiresAt: new Date(Date.now() + 72 * 3600 * 1000) };
    await user.save();
    sendEmail(user.email, 'staffInvite', { name: user.name, token });
    await audit(req, { action: 'invited', entity: 'employee', entityId: user._id, label: user.name, detail: 'Invitation re-sent' });
    res.status(202).json({ data: { sent: true } });
  }),
);

/* =================================================================== */
/* Roles — admin only; admin-only permissions can't be delegated        */
/* =================================================================== */
export const roles = Router();

roles.get(
  '/permissions',
  requireStaff,
  handler(async (_req, res) => ok(res, { groups: PERMISSION_GROUPS, delegable: DELEGABLE_PERMISSIONS })),
);

roles.get(
  '/',
  requirePermission('roles.manage', 'employees.manage'),
  handler(async (_req, res) => {
    const list = await StaffRole.find().sort({ area: 1, name: 1 }).lean();
    const counts = await EmployeeProfile.aggregate([{ $group: { _id: '$staffRole', n: { $sum: 1 } } }]);
    const admins = await User.countDocuments({ role: 'admin', status: 'active' });
    const cMap = new Map(counts.map((c) => [String(c._id), c.n]));
    ok(res, [
      { id: 'owner', name: 'Owner', area: 'admin', description: 'Administrators — every permission. Managed outside the role editor.', system: true, permissions: PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key)), memberCount: admins },
      ...list.map((r) => ({ id: String(r._id), name: r.name, area: r.area, description: r.description, system: false, permissions: r.permissions, memberCount: cMap.get(String(r._id)) || 0 })),
    ]);
  }),
);

const roleBody = z.object({
  name: requiredText('Role name', 40),
  description: z.string().trim().max(160).optional().default(''),
  area: z.enum(['admin', 'staff']),
  permissions: z.array(z.string()).max(40).refine((list) => list.every((p) => DELEGABLE_PERMISSIONS.includes(p)), 'Includes a permission that can only belong to administrators.'),
});

roles.post(
  '/',
  requireAdmin,
  validate({ body: roleBody }),
  handler(async (req, res) => {
    const role = await StaffRole.create({ ...req.body, permissions: [...new Set(req.body.permissions)] });
    await audit(req, { action: 'created', entity: 'role', entityId: role._id, label: role.name, detail: role.permissions.join(', ') });
    created(res, role);
  }),
);

roles.put(
  '/:id',
  requireAdmin,
  validate({ params: idParam, body: roleBody }),
  handler(async (req, res) => {
    const role = await StaffRole.findById(req.params.id);
    if (!role) throw ApiError.notFound('Role');
    const before = new Set(role.permissions);
    Object.assign(role, { ...req.body, permissions: [...new Set(req.body.permissions)] });
    await role.save();
    const added = role.permissions.filter((p) => !before.has(p));
    const removed = [...before].filter((p) => !role.permissions.includes(p));
    await audit(req, { action: 'updated', entity: 'role', entityId: role._id, label: role.name, detail: [added.length && `+${added.join(', +')}`, removed.length && `-${removed.join(', -')}`].filter(Boolean).join(' ') || 'Details saved' });
    ok(res, role);
  }),
);

roles.delete(
  '/:id',
  requireAdmin,
  validate({ params: idParam }),
  handler(async (req, res) => {
    const role = await StaffRole.findById(req.params.id);
    if (!role) throw ApiError.notFound('Role');
    const members = await EmployeeProfile.countDocuments({ staffRole: role._id });
    if (members) throw ApiError.conflict(`Reassign the ${members} employee(s) with this role first.`, 'ROLE_IN_USE');
    await role.deleteOne();
    await audit(req, { action: 'deleted', entity: 'role', entityId: role._id, label: role.name });
    res.status(204).end();
  }),
);

/* =================================================================== */
/* Tasks                                                                */
/* =================================================================== */
export const tasks = Router();
tasks.use(requireStaff);

const taskJson = (t) => ({
  id: String(t._id),
  title: t.title,
  description: t.description,
  type: t.type,
  assigneeId: t.assignee ? String(t.assignee._id || t.assignee) : null,
  assigneeName: t.assignee?.name,
  priority: t.priority,
  status: t.status,
  dueAt: t.dueAt,
  relatedType: t.relatedType,
  relatedId: t.relatedId ? String(t.relatedId) : null,
  notes: (t.notes || []).map((n) => ({ id: String(n._id), author: n.authorName, text: n.text, at: n.at })),
  createdAt: t.createdAt,
});

/** Managers (employees.manage) see everything; everyone else only their own tasks. */
const taskScope = (req) => (can(req, 'employees.manage') ? {} : { assignee: req.user.id });

tasks.get(
  '/',
  validate({ query: z.object({ status: z.enum(['todo', 'in_progress', 'blocked', 'done', 'open']).optional(), assigneeId: objectId.optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const filter = { ...taskScope(req) };
    if (req.query.status === 'open') filter.status = { $ne: 'done' };
    else if (req.query.status) filter.status = req.query.status;
    if (req.query.assigneeId && can(req, 'employees.manage')) filter.assignee = req.query.assigneeId;
    const pg = paging(req.query, { defaultLimit: 100 });
    const [list, total] = await Promise.all([Task.find(filter).sort({ status: 1, dueAt: 1 }).skip(pg.skip).limit(pg.limit).populate('assignee', 'name').lean(), Task.countDocuments(filter)]);
    ok(res, list.map(taskJson), pageMeta(pg, total));
  }),
);

tasks.get(
  '/:id',
  validate({ params: idParam }),
  handler(async (req, res) => {
    const t = await Task.findOne({ _id: req.params.id, ...taskScope(req) }).populate('assignee', 'name').lean();
    if (!t) throw ApiError.notFound('Task');
    ok(res, taskJson(t));
  }),
);

tasks.post(
  '/',
  requirePermission('employees.manage', 'orders.manage'),
  validate({
    body: z.object({
      title: requiredText('Title', 120),
      description: z.string().trim().max(500).optional().default(''),
      type: z.enum(['pack_order', 'restock', 'stock_count', 'return_inspection', 'support_ticket', 'other']).default('other'),
      assigneeId: objectId,
      priority: z.enum(['low', 'normal', 'high']).default('normal'),
      dueAt: z.coerce.date(),
      relatedType: z.enum(['order', 'return', 'ticket', 'product', 'category', 'inventory']).nullable().optional(),
      relatedId: objectId.nullable().optional(),
    }),
  }),
  handler(async (req, res) => {
    const assignee = await User.findOne({ _id: req.body.assigneeId, role: 'employee', status: 'active' }).lean();
    if (!assignee) throw ApiError.badRequest('Tasks can only be assigned to active employees.');
    const t = await Task.create({ ...req.body, assignee: assignee._id, createdBy: req.user.id });
    notify(assignee._id, { type: 'task_assigned', title: `New task: ${t.title}`, link: `/staff/tasks/${t._id}` });
    await audit(req, { action: 'assigned', entity: 'task', entityId: t._id, label: t.title, detail: `Assigned to ${assignee.name}` });
    created(res, taskJson(await t.populate('assignee', 'name')));
  }),
);

tasks.patch(
  '/:id',
  validate({ params: idParam, body: z.object({ status: z.enum(['todo', 'in_progress', 'blocked', 'done']).optional(), note: z.string().trim().max(1000).optional() }) }),
  handler(async (req, res) => {
    const t = await Task.findOne({ _id: req.params.id, ...taskScope(req) });
    if (!t) throw ApiError.notFound('Task');
    const changes = [];
    if (req.body.status && req.body.status !== t.status) {
      t.status = req.body.status;
      t.completedAt = t.status === 'done' ? new Date() : undefined;
      changes.push(`status → ${t.status}`);
    }
    if (req.body.note) {
      t.notes.push({ author: req.user.id, authorName: req.user.name, text: req.body.note });
      changes.push('note added');
    }
    await t.save();
    if (changes.length) await audit(req, { action: 'updated', entity: 'task', entityId: t._id, label: t.title, detail: changes.join(', ') });
    ok(res, taskJson(await t.populate('assignee', 'name')));
  }),
);

/* =================================================================== */
/* Support tickets                                                      */
/* =================================================================== */
export const support = Router();

const ticketJson = (t, staff = false) => ({
  id: String(t._id),
  number: t.number,
  subject: t.subject,
  customerName: t.name,
  customerEmail: staff ? t.email : undefined,
  channel: t.channel,
  priority: t.priority,
  status: t.status,
  assigneeId: t.assignee ? String(t.assignee) : null,
  createdAt: t.createdAt,
  messages: t.messages.map((m) => ({ id: String(m._id), from: m.from, author: m.author, text: m.text, at: m.at })),
});

/** Public contact form → ticket. */
support.post(
  '/contact',
  formLimiter,
  validate({ body: z.object({ name: requiredText('Name', 80), email, subject: requiredText('Subject', 120), message: z.string().trim().min(20, 'Please add a little more detail (20+ characters)').max(2000) }) }),
  handler(async (req, res) => {
    const t = await SupportTicket.create({
      number: `SUP-${await nextNumber('ticket', 3099)}`,
      customer: req.user?.role === 'customer' ? req.user.id : null,
      name: req.body.name,
      email: req.body.email,
      subject: req.body.subject,
      messages: [{ from: 'customer', author: req.body.name, text: req.body.message }],
    });
    created(res, { number: t.number });
  }),
);

const supportScope = (req) => (can(req, 'orders.manage') ? {} : { $or: [{ assignee: req.user.id }, { assignee: null }] });

support.get(
  '/tickets',
  requirePermission('support.manage'),
  validate({ query: z.object({ status: z.enum(['open', 'pending', 'resolved']).optional(), q: z.string().trim().max(60).optional(), ...paginationQuery }) }),
  handler(async (req, res) => {
    const filter = { ...supportScope(req) };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q), 'i');
      filter.$and = [{ $or: [{ number: rx }, { subject: rx }, { name: rx }, { email: rx }] }];
    }
    const pg = paging(req.query, { defaultLimit: 50 });
    const [list, total] = await Promise.all([SupportTicket.find(filter).sort({ status: 1, createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(), SupportTicket.countDocuments(filter)]);
    ok(res, list.map((t) => ticketJson(t, true)), pageMeta(pg, total));
  }),
);

support.post(
  '/tickets/:id/assign',
  requirePermission('support.manage'),
  validate({ params: idParam }),
  handler(async (req, res) => {
    const t = await SupportTicket.findOneAndUpdate({ _id: req.params.id, assignee: null }, { assignee: req.user.id }, { returnDocument: 'after' });
    if (!t) throw ApiError.conflict('This ticket is already assigned.');
    await audit(req, { action: 'assigned', entity: 'ticket', entityId: t._id, label: t.number, detail: `Picked up by ${req.user.name}` });
    ok(res, ticketJson(t, true));
  }),
);

support.post(
  '/tickets/:id/reply',
  requirePermission('support.manage'),
  validate({ params: idParam, body: z.object({ text: z.string().trim().max(4000).optional(), status: z.enum(['open', 'pending', 'resolved']).optional() }).refine((b) => b.text || b.status, 'Write a reply or choose a status') }),
  handler(async (req, res) => {
    const t = await SupportTicket.findById(req.params.id);
    if (!t) throw ApiError.notFound('Ticket');
    if (t.assignee && String(t.assignee) !== req.user.id && !can(req, 'orders.manage')) throw ApiError.forbidden('This ticket is assigned to someone else.');
    if (!t.assignee) t.assignee = req.user.id;
    if (req.body.text) t.messages.push({ from: 'staff', author: req.user.name, authorId: req.user.id, text: req.body.text });
    if (req.body.status) t.status = req.body.status;
    await t.save();
    if (req.body.text) sendEmail(t.email, 'ticketReply', { ticket: t, text: req.body.text });
    await audit(req, { action: req.body.text ? 'replied' : 'updated', entity: 'ticket', entityId: t._id, label: t.number, detail: req.body.status ? `Status → ${req.body.status}` : undefined });
    ok(res, ticketJson(t, true));
  }),
);

/* =================================================================== */
/* Activity (the signed-in staff member's own audit trail)              */
/* =================================================================== */
export const activity = Router();
activity.get(
  '/',
  requireStaff,
  validate({ query: z.object(paginationQuery) }),
  handler(async (req, res) => {
    const pg = paging(req.query, { defaultLimit: 50 });
    const filter = { actor: req.user.id };
    const [list, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(), AuditLog.countDocuments(filter)]);
    ok(res, list.map((a) => ({ id: String(a._id), text: `${a.action[0].toUpperCase()}${a.action.slice(1).replace(/_/g, ' ')} ${a.entity} ${a.entityLabel || ''}${a.detail ? ` — ${a.detail}` : ''}`.trim(), at: a.createdAt })), pageMeta(pg, total));
  }),
);
