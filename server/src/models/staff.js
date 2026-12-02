import mongoose from 'mongoose';
import './plugins.js';
import { ALL_PERMISSIONS } from '../config/permissions.js';

const { Schema } = mongoose;

/** Named bundle of permissions assigned to employees. */
const staffRoleSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    description: { type: String, trim: true, maxlength: 160, default: '' },
    area: { type: String, enum: ['admin', 'staff'], default: 'staff' },
    permissions: { type: [{ type: String, enum: ALL_PERMISSIONS }], default: [] },
  },
  { timestamps: true },
);
staffRoleSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
export const StaffRole = mongoose.model('StaffRole', staffRoleSchema);

const employeeProfileSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    staffRole: { type: Schema.Types.ObjectId, ref: 'StaffRole', required: true },
    title: { type: String, required: true, trim: true, maxlength: 60 },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
employeeProfileSchema.index({ user: 1 }, { unique: true });
employeeProfileSchema.index({ staffRole: 1 });
export const EmployeeProfile = mongoose.model('EmployeeProfile', employeeProfileSchema);

const taskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    type: { type: String, enum: ['pack_order', 'restock', 'stock_count', 'return_inspection', 'support_ticket', 'other'], default: 'other' },
    assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
    status: { type: String, enum: ['todo', 'in_progress', 'blocked', 'done'], default: 'todo' },
    dueAt: { type: Date, required: true },
    relatedType: { type: String, enum: ['order', 'return', 'ticket', 'product', 'category', 'inventory', null], default: null },
    relatedId: { type: Schema.Types.ObjectId, default: null },
    notes: [
      new Schema({ author: { type: Schema.Types.ObjectId, ref: 'User' }, authorName: String, text: { type: String, maxlength: 1000 }, at: { type: Date, default: Date.now } }),
    ],
    completedAt: Date,
  },
  { timestamps: true },
);
taskSchema.index({ assignee: 1, status: 1, dueAt: 1 });
taskSchema.index({ relatedType: 1, relatedId: 1 }); // close tasks when their order ships or is cancelled
export const Task = mongoose.model('Task', taskSchema);

const ticketSchema = new Schema(
  {
    number: { type: String, required: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, required: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, maxlength: 254 },
    subject: { type: String, required: true, maxlength: 120 },
    channel: { type: String, enum: ['contact form', 'email', 'whatsapp', 'phone'], default: 'contact form' },
    priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
    status: { type: String, enum: ['open', 'pending', 'resolved'], default: 'open' },
    assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    messages: [
      new Schema({ from: { type: String, enum: ['customer', 'staff'] }, author: String, authorId: Schema.Types.ObjectId, text: { type: String, maxlength: 4000 }, at: { type: Date, default: Date.now } }),
    ],
  },
  { timestamps: true },
);
ticketSchema.index({ number: 1 }, { unique: true });
ticketSchema.index({ assignee: 1, status: 1, createdAt: -1 });
ticketSchema.index({ status: 1, createdAt: -1 });
export const SupportTicket = mongoose.model('SupportTicket', ticketSchema);
