import { formatIndianPhone, type AuthUser, type ConsentState, type MeResponse } from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useCustomerAuth } from '@/auth';
import { Avatar, Button, Card, ErrorState, Field, Input, Page, PageHeader, Skeleton, toast } from '@/components/ui';
import { SwitchRow, customerKeys, useMe } from '@/features/customer';
import { api, getErrorMessage } from '@/lib/api';

function toUser(me: MeResponse): AuthUser {
  const { favouriteSalonIds: _favourites, ...user } = me;
  return user;
}

function ProfileSkeleton() {
  return (
    <div role="status" aria-label="Loading profile" className="flex flex-col gap-4">
      <div className="flex items-center gap-4 rounded-2xl border border-line bg-card p-5">
        <Skeleton className="size-16 rounded-full" />
        <div className="flex-1">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-2 h-4 w-40" />
        </div>
      </div>
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
  );
}

/** Name, phone, WhatsApp/SMS consent switches, log out. */
export default function ProfilePage() {
  const { user, setUser, logout } = useCustomerAuth();
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const profile: AuthUser | null = me.data ? toUser(me.data) : user;

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [consentDraft, setConsentDraft] = useState<ConsentState | null>(null);
  const [savingConsent, setSavingConsent] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const saveMe = async (body: { name?: string; consent?: ConsentState }): Promise<MeResponse> => {
    const updated = await api<MeResponse>('/me', { method: 'PATCH', body, realm: 'customer' });
    qc.setQueryData(customerKeys.me(), updated);
    setUser(toUser(updated));
    return updated;
  };

  if (!profile) {
    return (
      <Page width="narrow">
        <PageHeader title="Profile" back={false} />
        {me.isError ? (
          <ErrorState error={me.error} onRetry={() => void me.refetch()} retrying={me.isFetching} />
        ) : (
          <ProfileSkeleton />
        )}
      </Page>
    );
  }

  const name = nameDraft ?? profile.name;
  const nameChanged = name.trim() !== profile.name;
  const consent = consentDraft ?? profile.consent;

  const onSaveName = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Please enter your name');
      return;
    }
    setNameError(null);
    setSavingName(true);
    try {
      await saveMe({ name: trimmed });
      setNameDraft(null);
      toast.success('Name saved');
    } catch (err) {
      setNameError(getErrorMessage(err));
    } finally {
      setSavingName(false);
    }
  };

  const onToggle = async (channel: keyof ConsentState, value: boolean) => {
    const previous = consent;
    const next = { ...consent, [channel]: value };
    setConsentDraft(next);
    setSavingConsent(true);
    try {
      await saveMe({ consent: next });
      setConsentDraft(null);
      toast.success('Saved');
    } catch (err) {
      setConsentDraft(previous);
      toast.error(getErrorMessage(err));
    } finally {
      setSavingConsent(false);
    }
  };

  const onLogout = async () => {
    setLoggingOut(true);
    // leave the logged-in page first, so the login guard doesn't send us to the login screen
    await navigate('/', { replace: true });
    await logout();
    toast.success('You are logged out');
  };

  return (
    <Page width="narrow">
      <PageHeader title="Profile" back={false} />

      <div className="flex flex-col gap-4">
        <Card padding="lg" className="flex items-center gap-4">
          <Avatar name={profile.name || 'You'} size="xl" />
          <div className="min-w-0">
            <p className="truncate text-lg font-bold text-ink">{profile.name || 'No name yet'}</p>
            <p className="text-[15px] text-muted tabular-nums">{formatIndianPhone(profile.phone)}</p>
          </div>
        </Card>

        <Card padding="lg">
          <form onSubmit={onSaveName} noValidate className="flex flex-col gap-3">
            <Field label="Your name" error={nameError ?? undefined} hint="The salon sees this name on your bookings.">
              <Input
                value={name}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  if (nameError) setNameError(null);
                }}
                autoComplete="name"
                maxLength={80}
              />
            </Field>
            <Button type="submit" size="md" className="self-start" disabled={!nameChanged} loading={savingName}>
              Save name
            </Button>
          </form>
        </Card>

        <Card padding="lg">
          <h2 className="text-base font-semibold text-ink">Booking updates</h2>
          <p className="mt-0.5 text-sm text-muted">Booking confirmations and reminders. You can turn these off any time.</p>
          <div className="mt-2 divide-y divide-line">
            <SwitchRow
              label="WhatsApp"
              hint="Messages on WhatsApp"
              checked={consent.whatsapp}
              disabled={savingConsent}
              onChange={(v) => void onToggle('whatsapp', v)}
            />
            <SwitchRow
              label="SMS"
              hint="Text messages to your phone"
              checked={consent.sms}
              disabled={savingConsent}
              onChange={(v) => void onToggle('sms', v)}
            />
          </div>
        </Card>

        <Button variant="outline" block onClick={() => void onLogout()} loading={loggingOut}>
          Log out
        </Button>
      </div>
    </Page>
  );
}
