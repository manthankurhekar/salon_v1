import type { ErrorCode } from '@salonos/shared';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  validation: (details: unknown, message = 'Some fields are not valid') => new AppError(400, 'VALIDATION_ERROR', message, details),
  badRequest: (message: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', message, details),
  unauthenticated: (message = 'Please log in') => new AppError(401, 'UNAUTHENTICATED', message),
  forbidden: (message = 'You do not have access to this') => new AppError(403, 'FORBIDDEN', message),
  notFound: (what = 'Item') => new AppError(404, 'NOT_FOUND', `${what} not found`),
  conflict: (message: string, details?: unknown) => new AppError(409, 'CONFLICT', message, details),
  slotTaken: (details?: unknown) => new AppError(409, 'SLOT_TAKEN', 'That time was just taken. Please pick another time.', details),
  rateLimited: (message = 'Too many requests. Please wait a moment.') => new AppError(429, 'RATE_LIMITED', message),
};
