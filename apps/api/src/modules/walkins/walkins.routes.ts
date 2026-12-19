import { createWalkinBody, salonParams, walkinOptionsQuery } from '@salonos/shared';
import { ApiRouter, type Ctx } from '../../lib/http';
import { authenticate, requireRole } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import { createWalkin, getWalkinOptions } from './walkins.service';

const tag = 'Walk-ins';
const ownerOnly = [authenticate, requireRole('owner', 'admin'), requireSalonAccess('owner')];

export const walkinsRouter = new ApiRouter()
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/walkins/options',
    tag,
    summary: 'Which stylists have a long enough gap now for these services',
    secure: true,
    middleware: ownerOnly,
    schemas: { params: salonParams, query: walkinOptionsQuery },
    handler: ({ salon, query }: Ctx<{ params: typeof salonParams; query: typeof walkinOptionsQuery }>) => getWalkinOptions(salon!.salonId, query.serviceIds),
  })
  .route({
    method: 'post',
    path: '/biz/salons/:salonId/walkins',
    tag,
    summary: 'Add a walk-in and reserve the slot immediately (startAt omitted = first time that fits)',
    secure: true,
    middleware: ownerOnly,
    schemas: { params: salonParams, body: createWalkinBody },
    status: 201,
    handler: ({ salon, body, auth }: Ctx<{ params: typeof salonParams; body: typeof createWalkinBody }>) => createWalkin(salon!.salonId, body, auth!.userId),
  });
