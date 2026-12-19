import { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { AuthContext } from '../middleware/auth';
import type { SalonAccess } from '../middleware/salonAccess';
import { Errors } from './errors';

/** One registry for the whole API; /api/docs is generated from it. */
export const openApiRegistry = new OpenAPIRegistry();
openApiRegistry.registerComponent('securitySchemes', 'bearerAuth', { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' });

type Schemas = { body?: z.ZodType; query?: z.ZodType; params?: z.ZodType };
type Out<T> = T extends z.ZodType ? z.output<T> : undefined;

export interface Ctx<S extends Schemas> {
  body: Out<S['body']>;
  query: Out<S['query']>;
  params: Out<S['params']>;
  /** set by `authenticate` / `optionalAuth` */
  auth: AuthContext | null;
  /** set by `requireSalonAccess` */
  salon: SalonAccess | null;
  req: Request;
  res: Response;
}

function parsePart(schema: z.ZodType | undefined, value: unknown, where: string): unknown {
  if (!schema) return undefined;
  const r = schema.safeParse(value ?? {});
  if (!r.success) {
    throw Errors.validation(
      r.error.issues.map((i) => ({ in: where, path: i.path.join('.'), message: i.message })),
      r.error.issues[0]?.message ?? 'Some fields are not valid',
    );
  }
  return r.data;
}

/**
 * Wraps a controller: validates params/query/body with Zod (strict schemas reject unknown fields),
 * then sends the returned value as JSON. Returning undefined sends 204.
 * Express 5 forwards thrown/rejected errors to the central error handler.
 */
export function endpoint<S extends Schemas>(schemas: S, fn: (ctx: Ctx<S>) => unknown, status = 200): RequestHandler {
  return async (req: Request, res: Response, _next: NextFunction) => {
    const params = parsePart(schemas.params, req.params, 'params');
    const query = parsePart(schemas.query, req.query, 'query');
    const body = parsePart(schemas.body, req.body, 'body');
    const result = await fn({
      params,
      query,
      body,
      auth: req.auth ?? null,
      salon: req.salonAccess ?? null,
      req,
      res,
    } as Ctx<S>);
    if (res.headersSent) return;
    // a controller may override the route's status via res.locals.status (e.g. 200 for an idempotent replay)
    const code = typeof res.locals.status === 'number' ? res.locals.status : status;
    if (result === undefined) res.status(204).end();
    else res.status(code).json(result);
  };
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface RouteDef<S extends Schemas> {
  method: Method;
  /** full path under /api/v1, Express style: /biz/salons/:salonId/services */
  path: string;
  summary: string;
  tag: string;
  /** true when the route needs a bearer token (for the docs) */
  secure?: boolean;
  middleware?: RequestHandler[];
  schemas?: S;
  status?: number;
  handler: (ctx: Ctx<S>) => unknown;
}

/** Express router that also registers every route in the OpenAPI docs. */
export class ApiRouter {
  readonly router = Router();

  route<S extends Schemas = Record<string, never>>(def: RouteDef<S>): this {
    const schemas = (def.schemas ?? {}) as S;
    this.router[def.method](def.path, ...(def.middleware ?? []), endpoint(schemas, def.handler, def.status));
    try {
      openApiRegistry.registerPath({
        method: def.method,
        path: '/api/v1' + def.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}'),
        summary: def.summary,
        tags: [def.tag],
        ...(def.secure ? { security: [{ bearerAuth: [] }] } : {}),
        request: {
          ...(schemas.params ? { params: schemas.params as never } : {}),
          ...(schemas.query ? { query: schemas.query as never } : {}),
          ...(schemas.body ? { body: { content: { 'application/json': { schema: schemas.body } } } } : {}),
        },
        responses: {
          [def.status ?? 200]: { description: 'OK (shape: see the matching DTO in packages/shared/src/types)' },
          400: { description: 'VALIDATION_ERROR' },
          ...(def.secure ? { 401: { description: 'UNAUTHENTICATED' }, 403: { description: 'FORBIDDEN' } } : {}),
        },
      });
    } catch {
      // A schema the generator can't describe must never break the API itself.
    }
    return this;
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
      salonAccess?: SalonAccess;
    }
  }
}
