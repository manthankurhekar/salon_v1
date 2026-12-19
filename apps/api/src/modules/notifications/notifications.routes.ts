import { salonItemParams } from '@salonos/shared';
import { ApiRouter, type Ctx } from '../../lib/http';
import { ownerOnly } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import { listAppointmentNotifications } from './notifications.service';

const tag = 'Notifications';

/** Owner view of messages sent (or skipped) for a booking. */
export const notificationsRouter = new ApiRouter().route({
  method: 'get',
  path: '/biz/salons/:salonId/appointments/:id/notifications',
  tag,
  summary: 'Messages written for one booking: type, channel, status, send time (NotificationDTO[])',
  secure: true,
  middleware: [...ownerOnly, requireSalonAccess('owner')],
  schemas: { params: salonItemParams },
  handler: ({ params }: Ctx<{ params: typeof salonItemParams }>) => listAppointmentNotifications(params.salonId, params.id),
});
