import { APPOINTMENT_STATUSES } from '@salonos/shared';
import { CalendarX, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Avatar,
  BackButton,
  BottomSheet,
  BottomSheetClose,
  Button,
  Card,
  Chip,
  ConfirmBar,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Label,
  Page,
  PageHeader,
  PillTabs,
  Price,
  SectionTitle,
  Skeleton,
  Spinner,
  StatCard,
  StatusTag,
  Textarea,
  Time,
  toast,
} from '@/components/ui';
import { ApiError } from '@/lib/api';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="mb-3 font-mono text-xs font-semibold tracking-wider text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

const SERVICES = ['Haircut · 45 min', 'Beard trim · 20 min', 'Facial · 50 min', 'Hair spa · 60 min'];
const CATEGORIES = ['Haircut', 'Hair Styling', 'Beard', 'Facial', 'Hair Spa', 'Grooming'];

/** Dev-only: every UI kit component in one place (/dev/ui). */
export default function UiGalleryPage() {
  const [tab, setTab] = useState<'services' | 'stylists' | 'reviews'>('services');
  const [stylist, setStylist] = useState('rohan');
  const [view, setView] = useState<'day' | 'week'>('day');
  const [picked, setPicked] = useState<string[]>([SERVICES[0]!, SERVICES[1]!]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showBar, setShowBar] = useState(true);
  const [loading, setLoading] = useState(false);

  const toggle = (s: string) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));

  return (
    <div className="min-h-dvh">
      <Page width="default">
        <PageHeader
          title="UI kit"
          subtitle="Dev only · import from @/components/ui"
          back="/"
          right={<Avatar name="Priya Sharma" />}
        />

        <Section title="Button">
          <div className="flex flex-col gap-3">
            <Button block>
              <Plus /> Add walk-in
            </Button>
            <div className="grid grid-cols-2 gap-3">
              <Button size="md">Accept</Button>
              <Button size="md" variant="secondary">
                Reject
              </Button>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" size="sm">
                Outline
              </Button>
              <Button variant="ghost" size="sm">
                Ghost
              </Button>
              <Button variant="danger" size="sm">
                Danger
              </Button>
              <Button size="sm" disabled>
                Disabled
              </Button>
              <Button
                size="sm"
                loading={loading}
                onClick={() => {
                  setLoading(true);
                  setTimeout(() => setLoading(false), 1500);
                }}
              >
                {loading ? 'Saving…' : 'Click to load'}
              </Button>
              <Button size="icon" variant="secondary" aria-label="Add">
                <Plus />
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to="/">asChild Link</Link>
              </Button>
            </div>
          </div>
        </Section>

        <Section title="BackButton · PageHeader">
          <div className="flex flex-col gap-3">
            <div className="flex gap-3">
              <BackButton to="/" />
              <BackButton to="/" label="Close" />
            </div>
            <Card>
              <PageHeader title="Pick date & time" back="/" className="mb-0" />
            </Card>
            <Card>
              <PageHeader
                title="Good morning, Priya"
                subtitle="Sat, 19 Dec · Luxe & Co. Studio"
                back={false}
                right={<Avatar name="Priya Sharma" size="lg" />}
                className="mb-0"
              />
            </Card>
          </div>
        </Section>

        <Section title="Card · SectionTitle · Price">
          <SectionTitle title="Popular nearby" to="/search" />
          <Card className="mb-3 flex items-center justify-between">
            <div>
              <p className="font-semibold">Haircut + Beard trim</p>
              <p className="text-sm text-muted">65 min · with Rohan</p>
            </div>
            <Price paise={59800} className="text-lg font-bold" />
          </Card>
          <Card padding="none" className="divide-y divide-line">
            {[
              ['Haircut', 45, 39900],
              ['Beard trim', 20, 19900],
              ['Facial', 50, 79950],
            ].map(([name, min, paise]) => (
              <div key={name} className="flex items-start justify-between px-4 py-3.5">
                <div>
                  <p className="font-semibold">{name}</p>
                  <p className="text-sm text-muted">{min} min</p>
                </div>
                <Price paise={Number(paise)} className="font-bold" />
              </div>
            ))}
          </Card>
          <p className="mt-3 text-sm text-muted">
            Strike: <Price paise={74900} strike /> · Time: <Time iso="2026-12-19T06:15:00.000Z" />
          </p>
        </Section>

        <Section title="StatCard">
          <div className="grid grid-cols-2 gap-3">
            <StatCard className="col-span-2" layout="inline" label="Today's revenue" value={<Price paise={845000} />} />
            <StatCard label="Appointments" value={14} />
            <StatCard label="Walk-ins" value={4} />
            <StatCard label="Completed" value={6} />
            <StatCard label="Pending" value={3} loading />
          </div>
        </Section>

        <Section title="StatusTag">
          <div className="flex flex-wrap gap-2">
            {APPOINTMENT_STATUSES.map((s) => (
              <StatusTag key={s} status={s} />
            ))}
            <StatusTag status="confirmed" source="walkin" />
            <StatusTag status="pending" label="Pending" />
            <StatusTag status="confirmed" size="sm" />
          </div>
          <div className="mt-3 rounded-xl border-2 border-dashed border-line-strong px-3 py-2 text-sm text-muted">
            Break — calendar breaks use a dashed border (no fill)
          </div>
        </Section>

        <Section title="Chip">
          <Label className="mb-2 block font-semibold text-ink">Services</Label>
          <div className="mb-4 flex flex-wrap gap-2">
            {SERVICES.map((s) => (
              <Chip key={s} selected={picked.includes(s)} onClick={() => toggle(s)}>
                {s}
              </Chip>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {CATEGORIES.map((c) => (
              <Chip key={c} shape="rounded" asChild>
                <Link to={`/search?category=${encodeURIComponent(c)}`}>{c}</Link>
              </Chip>
            ))}
          </div>
        </Section>

        <Section title="PillTabs">
          <div className="flex flex-col gap-3">
            <PillTabs
              aria-label="Salon sections"
              value={tab}
              onChange={setTab}
              items={[
                { value: 'services', label: 'Services' },
                { value: 'stylists', label: 'Stylists' },
                { value: 'reviews', label: 'Reviews' },
              ]}
            />
            <PillTabs
              aria-label="Stylist"
              fill
              value={stylist}
              onChange={setStylist}
              items={[
                { value: 'rohan', label: 'Rohan' },
                { value: 'meera', label: 'Meera' },
                { value: 'imran', label: 'Imran' },
              ]}
            />
            <PillTabs
              aria-label="Calendar view"
              size="sm"
              value={view}
              onChange={setView}
              items={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week', disabled: true },
              ]}
            />
          </div>
        </Section>

        <Section title="Avatar">
          <div className="flex flex-wrap items-end gap-4">
            <Avatar initials="Any" size="lg" />
            <Avatar name="Rohan" size="lg" selected />
            <Avatar name="Meera" size="lg" />
            <Avatar name="Aarav Kumar" size="md" />
            <Avatar name="Neha R." size="sm" />
            <Avatar name="Priya Sharma" size="xl" />
          </div>
        </Section>

        <Section title="Input · Textarea · Field">
          <div className="flex flex-col gap-4">
            <Field label="Customer name">
              <Input placeholder="e.g. Vikram S." autoComplete="name" />
            </Field>
            <Field label="Phone number" hint="Optional. We never share it.">
              <Input prefix="+91" inputMode="numeric" placeholder="98765 43210" autoComplete="tel-national" />
            </Field>
            <Field label="Email" error="Enter a valid email" required>
              <Input type="email" defaultValue="priya@" />
            </Field>
            <Field label="Duration">
              <Input inputMode="numeric" defaultValue="45" suffix="min" />
            </Field>
            <Field label="Notes">
              <Textarea placeholder="Anything the stylist should know" />
            </Field>
            <Field label="Disabled">
              <Input disabled defaultValue="Can't edit" />
            </Field>
          </div>
        </Section>

        <Section title="BottomSheet · Toast">
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" size="sm" onClick={() => setSheetOpen(true)}>
              Open bottom sheet
            </Button>
            <Button variant="outline" size="sm" onClick={() => toast.success('Walk-in added', { description: 'Imran · 11:45 AM' })}>
              Success toast
            </Button>
            <Button variant="outline" size="sm" onClick={() => toast.error('That slot was just taken. Pick another time.')}>
              Error toast
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowBar((v) => !v)}>
              {showBar ? 'Hide' : 'Show'} ConfirmBar
            </Button>
          </div>
          <BottomSheet
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            title="Neha R. · Facial"
            description="12:00 PM · Meera · 50 min"
            footer={
              <>
                <BottomSheetClose asChild>
                  <Button variant="secondary" size="md">
                    Reject
                  </Button>
                </BottomSheetClose>
                <Button size="md" onClick={() => setSheetOpen(false)}>
                  Accept
                </Button>
              </>
            }
          >
            <div className="flex items-center justify-between">
              <StatusTag status="pending" />
              <Price paise={79900} className="font-bold" />
            </div>
            <p className="mt-3 text-sm text-muted">Booked online 10 minutes ago. Auto-expires if not answered.</p>
          </BottomSheet>
        </Section>

        <Section title="Skeleton · Spinner">
          <div className="flex items-center gap-4">
            <Spinner size="sm" />
            <Spinner />
            <Spinner size="lg" />
          </div>
          <div className="mt-4 flex flex-col gap-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-20 w-full rounded-2xl" />
          </div>
        </Section>

        <Section title="EmptyState · ErrorState">
          <div className="flex flex-col gap-3">
            <EmptyState
              icon={<CalendarX />}
              title="No bookings yet"
              text="When you book a salon, it shows up here."
              action={
                <Button asChild size="md">
                  <Link to="/">Find a salon</Link>
                </Button>
              }
            />
            <ErrorState error={new ApiError(0, 'NETWORK_ERROR', 'offline')} onRetry={() => toast('Retrying…')} />
          </div>
        </Section>
      </Page>

      {showBar && (
        <ConfirmBar summary="65 min · 11:45 AM – 12:50 PM" summaryEnd={<Price paise={59800} />}>
          <Button block onClick={() => toast.success('Reserved')}>
            Add walk-in &amp; reserve slot
          </Button>
        </ConfirmBar>
      )}
    </div>
  );
}
