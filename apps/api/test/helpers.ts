import { zonedToUtc } from '@salonos/shared';
import type { Express } from 'express';
import supertest from 'supertest';
import { vi } from 'vitest';
import { createApp } from '../src/app';
import { clock } from '../src/lib/clock';
import { signAccessToken } from '../src/middleware/auth';
import { Salon, Service, Staff, User } from '../src/models';

let app: Express | null = null;
export function http() {
  if (!app) app = createApp();
  return supertest(app);
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

// Unique within this test process even when many are created at the same millisecond.
const phoneBase = Math.floor(Math.random() * 90000) + 10000;
let phoneSeq = 0;
/** A unique valid Indian mobile per call: +919<5 random digits><4-digit counter> */
export function uniquePhone(): string {
  phoneSeq += 1;
  return `+919${phoneBase}${String(phoneSeq).padStart(4, '0')}`;
}

/** Freeze "now" for services that use clock.now(). Returns the Date. */
export function freezeTime(iso: string | Date): Date {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  vi.spyOn(clock, 'now').mockReturnValue(d);
  return d;
}

export async function makeCustomer(opts: { name?: string; phone?: string; consent?: boolean } = {}) {
  const user = await User.create({
    accountType: 'customer',
    role: 'customer',
    name: opts.name ?? 'Aarav K.',
    phone: opts.phone ?? uniquePhone(),
    phoneVerifiedAt: new Date(),
    consent: opts.consent
      ? { whatsapp: { granted: true, at: new Date(), source: 'test' }, sms: { granted: true, at: new Date(), source: 'test' } }
      : undefined,
  });
  const token = signAccessToken({ userId: String(user._id), role: 'customer', accountType: 'customer', salonId: null, staffId: null });
  return { user, token, id: String(user._id) };
}

export async function makeOwner(opts: { name?: string; phone?: string; email?: string } = {}) {
  const user = await User.create({
    accountType: 'business',
    role: 'owner',
    name: opts.name ?? 'Priya S.',
    phone: opts.phone ?? uniquePhone(),
    email: opts.email ?? `owner${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`,
    passwordHash: '$2b$04$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv',
    phoneVerifiedAt: new Date(),
  });
  const token = signAccessToken({ userId: String(user._id), role: 'owner', accountType: 'business', salonId: null, staffId: null });
  return { user, token, id: String(user._id) };
}

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];

export interface SalonFixture {
  owner: Awaited<ReturnType<typeof makeOwner>>;
  salonId: string;
  slug: string;
  services: { haircut: string; beard: string; facial: string; hairSpa: string };
  stylists: { rohan: string; meera: string; imran: string };
  /** login for Rohan (role staff) */
  staffToken: string;
  staffUserId: string;
}

/**
 * The salon from the designs: Luxe & Co. Studio, open 10:00–21:00 every day (IST), with
 * Haircut 45 ₹399, Beard trim 20 ₹199, Facial 50 ₹799, Hair spa 60 ₹899 and stylists
 * Rohan (haircut, beard), Meera (haircut, facial, hair spa), Imran (haircut, beard, hair spa).
 * Override anything via opts.
 */
export async function makeSalonFixture(opts: { settings?: Record<string, unknown>; status?: 'draft' | 'active' } = {}): Promise<SalonFixture> {
  const owner = await makeOwner();
  const slug = `luxe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const salon = await Salon.create({
    ownerId: owner.user._id,
    name: 'Luxe & Co. Studio',
    slug,
    phone: '+912226000000',
    address: { line1: 'Hill Road', area: 'Bandra West', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' },
    location: { type: 'Point', coordinates: [72.8296, 19.0544] },
    openingHours: ALL_WEEK.map((day) => ({ day, open: '10:00', close: '21:00', closed: false })),
    status: opts.status ?? 'active',
    settings: { bufferAfterMin: 0, minLeadTimeMin: 30, maxAdvanceDays: 30, autoConfirmOnline: true, approvalTimeoutMin: 60, cancellationWindowMin: 120, gstRateBps: 0, ...(opts.settings ?? {}) },
    categories: ['Haircut', 'Beard', 'Facial', 'Hair Spa'],
    searchKeywords: ['luxe', 'co', 'studio', 'haircut', 'beard', 'trim', 'facial', 'hair', 'spa'],
    priceFromPaise: 19900,
    invoicePrefix: 'LUX',
  });
  await User.updateOne({ _id: owner.user._id }, { $set: { salonId: salon._id } });
  const svc = await Service.insertMany([
    { salonId: salon._id, name: 'Haircut', category: 'Haircut', durationMin: 45, pricePaise: 39900, sortOrder: 1 },
    { salonId: salon._id, name: 'Beard trim', category: 'Beard', durationMin: 20, pricePaise: 19900, sortOrder: 2 },
    { salonId: salon._id, name: 'Facial', category: 'Facial', durationMin: 50, pricePaise: 79900, sortOrder: 3 },
    { salonId: salon._id, name: 'Hair spa', category: 'Hair Spa', durationMin: 60, pricePaise: 89900, sortOrder: 4 },
  ]);
  const [haircut, beard, facial, hairSpa] = svc.map((s) => s._id);
  const hours = ALL_WEEK.map((day) => ({ day, start: '10:00', end: '21:00', off: false }));
  const [rohan, meera, imran] = await Staff.insertMany([
    { salonId: salon._id, name: 'Rohan', initials: 'R', serviceIds: [haircut, beard], workingHours: hours, displayOrder: 1 },
    { salonId: salon._id, name: 'Meera', initials: 'M', serviceIds: [haircut, facial, hairSpa], workingHours: hours, displayOrder: 2 },
    { salonId: salon._id, name: 'Imran', initials: 'I', serviceIds: [haircut, beard, hairSpa], workingHours: hours, displayOrder: 3 },
  ]);
  const staffUser = await User.create({
    accountType: 'business',
    role: 'staff',
    name: 'Rohan',
    phone: uniquePhone(),
    salonId: salon._id,
    staffId: rohan!._id,
    passwordHash: '$2b$04$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv',
  });
  await Staff.updateOne({ _id: rohan!._id }, { $set: { userId: staffUser._id } });
  const staffToken = signAccessToken({ userId: String(staffUser._id), role: 'staff', accountType: 'business', salonId: String(salon._id), staffId: String(rohan!._id) });
  const ownerToken = signAccessToken({ userId: owner.id, role: 'owner', accountType: 'business', salonId: String(salon._id), staffId: null });
  return {
    owner: { ...owner, token: ownerToken },
    salonId: String(salon._id),
    slug,
    services: { haircut: String(haircut), beard: String(beard), facial: String(facial), hairSpa: String(hairSpa) },
    stylists: { rohan: String(rohan!._id), meera: String(meera!._id), imran: String(imran!._id) },
    staffToken,
    staffUserId: String(staffUser._id),
  };
}

/** IST wall time → ISO string, e.g. ist('2026-12-20', '11:45') */
export function ist(date: string, time: string): string {
  return zonedToUtc(date, time, 'Asia/Kolkata').toISOString();
}
