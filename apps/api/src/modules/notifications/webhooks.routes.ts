import { createHmac, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { Errors } from '../../lib/errors';
import { ApiRouter, type Ctx } from '../../lib/http';
import { logger } from '../../lib/logger';

/** Webhooks are switched off unless their provider is configured. Read at request time. */
export function razorpayWebhookEnabled(): boolean {
  return env.PAYMENTS_PROVIDER === 'razorpay' && !!env.RAZORPAY_WEBHOOK_SECRET;
}
export function whatsappWebhookEnabled(): boolean {
  return env.WHATSAPP_ENABLED;
}

function sameText(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Razorpay: X-Razorpay-Signature = hex HMAC-SHA256 of the raw request body with the webhook secret. */
export function verifyRazorpaySignature(rawBody: Buffer | string, signature: string | null | undefined, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  return sameText(expected, signature.trim().toLowerCase());
}

/**
 * Optional `verify` hook for the app-wide `express.json()` so webhook routes keep their exact bytes:
 * `express.json({ limit: '100kb', verify: keepWebhookRawBody })`. (app.ts is not owned by this module.)
 */
export function keepWebhookRawBody(req: Request, _res: Response, buf: Buffer): void {
  if (req.originalUrl?.startsWith('/api/v1/webhooks/')) (req as Request & { rawBody?: Buffer }).rawBody = buf;
}

/**
 * The exact request bytes. express.raw() on the route gives a Buffer only if nothing parsed the body before;
 * the app-wide express.json() runs first today, so fall back to rawBody (see keepWebhookRawBody) and, last,
 * to the re-serialised JSON (matches Razorpay's compact JSON; may fail for other formatting).
 */
function rawBodyOf(req: Request): Buffer | null {
  if (Buffer.isBuffer(req.body)) return req.body;
  const saved = (req as Request & { rawBody?: unknown }).rawBody;
  if (Buffer.isBuffer(saved)) return saved;
  if (req.body && typeof req.body === 'object') return Buffer.from(JSON.stringify(req.body), 'utf8');
  return null;
}

/** 404 (same as an unknown route) while the webhook is switched off. */
function onlyWhen(enabled: () => boolean) {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    if (!enabled()) throw Errors.notFound('Route');
    next();
  };
}

const whatsappVerifyQuery = z.object({
  'hub.mode': z.string().max(50).optional(),
  'hub.verify_token': z.string().max(500).optional(),
  'hub.challenge': z.string().max(200).optional(),
});

const tag = 'Webhooks';

/** Provider webhooks (public, signature checked, off by default). */
export const webhooksRouter = new ApiRouter()
  .route({
    method: 'post',
    path: '/webhooks/razorpay',
    tag,
    summary: 'Razorpay events (off unless PAYMENTS_PROVIDER=razorpay and RAZORPAY_WEBHOOK_SECRET are set)',
    middleware: [onlyWhen(razorpayWebhookEnabled), express.raw({ type: 'application/json', limit: '1mb' })],
    handler: ({ req }: Ctx<object>) => {
      const raw = rawBodyOf(req);
      if (!raw || !verifyRazorpaySignature(raw, req.get('x-razorpay-signature'), env.RAZORPAY_WEBHOOK_SECRET)) {
        throw Errors.unauthenticated('Invalid webhook signature');
      }
      let event: unknown = null;
      try {
        event = (JSON.parse(raw.toString('utf8')) as { event?: unknown }).event ?? null;
      } catch {
        // signed but not JSON: still acknowledged
      }
      logger.info({ event }, 'Razorpay webhook received');
      return { received: true };
    },
  })
  .route({
    method: 'get',
    path: '/webhooks/whatsapp',
    tag,
    summary: "Meta webhook verification (hub.challenge); verify token = WHATSAPP_TOKEN. Off unless WHATSAPP_ENABLED",
    middleware: [onlyWhen(whatsappWebhookEnabled)],
    schemas: { query: whatsappVerifyQuery },
    handler: ({ query, res }: Ctx<{ query: typeof whatsappVerifyQuery }>) => {
      const token = query['hub.verify_token'] ?? '';
      const challenge = query['hub.challenge'];
      if (query['hub.mode'] === 'subscribe' && challenge && env.WHATSAPP_TOKEN && sameText(token, env.WHATSAPP_TOKEN)) {
        res.status(200).type('text/plain').send(challenge);
        return;
      }
      throw Errors.forbidden('Webhook verification failed');
    },
  })
  .route({
    method: 'post',
    path: '/webhooks/whatsapp',
    tag,
    summary: 'WhatsApp status/message events (stub, acknowledged only). Off unless WHATSAPP_ENABLED',
    middleware: [onlyWhen(whatsappWebhookEnabled)],
    handler: ({ req }: Ctx<object>) => {
      const body = (req.body ?? {}) as { object?: unknown; entry?: unknown };
      logger.info({ object: body.object, entries: Array.isArray(body.entry) ? body.entry.length : 0 }, 'WhatsApp webhook received');
      return { received: true };
    },
  });
