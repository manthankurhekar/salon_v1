import type { AuthUser, CreateSalonResponse, OwnerSalonDTO, SalonWithClashes, ServiceDTO, StaffDTO, UpdateSalonBody } from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, ExternalLink, PartyPopper, Pencil, Plus, Scissors, Search, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useBizAuth } from '@/auth';
import {
  Avatar,
  Button,
  Card,
  Chip,
  ConfirmBar,
  EmptyState,
  ErrorState,
  Page,
  PageSkeleton,
  Price,
  Skeleton,
  StatusTag,
  toast,
} from '@/components/ui';
import {
  AddressFields,
  AreaPicker,
  CHECKLIST_ITEMS,
  DetailsFields,
  durationLabel,
  EMPTY_ADDRESS,
  fieldErrorsOf,
  formatPhoneDisplay,
  formErrorMessage,
  FormError,
  fromOpeningHours,
  HoursEditor,
  hasOpenDay,
  phoneForInput,
  pickFieldErrors,
  readReachedStep,
  resumeStep,
  saveReachedStep,
  SectionCard,
  SERVICE_TEMPLATES,
  ServiceSheet,
  setupKeys,
  StaffSheet,
  STEP_TITLES,
  stepIndex,
  toOpeningHours,
  useOwnerSalon,
  useRefreshSalonData,
  useSalonServices,
  useSalonStaff,
  validateAddress,
  validateDetails,
  validateWeek,
  weekSummary,
  WIZARD_STEPS,
  type AddressValues,
  type DayRow,
  type DetailsValues,
  type PickedLocation,
  type ServiceFormValues,
  type WizardStep,
} from '@/features/biz-setup';
import { StepBar } from '@/features/biz-setup/authLayout';
import { Brand } from '@/layouts/ShellNav';
import { api, ApiError } from '@/lib/api';

const STEP_HINTS: Record<WizardStep, string> = {
  details: 'Tell customers who you are. You can change all of this later in Settings.',
  location: 'Customers use this to find salons near them.',
  hours: 'Online bookings are only offered when you are open.',
  services: 'Add what customers can book. Add at least one now; you can add more any time.',
  staff: 'Add the people who do the services. Add yourself too if you take customers.',
  review: 'Check everything, then publish to start taking bookings.',
};

/** What the owner typed before the salon exists (details + address are sent together in POST /biz/salons). */
interface Draft {
  details: DetailsValues;
  address: AddressValues;
  picked: PickedLocation | null;
}

function detailsFromSalon(s: OwnerSalonDTO): DetailsValues {
  return { name: s.name, phone: phoneForInput(s.phone), description: s.description ?? '', categories: [...s.categories] };
}

function pickedFromSalon(s: OwnerSalonDTO): PickedLocation | null {
  if (!s.location) return null;
  return { lat: s.location.lat, lng: s.location.lng, area: s.address.area, city: s.address.city, state: s.address.state, source: 'area' };
}

/** Salon setup wizard: Details → Location → Hours → Services → Stylists → Review + Publish. Resumes where the owner left off. */
export default function OnboardingPage() {
  const { user, logout } = useBizAuth();
  const salonId = user?.salonId ?? null;
  const salonQ = useOwnerSalon(salonId);
  const servicesQ = useSalonServices(salonId);
  const staffQ = useSalonStaff(salonId);
  const [step, setStep] = useState<WizardStep | null>(null);
  const [draft, setDraft] = useState<Draft>(() => ({
    details: { name: '', phone: phoneForInput(user?.phone), description: '', categories: [] },
    address: EMPTY_ADDRESS,
    picked: null,
  }));
  const [detailsErrors, setDetailsErrors] = useState<Partial<Record<keyof DetailsValues, string>>>({});
  const [leaving, setLeaving] = useState(false);

  // Where to start: worked out once from what the server has, then the owner moves with Next/Back.
  const loadingResume = !!salonId && (salonQ.isPending || servicesQ.isPending || staffQ.isPending);
  const resumeError = salonId ? (salonQ.error ?? servicesQ.error ?? staffQ.error) : null;
  const resumed =
    step === null && !loadingResume && !resumeError
      ? resumeStep({
          salon: salonQ.data ?? null,
          servicesCount: (servicesQ.data ?? []).filter((s) => s.active).length,
          staffCount: (staffQ.data ?? []).filter((s) => s.active).length,
          reached: salonId ? readReachedStep(salonId) : null,
        })
      : null;
  // Freeze the resume step the first time it is known. Otherwise adding the first service would move the owner
  // on by itself (the "where to resume" answer changes as soon as the data changes).
  if (step === null && resumed !== null) setStep(resumed);
  const current = step ?? resumed;

  const go = (next: WizardStep) => {
    setStep(next);
    window.scrollTo({ top: 0 });
  };
  const goNextFrom = (from: WizardStep, id: string | null) => {
    const next = WIZARD_STEPS[stepIndex(from) + 1] ?? 'review';
    if (id) saveReachedStep(id, from);
    go(next);
  };

  const header = (
    <div className="mb-5 flex items-center justify-between gap-3">
      <Brand suffix="Business" />
      <Button
        variant="ghost"
        size="sm"
        className="-mr-2"
        loading={leaving}
        onClick={async () => {
          setLeaving(true);
          await logout();
        }}
      >
        Log out
      </Button>
    </div>
  );

  if (current === null) {
    return (
      <div className="min-h-dvh bg-bg">
        <Page>
          {header}
          {resumeError ? (
            <ErrorState
              title="Couldn't load your salon"
              error={resumeError}
              retrying={salonQ.isFetching || servicesQ.isFetching || staffQ.isFetching}
              onRetry={() => {
                void salonQ.refetch();
                void servicesQ.refetch();
                void staffQ.refetch();
              }}
            />
          ) : (
            <PageSkeleton />
          )}
        </Page>
      </div>
    );
  }

  const idx = stepIndex(current);
  const salon = salonQ.data ?? null;
  const isLive = current === 'review' && salon?.status === 'active';

  return (
    <div className="min-h-dvh bg-bg">
      <Page>
        {header}
        <StepBar current={idx + 1} total={WIZARD_STEPS.length} />
        <h1 className="mt-4 text-2xl leading-tight font-bold tracking-tight text-ink">{isLive ? 'All done' : STEP_TITLES[current]}</h1>
        <p className="mt-1 mb-5 text-[15px] text-muted">{isLive ? 'Your salon is set up and taking bookings.' : STEP_HINTS[current]}</p>

        {current === 'details' && (
          <DetailsStep
            salon={salon}
            draft={draft}
            setDraft={setDraft}
            errors={detailsErrors}
            setErrors={setDetailsErrors}
            onNext={() => goNextFrom('details', salonId)}
          />
        )}
        {current === 'location' && (
          <LocationStep
            salon={salon}
            draft={draft}
            setDraft={setDraft}
            onBack={() => go('details')}
            onDetailsErrors={(e) => {
              setDetailsErrors(e);
              go('details');
            }}
            onNext={(id) => goNextFrom('location', id)}
          />
        )}
        {current === 'hours' && salon && <HoursStep salon={salon} onBack={() => go('location')} onNext={() => goNextFrom('hours', salon.id)} />}
        {current === 'services' && salon && (
          <ServicesStep salonId={salon.id} onBack={() => go('hours')} onNext={() => goNextFrom('services', salon.id)} />
        )}
        {current === 'staff' && salon && (
          <StaffStep salon={salon} user={user} onBack={() => go('services')} onNext={() => goNextFrom('staff', salon.id)} />
        )}
        {current === 'review' && salon && <ReviewStep salon={salon} onEdit={go} />}
        {/* A step that needs the salon but it is still loading (e.g. just after it was created). */}
        {current !== 'details' && current !== 'location' && !salon && (salonQ.isError ? <ErrorState error={salonQ.error} onRetry={() => void salonQ.refetch()} /> : <PageSkeleton />)}
      </Page>
    </div>
  );
}

// ------------------------------------------------------------------ step 1: details

function DetailsStep({
  salon,
  draft,
  setDraft,
  errors,
  setErrors,
  onNext,
}: {
  salon: OwnerSalonDTO | null;
  draft: Draft;
  setDraft: (fn: (d: Draft) => Draft) => void;
  errors: Partial<Record<keyof DetailsValues, string>>;
  setErrors: (e: Partial<Record<keyof DetailsValues, string>>) => void;
  onNext: () => void;
}) {
  const qc = useQueryClient();
  // Before the salon exists the values live in the wizard's draft; afterwards they are edited here and PATCHed.
  const [edited, setEdited] = useState<DetailsValues>(() => (salon ? detailsFromSalon(salon) : draft.details));
  const values = salon ? edited : draft.details;
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const onChange = (v: DetailsValues) => {
    if (salon) setEdited(v);
    else setDraft((d) => ({ ...d, details: v }));
  };

  const next = async () => {
    setFormError(null);
    const local = validateDetails(values);
    setErrors(local);
    if (Object.keys(local).length) return;
    if (!salon) {
      onNext();
      return;
    }
    const body: UpdateSalonBody = {
      name: values.name.trim(),
      phone: values.phone.trim(),
      description: values.description.trim(),
      categories: values.categories,
    };
    setSaving(true);
    try {
      const updated = await api<OwnerSalonDTO>(`/biz/salons/${salon.id}`, { method: 'PATCH', body });
      qc.setQueryData(setupKeys.salon(salon.id), updated);
      onNext();
    } catch (err) {
      const fe = fieldErrorsOf(err);
      setErrors({ name: fe.name, phone: fe.phone, description: fe.description, categories: fe.categories });
      if (!fe.name && !fe.phone && !fe.description && !fe.categories) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void next();
      }}
    >
      <Card padding="lg">
        <DetailsFields value={values} onChange={onChange} errors={errors} disabled={saving} />
      </Card>
      <div className="mt-4">
        <FormError>{formError}</FormError>
      </div>
      <ConfirmBar>
        <Button type="submit" block loading={saving}>
          Next: location
        </Button>
      </ConfirmBar>
    </form>
  );
}

// ------------------------------------------------------------------ step 2: location (creates the salon)

function LocationStep({
  salon,
  draft,
  setDraft,
  onBack,
  onDetailsErrors,
  onNext,
}: {
  salon: OwnerSalonDTO | null;
  draft: Draft;
  setDraft: (fn: (d: Draft) => Draft) => void;
  onBack: () => void;
  onDetailsErrors: (e: Partial<Record<keyof DetailsValues, string>>) => void;
  onNext: (salonId: string) => void;
}) {
  const qc = useQueryClient();
  const { user, setSession } = useBizAuth();
  const [address, setAddress] = useState<AddressValues>(() => (salon ? { ...salon.address } : draft.address));
  const [picked, setPicked] = useState<PickedLocation | null>(() => (salon ? pickedFromSalon(salon) : draft.picked));
  const [errors, setErrors] = useState<Partial<Record<keyof AddressValues | 'location', string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Keep the draft in step, so Back to details and forward again does not lose anything.
  const updateAddress = (a: AddressValues) => {
    setAddress(a);
    if (!salon) setDraft((d) => ({ ...d, address: a }));
  };
  const onPick = (p: PickedLocation) => {
    setPicked(p);
    setErrors((e) => ({ ...e, location: undefined }));
    const a = {
      ...address,
      area: p.area || address.area,
      city: p.city || address.city,
      state: p.state || address.state,
    };
    updateAddress(a);
    if (!salon) setDraft((d) => ({ ...d, picked: p, address: a }));
  };

  const next = async () => {
    setFormError(null);
    const local: Partial<Record<keyof AddressValues | 'location', string>> = validateAddress(address);
    if (!picked) local.location = 'Use your current location or pick your area, so customers nearby can find you.';
    setErrors(local);
    if (Object.keys(local).length || !picked) return;
    const cleanAddress: AddressValues = {
      line1: address.line1.trim(),
      area: address.area.trim(),
      city: address.city.trim(),
      state: address.state.trim(),
      pincode: address.pincode.trim(),
    };
    const location = { lat: picked.lat, lng: picked.lng };
    setSaving(true);
    try {
      if (salon) {
        const updated = await api<OwnerSalonDTO>(`/biz/salons/${salon.id}`, { method: 'PATCH', body: { address: cleanAddress, location } });
        qc.setQueryData(setupKeys.salon(salon.id), updated);
        onNext(salon.id);
        return;
      }
      const d = draft.details;
      const res = await api<CreateSalonResponse>('/biz/salons', {
        method: 'POST',
        body: {
          name: d.name.trim(),
          phone: d.phone.trim(),
          ...(d.description.trim() ? { description: d.description.trim() } : {}),
          categories: d.categories,
          address: cleanAddress,
          location,
        },
      });
      qc.setQueryData(setupKeys.salon(res.salon.id), res.salon);
      // The new token carries the salonId, so the next calls are allowed for this salon.
      if (user) setSession({ accessToken: res.accessToken, expiresIn: res.expiresIn, user: { ...user, salonId: res.salon.id } });
      toast.success('Salon created', { description: 'Now set your opening hours.' });
      onNext(res.salon.id);
    } catch (err) {
      const fe = fieldErrorsOf(err);
      const detailErrs = { name: fe.name, phone: fe.phone, description: fe.description, categories: fe.categories };
      if (Object.values(detailErrs).some(Boolean)) {
        onDetailsErrors(detailErrs);
        return;
      }
      const ae = pickFieldErrors(fe, 'address.');
      setErrors({ ...ae, location: fe['location.lat'] ?? fe['location.lng'] ?? fe.location });
      if (!Object.keys(ae).length && !fe.location && !fe['location.lat'] && !fe['location.lng']) {
        setFormError(err instanceof ApiError && err.status === 409 ? `${err.message} Reload this page to continue setting it up.` : formErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void next();
      }}
    >
      <SectionCard title="Where is your salon?" description="Your exact pin is used for “near me” search.">
        <AreaPicker value={picked} onChange={onPick} error={errors.location} />
      </SectionCard>
      <SectionCard title="Address" description="Shown to customers on your salon page.">
        <AddressFields value={address} onChange={updateAddress} errors={errors} disabled={saving} />
      </SectionCard>
      <FormError>{formError}</FormError>
      <ConfirmBar>
        <Button type="button" variant="outline" onClick={onBack} disabled={saving}>
          Back
        </Button>
        <Button type="submit" loading={saving}>
          {salon ? 'Next: hours' : 'Create salon'}
        </Button>
      </ConfirmBar>
    </form>
  );
}

// ------------------------------------------------------------------ step 3: hours

function HoursStep({ salon, onBack, onNext }: { salon: OwnerSalonDTO; onBack: () => void; onNext: () => void }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<DayRow[]>(() => fromOpeningHours(salon.openingHours));
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const next = async () => {
    setFormError(null);
    const e = validateWeek(rows);
    setErrors(e);
    if (Object.keys(e).length) {
      // The wrong day may be far above the Next button: show it.
      requestAnimationFrame(() => document.querySelector('[data-hours-step] [role="alert"]')?.scrollIntoView({ block: 'center' }));
      return;
    }
    if (!hasOpenDay(rows)) {
      setFormError('Turn on at least one day. Customers can only book when you are open.');
      return;
    }
    setSaving(true);
    try {
      const res = await api<SalonWithClashes>(`/biz/salons/${salon.id}/hours`, { method: 'PUT', body: { openingHours: toOpeningHours(rows) } });
      qc.setQueryData(setupKeys.salon(salon.id), res.salon);
      onNext();
    } catch (err) {
      setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card padding="lg" data-hours-step>
        <HoursEditor value={rows} onChange={setRows} errors={errors} disabled={saving} />
      </Card>
      <div className="mt-4">
        <FormError>{formError}</FormError>
      </div>
      <ConfirmBar>
        <Button variant="outline" onClick={onBack} disabled={saving}>
          Back
        </Button>
        <Button onClick={() => void next()} loading={saving}>
          Next: services
        </Button>
      </ConfirmBar>
    </>
  );
}

// ------------------------------------------------------------------ step 4: services

function ServicesStep({ salonId, onBack, onNext }: { salonId: string; onBack: () => void; onNext: () => void }) {
  const servicesQ = useSalonServices(salonId);
  // Usually empty here (stylists come next), but the owner may come back to this step later.
  const staffQ = useSalonStaff(salonId);
  const refresh = useRefreshSalonData();
  const [sheet, setSheet] = useState<{ key: number; service?: ServiceDTO; initial?: Partial<ServiceFormValues> } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const open = (s: { service?: ServiceDTO; initial?: Partial<ServiceFormValues> }) => {
    setSheet({ key: Date.now(), ...s });
    setSheetOpen(true);
  };

  const services = servicesQ.data ?? [];
  const activeCount = services.filter((s) => s.active).length;
  const names = new Set(services.map((s) => s.name.trim().toLowerCase()));
  const templates = SERVICE_TEMPLATES.filter((t) => !names.has(t.name.toLowerCase()));

  return (
    <>
      {servicesQ.isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-18 rounded-2xl" />
          <Skeleton className="h-18 rounded-2xl" />
        </div>
      ) : servicesQ.isError ? (
        <ErrorState error={servicesQ.error} onRetry={() => void servicesQ.refetch()} retrying={servicesQ.isFetching} />
      ) : services.length === 0 ? (
        <EmptyState
          icon={<Scissors />}
          title="No services yet"
          text="Tap a common service below to start, or add your own."
          action={
            <Button size="md" onClick={() => open({})}>
              <Plus aria-hidden="true" /> Add a service
            </Button>
          }
        />
      ) : (
        <>
          <Card padding="none" className="divide-y divide-line overflow-hidden">
            {services.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => open({ service: s })}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">
                    {s.name}
                    {!s.active && <span className="ml-2 text-[13px] font-medium text-muted">(hidden)</span>}
                  </span>
                  <span className="block truncate text-[13px] text-muted">
                    {s.category} · {durationLabel(s.durationMin)}
                  </span>
                </span>
                <Price paise={s.pricePaise} className="shrink-0 font-semibold" />
                <Pencil className="size-4 shrink-0 text-muted" aria-label={`Edit ${s.name}`} />
              </button>
            ))}
          </Card>
          <Button variant="outline" size="md" className="mt-3" onClick={() => open({})}>
            <Plus aria-hidden="true" /> Add another service
          </Button>
        </>
      )}

      {templates.length > 0 && !servicesQ.isError && (
        <div className="mt-6">
          <p className="mb-2 text-sm font-medium text-muted">Quick add (you can change the price and time)</p>
          <div className="flex flex-wrap gap-2">
            {templates.map((t) => (
              <Chip key={t.name} onClick={() => open({ initial: t })}>
                <Plus className="size-4" aria-hidden="true" /> {t.name}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {sheet && (
        <ServiceSheet
          key={sheet.key}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          salonId={salonId}
          service={sheet.service}
          initial={sheet.initial}
          staff={staffQ.data}
          onSaved={() => refresh(salonId)}
        />
      )}

      <ConfirmBar summary={activeCount === 0 ? 'Add at least one service to continue' : `${activeCount} service${activeCount === 1 ? '' : 's'} added`}>
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button onClick={onNext} disabled={activeCount === 0}>
          Next: stylists
        </Button>
      </ConfirmBar>
    </>
  );
}

// ------------------------------------------------------------------ step 5: staff

function StaffStep({ salon, user, onBack, onNext }: { salon: OwnerSalonDTO; user: AuthUser | null; onBack: () => void; onNext: () => void }) {
  const servicesQ = useSalonServices(salon.id);
  const staffQ = useSalonStaff(salon.id);
  const refresh = useRefreshSalonData();
  const [sheetKey, setSheetKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);

  const staff = staffQ.data ?? [];
  const services = servicesQ.data ?? [];
  const activeCount = staff.filter((s) => s.active).length;
  const ownerLinked = staff.some((s) => user && s.userId === user.id);
  const nameOf = (id: string) => services.find((s) => s.id === id)?.name;
  const openSheet = () => {
    setSheetKey((k) => k + 1);
    setSheetOpen(true);
  };

  const loading = staffQ.isPending || servicesQ.isPending;
  const error = staffQ.error ?? servicesQ.error;

  return (
    <>
      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorState
          error={error}
          onRetry={() => {
            void staffQ.refetch();
            void servicesQ.refetch();
          }}
        />
      ) : staff.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="No stylists yet"
          text="Add each person who takes customers. You can give them their own login later."
          action={
            <Button size="md" onClick={openSheet}>
              <Plus aria-hidden="true" /> Add a stylist
            </Button>
          }
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {staff.map((s: StaffDTO) => {
              const doing = s.serviceIds.map(nameOf).filter(Boolean);
              return (
                <li key={s.id}>
                  <Card className="flex items-start gap-3">
                    <Avatar initials={s.initials} name={s.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold">
                        {s.name}
                        {user && s.userId === user.id && <span className="ml-2 text-[13px] font-medium text-muted">(you)</span>}
                      </p>
                      {s.title && <p className="truncate text-[13px] text-muted">{s.title}</p>}
                      <p className="mt-1 text-[13px] text-muted">{doing.length ? doing.join(', ') : 'No services picked yet'}</p>
                      <p className="mt-0.5 text-[13px] text-muted">{weekSummary(s.workingHours, 'off')}</p>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Button variant="outline" size="md" className="mt-3" onClick={openSheet}>
            <Plus aria-hidden="true" /> Add another stylist
          </Button>
          <p className="mt-3 text-[13px] text-muted">Breaks, leave and logins can be set from Staff after you publish.</p>
        </>
      )}

      {sheetKey > 0 && (
        <StaffSheet
          key={sheetKey}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          salonId={salon.id}
          services={services}
          salonHours={salon.openingHours}
          canLinkToMe={!ownerLinked}
          ownerName={user?.name}
          onSaved={() => refresh(salon.id)}
        />
      )}

      <ConfirmBar summary={activeCount === 0 ? 'Add at least one stylist to continue' : `${activeCount} stylist${activeCount === 1 ? '' : 's'} added`}>
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button onClick={onNext} disabled={activeCount === 0}>
          Next: review
        </Button>
      </ConfirmBar>
    </>
  );
}

// ------------------------------------------------------------------ step 6: review + publish

function ReviewStep({ salon, onEdit }: { salon: OwnerSalonDTO; onEdit: (step: WizardStep) => void }) {
  const qc = useQueryClient();
  const servicesQ = useSalonServices(salon.id);
  const staffQ = useSalonStaff(salon.id);
  const [publishing, setPublishing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const live = salon.status === 'active';
  const missing = CHECKLIST_ITEMS.filter((i) => !salon.publishChecklist[i.key]);
  const services = (servicesQ.data ?? []).filter((s) => s.active);
  const staff = (staffQ.data ?? []).filter((s) => s.active);

  const publish = async () => {
    setFormError(null);
    setPublishing(true);
    try {
      const updated = await api<OwnerSalonDTO>(`/biz/salons/${salon.id}/publish`, { method: 'POST' });
      qc.setQueryData(setupKeys.salon(salon.id), updated);
      void qc.invalidateQueries({ queryKey: setupKeys.all });
      toast.success('Your salon is live');
      window.scrollTo({ top: 0 });
    } catch (err) {
      setFormError(formErrorMessage(err));
      void qc.invalidateQueries({ queryKey: setupKeys.salon(salon.id) });
    } finally {
      setPublishing(false);
    }
  };

  if (live) {
    return (
      <>
        <Card padding="lg" className="flex flex-col items-center text-center">
          <div aria-hidden="true" className="mb-3 flex size-14 items-center justify-center rounded-full bg-confirmed-bg text-confirmed-fg">
            <PartyPopper className="size-6" />
          </div>
          <h2 className="text-xl font-bold">{salon.name} is live</h2>
          <p className="mt-1 max-w-sm text-[15px] text-muted">
            Customers can now find you and book online. New bookings show up on your Today screen.
          </p>
          <div className="mt-5 flex w-full max-w-sm flex-col gap-3">
            <Button asChild block>
              <Link to="/biz" replace>
                Go to Today
              </Link>
            </Button>
            <Button asChild variant="outline" block>
              <a href={`/salons/${salon.slug}`} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden="true" /> See your salon page
              </a>
            </Button>
            <Button asChild variant="ghost" block>
              <a href={`/search?q=${encodeURIComponent(salon.name)}`} target="_blank" rel="noreferrer">
                <Search aria-hidden="true" /> Find it in search
              </a>
            </Button>
          </div>
        </Card>
        <p className="mt-4 text-center text-[13px] text-muted">You can change anything later from Settings, Services and Staff.</p>
      </>
    );
  }

  return (
    <>
      <SectionCard
        title={salon.name}
        description={`${salon.address.line1}, ${salon.address.area}, ${salon.address.city}`}
        action={<StatusTag status="pending" label="Draft" />}
      >
        <dl className="flex flex-col divide-y divide-line">
          <ReviewRow label="Opening hours" onEdit={() => onEdit('hours')}>
            {weekSummary(fromOpeningHours(salon.openingHours), 'closed')}
          </ReviewRow>
          <ReviewRow label="Services" onEdit={() => onEdit('services')}>
            {servicesQ.isPending ? <Skeleton className="h-4 w-40" /> : services.length ? services.map((s) => s.name).join(', ') : 'None yet'}
          </ReviewRow>
          <ReviewRow label="Stylists" onEdit={() => onEdit('staff')}>
            {staffQ.isPending ? <Skeleton className="h-4 w-32" /> : staff.length ? staff.map((s) => s.name).join(', ') : 'None yet'}
          </ReviewRow>
          <ReviewRow label="Phone and what you offer" onEdit={() => onEdit('details')}>
            {[formatPhoneDisplay(salon.phone), salon.categories.length ? salon.categories.join(', ') : 'No categories picked'].join(' · ')}
          </ReviewRow>
        </dl>
      </SectionCard>

      <SectionCard title="Before you publish" description={missing.length ? 'Fix these to go live.' : 'Everything is ready.'}>
        <ul className="flex flex-col gap-2">
          {CHECKLIST_ITEMS.map((item) => {
            const ok = salon.publishChecklist[item.key];
            return (
              <li key={item.key} className="flex min-h-11 items-center gap-3">
                <span
                  aria-hidden="true"
                  className={ok ? 'flex size-7 items-center justify-center rounded-full bg-confirmed-bg text-confirmed-fg' : 'flex size-7 items-center justify-center rounded-full bg-pending-bg text-pending-fg'}
                >
                  {ok ? <Check className="size-4" /> : <CircleAlert className="size-4" />}
                </span>
                <span className="min-w-0 flex-1 text-[15px]">
                  {item.label}
                  <span className="sr-only">{ok ? ': done' : ': missing'}</span>
                </span>
                {!ok && (
                  <Button variant="secondary" size="sm" onClick={() => onEdit(item.step)}>
                    Fix
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </SectionCard>
      <FormError>{formError}</FormError>

      <ConfirmBar summary={missing.length ? `${missing.length} thing${missing.length === 1 ? '' : 's'} left to add` : 'Customers can book as soon as you publish'}>
        <Button variant="outline" onClick={() => onEdit('staff')} disabled={publishing}>
          Back
        </Button>
        <Button onClick={() => void publish()} loading={publishing} disabled={missing.length > 0}>
          Publish salon
        </Button>
      </ConfirmBar>
    </>
  );
}

function ReviewRow({ label, children, onEdit }: { label: string; children: ReactNode; onEdit: () => void }) {
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] font-medium text-muted">{label}</dt>
        <dd className="mt-0.5 text-[15px] text-ink">{children}</dd>
      </div>
      <Button variant="ghost" size="sm" className="-mr-2" onClick={onEdit} aria-label={`Change ${label.toLowerCase()}`}>
        Change
      </Button>
    </div>
  );
}
