import { formatIndianPhone, normalizeIndianPhone, type OtpRequestResponse } from '@salonos/shared';
import { CircleCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useBizAuth } from '@/auth';
import { Button, Field } from '@/components/ui';
import { fieldErrorsOf, formErrorMessage } from '@/features/biz-setup/apiErrors';
import { checkNewPassword, formatCountdown, OTP_ERROR_CODES, type PasswordPairErrors } from '@/features/biz-setup/authFlow';
import { AuthLayout, AuthLink, DevCodeHint } from '@/features/biz-setup/authLayout';
import { FormError, PasswordInput, PhoneInput } from '@/features/biz-setup/controls';
import { isIndianMobile } from '@/features/biz-setup/forms';
import { OtpCodeInput, useCountdown } from '@/features/biz-setup/OtpCodeInput';
import { api, ApiError } from '@/lib/api';

/** Owner / staff password reset: phone → 6-digit code + new password → done. */
export default function BizForgotPage() {
  const { status, logout } = useBizAuth();
  const countdown = useCountdown();
  const [step, setStep] = useState<'phone' | 'reset' | 'done'>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwErrors, setPwErrors] = useState<PasswordPairErrors>({});
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  const phone = normalizeIndianPhone(phoneInput) ?? phoneInput;

  const requestCode = async (): Promise<boolean> => {
    try {
      const res = await api<OtpRequestResponse>('/auth/password/forgot', { method: 'POST', realm: 'business', body: { phone } });
      setDevCode(res.devCode);
      countdown.start(res.resendAfter);
      return true;
    } catch (err) {
      const fe = fieldErrorsOf(err);
      if (fe.phone) {
        setStep('phone');
        setPhoneError(fe.phone);
      } else if (step === 'reset') setCodeError(formErrorMessage(err));
      else setFormError(formErrorMessage(err));
      return false;
    }
  };

  const submitPhone = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!isIndianMobile(phoneInput)) {
      setPhoneError('Enter a 10-digit Indian mobile number');
      return;
    }
    setPhoneError(null);
    setBusy(true);
    const ok = await requestCode();
    setBusy(false);
    if (ok) {
      setCode('');
      setCodeError(null);
      setStep('reset');
    }
  };

  const submitReset = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const pe = checkNewPassword(newPassword, confirm);
    setPwErrors(pe);
    const ce = code.length === 6 ? null : 'Enter the 6-digit code';
    setCodeError(ce);
    if (ce || Object.keys(pe).length) return;
    setBusy(true);
    try {
      await api<void>('/auth/password/reset', { method: 'POST', realm: 'business', body: { phone, code, newPassword } });
      // The reset signs the account out everywhere; also forget any session this tab still holds.
      if (status === 'authed') await logout();
      setStep('done');
    } catch (err) {
      const fe = fieldErrorsOf(err);
      if (fe.newPassword) setPwErrors({ newPassword: fe.newPassword });
      else if (fe.code) setCodeError(fe.code);
      else if (err instanceof ApiError && (OTP_ERROR_CODES as readonly string[]).includes(err.code)) {
        setCodeError(formErrorMessage(err));
        setCode('');
      } else setFormError(formErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (step === 'done') {
    return (
      <AuthLayout title="Password changed">
        <div className="flex flex-col items-center text-center">
          <div aria-hidden="true" className="mb-3 flex size-14 items-center justify-center rounded-full bg-confirmed-bg text-confirmed-fg">
            <CircleCheck className="size-7" />
          </div>
          <p className="text-[15px] text-muted">You can now log in with your new password. For safety, you were logged out on other devices.</p>
          <Button asChild block className="mt-6">
            <Link to="/biz/login" replace>
              Log in
            </Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  if (step === 'reset') {
    return (
      <AuthLayout
        title="Set a new password"
        subtitle={
          <>
            If <span className="font-semibold text-ink">{formatIndianPhone(phone)}</span> has a SalonOS business account, we sent it a
            6-digit code.
          </>
        }
        back={() => setStep('phone')}
        step={{ current: 2, total: 2 }}
      >
        <form noValidate onSubmit={(e) => void submitReset(e)} className="flex flex-col gap-4">
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted">6-digit code</p>
            <OtpCodeInput
              value={code}
              onChange={(v) => {
                setCode(v);
                if (codeError) setCodeError(null);
              }}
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
            <div className="mt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2"
                disabled={countdown.secondsLeft > 0 || busy}
                loading={resending}
                onClick={async () => {
                  setCodeError(null);
                  setResending(true);
                  await requestCode();
                  setResending(false);
                }}
              >
                {countdown.secondsLeft > 0 ? `Resend code in ${formatCountdown(countdown.secondsLeft)}` : 'Resend code'}
              </Button>
            </div>
          </div>
          <Field label="New password" error={pwErrors.newPassword} hint="At least 8 characters.">
            <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" maxLength={128} />
          </Field>
          <Field label="Type it again" error={pwErrors.confirm}>
            <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" maxLength={128} />
          </Field>
          <FormError>{formError}</FormError>
          <Button type="submit" block loading={busy}>
            Save new password
          </Button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter the mobile number of your business account. We will send you a code to set a new password."
      back="/biz/login"
      step={{ current: 1, total: 2 }}
      footer={
        <p>
          Remembered it? <AuthLink to="/biz/login">Log in</AuthLink>
        </p>
      }
    >
      <form noValidate onSubmit={(e) => void submitPhone(e)} className="flex flex-col gap-4">
        <Field label="Mobile number" error={phoneError ?? undefined}>
          <PhoneInput
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              if (phoneError) setPhoneError(null);
            }}
            placeholder="98765 43210"
            autoFocus
          />
        </Field>
        <FormError>{formError}</FormError>
        <Button type="submit" block loading={busy}>
          Send code
        </Button>
      </form>
    </AuthLayout>
  );
}
