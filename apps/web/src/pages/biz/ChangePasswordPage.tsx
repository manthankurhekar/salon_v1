import type { AuthResponse } from '@salonos/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { safeNext, useBizAuth } from '@/auth';
import { Button, Field, toast } from '@/components/ui';
import { fieldErrorsOf, formErrorMessage } from '@/features/biz-setup/apiErrors';
import { checkNewPassword } from '@/features/biz-setup/authFlow';
import { AuthLayout } from '@/features/biz-setup/authLayout';
import { FormError, PasswordInput } from '@/features/biz-setup/controls';
import { api, ApiError } from '@/lib/api';

interface Errors {
  currentPassword?: string;
  newPassword?: string;
  confirm?: string;
}

/** Change password. Staff land here on first login (temporary password) and must finish it to continue. */
export default function ChangePasswordPage() {
  const { user, setSession, logout } = useBizAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'), '/biz');
  const forced = Boolean(user?.mustChangePassword);

  const [current, setCurrent] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const local: Errors = { ...checkNewPassword(newPassword, confirm) };
    if (!current) local.currentPassword = forced ? 'Enter the temporary password you were given' : 'Enter your current password';
    else if (!local.newPassword && current === newPassword) local.newPassword = 'Pick a password that is different from the current one';
    setErrors(local);
    if (Object.keys(local).length) return;

    setBusy(true);
    try {
      // The API signs out every other device and returns a fresh session for this one.
      const res = await api<AuthResponse>('/auth/password', { method: 'POST', realm: 'business', body: { currentPassword: current, newPassword } });
      setSession(res);
      toast.success('Password changed', { description: 'You were logged out on your other devices.' });
      void navigate(next.startsWith('/biz/change-password') ? '/biz' : next, { replace: true });
    } catch (err) {
      setBusy(false);
      const fe = fieldErrorsOf(err);
      if (fe.currentPassword || fe.newPassword) setErrors({ currentPassword: fe.currentPassword, newPassword: fe.newPassword });
      else if (err instanceof ApiError && err.status === 400 && /current password/i.test(err.message)) {
        setErrors({ currentPassword: forced ? 'This is not the temporary password. Check it and try again.' : 'Current password is wrong' });
      } else setFormError(formErrorMessage(err));
    }
  };

  return (
    <AuthLayout
      title={forced ? 'Set your own password' : 'Change password'}
      subtitle={
        forced
          ? 'Please set your own password before you continue. Use the temporary password you were given as the current one.'
          : user
            ? `For ${user.email ?? user.name}.`
            : undefined
      }
      back={forced ? undefined : next}
      footer={
        forced && (
          <Button
            variant="ghost"
            size="sm"
            loading={leaving}
            onClick={async () => {
              setLeaving(true);
              await logout();
              void navigate('/biz/login', { replace: true });
            }}
          >
            Log out instead
          </Button>
        )
      }
    >
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {/* Helps password managers save the new password for the right account. */}
        <input type="text" name="username" autoComplete="username" value={user?.email ?? user?.phone ?? ''} readOnly hidden />
        <Field label={forced ? 'Temporary password' : 'Current password'} error={errors.currentPassword}>
          <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" maxLength={128} autoFocus />
        </Field>
        <Field label="New password" error={errors.newPassword} hint="At least 8 characters.">
          <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" maxLength={128} />
        </Field>
        <Field label="Type the new password again" error={errors.confirm}>
          <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" maxLength={128} />
        </Field>
        <FormError>{formError}</FormError>
        <Button type="submit" block loading={busy}>
          Save password
        </Button>
      </form>
    </AuthLayout>
  );
}
