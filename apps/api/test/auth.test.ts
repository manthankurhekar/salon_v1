import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConsentLog, OtpChallenge, User } from '../src/models';
import { bearer, freezeTime, http, uniquePhone } from './helpers';

afterEach(() => vi.restoreAllMocks());

function cookieOf(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const raw = res.headers['set-cookie'] as string[] | undefined;
  return raw?.find((c) => c.startsWith(`${name}=`))?.split(';')[0];
}

async function otp(phone: string, purpose = 'login'): Promise<string> {
  const r = await http().post('/api/v1/auth/otp/request').send({ phone, purpose });
  expect(r.status).toBe(200);
  expect(r.body.devCode).toMatch(/^\d{6}$/);
  return r.body.devCode;
}

describe('customer OTP login', () => {
  it('creates the account on first login, saves consent and logs it, sets the refresh cookie', async () => {
    const phone = uniquePhone();
    const code = await otp(phone.slice(3)); // 10-digit form is accepted and normalised
    const r = await http().post('/api/v1/auth/otp/verify').send({ phone, code, name: 'Neha R.', consent: { whatsapp: true, sms: false } });
    expect(r.status).toBe(200);
    expect(r.body.accessToken).toBeTruthy();
    expect(r.body.user).toMatchObject({ role: 'customer', accountType: 'customer', phone, name: 'Neha R.', consent: { whatsapp: true, sms: false } });
    expect(cookieOf(r, 'sos_rt_customer')).toBeTruthy();
    expect(r.headers['set-cookie']![0]).toMatch(/HttpOnly/i);
    expect(await ConsentLog.countDocuments({ phone, channel: 'whatsapp', granted: true })).toBe(1);
    // the code can't be reused
    const again = await http().post('/api/v1/auth/otp/verify').send({ phone, code });
    expect(again.status).toBe(400);
  });

  it('logs the same person in again without creating a second account', async () => {
    const phone = uniquePhone();
    await http().post('/api/v1/auth/otp/verify').send({ phone, code: await otp(phone) });
    freezeTime(new Date(Date.now() + 60_000)); // past the 30 s resend wait
    await http().post('/api/v1/auth/otp/verify').send({ phone, code: await otp(phone) });
    expect(await User.countDocuments({ accountType: 'customer', phone })).toBe(1);
  });

  it('rejects a wrong code and stops after 5 tries, even when guesses arrive at the same time', async () => {
    const phone = uniquePhone();
    const code = await otp(phone);
    const wrong = code === '000000' ? '111111' : '000000';
    const results = await Promise.all(Array.from({ length: 20 }, () => http().post('/api/v1/auth/otp/verify').send({ phone, code: wrong })));
    expect(results.every((r) => r.status === 400 || r.status === 429)).toBe(true);
    const ch = await OtpChallenge.findOne({ phone }).lean();
    expect(ch!.attempts).toBeLessThanOrEqual(5);
    const right = await http().post('/api/v1/auth/otp/verify').send({ phone, code });
    expect(right.status).toBe(429);
    expect(right.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
  });

  it('makes you wait 30 seconds before a new code', async () => {
    const phone = uniquePhone();
    await otp(phone);
    const r = await http().post('/api/v1/auth/otp/request').send({ phone });
    expect(r.status).toBe(429);
  });

  it('rejects bad phones and unknown fields', async () => {
    expect((await http().post('/api/v1/auth/otp/request').send({ phone: '12345' })).status).toBe(400);
    const r = await http().post('/api/v1/auth/otp/request').send({ phone: uniquePhone(), $where: '1' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('owner sign-up, login, refresh, reset', () => {
  it('registers an owner only with a valid phone OTP, then logs in by email or phone', async () => {
    const phone = uniquePhone();
    const email = `priya${Date.now()}@example.com`;
    const bad = await http().post('/api/v1/auth/owner/register').send({ name: 'Priya', phone, email, password: 'secret-pass-1', otpCode: '123456' });
    expect(bad.status).toBe(400);
    const otpCode = await otp(phone, 'owner_signup');
    const ok = await http().post('/api/v1/auth/owner/register').send({ name: 'Priya', phone, email, password: 'secret-pass-1', otpCode });
    expect(ok.status).toBe(201);
    expect(ok.body.user).toMatchObject({ role: 'owner', accountType: 'business', salonId: null });

    const byEmail = await http().post('/api/v1/auth/login').send({ identifier: email.toUpperCase(), password: 'secret-pass-1' });
    expect(byEmail.status).toBe(200);
    const byPhone = await http().post('/api/v1/auth/login').send({ identifier: phone.slice(3), password: 'secret-pass-1' });
    expect(byPhone.status).toBe(200);
    expect(cookieOf(byPhone, 'sos_rt_business')).toBeTruthy();
    const wrong = await http().post('/api/v1/auth/login').send({ identifier: email, password: 'nope-nope' });
    expect(wrong.status).toBe(401);

    // a second sign-up with the same phone is refused before any code is sent
    const dup = await http().post('/api/v1/auth/otp/request').send({ phone, purpose: 'owner_signup' });
    expect(dup.status).toBe(409);
  });

  it('rotates the refresh token, tolerates a two-tab race, and signs the family out on late reuse', async () => {
    const phone = uniquePhone();
    const login = await http().post('/api/v1/auth/otp/verify').send({ phone, code: await otp(phone) });
    const first = cookieOf(login, 'sos_rt_customer')!;

    const r1 = await http().post('/api/v1/auth/refresh').set('Cookie', first).send({ realm: 'customer' });
    expect(r1.status).toBe(200);
    const second = cookieOf(r1, 'sos_rt_customer')!;
    expect(second).not.toBe(first);

    // the other tab uses the old cookie a moment later → "retry", not a sign-out
    const race = await http().post('/api/v1/auth/refresh').set('Cookie', first).send({ realm: 'customer' });
    expect(race.status).toBe(409);
    expect(race.body.error.code).toBe('REFRESH_RACE');

    // long after, the old cookie shows up again → whole family revoked, even the newest token stops working
    freezeTime(new Date(Date.now() + 5 * 60_000));
    const late = await http().post('/api/v1/auth/refresh').set('Cookie', first).send({ realm: 'customer' });
    expect(late.status).toBe(401);
    const newest = await http().post('/api/v1/auth/refresh').set('Cookie', second).send({ realm: 'customer' });
    expect(newest.status).toBe(401);
  });

  it('resets a forgotten password with an OTP', async () => {
    const phone = uniquePhone();
    const email = `reset${Date.now()}@example.com`;
    await http().post('/api/v1/auth/owner/register').send({ name: 'P', phone, email, password: 'old-password-1', otpCode: await otp(phone, 'owner_signup') });
    freezeTime(new Date(Date.now() + 60_000));
    const f = await http().post('/api/v1/auth/password/forgot').send({ phone });
    expect(f.status).toBe(200);
    const code = f.body.devCode as string;
    const r = await http().post('/api/v1/auth/password/reset').send({ phone, code, newPassword: 'new-password-2' });
    expect(r.status).toBe(204);
    expect((await http().post('/api/v1/auth/login').send({ identifier: email, password: 'new-password-2' })).status).toBe(200);
    expect((await http().post('/api/v1/auth/login').send({ identifier: email, password: 'old-password-1' })).status).toBe(401);
  });
});

describe('/me', () => {
  it('needs a token, and logs consent changes', async () => {
    expect((await http().get('/api/v1/me')).status).toBe(401);
    const phone = uniquePhone();
    const login = await http().post('/api/v1/auth/otp/verify').send({ phone, code: await otp(phone) });
    const token = login.body.accessToken as string;
    const me = await http().patch('/api/v1/me').set(bearer(token)).send({ name: 'Aarav K.', consent: { whatsapp: true, sms: true } });
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ name: 'Aarav K.', consent: { whatsapp: true, sms: true }, favouriteSalonIds: [] });
    expect(await ConsentLog.countDocuments({ phone })).toBe(2);
    expect((await http().get('/api/v1/me').set(bearer('garbage'))).status).toBe(401);
  });
});
