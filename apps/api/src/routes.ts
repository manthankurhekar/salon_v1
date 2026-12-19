import type { ApiRouter } from './lib/http';
import { authRouter } from './modules/auth/auth.routes';
import { meRouter } from './modules/users/me.routes';
import { areasRouter } from './modules/areas/areas.routes';
import { salonsPublicRouter } from './modules/salons/salons.public.routes';
import { salonsBizRouter } from './modules/salons/salons.biz.routes';
import { servicesRouter } from './modules/services/services.routes';
import { staffRouter } from './modules/staff/staff.routes';
import { favouritesRouter } from './modules/users/favourites.routes';
import { reviewsRouter } from './modules/reviews/reviews.routes';
import { customersRouter } from './modules/customers/customers.routes';
import { billingRouter } from './modules/billing/billing.routes';
import { adminRouter } from './modules/business/admin.routes';
import { couponsRouter } from './modules/business/coupons.routes';
import { plansRouter } from './modules/business/plans.routes';
import { availabilityRouter } from './modules/scheduling/availability.routes';
import { bookingsRouter } from './modules/appointments/bookings.routes';
import { appointmentsBizRouter } from './modules/appointments/appointments.biz.routes';
import { walkinsRouter } from './modules/walkins/walkins.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { webhooksRouter } from './modules/notifications/webhooks.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';

/** Every module router, mounted under /api/v1. Add new routers here. */
export const apiRouters: ApiRouter[] = [
  authRouter,
  meRouter,
  areasRouter,
  salonsPublicRouter,
  salonsBizRouter,
  servicesRouter,
  staffRouter,
  favouritesRouter,
  reviewsRouter,
  customersRouter,
  billingRouter,
  adminRouter,
  couponsRouter,
  plansRouter,
  availabilityRouter,
  bookingsRouter,
  appointmentsBizRouter,
  walkinsRouter,
  dashboardRouter,
  webhooksRouter,
  notificationsRouter,
];
