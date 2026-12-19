import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

/** Retry network errors and 5xx up to 2 times. Never retry 4xx (bad input, auth, not found, slot taken…). */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: shouldRetry,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

/** The app-wide client. Availability queries should pass `staleTime: 0` (always fresh). */
export const queryClient = createQueryClient();
