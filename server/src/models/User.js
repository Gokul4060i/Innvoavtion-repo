import mongoose from 'mongoose';
import './plugins.js';

const { Schema } = mongoose;

/**
 * Every person who can sign in. `role` is the coarse type; fine-grained staff permissions live on
 * EmployeeProfile → StaffRole. `role` is never accepted from request bodies.
 */
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    passwordHash: { type: String, select: false },
    /** Google account id (`sub` of Google's ID token) when the customer signs in with Google. */
    googleId: { type: String, select: false },
    /**
     * True when Google is authoritative for the email (gmail.com, or a Google Workspace domain).
     * Only then may a Google sign-in attach to an existing account with the same email, and only
     * then does the link survive a password reset (see auth.routes.js).
     */
    googleEmailAuthoritative: { type: Boolean, default: false, select: false },
    role: { type: String, enum: ['customer', 'employee', 'admin'], default: 'customer', index: true },
    status: { type: String, enum: ['active', 'blocked', 'inactive', 'invited'], default: 'active' },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    marketingOptIn: { type: Boolean, default: false },
    /** Incremented on logout-everywhere, password change, block — invalidates all existing JWTs. */
    tokenVersion: { type: Number, default: 0, select: false },
    passwordReset: {
      tokenHash: { type: String, select: false },
      expiresAt: { type: Date, select: false },
    },
    lastLoginAt: Date,
    lastActiveAt: Date,
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ 'passwordReset.tokenHash': 1 }, { sparse: true });

userSchema.set('toJSON', {
  transform: (_d, ret) => {
    ret.id = String(ret._id);
    delete ret._id;
    delete ret.__v;
    delete ret.passwordHash;
    delete ret.googleId;
    delete ret.googleEmailAuthoritative;
    delete ret.tokenVersion;
    delete ret.passwordReset;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
