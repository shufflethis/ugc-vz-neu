import crypto from 'node:crypto';

export interface AppReviewTestCredentials {
  email: string;
  otp: string;
}

/**
 * Optional, strictly env-gated test credentials for Meta / TikTok App Review reviewers
 * so reviewers can log into a dedicated test creator account on /konto without needing
 * access to an external email inbox.
 *
 * Completely disabled whenever APP_REVIEW_TEST_EMAIL or APP_REVIEW_TEST_OTP is unset or invalid.
 * Delete both env vars in Vercel right after the app reviews are approved.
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
