import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorState, Page } from '@/components/ui';
import NotFoundPage from '@/pages/NotFoundPage';

const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|Failed to fetch module|error loading dynamically imported module/i;

/** Route `errorElement`: a render error or failed page load shows ErrorState with Retry instead of a white screen. */
export function RouteErrorBoundary() {
  const error = useRouteError();

  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;

  if (import.meta.env.DEV) console.error(error);

  // After a new deploy, old page chunks no longer exist: a reload fetches the new app.
  const isStaleChunk = error instanceof Error && CHUNK_ERROR.test(error.message);

  return (
    <Page>
      <ErrorState
        className="mt-6"
        title={isStaleChunk ? 'A new version is ready' : 'Something went wrong'}
        message={
          isStaleChunk
            ? 'SalonOS was updated. Reload to continue.'
            : 'This screen hit a problem. Try again, and if it keeps happening, go back and retry.'
        }
        onRetry={() => window.location.reload()}
      />
    </Page>
  );
}
