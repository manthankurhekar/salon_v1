/** Importing this file registers every Mongoose model. */
export { User, type UserDoc } from './modules/users/user.model';
export { OtpChallenge } from './modules/auth/otpChallenge.model';
export { RefreshToken } from './modules/auth/refreshToken.model';
export { ConsentLog } from './modules/auth/consentLog.model';
export { Salon, type SalonDoc } from './modules/salons/salon.model';
export { Service, type ServiceDoc } from './modules/services/service.model';
export { Staff, type StaffDoc } from './modules/staff/staff.model';
export { Appointment, type AppointmentDoc } from './modules/appointments/appointment.model';
export { SlotBlock, type SlotBlockDoc } from './modules/appointments/slotBlock.model';
export { SalonCustomer, type SalonCustomerDoc } from './modules/customers/salonCustomer.model';
export { Invoice, type InvoiceDoc } from './modules/billing/invoice.model';
export { Counter, nextSeq } from './modules/billing/counter.model';
export { Review, type ReviewDoc } from './modules/reviews/review.model';
export { Notification, type NotificationDoc } from './modules/notifications/notification.model';
export { Area, type AreaDoc } from './modules/areas/area.model';
export {
  Plan,
  ListingProduct,
  SalonListing,
  CommissionRule,
  CommissionEntry,
  Coupon,
  Promotion,
  PlatformSetting,
  type PlanDoc,
  type CouponDoc,
  type PromotionDoc,
  type CommissionRuleDoc,
  type ListingProductDoc,
} from './modules/business/business.models';
