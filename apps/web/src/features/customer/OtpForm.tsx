import {
  formatIndianPhone,
  normalizeIndianPhone,
  type AuthResponse,
  type AuthUser,
  type MeResponse,
  type OtpRequestResponse,
} from '@salonos/shared';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useCustomerAuth } from '@/auth';
import { BottomSheet, Button, Field, Input } from '@/components/ui';
import { api, ApiError, getErrorMessage } from '@/lib/api';
import { CheckboxRow } from './controls';
import { OTP_LENGTH, OtpInput } from './OtpInput';

type Step = 'phone' | 'code' | 'profile';

export interface OtpFormProps {
  /** Called when the customer is fully logged in (and, if new, has given a name). */
  onDone: (user: AuthUser) => void;
  /** Called the moment a session exists (before the "your name" step for new customers). */
  onSessionStart?: () => void;
  /** Text on the last button of the phone step. */
  submitLabel?: string;
}

function secondsLeft(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}

function formatCountdown(s: number): string {
  return `0:${String(s).padStart(2, '0')}`;
}

/**
 * Customer login with phone + 6-digit code.
 * 1. +91 phone → POST /auth/otp/request
 * 2. 6 boxes → POST /auth/otp/verify → session saved
 * 3. New customers only (no name yet): name + WhatsApp/SMS consent (both unticked) → PATCH /me
 *
 * Consent is not sent with /auth/otp/verify on purpose: that call replaces the saved choice, so a returning
 * customer who had said yes would be switched off by the unticked boxes. Returning customers change it in Profile.
 */
export function OtpForm({ onDone, onSessionStart, submitLabel = 'Send code' }: OtpFormProps) {
  const { setSession, setUser } = useCustomerAuth();
  const [step, setStep] = useState<Step>('phone');

  // phone step
  const [phoneText, setPhoneText] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);

  // code step
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [resending, setResending] = useState(false);

  // profile step (new customers)
  const [pendingUser, setPendingUser] = useState<AuthUser | null>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState(false);
  const [sms, setSms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const ids = { code: useId(), codeHelp: useId() };
  const verifyingRef = useRef(false);

  const wait = secondsLeft(resendAt, now);
  useEffect(() => {
    if (step !== 'code' || wait <= 0) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [step, wait]);

  const requestCode = async (target: string): Promise<boolean> => {
    try {
      const res = await api<OtpRequestResponse>('/auth/otp/request', {
        method: 'POST',
        body: { phone: target, purpose: 'login' },
        realm: 'customer',
      });
      setDevCode(res.devCode ?? null);
      setResendAt(Date.now() + res.resendAfter * 1000);
      setNow(Date.now());
      return true;
    } catch (err) {
      const msg = getErrorMessage(err);
      if (step === 'phone') setPhoneError(msg);
      else setCodeError(msg);
      return false;
    }
  };

  const onSubmitPhone = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeIndianPhone(phoneText);
    if (!normalized) {
      setPhoneError('Enter a valid 10-digit mobile number');
      return;
    }
    setPhoneError(null);
    setRequesting(true);
    const ok = await requestCode(normalized);
    setRequesting(false);
    if (ok) {
      setPhone(normalized);
      setCode('');
      setCodeError(null);
      setStep('code');
    }
  };

  const verify = async (value: string) => {
    if (!phone || value.length !== OTP_LENGTH || verifyingRef.current) return;
    verifyingRef.current = true;
    setVerifying(true);
    setCodeError(null);
    try {
      const res = await api<AuthResponse>('/auth/otp/verify', {
        method: 'POST',
        body: { phone, code: value },
        realm: 'customer',
      });
      onSessionStart?.();
      setSession(res);
      if (res.user.name.trim()) {
        onDone(res.user);
      } else {
        setPendingUser(res.user);
        setStep('profile');
      }
    } catch (err) {
      setCodeError(getErrorMessage(err));
      // start the code again (wrong, expired or too many tries)
      if (err instanceof ApiError && err.status < 500 && err.status !== 0) setCode('');
    } finally {
      verifyingRef.current = false;
      setVerifying(false);
    }
  };

  const resend = async () => {
    if (!phone || wait > 0) return;
    setResending(true);
    setCodeError(null);
    const ok = await requestCode(phone);
    setResending(false);
    if (ok) setCode('');
  };

  const onSubmitProfile = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Please enter your name');
      return;
    }
    setNameError(null);
    setSaveError(null);
    setSaving(true);
    try {
      const me = await api<MeResponse>('/me', {
        method: 'PATCH',
        body: { name: trimmed, consent: { whatsapp, sms } },
        realm: 'customer',
      });
      const { favouriteSalonIds: _ignored, ...user } = me;
      setUser(user);
      onDone(user);
    } catch (err) {
      setSaveError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (step === 'profile' && pendingUser) {
    return (
      <form onSubmit={onSubmitProfile} noValidate className="flex flex-col gap-5">
        <div>
          <h2 className="text-lg font-bold text-ink">Welcome to SalonOS</h2>
          <p className="mt-1 text-sm text-muted">Tell us your name so the salon knows who is coming.</p>
        </div>
        <Field label="Your name" error={nameError ?? undefined} required>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={80}
            placeholder="e.g. Priya Sharma"
            autoFocus
          />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium text-muted">Booking updates (optional)</legend>
          <div className="mt-1">
            <CheckboxRow checked={whatsapp} onChange={setWhatsapp} label="Send me booking updates on WhatsApp" />
            <CheckboxRow checked={sms} onChange={setSms} label="Send me booking updates by SMS" />
          </div>
          <p className="mt-1 text-[13px] text-muted">You can change this any time in your profile.</p>
        </fieldset>
        {saveError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {saveError}
          </p>
        )}
        <Button type="submit" block loading={saving}>
          Continue
        </Button>
      </form>
    );
  }

  if (step === 'code' && phone) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
        noValidate
        className="flex flex-col gap-5"
      >
        <div>
          <label htmlFor={ids.code} className="text-sm font-medium text-muted">
            Enter the 6-digit code sent to
          </label>
          <div className="mt-0.5 flex items-center justify-between gap-3">
            <p className="text-base font-semibold text-ink tabular-nums">{formatIndianPhone(phone)}</p>
            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setCode('');
                setCodeError(null);
              }}
              className="-my-2 inline-flex min-h-11 items-center px-1 text-sm font-medium text-muted underline underline-offset-4 hover:text-ink"
            >
              Change number
            </button>
          </div>
        </div>
        <div>
          <OtpInput
            id={ids.code}
            aria-describedby={ids.codeHelp}
            value={code}
            onChange={(v) => {
              setCode(v);
              if (codeError) setCodeError(null);
            }}
            onComplete={(v) => void verify(v)}
            invalid={Boolean(codeError)}
            disabled={verifying}
            autoFocus
          />
          <div id={ids.codeHelp} className="mt-2 min-h-5">
            {codeError ? (
              <p role="alert" className="text-[13px] font-medium text-danger">
                {codeError}
              </p>
            ) : devCode ? (
              <p className="text-[13px] text-muted">
                Dev code: <span className="font-semibold tracking-wider text-ink tabular-nums">{devCode}</span>
              </p>
            ) : null}
          </div>
        </div>
        <Button type="submit" block loading={verifying} disabled={code.length !== OTP_LENGTH}>
          Verify and continue
        </Button>
        <div className="-mt-2 text-center">
          {wait > 0 ? (
            <p className="py-3 text-sm text-muted">
              Resend code in <span className="tabular-nums">{formatCountdown(wait)}</span>
            </p>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => void resend()} loading={resending}>
              Resend code
            </Button>
          )}
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={onSubmitPhone} noValidate className="flex flex-col gap-5">
      <Field label="Mobile number" error={phoneError ?? undefined} hint="We'll send you a 6-digit code by SMS.">
        <Input
          prefix="+91"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="98765 43210"
          maxLength={14}
          value={phoneText}
          onChange={(e) => {
            setPhoneText(e.target.value);
            if (phoneError) setPhoneError(null);
          }}
          autoFocus
        />
      </Field>
      <Button type="submit" block loading={requesting}>
        {submitLabel}
      </Button>
    </form>
  );
}

export interface OtpSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (user: AuthUser) => void;
  title?: string;
  description?: string;
}

/** The same login form in a bottom sheet (used by "Confirm booking" when not logged in). */
export function OtpSheet({
  open,
  onOpenChange,
  onDone,
  title = 'Log in to book',
  description = 'Use your mobile number. No password needed.',
}: OtpSheetProps) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={title} description={description}>
      {/* key: start fresh every time the sheet opens */}
      {open && <OtpForm onDone={onDone} submitLabel="Send code" />}
    </BottomSheet>
  );
}
