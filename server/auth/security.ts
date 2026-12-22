/**
 * Security utilities: password hashing (scrypt) and server-side session tokens.
 *
 * Why scrypt?
 * It is built into Node.js (zero extra dependency), memory-hard, and uses a
 * unique random salt per user so identical passwords never produce the same hash.
 *
 * Why in-memory session tokens?
 * Random 256-bit Bearer tokens stored hashed in server memory allow immediate
 * revocation on sign-out and avoid fragile iframe cookie issues.
 */

import crypto from 'node:crypto';
import type { AuthenticatedUser } from '../types.ts';

const SCRYPT_KEY_LENGTH = 64;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

interface SessionEntry {
  user: AuthenticatedUser;
  expiresAt: number;
}

// Store only SHA-256 hashes of session tokens in memory.
const activeSessions = new Map<string, SessionEntry>();

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Hashes a plaintext password using scrypt and a random 16-byte salt.
 * Output format: scrypt$<saltHex>$<derivedKeyHex>
 */
export function hashPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

/**
 * Verifies a plaintext password against a stored scrypt hash using
 * constant-time comparison to prevent timing side-channel attacks.
 */
export function verifyPassword(plainPassword: string, storedHash: string): boolean {
  if (!plainPassword || !storedHash) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(plainPassword, salt, SCRYPT_KEY_LENGTH);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

/**
 * Constant-time string comparison for checking environment-configured passcodes.
 */
export function safeStringEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Creates a new authenticated session and returns the raw Bearer token once.
 */
export function createSession(user: AuthenticatedUser): string {
  // Opportunistically clean expired sessions to keep memory bounded.
  const now = Date.now();
  for (const [key, entry] of activeSessions.entries()) {
    if (entry.expiresAt <= now) {
      activeSessions.delete(key);
    }
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenKey = hashSessionToken(rawToken);
  activeSessions.set(tokenKey, {
    user,
    expiresAt: now + SESSION_TTL_MS,
  });
  return rawToken;
}

/**
 * Looks up a Bearer token and returns the authenticated user if valid and unexpired.
 */
export function getSession(rawToken: string): AuthenticatedUser | null {
  if (!rawToken) {
    return null;
  }
  const tokenKey = hashSessionToken(rawToken);
  const entry = activeSessions.get(tokenKey);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    activeSessions.delete(tokenKey);
    return null;
  }
  return entry.user;
}

/**
 * Revokes an active session token on sign-out.
 */
export function revokeSession(rawToken: string): void {
  if (!rawToken) {
    return;
  }
  activeSessions.delete(hashSessionToken(rawToken));
}

/**
 * Masks sensitive values (never returns password hashes or API keys).
 */
export function sanitizeId(input: unknown): string {
  return String(input ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Guards against CSV formula injection when values are later opened in Excel.
 */
export function sanitizeCsvText(input: unknown): string {
  const value = String(input ?? '').trim();
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Validates that a password meets minimum hackathon security expectations.
 */
export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  return null;
}
