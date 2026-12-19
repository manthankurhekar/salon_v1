import { nearQuery, salonSearchQuery, slugParams } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { optionalAuth } from '../../middleware/auth';
import * as c from './salons.public.controller';

const tag = 'Discovery';
const pub = [optionalAuth];

/**
 * Public discovery: search, popular, recommended, details, services, staff, reviews. Only active salons.
 * /salons/popular and /salons/recommended are registered before /salons/:slug so they are not read as slugs.
 */
export const salonsPublicRouter = new ApiRouter()
  .route({ method: 'get', path: '/salons', tag, summary: 'Search salons (near me with lat/lng, q, category, sort, cursor)', middleware: pub, schemas: { query: salonSearchQuery }, handler: c.search })
  .route({ method: 'get', path: '/salons/popular', tag, summary: 'Popular nearby: featured first, then by rating', middleware: pub, schemas: { query: nearQuery }, handler: c.popular })
  .route({ method: 'get', path: '/salons/recommended', tag, summary: 'Recommended for you', middleware: pub, schemas: { query: nearQuery }, handler: c.recommended })
  .route({ method: 'get', path: '/salons/:slug', tag, summary: 'Salon details, hours, open now, policy', middleware: pub, schemas: { params: slugParams, query: nearQuery }, handler: c.detail })
  .route({ method: 'get', path: '/salons/:slug/services', tag, summary: 'Active services', middleware: pub, schemas: { params: slugParams }, handler: c.services })
  .route({ method: 'get', path: '/salons/:slug/staff', tag, summary: 'Active stylists', middleware: pub, schemas: { params: slugParams }, handler: c.stylists })
  .route({ method: 'get', path: '/salons/:slug/reviews', tag, summary: 'Newest 50 reviews', middleware: pub, schemas: { params: slugParams }, handler: c.reviews });
