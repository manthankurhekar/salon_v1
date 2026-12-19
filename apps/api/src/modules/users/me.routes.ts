import { updateMeBody } from '@salonos/shared';
import { ApiRouter, type Ctx } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { getMe, updateMe } from './me.service';

const tag = 'Me';
export const meRouter = new ApiRouter()
  .route({ method: 'get', path: '/me', tag, summary: 'Current user profile', secure: true, middleware: [authenticate], handler: ({ auth }: Ctx<object>) => getMe(auth!.userId) })
  .route({
    method: 'patch',
    path: '/me',
    tag,
    summary: 'Update name/email/consent (consent changes are logged)',
    secure: true,
    middleware: [authenticate],
    schemas: { body: updateMeBody },
    handler: ({ auth, body }: Ctx<{ body: typeof updateMeBody }>) => updateMe(auth!.userId, body),
  });
