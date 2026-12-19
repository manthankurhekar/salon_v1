import type { AuthRealm, AuthResponse, AuthUser } from '@salonos/shared';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { isProd } from '../../config/env';
import { clock } from '../../lib/clock';
import { ACCESS_TTL_SECONDS, signAccessToken } from '../../middleware/auth';
import type { UserDoc } from '../users/user.model';
import { RefreshToken } from './refreshToken.model';

export const REFRESH_TTL_DAYS = 30;
/** Two tabs refreshing at once: within this window an already-rotated token gets "retry", not a sign-out. */
export const REFRESH_GRACE_MS = 20_000;
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export function cookieName(realm: AuthRealm): string {
  return `sos_rt_${realm}`;
}

export function realmOf(user: Pick<UserDoc, 'accountType'>): AuthRealm {
  return user.accountType === 'customer' ? 'customer' : 'business';
}

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

export function toAuthUser(u: UserDoc): AuthUser {
  return {
    id: String(u._id),
    accountType: u.accountType,
    role: u.role,
    name: u.name ?? '',
    phone: u.phone,
    email: u.email ?? null,
    salonId: u.salonId ? String(u.salonId) : null,
    staffId: u.staffId ? String(u.staffId) : null,
    consent: { whatsapp: !!u.consent?.whatsapp?.granted, sms: !!u.consent?.sms?.granted },
    mustChangePassword: !!u.mustChangePassword,
  };
}

export function setRefreshCookie(res: Response, realm: AuthRealm, token: string): void {
  res.cookie(cookieName(realm), token, {
    httpOnly: true,
    // Secure only in production, so the demo also works from a phone over home Wi-Fi (plain http).
    secure: isProd,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    maxAge: REFRESH_TTL_DAYS * 24 * 3600 * 1000,
  });
}

export function clearRefreshCookie(res: Response, realm: AuthRealm): void {
  res.clearCookie(cookieName(realm), { path: REFRESH_COOKIE_PATH, httpOnly: true, sameSite: 'strict', secure: isProd });
}

/** Creates a refresh token row (new family unless given) + access token, sets the cookie. */
export async function issueSession(res: Response, user: UserDoc, familyId: string = randomUUID()): Promise<AuthResponse> {
  const realm = realmOf(user);
  const raw = randomBytes(32).toString('base64url');
  const now = clock.now();
  await RefreshToken.create({
    userId: user._id,
    realm,
    tokenHash: sha256(raw),
    familyId,
    expiresAt: new Date(now.getTime() + REFRESH_TTL_DAYS * 24 * 3600 * 1000),
  });
  setRefreshCookie(res, realm, raw);
  const authUser = toAuthUser(user);
  const accessToken = signAccessToken({
    userId: authUser.id,
    role: authUser.role,
    accountType: authUser.accountType,
    salonId: authUser.salonId,
    staffId: authUser.staffId,
  });
  return { accessToken, expiresIn: ACCESS_TTL_SECONDS, user: authUser };
}

export async function revokeFamily(familyId: string): Promise<void> {
  await RefreshToken.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: clock.now() } });
}

export async function revokeAllForUser(userId: string): Promise<void> {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: clock.now() } });
}
