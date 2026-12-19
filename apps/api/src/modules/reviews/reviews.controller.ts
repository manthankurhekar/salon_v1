import type { idParams, reviewBody } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import * as svc from './reviews.service';

export const create = ({ auth, params, body }: Ctx<{ params: typeof idParams; body: typeof reviewBody }>) =>
  svc.createReview(auth!.userId, params.id, body);
