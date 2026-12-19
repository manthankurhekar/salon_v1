import type { ApiErrorBody } from '@salonos/shared';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { errCode } from '../lib/db';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

function send(res: Response, status: number, body: ApiErrorBody): void {
  res.status(status).json(body);
}

/** Central error handler: every error becomes { error: { code, message, details? } }. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;
  if (err instanceof AppError) {
    return send(res, err.status, { error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } });
  }
  if (err instanceof ZodError) {
    return send(res, 400, { error: { code: 'VALIDATION_ERROR', message: err.issues[0]?.message ?? 'Invalid input', details: err.issues } });
  }
  if (err instanceof mongoose.Error.CastError) {
    return send(res, 400, { error: { code: 'VALIDATION_ERROR', message: `Invalid value for ${err.path}` } });
  }
  if (err instanceof SyntaxError && 'body' in (err as object)) {
    return send(res, 400, { error: { code: 'BAD_REQUEST', message: 'Request body is not valid JSON' } });
  }
  const status = (err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode;
  if (status === 413) return send(res, 413, { error: { code: 'BAD_REQUEST', message: 'Request is too large' } });
  if (status && status >= 400 && status < 500) return send(res, status, { error: { code: 'BAD_REQUEST', message: 'Bad request' } });
  if (errCode(err) === 11000) {
    return send(res, 409, { error: { code: 'CONFLICT', message: 'This already exists' } });
  }
  logger.error({ err, path: req.path, method: req.method }, 'Unhandled error');
  send(res, 500, { error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
}

export function notFoundHandler(_req: Request, res: Response): void {
  send(res, 404, { error: { code: 'NOT_FOUND', message: 'Route not found' } });
}
