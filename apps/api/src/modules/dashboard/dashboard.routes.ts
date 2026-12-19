import { calendarQuery, dashboardQuery, salonParams } from '@salonos/shared';
import { ApiRouter, type Ctx } from '../../lib/http';
import { authenticate, requireRole } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import { getCalendar, getDashboard } from './dashboard.service';

const tag = 'Dashboard';
const ownerOrStaff = [authenticate, requireRole('owner', 'staff', 'admin'), requireSalonAccess('owner', 'staff')];
const staffIdOf = (s: Ctx<object>['salon']) => (s!.role === 'staff' ? s!.staffId : null);

export const dashboardRouter = new ApiRouter()
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/dashboard',
    tag,
    summary: "Today's revenue, counts, bookings waiting for approval, upcoming list (staff: own only)",
    secure: true,
    middleware: ownerOrStaff,
    schemas: { params: salonParams, query: dashboardQuery },
    handler: ({ salon, query }: Ctx<{ params: typeof salonParams; query: typeof dashboardQuery }>) => getDashboard(salon!.salonId, query.date, staffIdOf(salon)),
  })
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/calendar',
    tag,
    summary: 'Day view: per stylist working window, breaks and bookings (staff: own only)',
    secure: true,
    middleware: ownerOrStaff,
    schemas: { params: salonParams, query: calendarQuery },
    handler: ({ salon, query }: Ctx<{ params: typeof salonParams; query: typeof calendarQuery }>) =>
      getCalendar(salon!.salonId, query.date, query.stylistId, staffIdOf(salon)),
  });
