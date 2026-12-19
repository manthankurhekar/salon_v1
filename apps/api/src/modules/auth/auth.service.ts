import {
  normalizeIndianPhone,
  type AuthRealm,
  type AuthResponse,
  type OtpPurpose,
  type OtpRequestResponse,
} from '@salonos/shared';
import bcrypt from 'bcryptjs';
import type { Response } from 'express';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { env, isProd } from '../../config/env';
import { clock } from '../../lib/clock';
import { AppError, Errors } from '../../lib/errors';
import { getOtpProvider } from '../../providers/otp/otp.provider';
import { User, type UserDoc } from '../users/user.model';
import { applyConsent } from '../users/consent';
import { OtpChallenge } from './otpChallenge.model';
import { RefreshToken } from './refreshToken.model';
import {
  clearRefreshCookie,
  cookieName,
  issueSession,
  REFRESH_GRACE_MS,
  revokeAllForUser,
  revokeFamily,
  sha256,
} from './session';

export const OTP_TTL_MS = 5 * 60_000;
export const OTP_RESEND_SECONDS = 30;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_HOUR = 5;
const BCRYPT_COST = 12;
// Compared against when the user doesn't exist, so login takes the same time either way (same cost as real hashes).
let dummyHash: string | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hashSync('salonos-dummy-password', BCRYPT_COST));

function otpHash(phone: string, purpose: OtpPurpose, code: string): string {
  return createHmac('sha256', env.OTP_HMAC_SECRET).update(`${phone}:${purpose}:${code}`).digest('hex');
}

export async function requestOtp(phone: string, purpose: OtpPurpose): Promise<OtpRequestResponse> {
  const now = clock.now();
  if (purpose === 'owner_signup' && (await User.exists({ accountType: 'business', phone }))) {
    throw Errors.conflict('This phone number already has a business account. Please log in.');
  }
  const last = await OtpChallenge.findOne({ phone, purpose }).sort({ createdAt: -1 }).lean();
  if (last && now.getTime() - last.createdAt.getTime() < OTP_RESEND_SECONDS * 1000) {
    const wait = Math.ceil((OTP_RESEND_SECONDS * 1000 - (now.getTime() - last.createdAt.getTime())) / 1000);
    throw Errors.rateLimited(`Please wait ${wait} seconds before asking for a new code`);
  }
  const lastHour = await OtpChallenge.countDocuments({ phone, createdAt: { $gt: new Date(now.getTime() - 3600_000) } });
  if (lastHour >= OTP_MAX_PER_HOUR) throw Errors.rateLimited('Too many codes requested. Try again in an hour.');

  if (purpose === 'password_reset' && !(await User.exists({ accountType: 'business', phone }))) {
    // Same answer as success so nobody can find out which numbers have accounts.
    return { sent: true, resendAfter: OTP_RESEND_SECONDS };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await OtpChallenge.create({
    phone,
    purpose,
    codeHash: otpHash(phone, purpose, code),
    expiresAt: new Date(now.getTime() + OTP_TTL_MS),
    purgeAt: new Date(now.getTime() + 3600_000),
  });
  await getOtpProvider().send(phone, code, purpose);
  const exposeCode = env.OTP_PROVIDER === 'console' && (!isProd || env.DEMO_MODE);
  return { sent: true, resendAfter: OTP_RESEND_SECONDS, ...(exposeCode ? { devCode: code } : {}) };
}

/** Checks and consumes a code. Each try is counted atomically, so parallel guesses still get only 5 tries. */
export async function verifyOtp(phone: string, purpose: OtpPurpose, code: string): Promise<void> {
  const now = clock.now();
  const ch = await OtpChallenge.findOne({ phone, purpose, consumedAt: null }).sort({ createdAt: -1 }).lean();
  if (!ch || ch.expiresAt.getTime() < now.getTime()) {
    throw new AppError(400, 'OTP_EXPIRED', 'This code has expired. Please ask for a new one.');
  }
  const counted = await OtpChallenge.findOneAndUpdate(
    { _id: ch._id, attempts: { $lt: OTP_MAX_ATTEMPTS }, consumedAt: null },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!counted) throw new AppError(429, 'OTP_TOO_MANY_ATTEMPTS', 'Too many wrong tries. Please ask for a new code.');

  const expected = Buffer.from(ch.codeHash, 'hex');
  const given = Buffer.from(otpHash(phone, purpose, code), 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    const left = OTP_MAX_ATTEMPTS - counted.attempts;
    throw new AppError(400, 'OTP_INVALID', left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Wrong code. Please ask for a new one.', { attemptsLeft: left });
  }
  const used = await OtpChallenge.updateOne({ _id: ch._id, consumedAt: null }, { $set: { consumedAt: now } });
  if (used.modifiedCount === 0) throw new AppError(400, 'OTP_INVALID', 'This code was already used.');
}

export async function customerOtpLogin(
  res: Response,
  input: { phone: string; code: string; name?: string; consent?: { whatsapp: boolean; sms: boolean } },
): Promise<AuthResponse> {
  await verifyOtp(input.phone, 'login', input.code);
  const now = clock.now();
  let user = (await User.findOne({ accountType: 'customer', phone: input.phone })) as (UserDoc & { save(): Promise<unknown> }) | null;
  if (!user) {
    try {
      user = (await User.create({
        accountType: 'customer',
        role: 'customer',
        phone: input.phone,
        name: input.name ?? '',
        phoneVerifiedAt: now,
      })) as unknown as UserDoc & { save(): Promise<unknown> };
    } catch (e) {
      // two first-logins at the same moment: the other one created it
      if ((e as { code?: number }).code !== 11000) throw e;
      user = (await User.findOne({ accountType: 'customer', phone: input.phone })) as UserDoc & { save(): Promise<unknown> };
    }
  }
  if (user.status !== 'active') throw Errors.forbidden('This account is disabled');
  const set: Record<string, unknown> = { lastLoginAt: now };
  if (input.name && !user.name) set.name = input.name;
  if (!user.phoneVerifiedAt) set.phoneVerifiedAt = now;
  await User.updateOne({ _id: user._id }, { $set: set });
  if (input.consent) await applyConsent(String(user._id), input.consent, 'otp_login');
  const fresh = (await User.findById(user._id).lean()) as UserDoc;
  return issueSession(res, fresh);
}

export async function ownerRegister(
  res: Response,
  input: { name: string; phone: string; email: string; password: string; otpCode: string },
): Promise<AuthResponse> {
  if (await User.exists({ accountType: 'business', phone: input.phone })) {
    throw Errors.conflict('This phone number already has a business account. Please log in.');
  }
  if (await User.exists({ accountType: 'business', email: input.email })) {
    throw Errors.conflict('This email already has a business account. Please log in.');
  }
  await verifyOtp(input.phone, 'owner_signup', input.otpCode);
  const now = clock.now();
  const created = await User.create({
    accountType: 'business',
    role: 'owner',
    name: input.name,
    phone: input.phone,
    email: input.email,
    passwordHash: await bcrypt.hash(input.password, BCRYPT_COST),
    phoneVerifiedAt: now,
    lastLoginAt: now,
  });
  return issueSession(res, created.toObject() as UserDoc);
}

export async function passwordLogin(res: Response, identifier: string, password: string): Promise<AuthResponse> {
  const id = identifier.trim();
  const query: Record<string, string> = id.includes('@')
    ? { accountType: 'business', email: id.toLowerCase() }
    : { accountType: 'business', phone: normalizeIndianPhone(id) ?? '__none__' };
  const user = await User.findOne(query).lean();
  const ok = await bcrypt.compare(password, user?.passwordHash ?? getDummyHash());
  if (!user || !user.passwordHash || !ok) throw Errors.unauthenticated('Wrong email/phone or password');
  if (user.status !== 'active') throw Errors.forbidden('This account is disabled');
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: clock.now() } });
  return issueSession(res, user as UserDoc);
}

export async function refreshSession(res: Response, realm: AuthRealm, raw: string | undefined): Promise<AuthResponse> {
  if (!raw) throw Errors.unauthenticated('Please log in');
  const now = clock.now();
  const row = await RefreshToken.findOne({ tokenHash: sha256(raw) }).lean();
  const fail = (): never => {
    clearRefreshCookie(res, realm);
    throw Errors.unauthenticated('Your session has ended. Please log in again.');
  };
  if (!row || row.realm !== realm || row.revokedAt || row.expiresAt.getTime() < now.getTime()) return fail();
  if (row.rotatedAt) {
    if (now.getTime() - row.rotatedAt.getTime() < REFRESH_GRACE_MS) {
      throw new AppError(409, 'REFRESH_RACE', 'Session was just refreshed in another tab. Retry.');
    }
    // An old token used again long after rotation: treat as stolen, sign the whole family out.
    await revokeFamily(row.familyId);
    return fail();
  }
  const rotated = await RefreshToken.updateOne({ _id: row._id, rotatedAt: null }, { $set: { rotatedAt: now } });
  if (rotated.modifiedCount === 0) throw new AppError(409, 'REFRESH_RACE', 'Session was just refreshed in another tab. Retry.');
  const user = await User.findById(row.userId).lean();
  if (!user || user.status !== 'active') {
    await revokeFamily(row.familyId);
    return fail();
  }
  return issueSession(res, user as UserDoc, row.familyId);
}

export async function logout(res: Response, realm: AuthRealm, raw: string | undefined): Promise<void> {
  if (raw) {
    const row = await RefreshToken.findOne({ tokenHash: sha256(raw) }).lean();
    if (row) await revokeFamily(row.familyId);
  }
  clearRefreshCookie(res, realm);
}

export async function changePassword(userId: string, current: string, next: string): Promise<void> {
  const user = await User.findById(userId).lean();
  if (!user?.passwordHash) throw Errors.forbidden();
  if (!(await bcrypt.compare(current, user.passwordHash))) throw Errors.badRequest('Current password is wrong');
  await User.updateOne({ _id: userId }, { $set: { passwordHash: await bcrypt.hash(next, BCRYPT_COST), mustChangePassword: false } });
  await revokeAllForUser(userId); // other devices must log in again; the caller gets a fresh session
}

export async function resetPassword(phone: string, code: string, newPassword: string): Promise<void> {
  await verifyOtp(phone, 'password_reset', code);
  const user = await User.findOne({ accountType: 'business', phone }).lean();
  if (!user) throw new AppError(400, 'OTP_INVALID', 'Wrong code');
  await User.updateOne(
    { _id: user._id },
    { $set: { passwordHash: await bcrypt.hash(newPassword, BCRYPT_COST), mustChangePassword: false, phoneVerifiedAt: user.phoneVerifiedAt ?? clock.now() } },
  );
  await revokeAllForUser(String(user._id));
}

export async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, BCRYPT_COST);
}

export { cookieName };
