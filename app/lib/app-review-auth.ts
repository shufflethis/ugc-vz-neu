import crypto from 'node:crypto';
import type { getDatabase } from '@/app/lib/database';

type DatabaseClient = ReturnType<typeof getDatabase>;

export const APP_REVIEW_MAX_FAILED_ATTEMPTS = 5;
export const APP_REVIEW_LOCKOUT_MS = 30 * 60 * 1000;

export interface AppReviewTestCredentials {
  email: string;
  otp: string;
}

export type AppReviewOtpCheckResult =
  | { status: 'ok' }
  | { status: 'invalid'; remainingAttempts: number }
  | { status: 'locked'; retryAfterSec: number };

interface LockBucket {
  attempts: number;
  lockedUntilMs: number;
  windowEndsAtMs: number;
}

const memoryLockouts = new Map<string, LockBucket>();

/**
 * Optional, strictly env-gated test credentials for Meta / TikTok App Review reviewers
 * so reviewers can log into a dedicated test creator account on /konto without needing
 * access to an external email inbox.
 *
 * Security invariants:
 * - Completely disabled whenever APP_REVIEW_TEST_EMAIL or APP_REVIEW_TEST_OTP is unset or invalid.
 * - Matches ONLY APP_REVIEW_TEST_EMAIL (never any other creator email).
 * - Enforces a strict failed-attempt lockout (max 5 failed attempts -> 30 min lockout),
 *   tracked both in-memory and in PostgreSQL (`creator_verification_tokens`, `used_at = now()`)
 *   so serverless cold starts cannot bypass brute-force protection.
 * - Delete both env vars in Vercel right after the app reviews are approved.
 */
export function getAppReviewTestCredentials(): AppReviewTestCredentials | null {
  const email = (process.env.APP_REVIEW_TEST_EMAIL || '').trim().toLowerCase();
  const otp = (process.env.APP_REVIEW_TEST_OTP || '').replace(/\s+/g, '');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email)) return null;
  if (!/^\d{6}$/.test(otp)) return null;
  return { email, otp };
}

export function isAppReviewTestEmail(email: string | null | undefined): boolean {
  const creds = getAppReviewTestCredentials();
  if (!creds) return false;
  const normalized = (email || '').trim().toLowerCase();
  return Boolean(normalized && normalized === creds.email);
}

export function matchesAppReviewTestOtp(
  email: string | null | undefined,
  code: string | null | undefined,
): boolean {
  const creds = getAppReviewTestCredentials();
  if (!creds) return false;
  const normalizedEmail = (email || '').trim().toLowerCase();
  const normalizedCode = (code || '').replace(/\s+/g, '');
  if (normalizedEmail !== creds.email || !/^\d{6}$/.test(normalizedCode)) return false;

  const provided = Buffer.from(normalizedCode, 'utf8');
  const expected = Buffer.from(creds.otp, 'utf8');
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

export function clearAppReviewMemoryLockouts(): void {
  memoryLockouts.clear();
}

function getMemoryLockState(email: string, nowMs: number): { locked: boolean; retryAfterSec: number; attempts: number } {
  const key = email.trim().toLowerCase();
  const existing = memoryLockouts.get(key);
  if (!existing) return { locked: false, retryAfterSec: 0, attempts: 0 };
  if (existing.lockedUntilMs > nowMs) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((existing.lockedUntilMs - nowMs) / 1000)),
      attempts: existing.attempts,
    };
  }
  if (existing.windowEndsAtMs <= nowMs) {
    memoryLockouts.delete(key);
    return { locked: false, retryAfterSec: 0, attempts: 0 };
  }
  return { locked: false, retryAfterSec: 0, attempts: existing.attempts };
}

function recordMemoryFailure(email: string, nowMs: number): { locked: boolean; retryAfterSec: number; attempts: number } {
  const key = email.trim().toLowerCase();
  const current = memoryLockouts.get(key);
  const active = current && current.windowEndsAtMs > nowMs ? current : null;
  const attempts = (active?.attempts ?? 0) + 1;
  const locked = attempts >= APP_REVIEW_MAX_FAILED_ATTEMPTS;
  const windowEndsAtMs = nowMs + APP_REVIEW_LOCKOUT_MS;
  const lockedUntilMs = locked ? windowEndsAtMs : 0;
  memoryLockouts.set(key, { attempts, lockedUntilMs, windowEndsAtMs });
  return {
    locked,
    retryAfterSec: locked ? Math.ceil(APP_REVIEW_LOCKOUT_MS / 1000) : 0,
    attempts,
  };
}

function dbLockTokenHash(creatorId: string): string {
  return crypto.createHash('sha256').update(`app_review_otp_lock:${creatorId}`).digest('hex');
}

export async function getAppReviewOtpLockStatus(
  sql: DatabaseClient,
  creatorId: string,
  email: string,
  nowMs = Date.now(),
): Promise<{ locked: boolean; retryAfterSec: number; attempts: number }> {
  const mem = getMemoryLockState(email, nowMs);
  if (mem.locked) return mem;

  try {
    const [row] = (await sql.query(
      `SELECT otp_attempts, expires_at
       FROM creator_verification_tokens
       WHERE token_hash = $1 AND creator_id = $2
       LIMIT 1`,
      [dbLockTokenHash(creatorId), creatorId],
    )) as unknown as Array<{ otp_attempts?: number | null; expires_at?: string | null }>;

    if (row?.expires_at) {
      const expiresMs = Date.parse(String(row.expires_at));
      const attempts = Math.max(mem.attempts, Number(row.otp_attempts) || 0);
      if (Number.isFinite(expiresMs) && expiresMs > nowMs && attempts >= APP_REVIEW_MAX_FAILED_ATTEMPTS) {
        return {
          locked: true,
          retryAfterSec: Math.max(1, Math.ceil((expiresMs - nowMs) / 1000)),
          attempts,
        };
      }
      if (Number.isFinite(expiresMs) && expiresMs > nowMs) {
        return { locked: false, retryAfterSec: 0, attempts };
      }
    }
  } catch {
    // Graceful fallback to in-memory lockout if DB query fails
  }
  return mem;
}

/**
 * Verifies the optional App Review fixed OTP for `APP_REVIEW_TEST_EMAIL` with
 * distributed (PostgreSQL + in-memory) brute-force lockout after 5 failed attempts.
 */
export async function verifyAppReviewOtpWithLockout(
  sql: DatabaseClient,
  input: {
    creatorId: string;
    email: string;
    code: string;
    nowMs?: number;
  },
): Promise<AppReviewOtpCheckResult> {
  const nowMs = input.nowMs ?? Date.now();
  const email = input.email.trim().toLowerCase();

  if (!isAppReviewTestEmail(email)) {
    return { status: 'invalid', remainingAttempts: 0 };
  }

  const lockStatus = await getAppReviewOtpLockStatus(sql, input.creatorId, email, nowMs);
  if (lockStatus.locked) {
    return { status: 'locked', retryAfterSec: lockStatus.retryAfterSec };
  }

  if (matchesAppReviewTestOtp(email, input.code)) {
    memoryLockouts.delete(email);
    try {
      await sql.query(
        `DELETE FROM creator_verification_tokens WHERE token_hash = $1 AND creator_id = $2`,
        [dbLockTokenHash(input.creatorId), input.creatorId],
      );
    } catch {
      // non-fatal
    }
    return { status: 'ok' };
  }

  const memAfter = recordMemoryFailure(email, nowMs);
  let totalAttempts = Math.max(lockStatus.attempts + 1, memAfter.attempts);
  const nextExpiresIso = new Date(nowMs + APP_REVIEW_LOCKOUT_MS).toISOString();

  try {
    // Store lock state with used_at = now() so this row can never satisfy any normal login query
    const [updated] = (await sql.query(
      `INSERT INTO creator_verification_tokens (
         creator_id, token_hash, otp_code_hash, otp_attempts, purpose, expires_at, used_at
       ) VALUES ($1, $2, 'app_review_lock', 1, 'edit_profile', $3::timestamptz, now())
       ON CONFLICT (token_hash) DO UPDATE
         SET otp_attempts = CASE
               WHEN creator_verification_tokens.expires_at <= $4::timestamptz THEN 1
               ELSE creator_verification_tokens.otp_attempts + 1
             END,
             expires_at = $3::timestamptz,
             used_at = now()
       RETURNING otp_attempts`,
      [input.creatorId, dbLockTokenHash(input.creatorId), nextExpiresIso, new Date(nowMs).toISOString()],
    )) as unknown as Array<{ otp_attempts?: number }>;
    if (updated?.otp_attempts != null) {
      totalAttempts = Math.max(totalAttempts, Number(updated.otp_attempts));
    }
  } catch {
    // In-memory lockout still enforces brute-force limit
  }

  if (totalAttempts >= APP_REVIEW_MAX_FAILED_ATTEMPTS) {
    return { status: 'locked', retryAfterSec: Math.ceil(APP_REVIEW_LOCKOUT_MS / 1000) };
  }

  return {
    status: 'invalid',
    remainingAttempts: Math.max(0, APP_REVIEW_MAX_FAILED_ATTEMPTS - totalAttempts),
  };
}
