import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import { env, isTest } from '../config/env';
import { Errors } from '../lib/errors';
import { getRedis } from '../lib/redis';

function store(prefix: string) {
  if (env.RATE_LIMIT_STORE !== 'redis' || isTest) return undefined; // in-memory store
  const redis = getRedis();
  return new RedisStore({
    prefix: `rl:${prefix}:`,
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<RedisReply>,
  });
}

function limiter(prefix: string, windowMs: number, limit: number, extra: Partial<Parameters<typeof rateLimit>[0]> = {}): RequestHandler {
  return rateLimit({
    windowMs,
    limit: isTest ? 10_000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: store(prefix),
    handler: (_req, _res, next) => next(Errors.rateLimited()),
    ...extra,
  });
}

/** Per IP. Per-phone OTP limits live in the auth service. */
export const otpLimiter = limiter('otp', 10 * 60_000, 20);
export const loginLimiter = limiter('login', 10 * 60_000, 30);
/** Per account: 10 wrong passwords in 15 minutes locks that login for the rest of the window, whatever the IP. */
export const loginAccountLimiter = limiter('login-acct', 15 * 60_000, 10, {
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `acct:${String((req.body as { identifier?: unknown } | undefined)?.identifier ?? '').trim().toLowerCase()}`,
});
export const bookingLimiter = limiter('booking', 10 * 60_000, 60);
