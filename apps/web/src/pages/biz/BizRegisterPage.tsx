import { formatIndianPhone, normalizeIndianPhone, type AuthResponse, type OtpRequestResponse } from '@salonos/shared';
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { needsOnboarding, useBizAuth } from '@/auth';
import { Button, Field, FullPageSpinner, Input } from '@/components/ui';
import { fieldErrorsOf, formErrorMessage } from '@/features/biz-setup/apiErrors';
import { afterLoginPath, formatCountdown, OTP_ERROR_CODES } from '@/features/biz-setup/authFlow';
import { AuthLayout, AuthLink, DevCodeHint } from '@/features/biz-setup/authLayout';
import { FormError, PasswordInput, PhoneInput } from '@/features/biz-setup/controls';
import { isIndianMobile, looksLikeEmail } from '@/features/biz-setup/forms';
import { OtpCodeInput, useCountdown } from '@/features/biz-setup/OtpCodeInput';
import { api, ApiError } from '@/lib/api';

interface Details {
  name: string;
  phone: string;
  email: string;
  password: string;
}
type DetailErrors = Partial<Record<keyof Details, string>>;

function checkDetails(d: Details): DetailErrors {
  const e: DetailErrors = {};
  if (!d.name.trim()) e.name = 'Enter your name';
  if (!isIndianMobile(d.phone)) e.phone = 'Enter a 10-digit Indian mobile number';
  if (!looksLikeEmail(d.email)) e.email = 'Enter a valid email, like you@salon.com';
  if (d.password.length < 8) e.password = 'Use at least 8 characters';
  return e;
}

/** "already has a business account" answers belong to the phone or email field. */
function conflictField(err: unknown): 'phone' | 'email' | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  if (/email/i.test(err.message)) return 'email';
  if (/phone/i.test(err.message)) return 'phone';
  return null;
}

/** Salon owner sign-up: details → 6-digit code sent to the phone → account → salon setup. */
export default function BizRegisterPage() {
  const { status, user, setSession } = useBizAuth();
  const navigate = useNavigate();
  const countdown = useCountdown();

  const [step, setStep] = useState<1 | 2>(1);
  const [details, setDetails] = useState<Details>({ name: '', phone: '', email: '', password: '' });
  const [errors, setErrors] = useState<DetailErrors>({});
  const [loginHint, setLoginHint] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | undefined>();
  /** the number the last code went to (so "Back" then "Send code" again does not hit the 30-second wait) */
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  if (!busy && status === 'authed' && user) {
    return <Navigate to={needsOnboarding(user) ? '/biz/onboarding' : afterLoginPath(user, null)} replace />;
  }
  if (status === 'loading') return <FullPageSpinner label="Checking your login" />;

  const phone = normalizeIndianPhone(details.phone) ?? details.phone;
  const set = (k: keyof Details, v: string) => {
    setDetails((d) => ({ ...d, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  /** Ask the API to send a code. Returns false (and shows the error) when it did not. */
  const requestCode = async (): Promise<boolean> => {
    try {
      const res = await api<OtpRequestResponse>('/auth/otp/request', {
        method: 'POST',
        realm: 'business',
        body: { phone, purpose: 'owner_signup' },
      });
      setDevCode(res.devCode);
      setCodeSentTo(phone);
      countdown.start(res.resendAfter);
      return true;
    } catch (err) {
      const field = conflictField(err);
      const fe = fieldErrorsOf(err);
      if (field) {
        setStep(1);
        setErrors({ [field]: formErrorMessage(err) });
        setLoginHint(true);
      } else if (fe.phone) {
        setStep(1);
        setErrors({ phone: fe.phone });
      } else if (step === 2) {
        setCodeError(formErrorMessage(err));
      } else {
        setFormError(formErrorMessage(err));
      }
      return false;
    }
  };

  const submitDetails = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLoginHint(false);
    const local = checkDetails(details);
    setErrors(local);
    if (Object.keys(local).length) return;
    if (codeSentTo === phone && countdown.secondsLeft > 0) {
      // A code for this number was sent a moment ago and is still valid.
      setStep(2);
      return;
    }
    setBusy(true);
    const ok = await requestCode();
    setBusy(false);
    if (ok) {
      setCode('');
      setCodeError(null);
      setStep(2);
    }
  };

  const resend = async () => {
    setCodeError(null);
    setResending(true);
    await requestCode();
    setResending(false);
  };

  const register = async (otp = code) => {
    if (otp.length !== 6) {
      setCodeError('Enter the 6-digit code');
      return;
    }
    setCodeError(null);
    setBusy(true);
    try {
      const res = await api<AuthResponse>('/auth/owner/register', {
        method: 'POST',
        realm: 'business',
        body: {
          name: details.name.trim(),
          phone,
          email: details.email.trim(),
          password: details.password,
          otpCode: otp,
        },
      });
      setSession(res);
      void navigate('/biz/onboarding', { replace: true });
    } catch (err) {
      setBusy(false);
      const field = conflictField(err);
      const fe = fieldErrorsOf(err);
      if (field) {
        setStep(1);
        setErrors({ [field]: formErrorMessage(err) });
        setLoginHint(true);
        return;
      }
      if (fe.name || fe.phone || fe.email || fe.password) {
        setStep(1);
        setErrors({ name: fe.name, phone: fe.phone, email: fe.email, password: fe.password });
        return;
      }
      const isOtp = err instanceof ApiError && (OTP_ERROR_CODES as readonly string[]).includes(err.code);
      setCodeError(isOtp || fe.otpCode ? (fe.otpCode ?? formErrorMessage(err)) : formErrorMessage(err));
      // Clear the boxes so the next code can be typed straight in.
      if (isOtp || fe.otpCode) setCode('');
    }
  };

  if (step === 2) {
    return (
      <AuthLayout
        title="Enter the code"
        subtitle={
          <>
            We sent a 6-digit code to <span className="font-semibold text-ink">{formatIndianPhone(phone)}</span>.
          </>
        }
        back={() => setStep(1)}
        step={{ current: 2, total: 2 }}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void register();
          }}
          className="flex flex-col gap-4"
        >
          <div>
            <OtpCodeInput
              value={code}
              onChange={(v) => {
                setCode(v);
                if (codeError) setCodeError(null);
              }}
              onComplete={(v) => void register(v)}
              invalid={!!codeError}
              disabled={busy}
              autoFocus
              aria-describedby={codeError ? 'code-error' : undefined}
            />
            {codeError && (
              <p id="code-error" role="alert" className="mt-2 text-[13px] font-medium text-danger">
                {codeError}
              </p>
            )}
            <DevCodeHint code={devCode} />
          </div>
          <Button type="submit" block loading={busy}>
            Create account
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2"
              disabled={countdown.secondsLeft > 0 || busy}
              loading={resending}
              onClick={() => void resend()}
            >
              {countdown.secondsLeft > 0 ? `Resend code in ${formatCountdown(countdown.secondsLeft)}` : 'Resend code'}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="-mr-2" onClick={() => setStep(1)} disabled={busy}>
              Change number
            </Button>
          </div>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create your salon account"
      subtitle="Free to start. We confirm your mobile number with a code."
      back="/biz/login"
      step={{ current: 1, total: 2 }}
      footer={
        <p>
          Already have an account? <AuthLink to="/biz/login">Log in</AuthLink>
        </p>
      }
    >
      <form noValidate onSubmit={(e) => void submitDetails(e)} className="flex flex-col gap-4">
        <Field label="Your name" required error={errors.name}>
          <Input value={details.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" maxLength={80} placeholder="e.g. Priya Shah" />
        </Field>
        <Field label="Mobile number" required error={errors.phone} hint="We send a 6-digit code to this number.">
          <PhoneInput value={details.phone} onChange={(e) => set('phone', e.target.value)} placeholder="98765 43210" />
        </Field>
        <Field label="Email" required error={errors.email}>
          <Input
            type="email"
            value={details.email}
            onChange={(e) => set('email', e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={120}
            placeholder="you@salon.com"
          />
        </Field>
        <Field label="Password" required error={errors.password} hint="At least 8 characters.">
          <PasswordInput value={details.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" maxLength={128} />
        </Field>
        {loginHint && (
          <p className="text-sm text-muted">
            Is this you? <AuthLink to="/biz/login">Log in instead</AuthLink>
          </p>
        )}
        <FormError>{formError}</FormError>
        <Button type="submit" block loading={busy}>
          Send code
        </Button>
      </form>
    </AuthLayout>
  );
}
