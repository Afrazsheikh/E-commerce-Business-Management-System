'use server';

import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Db } from 'mongodb';
import { getDb, isMongoConfigured } from '@/lib/mongodb/client';
import { bootstrapUserDefaults } from '@/lib/mongodb/bootstrap';
import {
  clearSessionCookie,
  requireAuthenticatedUser,
  setSessionCookie,
} from '@/lib/auth/session';

function formatAuthDbError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : fallback;
  if (msg.includes('SSL alert number 80') || msg.includes('TLSV1_ALERT_INTERNAL_ERROR')) {
    return 'MongoDB Atlas rejected the TLS connection (Alert 80). Please open MongoDB Atlas -> Network Access -> Add IP Address (allow 0.0.0.0/0 for Vercel), and verify Cluster0 is not paused.';
  }
  return msg;
}

const DEFAULT_OWNER_EMAIL = 'seller@vyaparledger.in';
const DEFAULT_OWNER_PASSWORD = 'Seller@123';
const DEFAULT_OWNER_NAME = 'Seller Owner';

async function ensureStarterSellerAccount(db: Db) {
  const count = await db.collection('users').countDocuments();
  if (count > 0) return;

  const userId = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(DEFAULT_OWNER_PASSWORD, 12);
  const now = new Date().toISOString();

  try {
    await db.collection('users').insertOne({
      id: userId,
      email: DEFAULT_OWNER_EMAIL,
      password_hash: passwordHash,
      full_name: DEFAULT_OWNER_NAME,
      created_at: now,
      updated_at: now,
    });
    await bootstrapUserDefaults(db, userId, DEFAULT_OWNER_EMAIL, DEFAULT_OWNER_NAME);
  } catch {
    // Ignore race condition if created concurrently
  }
}

const loginSchema = z.object({
  email: z.string().email('Valid email is required').transform((e) => e.trim().toLowerCase()),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const signupSchema = loginSchema.extend({
  fullName: z.string().min(2, 'Owner full name is required').trim(),
});

export async function signInAction(input: z.infer<typeof loginSchema>) {
  if (!isMongoConfigured()) {
    return { error: 'MONGODB_URI is not configured in .env.local' };
  }

  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid credentials' };
  }

  try {
    const db = await getDb();
    await ensureStarterSellerAccount(db);
    const user = await db.collection('users').findOne({ email: parsed.data.email });
    if (!user || typeof user.password_hash !== 'string') {
      return { error: 'Invalid email or password' };
    }

    const valid = await bcrypt.compare(parsed.data.password, user.password_hash);
    if (!valid) {
      return { error: 'Invalid email or password' };
    }

    await bootstrapUserDefaults(db, user.id, user.email, user.full_name || '');
    await setSessionCookie({
      id: user.id,
      email: user.email,
      full_name: user.full_name || '',
    });

    return { success: true };
  } catch (err: unknown) {
    return { error: formatAuthDbError(err, 'Sign in failed') };
  }
}

export async function signUpAction(input: z.infer<typeof signupSchema>) {
  if (!isMongoConfigured()) {
    return { error: 'MONGODB_URI is not configured in .env.local' };
  }

  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid registration data' };
  }

  try {
    const db = await getDb();
    const existing = await db.collection('users').findOne({ email: parsed.data.email });
    if (existing) {
      return { error: 'An account with this email already exists. Please sign in.' };
    }

    const userId = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const now = new Date().toISOString();

    await db.collection('users').insertOne({
      id: userId,
      email: parsed.data.email,
      password_hash: passwordHash,
      full_name: parsed.data.fullName,
      created_at: now,
      updated_at: now,
    });

    await bootstrapUserDefaults(db, userId, parsed.data.email, parsed.data.fullName);
    await setSessionCookie({
      id: userId,
      email: parsed.data.email,
      full_name: parsed.data.fullName,
    });

    return { success: true };
  } catch (err: unknown) {
    return { error: formatAuthDbError(err, 'Account creation failed') };
  }
}

export async function requestPasswordResetAction(email: string) {
  if (!isMongoConfigured()) {
    return { error: 'MONGODB_URI is not configured' };
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return { error: 'Email is required' };

  const db = await getDb();
  const user = await db.collection('users').findOne({ email: cleanEmail });
  if (user) {
    const token = crypto.randomUUID();
    const tokenHash = await bcrypt.hash(token, 10);
    await db.collection('password_resets').insertOne({
      id: crypto.randomUUID(),
      user_id: user.id,
      email: cleanEmail,
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      used: false,
      created_at: new Date().toISOString(),
    });
    console.info(`[PasswordReset] One-time reset token generated for ${cleanEmail}`);
  }

  return {
    success: true,
    message:
      'If an account exists for that email, a reset request has been logged securely.',
  };
}

export async function signOutAction() {
  await clearSessionCookie();
  return { success: true };
}

export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
}) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  if (!input.newPassword || input.newPassword.length < 6) {
    return { error: 'New password must be at least 6 characters' };
  }

  const dbUser = await db.collection('users').findOne({ id: user.id });
  if (!dbUser || typeof dbUser.password_hash !== 'string') {
    return { error: 'User record not found' };
  }

  const valid = await bcrypt.compare(input.currentPassword, dbUser.password_hash);
  if (!valid) {
    return { error: 'Current password is incorrect' };
  }

  const nextHash = await bcrypt.hash(input.newPassword, 12);
  await db
    .collection('users')
    .updateOne(
      { id: user.id },
      { $set: { password_hash: nextHash, updated_at: new Date().toISOString() } }
    );

  return { success: true };
}
