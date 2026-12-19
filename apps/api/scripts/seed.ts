/**
 * Demo data that matches the design screenshots. WIPES the local SalonOS database first.
 * Bookings are created through the real booking code (same engine, slot blocks, transactions),
 * with the clock moved to a fixed morning so today's day is fully bookable whatever time you run it.
 *
 *   pnpm seed
 */
import { addDaysToDate, todayIn, weekdayOf, zonedToUtc } from '@salonos/shared';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../src/config/env';
import { clock } from '../src/lib/clock';
import { randomBytes } from 'node:crypto';
import { connectOptionsFor, ensureIndexes } from '../src/lib/db';
import { InlineQueue, setQueue } from '../src/lib/queue';
import {
  Area, CommissionRule, Coupon, ListingProduct, Notification, Plan, Promotion, Review, Salon, SalonListing, Service, Staff, User,
} from '../src/models';
import { completeBooking, startBooking } from '../src/modules/appointments/appointment.service';
import { createAppointment } from '../src/modules/appointments/booking.service';

const TZ = 'Asia/Kolkata';
const LOCAL = ['127.0.0.1', 'localhost'].includes(new URL(env.MONGO_URL.replace('mongodb://', 'http://')).hostname);
/** Local demo: easy passwords. A hosted database is on the internet, so it gets random ones (printed once). */
const pick = (easy: string) => (LOCAL ? easy : randomBytes(9).toString('base64url'));
const PW = { owner: pick('salon1234'), staff: pick('staff1234'), admin: pick('admin1234') };
const realNow = new Date();
const TODAY = todayIn(TZ, realNow);
const at = (date: string, time: string) => zonedToUtc(date, time, TZ);
const setClock = (d: Date) => {
  clock.now = () => d;
};
const resetClock = () => {
  clock.now = () => new Date();
};
const allWeek = [0, 1, 2, 3, 4, 5, 6];
const point = (lat: number, lng: number) => ({ type: 'Point' as const, coordinates: [lng, lat] });

const AREAS: Array<[string, string, number, number]> = [
  ['Bandra West', 'Mumbai', 19.0596, 72.8295],
  ['Khar West', 'Mumbai', 19.0717, 72.8341],
  ['Santacruz West', 'Mumbai', 19.0843, 72.8371],
  ['Juhu', 'Mumbai', 19.1075, 72.8263],
  ['Andheri West', 'Mumbai', 19.1364, 72.8296],
  ['Powai', 'Mumbai', 19.1176, 72.906],
  ['Lower Parel', 'Mumbai', 18.9949, 72.8256],
  ['Colaba', 'Mumbai', 18.9067, 72.8147],
  ['Koregaon Park', 'Pune', 18.5362, 73.894],
  ['Baner', 'Pune', 18.559, 73.7868],
  ['Indiranagar', 'Bengaluru', 12.9784, 77.6408],
  ['Koramangala', 'Bengaluru', 12.9352, 77.6245],
];

interface SalonSeed {
  name: string;
  slug: string;
  area: string;
  line1: string;
  lat: number;
  lng: number;
  categories: string[];
  description: string;
  services: Array<[string, string, number, number]>; // name, category, minutes, rupees
  stylists: Array<{ name: string; title: string; does: string[]; off: number; brk: [string, string] }>;
  rating: number[];
}

const SALONS: SalonSeed[] = [
  {
    name: 'Luxe & Co. Studio', slug: 'luxe-co-studio-bandra-west', area: 'Bandra West', line1: 'Hill Road', lat: 19.0544, lng: 72.8296,
    categories: ['Haircut', 'Beard', 'Facial', 'Hair Spa'],
    description: 'A calm, modern studio for cuts, grooming and skin care on Hill Road.',
    services: [['Haircut', 'Haircut', 45, 399], ['Beard trim', 'Beard', 20, 199], ['Facial', 'Facial', 50, 799], ['Hair spa', 'Hair Spa', 60, 899]],
    stylists: [
      { name: 'Rohan', title: 'Senior stylist', does: ['Haircut', 'Beard trim'], off: 2, brk: ['14:00', '14:30'] },
      { name: 'Meera', title: 'Skin & hair specialist', does: ['Haircut', 'Facial', 'Hair spa'], off: 3, brk: ['13:30', '14:00'] },
      { name: 'Imran', title: 'Barber', does: ['Haircut', 'Beard trim', 'Hair spa'], off: 1, brk: ['15:00', '15:30'] },
    ],
    rating: [5, 5, 5, 4, 5, 5, 4, 5, 5, 5, 5, 4, 5, 5, 5, 5, 4, 5, 5, 5],
  },
  {
    name: 'The Barber Room', slug: 'the-barber-room-bandra-west', area: 'Bandra West', line1: 'Linking Road', lat: 19.0662, lng: 72.8367,
    categories: ['Haircut', 'Beard', 'Grooming'],
    description: 'Classic barbering: sharp fades, hot-towel shaves and beard care.',
    services: [['Haircut', 'Haircut', 30, 249], ['Beard trim', 'Beard', 15, 149], ['Hot towel shave', 'Beard', 30, 299], ['Grooming combo', 'Grooming', 60, 599]],
    stylists: [
      { name: 'Aamir', title: 'Master barber', does: ['Haircut', 'Beard trim', 'Hot towel shave', 'Grooming combo'], off: 1, brk: ['14:00', '14:30'] },
      { name: 'Joseph', title: 'Barber', does: ['Haircut', 'Beard trim', 'Hot towel shave'], off: 4, brk: ['13:00', '13:30'] },
    ],
    rating: [5, 4, 5, 5, 4, 5, 4, 5, 4, 5],
  },
  {
    name: 'Glow Unisex Salon', slug: 'glow-unisex-salon-khar-west', area: 'Khar West', line1: '14th Road', lat: 19.0748, lng: 72.8362,
    categories: ['Hair Spa', 'Facial', 'Haircut', 'Hair Styling'],
    description: 'Unisex salon known for hair spa rituals and glow facials.',
    services: [['Hair spa', 'Hair Spa', 60, 999], ['Glow facial', 'Facial', 60, 1199], ['Haircut', 'Haircut', 45, 449], ['Blow dry', 'Hair Styling', 30, 499]],
    stylists: [
      { name: 'Sana', title: 'Spa therapist', does: ['Hair spa', 'Glow facial'], off: 2, brk: ['14:00', '14:30'] },
      { name: 'Kabir', title: 'Stylist', does: ['Haircut', 'Blow dry', 'Hair spa'], off: 3, brk: ['13:30', '14:00'] },
    ],
    rating: [5, 5, 4, 5, 4, 5, 5, 4, 5],
  },
  {
    name: 'Mane Street', slug: 'mane-street-santacruz-west', area: 'Santacruz West', line1: 'SV Road', lat: 19.0822, lng: 72.8397,
    categories: ['Haircut', 'Hair Styling'],
    description: 'Colour, cuts and styling by a young, friendly team.',
    services: [['Haircut', 'Haircut', 45, 349], ['Hair styling', 'Hair Styling', 30, 399], ['Hair spa', 'Hair Spa', 60, 799]],
    stylists: [{ name: 'Tara', title: 'Stylist', does: ['Haircut', 'Hair styling', 'Hair spa'], off: 1, brk: ['14:00', '14:30'] }],
    rating: [4, 5, 4, 4, 5],
  },
  {
    name: 'Urban Trim', slug: 'urban-trim-andheri-west', area: 'Andheri West', line1: 'Lokhandwala Complex', lat: 19.1384, lng: 72.8296,
    categories: ['Haircut', 'Beard', 'Grooming'],
    description: 'Quick, reliable grooming near Lokhandwala.',
    services: [['Haircut', 'Haircut', 30, 199], ['Beard trim', 'Beard', 15, 99], ['Grooming combo', 'Grooming', 45, 349]],
    stylists: [{ name: 'Vijay', title: 'Barber', does: ['Haircut', 'Beard trim', 'Grooming combo'], off: 2, brk: ['14:00', '14:30'] }],
    rating: [4, 4, 5, 4],
  },
  {
    name: 'Serene Spa & Salon', slug: 'serene-spa-salon-juhu', area: 'Juhu', line1: 'Juhu Tara Road', lat: 19.1016, lng: 72.8265,
    categories: ['Facial', 'Hair Spa'],
    description: 'Quiet spa near the beach for facials and long hair rituals.',
    services: [['Facial', 'Facial', 50, 899], ['Hair spa', 'Hair Spa', 75, 1299]],
    stylists: [{ name: 'Leela', title: 'Therapist', does: ['Facial', 'Hair spa'], off: 1, brk: ['13:00', '13:30'] }],
    rating: [5, 5, 4, 5, 5, 5],
  },
];

const REVIEW_TEXTS = [
  'Great haircut, very clean place.', 'Rohan knows exactly what he is doing.', 'On time and friendly staff.',
  'Loved the facial, skin feels fresh.', 'Booking was super easy.', 'Bit of a wait but worth it.',
  'Best beard trim in Bandra.', 'Calm music, good coffee, great cut.', null, null,
];
const CUSTOMER_NAMES = ['Aarav K.', 'Neha R.', 'Sameer P.', 'Ishaan M.', 'Kavya S.', 'Riya D.', 'Arjun T.', 'Diya G.', 'Kabir N.', 'Ananya B.', 'Rahul V.', 'Pooja J.'];

function keywords(name: string, services: string[], categories: string[]): string[] {
  const words = [name, ...services, ...categories].join(' ').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  return [...new Set(words)];
}

async function main(): Promise<void> {
  const host = new URL(env.MONGO_URL.replace('mongodb://', 'http://')).hostname;
  if (!LOCAL && process.env.SEED_ALLOW_REMOTE !== 'yes') {
    throw new Error(`Refusing to wipe a non-local database (${host}). To seed it anyway: SEED_ALLOW_REMOTE=yes`);
  }
  if (!LOCAL) console.log(`Seeding the REMOTE database at ${host} (everything in it is deleted first)`);
  await mongoose.connect(env.MONGO_URL, { autoIndex: false, autoCreate: false, ...connectOptionsFor(env.MONGO_URL) });
  await mongoose.connection.dropDatabase();
  await ensureIndexes();
  setQueue(new InlineQueue()); // no real messages for demo data
  console.log(`Seeding SalonOS demo data for ${TODAY} (IST)…`);

  await Area.insertMany(AREAS.map(([name, city, lat, lng], i) => ({ name, city, location: point(lat, lng), sortOrder: i })));

  const [free, pro] = await Plan.insertMany([
    { code: 'free', name: 'Free', pricePaise: 0, period: 'monthly', trialDays: 0, sortOrder: 1, features: { maxStaff: 3, maxServices: 20, onlineBooking: true, whatsappReminders: false, premiumAnalytics: false, featuredSlots: 0 } },
    { code: 'pro', name: 'Pro', pricePaise: 99900, period: 'monthly', trialDays: 14, sortOrder: 2, features: { maxStaff: 10, maxServices: 100, onlineBooking: true, whatsappReminders: true, premiumAnalytics: true, featuredSlots: 1 } },
    { code: 'business', name: 'Business', pricePaise: 249900, period: 'monthly', trialDays: 14, sortOrder: 3, features: { maxStaff: 50, maxServices: 500, onlineBooking: true, whatsappReminders: true, premiumAnalytics: true, featuredSlots: 3 } },
  ]);
  const [featured30] = await ListingProduct.insertMany([
    { code: 'featured_30d', name: 'Featured listing · 30 days', kind: 'featured', placement: 'home_popular', pricePaise: 149900, durationDays: 30 },
    { code: 'featured_7d', name: 'Featured listing · 7 days', kind: 'featured', placement: 'home_popular', pricePaise: 49900, durationDays: 7 },
    { code: 'premium_30d', name: 'Premium listing · 30 days', kind: 'premium', placement: 'search_top', pricePaise: 99900, durationDays: 30 },
  ]);
  await CommissionRule.create({ scope: 'global', source: 'online', type: 'percent', valueBps: 500, capPaise: 10000, effectiveFrom: new Date('2026-01-01') });
  await Coupon.create({ code: 'FIRST20', type: 'percent', valueBps: 2000, maxDiscountPaise: 20000, firstBookingOnly: true, validFrom: '2026-01-01', validTo: '2027-12-31' });
  await Promotion.create({ label: 'Special offer', title: '20% off your first booking', subtitle: 'Use code FIRST20 at checkout', couponCode: 'FIRST20', validFrom: '2026-01-01', validTo: '2027-12-31' });

  const pw = (s: string) => bcrypt.hashSync(s, 10);
  await User.create({ accountType: 'business', role: 'admin', name: 'Platform Admin', phone: '+919876500000', email: 'admin@salonos.dev', passwordHash: pw(PW.admin), phoneVerifiedAt: realNow });

  const customers = await User.insertMany(
    CUSTOMER_NAMES.map((name, i) => ({
      accountType: 'customer', role: 'customer', name, phone: `+9198200000${String(i + 10).padStart(2, '0')}`, phoneVerifiedAt: realNow,
      consent: { whatsapp: { granted: i % 3 !== 2, at: realNow, source: 'seed' }, sms: { granted: false, at: null, source: null } },
    })),
  );

  const created: Record<string, { salonId: string; services: Record<string, string>; stylists: Record<string, string> }> = {};
  for (const [si, s] of SALONS.entries()) {
    const isLuxe = si === 0;
    const owner = await User.create({
      accountType: 'business', role: 'owner', name: isLuxe ? 'Priya Shah' : `${s.name} Owner`,
      phone: `+9198765000${String(si + 1).padStart(2, '0')}`, email: isLuxe ? 'priya@salonos.dev' : `owner${si + 1}@salonos.dev`,
      passwordHash: pw(PW.owner), phoneVerifiedAt: realNow,
    });
    const ratings = s.rating;
    const salon = await Salon.create({
      ownerId: owner._id, name: s.name, slug: s.slug, description: s.description, phone: `+91222600${String(si).padStart(4, '0')}`,
      address: { line1: s.line1, area: s.area, city: 'Mumbai', state: 'Maharashtra', pincode: '400050' },
      location: point(s.lat, s.lng),
      openingHours: allWeek.map((day) => ({ day, open: '10:00', close: '21:00', closed: false })),
      holidays: [{ date: '2026-12-25', reason: 'Christmas' }],
      settings: { bufferAfterMin: 0, minLeadTimeMin: 30, maxAdvanceDays: 30, autoConfirmOnline: true, approvalTimeoutMin: 24 * 60, cancellationWindowMin: 120, gstRateBps: isLuxe ? 1800 : 0 },
      categories: s.categories,
      searchKeywords: keywords(s.name, s.services.map((x) => x[0]), s.categories),
      priceFromPaise: Math.min(...s.services.map((x) => x[3])) * 100,
      ratingAvg: Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10,
      ratingCount: ratings.length,
      status: 'active',
      subscription: isLuxe
        ? { planId: pro!._id, status: 'trial', currentPeriodEnd: new Date(realNow.getTime() + 14 * 86_400_000) }
        : { planId: free!._id, status: 'active', currentPeriodEnd: null },
      listing: isLuxe ? { featuredUntil: new Date(realNow.getTime() + 30 * 86_400_000), premiumUntil: null } : { featuredUntil: null, premiumUntil: null },
      invoicePrefix: s.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(),
    });
    await User.updateOne({ _id: owner._id }, { $set: { salonId: salon._id } });
    if (isLuxe) {
      await SalonListing.create({ salonId: salon._id, productId: featured30!._id, kind: 'featured', startsAt: realNow, endsAt: salon.listing!.featuredUntil ?? undefined, pricePaise: 149900 });
    }
    const svcDocs = await Service.insertMany(
      s.services.map(([name, category, durationMin, rupees], i) => ({ salonId: salon._id, name, category, durationMin, pricePaise: rupees * 100, sortOrder: i + 1 })),
    );
    const svcByName = Object.fromEntries(svcDocs.map((d) => [d.name, String(d._id)]));
    const stylistIds: Record<string, string> = {};
    for (const [i, st] of s.stylists.entries()) {
      const staff = await Staff.create({
        salonId: salon._id, name: st.name, initials: st.name[0]!.toUpperCase(), title: st.title,
        serviceIds: st.does.map((n) => svcByName[n]!),
        workingHours: allWeek.map((day) => ({ day, start: '10:00', end: '21:00', off: day === st.off })),
        breaks: [{ days: allWeek, start: st.brk[0], end: st.brk[1], label: 'Lunch' }],
        displayOrder: i + 1,
      });
      stylistIds[st.name] = String(staff._id);
      if (isLuxe) {
        const u = await User.create({
          accountType: 'business', role: 'staff', name: st.name, phone: `+9198765001${i + 1}`, email: `${st.name.toLowerCase()}@salonos.dev`,
          passwordHash: pw(PW.staff), salonId: salon._id, staffId: staff._id, mustChangePassword: false,
        });
        await Staff.updateOne({ _id: staff._id }, { $set: { userId: u._id, phone: u.phone } });
      }
    }
    await Review.insertMany(
      ratings.map((rating, i) => ({
        salonId: salon._id, userId: customers[i % customers.length]!._id, authorName: CUSTOMER_NAMES[i % CUSTOMER_NAMES.length],
        rating, text: REVIEW_TEXTS[i % REVIEW_TEXTS.length], createdAt: new Date(realNow.getTime() - (i + 1) * 2 * 86_400_000),
      })),
    );
    created[s.slug] = { salonId: String(salon._id), services: svcByName, stylists: stylistIds };
  }

  // ---------- bookings at Luxe, through the real booking code ----------
  const luxe = created['luxe-co-studio-bandra-west']!;
  const S = luxe.services;
  const R = luxe.stylists;
  const book = async (
    date: string, time: string, stylist: string, services: string[], who: { name: string; phone?: string; userIdx?: number }, source: 'online' | 'walkin' | 'owner',
  ) => {
    const user = who.userIdx !== undefined ? customers[who.userIdx]! : null;
    try {
      const { appointment } = await createAppointment({
        salonId: luxe.salonId, serviceIds: services.map((n) => S[n]!), stylist: R[stylist]!, startAt: at(date, time), source,
        customer: { name: user?.name ?? who.name, phone: user?.phone ?? who.phone ?? null, userId: user ? String(user._id) : null },
        actorUserId: null,
      });
      return appointment;
    } catch (e) {
      console.warn(`  skipped ${date} ${time} ${stylist}: ${(e as Error).message}`);
      return null;
    }
  };

  // history: the last 14 days, all completed
  for (let d = 14; d >= 1; d--) {
    const date = addDaysToDate(TODAY, -d);
    setClock(at(date, '08:00'));
    const plan: Array<[string, string, string[], number]> = [
      ['10:30', 'Rohan', ['Haircut'], d % 12],
      ['12:00', 'Meera', ['Facial'], (d + 3) % 12],
      ['16:00', 'Imran', ['Haircut', 'Beard trim'], (d + 6) % 12],
      ...(d % 2 === 0 ? ([['18:00', 'Meera', ['Hair spa'], (d + 1) % 12]] as Array<[string, string, string[], number]>) : []),
    ];
    const made = [];
    for (const [time, st, svcs, ci] of plan) {
      const off = SALONS[0]!.stylists.find((x) => x.name === st)!.off;
      if (weekdayOf(date) !== off && (d + ['Rohan', 'Meera', 'Imran'].indexOf(st)) % 7 !== 0) made.push(await book(date, time, st, svcs, { name: '', userIdx: ci }, d % 3 === 0 ? 'walkin' : 'online'));
    }
    setClock(at(date, '21:30'));
    for (const a of made) if (a) await completeBooking(String(a._id), { userId: null, role: 'owner' }, { salonId: luxe.salonId });
  }

  // today (matches the dashboard design), created as if it were 08:00
  setClock(at(TODAY, '08:00'));
  const today = [
    await book(TODAY, '10:00', 'Rohan', ['Beard trim'], { name: 'Karan' }, 'walkin'),
    await book(TODAY, '11:00', 'Rohan', ['Haircut', 'Beard trim'], { name: '', userIdx: 0 }, 'online'),
    await book(TODAY, '11:45', 'Imran', ['Haircut', 'Beard trim'], { name: 'Vikram S.', phone: '+919820011111' }, 'walkin'),
    await book(TODAY, '13:00', 'Rohan', ['Haircut'], { name: '', userIdx: 2 }, 'online'),
    await book(TODAY, '16:30', 'Meera', ['Hair spa'], { name: '', userIdx: 4 }, 'online'),
    await book(TODAY, '18:00', 'Imran', ['Haircut'], { name: 'Dev', phone: '+919820022222' }, 'walkin'),
    await book(TODAY, '19:00', 'Meera', ['Facial'], { name: '', userIdx: 5 }, 'online'),
  ];
  // one request waiting for approval (tomorrow, so it stays pending during the demo)
  await Salon.updateOne({ _id: luxe.salonId }, { $set: { 'settings.autoConfirmOnline': false } });
  await book(addDaysToDate(TODAY, 1), '12:00', 'Meera', ['Facial'], { name: '', userIdx: 1 }, 'online');
  await Salon.updateOne({ _id: luxe.salonId }, { $set: { 'settings.autoConfirmOnline': true } });
  // a few for tomorrow
  await book(addDaysToDate(TODAY, 1), '10:30', 'Rohan', ['Haircut'], { name: '', userIdx: 3 }, 'online');
  await book(addDaysToDate(TODAY, 1), '16:00', 'Imran', ['Haircut', 'Beard trim'], { name: '', userIdx: 6 }, 'online');

  // move today's bookings forward to match the real time of day
  resetClock();
  for (const a of today) {
    if (!a) continue;
    if (a.endAt.getTime() <= realNow.getTime()) await completeBooking(String(a._id), { userId: null, role: 'owner' }, { salonId: luxe.salonId });
    else if (a.startAt.getTime() <= realNow.getTime()) await startBooking(String(a._id), { userId: null, role: 'owner' }, { salonId: luxe.salonId });
  }

  // demo data must not send messages later
  await Notification.updateMany({ status: 'queued' }, { $set: { status: 'skipped', error: 'seed data' } });

  console.log(`
Done. Logins${LOCAL ? ' (local demo only)' : ' (save these now: they are random and not shown again)'}:
  Owner   priya@salonos.dev  (or 9876500001)  password ${PW.owner}   → /biz
  Staff   rohan@salonos.dev  (or 9876500011)  password ${PW.staff}   → /biz (Rohan's own calendar)
  Admin   admin@salonos.dev                   password ${PW.admin}   → API /admin/*
  Customer: any Indian mobile → the login code is shown on screen (dev or DEMO_MODE).
            Seeded customer with history: 9820000010 (Aarav K.)
`);
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
