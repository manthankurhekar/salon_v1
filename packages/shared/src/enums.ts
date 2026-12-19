export const ROLES = ['customer', 'owner', 'staff', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ACCOUNT_TYPES = ['customer', 'business'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const APPOINTMENT_STATUSES = [
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'rejected',
  'expired',
  'no_show',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that still occupy the stylist (their future slot blocks exist). */
export const ACTIVE_STATUSES: readonly AppointmentStatus[] = ['pending', 'confirmed', 'in_progress'];
/** Statuses that end a booking. Moving into one deletes the booking's future slot blocks. */
export const END_STATUSES: readonly AppointmentStatus[] = ['completed', 'cancelled', 'rejected', 'expired', 'no_show'];

export const APPOINTMENT_SOURCES = ['online', 'walkin', 'owner'] as const;
export type AppointmentSource = (typeof APPOINTMENT_SOURCES)[number];

export const SALON_STATUSES = ['draft', 'active', 'suspended'] as const;
export type SalonStatus = (typeof SALON_STATUSES)[number];

export const SERVICE_GENDERS = ['unisex', 'men', 'women'] as const;
export type ServiceGender = (typeof SERVICE_GENDERS)[number];

export const SERVICE_CATEGORIES = ['Haircut', 'Hair Styling', 'Beard', 'Facial', 'Hair Spa', 'Grooming'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const OTP_PURPOSES = ['login', 'owner_signup', 'password_reset'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const AUTH_REALMS = ['customer', 'business'] as const;
export type AuthRealm = (typeof AUTH_REALMS)[number];

export const PAYMENT_METHODS = ['cash', 'upi', 'card', 'online'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const INVOICE_STATUSES = ['draft', 'paid', 'void'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_STATUSES = ['unpaid', 'partially_paid', 'paid', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  'booking_requested',
  'booking_confirmed',
  'booking_rejected',
  'booking_expired',
  'booking_cancelled',
  'booking_rescheduled',
  'reminder_24h',
  'reminder_2h',
  'feedback_request',
  'follow_up',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_CHANNELS = ['whatsapp', 'sms', 'console', 'none'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = ['queued', 'sent', 'skipped', 'failed'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'SLOT_TAKEN',
  'REFRESH_RACE',
  'RATE_LIMITED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'OTP_TOO_MANY_ATTEMPTS',
  'BAD_REQUEST',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Every booking is held as whole blocks of this many minutes. */
export const SLOT_MINUTES = 15;
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
