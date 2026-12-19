import type { CreateStaffBody, OpeningHoursDay, ServiceDTO, StaffDTO } from '@salonos/shared';
import { useState } from 'react';
import { BottomSheet, Button, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { fieldErrorsOf, formErrorMessage } from './apiErrors';
import { FormError, Switch } from './controls';
import { HoursEditor } from './HoursEditor';
import { fromOpeningHours, hasOpenDay, toWorkingHours, validateWeek, weekSummary, type DayRow } from './hours';
import { ServicePicker, StaffBasicsFields, validateStaffBasics, type StaffBasicsErrors, type StaffBasicsValues } from './StaffFields';

export interface StaffSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  salonId: string;
  services: ServiceDTO[];
  /** a new stylist starts with the salon's hours */
  salonHours: OpeningHoursDay[];
  /** show "This is me" (owner also cuts hair) when the owner is not linked to a stylist yet */
  canLinkToMe?: boolean;
  ownerName?: string;
  onSaved: (staff: StaffDTO) => void;
}

/** Add a stylist: name, title, phone, services they do and weekly hours. Breaks and leave are set on their page. */
export function StaffSheet({ open, onOpenChange, salonId, services, salonHours, canLinkToMe, ownerName, onSaved }: StaffSheetProps) {
  const activeIds = services.filter((s) => s.active).map((s) => s.id);
  const [basics, setBasics] = useState<StaffBasicsValues>({ name: '', title: '', phone: '' });
  const [linkToMe, setLinkToMe] = useState(false);
  const [serviceIds, setServiceIds] = useState<string[]>(activeIds);
  const [hours, setHours] = useState<DayRow[]>(() => fromOpeningHours(salonHours));
  const [editHours, setEditHours] = useState(false);
  const [errors, setErrors] = useState<StaffBasicsErrors>({});
  const [hourErrors, setHourErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setFormError(null);
    const e = validateStaffBasics(basics);
    if (serviceIds.length === 0 && activeIds.length > 0) e.serviceIds = 'Pick at least one service they do';
    const he = validateWeek(hours, 'end');
    setErrors(e);
    setHourErrors(he);
    if (Object.keys(he).length) setEditHours(true);
    if (Object.keys(e).length || Object.keys(he).length) return;
    if (!hasOpenDay(hours)) {
      setEditHours(true);
      setFormError('Turn on at least one working day.');
      return;
    }
    const body: CreateStaffBody = {
      name: basics.name.trim(),
      ...(basics.title.trim() ? { title: basics.title.trim() } : {}),
      ...(basics.phone.trim() ? { phone: basics.phone.trim() } : {}),
      serviceIds,
      workingHours: toWorkingHours(hours),
      ...(linkToMe ? { linkToMe: true } : {}),
    };
    setSaving(true);
    try {
      const staff = await api<StaffDTO>(`/biz/salons/${salonId}/staff`, { method: 'POST', body });
      toast.success(`${staff.name} added`);
      onSaved(staff);
      onOpenChange(false);
    } catch (err) {
      const fe = fieldErrorsOf(err);
      const mapped: StaffBasicsErrors = { name: fe.name, title: fe.title, phone: fe.phone, serviceIds: fe.serviceIds };
      setErrors(mapped);
      if (!Object.values(mapped).some(Boolean)) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => !saving && onOpenChange(o)}
      title="Add a stylist"
      dismissible={!saving}
      footer={
        <>
          <Button variant="outline" size="md" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button size="md" onClick={() => void save()} loading={saving}>
            Add stylist
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {canLinkToMe && (
          <Switch
            checked={linkToMe}
            onChange={(on) => {
              setLinkToMe(on);
              if (on && !basics.name.trim() && ownerName) setBasics((b) => ({ ...b, name: ownerName }));
            }}
            label="This is me"
            hint="Turn on if you also take customers yourself."
          />
        )}
        <StaffBasicsFields value={basics} onChange={setBasics} errors={errors} />
        <ServicePicker services={services} value={serviceIds} onChange={setServiceIds} error={errors.serviceIds} />
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-muted">Working hours</p>
              {!editHours && <p className="mt-0.5 text-[15px] text-ink">{weekSummary(hours)}</p>}
            </div>
            <Button type="button" variant="ghost" size="sm" className="-mr-2" onClick={() => setEditHours((v) => !v)}>
              {editHours ? 'Done' : 'Change'}
            </Button>
          </div>
          {editHours && <HoursEditor mode="staff" value={hours} onChange={setHours} errors={hourErrors} />}
          <p className="text-[13px] text-muted">Breaks and leave can be added on their page after this.</p>
        </div>
        <FormError>{formError}</FormError>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </BottomSheet>
  );
}
