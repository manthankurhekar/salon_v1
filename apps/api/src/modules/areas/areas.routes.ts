import { ApiRouter } from '../../lib/http';
import * as c from './areas.controller';

const tag = 'Lookup';

/** Lookup: GET /areas, GET /promotions/active. Public. */
export const areasRouter = new ApiRouter()
  .route({ method: 'get', path: '/areas', tag, summary: 'City areas for the location picker', handler: c.areas })
  .route({ method: 'get', path: '/promotions/active', tag, summary: 'Home banner offers valid today', handler: c.promotions });
