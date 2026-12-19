import type { AccountType, Role } from '@salonos/shared';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { Errors } from '../lib/errors';

export interface AuthContext {
  userId: string;
  role: Role;
  accountType: AccountType;
  /** hint only: salon access is always re-checked in the database */
  salonId: string | null;
  staffId: string | null;
}

interface AccessClaims {
  sub: string;
  role: Role;
  acc: AccountType;
  sid?: string | null;
  stf?: string | null;
}

export const ACCESS_TTL_SECONDS = 15 * 60;

export function signAccessToken(ctx: AuthContext): string {
  const claims: AccessClaims = { sub: ctx.userId, role: ctx.role, acc: ctx.accountType, sid: ctx.salonId, stf: ctx.staffId };
  return jwt.sign(claims, env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: ACCESS_TTL_SECONDS, issuer: 'salonos' });
}

function readToken(req: Request): AuthContext | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const c = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'salonos' }) as AccessClaims;
    return { userId: c.sub, role: c.role, accountType: c.acc, salonId: c.sid ?? null, staffId: c.stf ?? null };
  } catch {
    throw Errors.unauthenticated('Your session has expired. Please log in again.');
  }
}

/** Requires a valid access token. */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const ctx = readToken(req);
  if (!ctx) throw Errors.unauthenticated();
  req.auth = ctx;
  next();
}

/** Reads the token if present; public routes still work without one. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  try {
    const ctx = readToken(req);
    if (ctx) req.auth = ctx;
  } catch {
    // an expired token on a public route is ignored
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) throw Errors.unauthenticated();
    if (!roles.includes(req.auth.role)) throw Errors.forbidden();
    next();
  };
}

/** Shorthands used by route files. */
export const customerOnly = [authenticate, requireRole('customer')];
export const businessOnly = [authenticate, requireRole('owner', 'staff', 'admin')];
export const ownerOnly = [authenticate, requireRole('owner', 'admin')];
export const adminOnly = [authenticate, requireRole('admin')];
