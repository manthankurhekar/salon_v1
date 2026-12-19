import type { AuthResponse } from '@salonos/shared';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useBizAuth } from '@/auth';
import { Button, Field, FullPageSpinner, Input } from '@/components/ui';
import { fieldErrorsOf, formErrorMessage } from '@/features/biz-setup/apiErrors';
import { afterLoginPath } from '@/features/biz-setup/authFlow';
import { AuthLayout, AuthLink } from '@/features/biz-setup/authLayout';
import { FormError, PasswordInput } from '@/features/biz-setup/controls';
import { api, ApiError } from '@/lib/api';

/** Owner / staff login: email or phone + password. */
export default function BizLoginPage() {
  const { status, user, setSession } = useBizAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ identifier?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in (e.g. opened /biz/login from a bookmark): go straight in.
  if (!busy && status === 'authed' && user) return <Navigate to={afterLoginPath(user, next)} replace />;
  if (status === 'loading') return <FullPageSpinner label="Checking your login" />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const local: typeof errors = {};
    if (identifier.trim().length < 3) local.identifier = 'Enter your email or mobile number';
    if (!password) local.password = 'Enter your password';
    setErrors(local);
    if (Object.keys(local).length) return;

    setBusy(true);
    try {
      const res = await api<AuthResponse>('/auth/login', {
        method: 'POST',
        realm: 'business',
        body: { identifier: identifier.trim(), password },
      });
      setSession(res);
      void navigate(afterLoginPath(res.user, next), { replace: true });
    } catch (err) {
      const fe = fieldErrorsOf(err);
      if (fe.identifier || fe.password) setErrors({ identifier: fe.identifier, password: fe.password });
      else if (err instanceof ApiError && err.status === 401) setFormError('Wrong email/phone or password. Please try again.');
      else setFormError(formErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Log in to your salon"
      subtitle="For salon owners and staff."
      footer={
        <>
          <p>
            New to SalonOS? <AuthLink to="/biz/register">Create a salon account</AuthLink>
          </p>
          <p className="text-sm">
            Booking a haircut?{' '}
            <Link to="/" className="inline-flex min-h-11 items-center px-1 font-medium underline underline-offset-4 hover:text-ink">
              Go to the customer app
            </Link>
          </p>
        </>
      }
    >
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field label="Email or mobile number" error={errors.identifier}>
          <Input
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="email"
            placeholder="you@salon.com or 98765 43210"
            maxLength={120}
            autoFocus
          />
        </Field>
        <Field label="Password" error={errors.password}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128} />
        </Field>
        <div className="-mt-2 flex justify-end">
          <AuthLink to="/biz/forgot" className="text-sm font-medium">
            Forgot password?
          </AuthLink>
        </div>
        <FormError>{formError}</FormError>
        <Button type="submit" block loading={busy}>
          Log in
        </Button>
      </form>
    </AuthLayout>
  );
}
