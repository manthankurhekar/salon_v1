import { salonParams } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { customerOnly } from '../../middleware/auth';
import * as c from './favourites.controller';

const tag = 'Favourites';

/** Customer favourites. */
export const favouritesRouter = new ApiRouter()
  .route({ method: 'get', path: '/me/favourites', tag, summary: 'My saved salons', secure: true, middleware: customerOnly, handler: c.list })
  .route({ method: 'put', path: '/me/favourites/:salonId', tag, summary: 'Save a salon', secure: true, middleware: customerOnly, schemas: { params: salonParams }, handler: c.add })
  .route({ method: 'delete', path: '/me/favourites/:salonId', tag, summary: 'Remove a saved salon', secure: true, middleware: customerOnly, schemas: { params: salonParams }, handler: c.remove });
