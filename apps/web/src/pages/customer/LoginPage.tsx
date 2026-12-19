import { useRef } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { safeNext, useCustomerAuth } from '@/auth';
import { Card, FullPageSpinner, Page, PageHeader } from '@/components/ui';
import { OtpForm } from '@/features/customer';

/** Customer login: +91 phone → 6-digit code → (new customers) name + consent. */
export default function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'), '/');
  const navigate = useNavigate();
  const { status } = useCustomerAuth();
  // true once this form has made a session (new customers still have the "your name" step to finish)
  const inFlow = useRef(false);

  if (status === 'loading') return <FullPageSpinner label="Checking your login" />;
  if (status === 'authed' && !inFlow.current) return <Navigate to={next} replace />;

  return (
    <Page width="narrow">
      <PageHeader title="Log in" subtitle="Book and manage your salon visits" />
      <Card padding="lg">
        <OtpForm
          onSessionStart={() => {
            inFlow.current = true;
          }}
          onDone={() => void navigate(next, { replace: true })}
        />
      </Card>
      <p className="mt-5 text-center text-sm text-muted">
        Own a salon?{' '}
        <Link to="/biz/login" className="font-medium text-ink underline underline-offset-4">
          Log in here
        </Link>
      </p>
    </Page>
  );
}
