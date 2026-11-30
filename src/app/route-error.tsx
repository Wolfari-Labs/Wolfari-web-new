import { useRouteError } from 'react-router';
import { ErrorState } from '@/components/ui/states';

/** Last-resort boundary for render errors and failed lazy chunks. */
export function RouteError() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-xl px-4 py-20">
      <ErrorState error={error} onRetry={() => window.location.reload()} />
    </div>
  );
}
