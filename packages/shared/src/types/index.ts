/**
 * Response shapes (DTOs) for every endpoint. The API returns exactly these; the web app consumes them.
 * Conventions: ids are strings; instants are UTC ISO strings; dates are salon-local "YYYY-MM-DD";
 * money is integer paise.
 */
import type {
  AccountType,
  AppointmentSource,
  AppointmentStatus,
  ErrorCode,
  InvoiceStatus,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  PaymentMethod,
  PaymentStatus,
  Role,
  SalonStatus,
  ServiceCategory,
  ServiceGender,
} from '../enums';

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; details?: unknown };
}

export interface Page<T> {
  items: T[];
  /** pass back as ?cursor= for the next page; null = no more */
  nextCursor: number | null;
}

// ---------------- auth ----------------
export interface ConsentState {
  whatsapp: boolean;
  sms: boolean;
}

export interface AuthUser {
  id: string;
  accountType: AccountType;
  role: Role;
  name: string;
  phone: string;
  email: string | null;
  salonId: string | null;
  staffId: string | null;
  consent: ConsentState;
  mustChangePassword: boolean;
}

export interface AuthResponse {
  accessToken: string;
  /** seconds until the access token expires */
  expiresIn: number;
  user: AuthUser;
}

export interface OtpRequestResponse {
  sent: true;
  /** seconds before another code can be requested */
  resendAfter: number;
  /** ONLY in development with the console OTP provider, so the demo works on a phone */
  devCode?: string;
}

export interface MeResponse extends AuthUser {
  favouriteSalonIds: string[];
}

// ---------------- lookup ----------------
export interface AreaDTO {
  id: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
}

export interface PromotionDTO {
  id: string;
  label: string;
  title: string;
  subtitle: string | null;
  couponCode: string | null;
}

// ---------------- salons ----------------
export interface OpeningHoursDay {
  day: number;
  open: string;
  close: string;
  closed: boolean;
}

export interface Holiday {
  date: string;
  reason: string | null;
}

export interface Address {
  line1: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
}

export interface SalonSettings {
  bufferAfterMin: number;
  minLeadTimeMin: number;
  maxAdvanceDays: number;
  autoConfirmOnline: boolean;
  approvalTimeoutMin: number;
  cancellationWindowMin: number;
  gstRateBps: number;
}

export interface SalonCard {
  id: string;
  slug: string;
  name: string;
  area: string;
  city: string;
  ratingAvg: number;
  ratingCount: number;
  /** null when the request had no location */
  distanceKm: number | null;
  priceFromPaise: number | null;
  photoUrl: string | null;
  categories: ServiceCategory[];
  featured: boolean;
}

export interface SalonDetail extends SalonCard {
  description: string | null;
  phone: string;
  address: Address;
  location: { lat: number; lng: number } | null;
  openingHours: OpeningHoursDay[];
  holidays: Holiday[];
  timezone: string;
  openNow: boolean;
  /** today's hours in salon time, null if closed today */
  todayHours: { open: string; close: string } | null;
  cancellationWindowMin: number;
  autoConfirmOnline: boolean;
  maxAdvanceDays: number;
  photos: string[];
}

export interface OwnerSalonDTO extends SalonDetail {
  status: SalonStatus;
  settings: SalonSettings;
  ownerId: string;
  /** what is still missing before the salon can be published */
  publishChecklist: { hours: boolean; location: boolean; services: boolean; staff: boolean };
}

export interface ServiceDTO {
  id: string;
  salonId: string;
  name: string;
  category: ServiceCategory;
  durationMin: number;
  pricePaise: number;
  gender: ServiceGender;
  description: string | null;
  active: boolean;
  sortOrder: number;
}

export interface StylistPublicDTO {
  id: string;
  name: string;
  initials: string;
  title: string | null;
  serviceIds: string[];
}

export interface WorkingDay {
  day: number;
  start: string;
  end: string;
  off: boolean;
}

export interface BreakRule {
  days: number[];
  start: string;
  end: string;
  label: string;
}

export interface TimeOffDTO {
  id: string;
  from: string;
  to: string;
  reason: string | null;
}

export interface StaffDTO extends StylistPublicDTO {
  salonId: string;
  userId: string | null;
  phone: string | null;
  workingHours: WorkingDay[];
  breaks: BreakRule[];
  timeOff: TimeOffDTO[];
  active: boolean;
  displayOrder: number;
  hasLogin: boolean;
}

/** returned by schedule/hours/holiday/time-off changes */
export interface ClashWarning {
  clashes: Array<{ appointmentId: string; startAt: string; customerName: string; stylistName: string }>;
}

export interface ReviewDTO {
  id: string;
  rating: number;
  text: string | null;
  authorName: string;
  createdAt: string;
}

// ---------------- availability ----------------
export interface SlotDTO {
  /** UTC instant */
  startAt: string;
  /** salon-local "HH:mm" */
  time: string;
  available: boolean;
  /** stylists free for the whole booking at this time (empty when unavailable) */
  stylistIds: string[];
}

export interface AvailabilityDTO {
  date: string;
  timezone: string;
  totalDurationMin: number;
  blocksNeeded: number;
  totalPaise: number;
  /** salon closed / holiday / no eligible stylist working */
  closedReason: 'holiday' | 'closed' | 'no_stylist' | 'out_of_range' | null;
  slots: SlotDTO[];
}

export interface AvailabilityDateDTO {
  date: string;
  available: boolean;
  closed: boolean;
}

// ---------------- appointments ----------------
export interface AppointmentItemDTO {
  serviceId: string;
  name: string;
  durationMin: number;
  pricePaise: number;
}

export interface AppointmentDTO {
  id: string;
  salonId: string;
  salonName: string;
  salonSlug: string;
  timezone: string;
  stylistId: string;
  stylistName: string;
  source: AppointmentSource;
  status: AppointmentStatus;
  anyStylistRequested: boolean;
  overrideRules: boolean;
  customer: { name: string; phone: string | null; salonCustomerId: string | null; userId: string | null };
  items: AppointmentItemDTO[];
  /** UTC instants */
  startAt: string;
  /** real end (what the customer sees) */
  endAt: string;
  /** held end (rounded up to whole 15-min blocks, includes buffer) */
  blockEndAt: string;
  totalDurationMin: number;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  couponCode: string | null;
  notes: string | null;
  pendingExpiresAt: string | null;
  paymentStatus: PaymentStatus;
  invoiceId: string | null;
  /** customer may still cancel/reschedule (policy window) */
  canCustomerChange: boolean;
  /** last moment the customer can cancel/reschedule */
  changeDeadline: string;
  reviewed: boolean;
  /** set when cancelled or rejected */
  cancellation: { by: 'customer' | 'salon' | 'system'; reason: string | null; at: string } | null;
  /** oldest first. action: 'created:<status>' | a status the booking moved to | 'rescheduled' (note = the old start, UTC) */
  history: Array<{ at: string; action: string; note: string | null }>;
  createdAt: string;
}

// ---------------- walk-ins ----------------
export type WalkinFitState = 'fits' | 'short' | 'full' | 'ineligible' | 'off';

export interface WalkinOptionDTO {
  stylistId: string;
  name: string;
  initials: string;
  state: WalkinFitState;
  /** start of the next free gap from now (UTC), null if none today */
  freeFrom: string | null;
  /** length of that gap in minutes */
  gapMin: number | null;
  /** first start time today where the whole service fits (may be later than freeFrom), null if none */
  fitsAt: string | null;
  /** names of selected services this stylist can't do (state = ineligible) */
  missingServiceNames: string[];
}

export interface WalkinOptionsDTO {
  date: string;
  timezone: string;
  totalDurationMin: number;
  blocksNeeded: number;
  totalPaise: number;
  /** now rounded up to the next 15-min boundary */
  earliest: string;
  options: WalkinOptionDTO[];
}

// ---------------- calendar & dashboard ----------------
export interface CalendarStylistDTO {
  stylistId: string;
  name: string;
  initials: string;
  working: boolean;
  /** working windows (salon hours ∩ stylist hours) as UTC instants */
  windows: Array<{ start: string; end: string }>;
  breaks: Array<{ start: string; end: string; label: string }>;
  appointments: AppointmentDTO[];
}

export interface CalendarDTO {
  date: string;
  timezone: string;
  /** earliest open / latest close across the day, UTC */
  dayStart: string | null;
  dayEnd: string | null;
  closedReason: 'holiday' | 'closed' | null;
  stylists: CalendarStylistDTO[];
}

export interface DashboardDTO {
  date: string;
  timezone: string;
  salonName: string;
  revenuePaise: number;
  counts: { appointments: number; walkins: number; completed: number; pending: number };
  pending: AppointmentDTO[];
  upcoming: AppointmentDTO[];
}

// ---------------- customers (salon CRM) ----------------
export interface SalonCustomerDTO {
  id: string;
  name: string;
  phone: string | null;
  userId: string | null;
  visits: number;
  lastVisitAt: string | null;
  totalSpentPaise: number;
  notes: string | null;
}

export interface SalonCustomerDetailDTO extends SalonCustomerDTO {
  appointments: AppointmentDTO[];
}

// ---------------- billing ----------------
export interface PaymentDTO {
  method: PaymentMethod;
  amountPaise: number;
  provider: string;
  ref: string;
  at: string;
}

export interface InvoiceDTO {
  id: string;
  number: string;
  salonId: string;
  appointmentId: string | null;
  customer: { name: string; phone: string | null };
  items: Array<{ name: string; qty: number; unitPaise: number; totalPaise: number }>;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  paidPaise: number;
  status: InvoiceStatus;
  payments: PaymentDTO[];
  createdAt: string;
}

// ---------------- business model ----------------
/** GET /biz/salons/:salonId/plan: the salon's current plan and the plans it could move to */
export interface SalonPlanDTO {
  current: PlanDTO | null;
  subscription: { status: 'trial' | 'active' | 'past_due' | 'cancelled'; currentPeriodEnd: string | null };
  featuredUntil: string | null;
  plans: PlanDTO[];
}

export interface PlanDTO {
  id: string;
  code: string;
  name: string;
  pricePaise: number;
  period: 'monthly' | 'yearly';
  trialDays: number;
  features: {
    maxStaff: number;
    maxServices: number;
    onlineBooking: boolean;
    whatsappReminders: boolean;
    premiumAnalytics: boolean;
    featuredSlots: number;
  };
  active: boolean;
  sortOrder: number;
}

export interface CouponCheckDTO {
  valid: boolean;
  code: string;
  discountPaise: number;
  subtotalPaise: number;
  totalPaise: number;
  message: string;
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  channel: NotificationChannel;
  status: NotificationStatus;
  to: string | null;
  sendAfter: string;
  sentAt: string | null;
  error: string | null;
}

// ---------------- added for module contracts ----------------
/** POST /biz/salons: the new salon plus a fresh access token that carries the salonId */
export interface CreateSalonResponse {
  salon: OwnerSalonDTO;
  accessToken: string;
  expiresIn: number;
}

/** hours / holidays / staff schedule / time-off changes: saved, plus bookings that now clash (never auto-cancelled) */
export interface SalonWithClashes extends ClashWarning {
  salon: OwnerSalonDTO;
}

export interface StaffWithClashes extends ClashWarning {
  staff: StaffDTO;
}

/** premium analytics (plan feature premiumAnalytics) */
export interface AnalyticsSummaryDTO {
  from: string;
  to: string;
  revenuePaise: number;
  completedCount: number;
  onlineSharePct: number;
  revenueByDay: Array<{ date: string; revenuePaise: number; count: number }>;
  topServices: Array<{ name: string; count: number; revenuePaise: number }>;
  busiestHours: Array<{ hour: number; count: number }>;
}

export interface ListingProductDTO {
  id: string;
  code: string;
  name: string;
  kind: 'featured' | 'premium';
  placement: 'home_popular' | 'search_top';
  pricePaise: number;
  durationDays: number;
  active: boolean;
}

export interface CommissionRuleDTO {
  id: string;
  scope: 'global' | 'plan' | 'salon';
  planId: string | null;
  salonId: string | null;
  source: 'online';
  type: 'percent' | 'flat';
  valueBps: number | null;
  valuePaise: number | null;
  capPaise: number | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  active: boolean;
}

export interface CouponDTO {
  id: string;
  code: string;
  type: 'percent' | 'flat';
  valueBps: number | null;
  valuePaise: number | null;
  maxDiscountPaise: number | null;
  minOrderPaise: number | null;
  firstBookingOnly: boolean;
  validFrom: string;
  validTo: string;
  usageLimit: number | null;
  usedCount: number;
  active: boolean;
}
