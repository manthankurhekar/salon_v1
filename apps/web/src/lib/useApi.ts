import {
  useMutation,
  useQuery,
  type QueryKey,
  type UseMutationOptions,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AuthRealm } from '@salonos/shared';
import { api, type ApiError, type ApiOptions } from './api';

export interface UseApiQueryOptions<T>
  extends Omit<UseQueryOptions<T, ApiError, T, QueryKey>, 'queryKey' | 'queryFn'> {
  /** ?query string values */
  query?: ApiOptions['query'];
  realm?: AuthRealm;
}

/**
 * GET with TanStack Query.
 * `useApiQuery<SalonDetail>(['salon', slug], `/salons/${slug}`)`
 */
export function useApiQuery<T>(
  queryKey: QueryKey,
  path: string,
  options: UseApiQueryOptions<T> = {},
): UseQueryResult<T, ApiError> {
  const { query, realm, ...rest } = options;
  return useQuery<T, ApiError, T, QueryKey>({
    queryKey,
    queryFn: ({ signal }) => api<T>(path, { query, realm, signal }),
    ...rest,
  });
}

export interface UseApiMutationOptions<TData, TVars>
  extends Omit<UseMutationOptions<TData, ApiError, TVars>, 'mutationFn'> {
  /** default POST */
  method?: ApiOptions['method'];
  realm?: AuthRealm;
  /** Build the request body from the variables. Default: the variables themselves. */
  body?: (vars: TVars) => unknown;
}

/**
 * POST/PATCH/DELETE with TanStack Query.
 * `useApiMutation<AppointmentDTO, { id: string }>((v) => `/biz/salons/${salonId}/appointments/${v.id}/accept`, { body: () => undefined })`
 */
export function useApiMutation<TData = unknown, TVars = void>(
  path: string | ((vars: TVars) => string),
  options: UseApiMutationOptions<TData, TVars> = {},
): UseMutationResult<TData, ApiError, TVars> {
  const { method = 'POST', realm, body, ...rest } = options;
  return useMutation<TData, ApiError, TVars>({
    mutationFn: (vars) =>
      api<TData>(typeof path === 'function' ? path(vars) : path, {
        method,
        realm,
        body: body ? body(vars) : vars === undefined ? undefined : vars,
      }),
    ...rest,
  });
}
