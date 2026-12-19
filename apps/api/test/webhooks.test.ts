import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env';
import { verifyRazorpaySignature } from '../src/modules/notifications/webhooks.routes';
import { http } from './helpers';

const saved = { ...env };
afterEach(() => {
  Object.assign(env, saved);
});

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('hex');

describe('webhooks are off by default', () => {
  it('POST /webhooks/razorpay → 404', async () => {
    const r = await http().post('/api/v1/webhooks/razorpay').set('X-Razorpay-Signature', 'x').send({ event: 'payment.captured' });
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
  });

  it('GET and POST /webhooks/whatsapp → 404', async () => {
    const g = await http().get('/api/v1/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': '', 'hub.challenge': '1' });
    expect(g.status).toBe(404);
    const p = await http().post('/api/v1/webhooks/whatsapp').send({ object: 'whatsapp_business_account' });
    expect(p.status).toBe(404);
  });

  it('razorpay stays off when the provider is razorpay but no webhook secret is set', async () => {
    env.PAYMENTS_PROVIDER = 'razorpay';
    env.RAZORPAY_WEBHOOK_SECRET = '';
    expect((await http().post('/api/v1/webhooks/razorpay').send({})).status).toBe(404);
  });
});

describe('verifyRazorpaySignature', () => {
  const secret = 'whsec_test_123';
  const body = '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1","amount":59800}}}}';

  it('accepts the HMAC-SHA256 hex of the exact raw body (string or Buffer)', () => {
    expect(verifyRazorpaySignature(body, sign(body, secret), secret)).toBe(true);
    expect(verifyRazorpaySignature(Buffer.from(body), sign(body, secret), secret)).toBe(true);
  });

  it('rejects a wrong secret, a changed body, a short/garbage signature, or a missing one', () => {
    expect(verifyRazorpaySignature(body, sign(body, 'other'), secret)).toBe(false);
    expect(verifyRazorpaySignature(body.replace('59800', '1'), sign(body, secret), secret)).toBe(false);
    expect(verifyRazorpaySignature(body, 'abc', secret)).toBe(false);
    expect(verifyRazorpaySignature(body, undefined, secret)).toBe(false);
    expect(verifyRazorpaySignature(body, sign(body, secret), '')).toBe(false);
  });
});

describe('webhooks when enabled', () => {
  it('razorpay: 200 with a valid signature, 401 without', async () => {
    env.PAYMENTS_PROVIDER = 'razorpay';
    env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_123';
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1' } } } });
    const ok = await http()
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sign(body, 'whsec_test_123'))
      .send(body);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ received: true });

    const bad = await http().post('/api/v1/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sign(body, 'wrong')).send(body);
    expect(bad.status).toBe(401);
    const none = await http().post('/api/v1/webhooks/razorpay').set('Content-Type', 'application/json').send(body);
    expect(none.status).toBe(401);
  });

  it('whatsapp: GET echoes hub.challenge for the right verify token, 403 otherwise; POST is acknowledged', async () => {
    env.WHATSAPP_ENABLED = true;
    env.WHATSAPP_TOKEN = 'verify-me-token';
    const ok = await http().get('/api/v1/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-me-token', 'hub.challenge': '1158201444' });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('1158201444');

    const wrong = await http().get('/api/v1/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'nope', 'hub.challenge': '1' });
    expect(wrong.status).toBe(403);

    const post = await http().post('/api/v1/webhooks/whatsapp').send({ object: 'whatsapp_business_account', entry: [] });
    expect(post.status).toBe(200);
    expect(post.body).toEqual({ received: true });
  });
});
