import { cache } from 'react';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import type { Db } from 'mongodb';
import { getDb } from '@/lib/mongodb/client';

export const SESSION_COOKIE_NAME = 'vyapar_session';

export interface SessionUser {
  id: string;
  email: string;
  full_name: string;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || 'vyaparledger-fallback-dev-secret-change-me';
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return await new SignJWT({
    sub: user.id,
    email: user.email,
    full_name: user.full_name,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub || typeof payload.email !== 'string') return null;
    return {
      id: payload.sub,
      email: payload.email,
      full_name: typeof payload.full_name === 'string' ? payload.full_name : '',
    };
  } catch {
    return null;
  }
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return await verifySessionToken(token);
});

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = await signSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function requireAuthenticatedUser(): Promise<{
  db: Db;
  user: SessionUser | null;
}> {
  const user = await getSessionUser();
  if (!user) {
    // Only connect when needed or return null user safely
    return { db: null as unknown as Db, user: null };
  }
  const db = await getDb();
  return { db, user };
}
