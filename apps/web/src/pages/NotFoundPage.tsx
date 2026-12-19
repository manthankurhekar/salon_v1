import { Compass } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Button, EmptyState, Page, PageHeader } from '@/components/ui';

export default function NotFoundPage() {
  const { pathname } = useLocation();
  const isBiz = pathname === '/biz' || pathname.startsWith('/biz/');
  return (
    <Page>
      <PageHeader title="Page not found" />
      <EmptyState
        icon={<Compass />}
        title="We couldn't find that page"
        text="The link may be old or mistyped."
        action={
          <Button asChild size="md">
            <Link to={isBiz ? '/biz' : '/'}>{isBiz ? 'Go to Today' : 'Go to Home'}</Link>
          </Button>
        }
      />
    </Page>
  );
}
