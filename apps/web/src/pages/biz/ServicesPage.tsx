import type { ServiceDTO } from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Plus, Scissors } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, EmptyState, ErrorState, Page, PageHeader, Price, SectionTitle, Skeleton, toast } from '@/components/ui';
import {
  activeStaffDoing,
  durationLabel,
  formErrorMessage,
  groupServices,
  ServiceSheet,
  setupKeys,
  useBizUser,
  useRefreshSalonData,
  useSalonServices,
  useSalonStaff,
  useWideScreen,
} from '@/features/biz-setup';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';

/** Owner: the salon's service menu. Add/edit in a sheet, hide/show in one tap. */
export default function ServicesPage() {
  const wide = useWideScreen();
  const { salonId } = useBizUser();
  const qc = useQueryClient();
  const servicesQ = useSalonServices(salonId);
  const staffQ = useSalonStaff(salonId);
  const refresh = useRefreshSalonData();
  const [sheet, setSheet] = useState<{ key: number; service?: ServiceDTO } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const open = (service?: ServiceDTO) => {
    setSheet({ key: Date.now(), service });
    setSheetOpen(true);
  };

  const setActive = async (s: ServiceDTO, active: boolean) => {
    if (!salonId) return;
    setBusyId(s.id);
    try {
      const updated = await api<ServiceDTO>(`/biz/salons/${salonId}/services/${s.id}`, { method: 'PATCH', body: { active } });
      qc.setQueryData<ServiceDTO[]>(setupKeys.services(salonId), (list) => list?.map((x) => (x.id === updated.id ? updated : x)));
      refresh(salonId);
      toast.success(active ? `${s.name} is shown to customers again` : `${s.name} is hidden`, {
        description: active ? undefined : 'Old bookings keep it. You can show it again any time.',
      });
    } catch (err) {
      toast.error(formErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const services = servicesQ.data ?? [];
  const activeCount = services.filter((s) => s.active).length;
  const hiddenCount = services.length - activeCount;

  return (
    <Page width="wide">
      <PageHeader
        title="Services"
        subtitle={servicesQ.isSuccess && services.length > 0 ? `${activeCount} shown to customers${hiddenCount ? ` · ${hiddenCount} hidden` : ''}` : undefined}
        back={wide ? false : '/biz/more'}
        right={
          services.length > 0 && (
            <Button size="sm" onClick={() => open()}>
              <Plus aria-hidden="true" /> Add
            </Button>
          )
        }
      />

      {servicesQ.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label="Loading services">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
      ) : servicesQ.isError ? (
        <ErrorState title="Couldn't load services" error={servicesQ.error} onRetry={() => void servicesQ.refetch()} retrying={servicesQ.isFetching} />
      ) : services.length === 0 ? (
        <EmptyState
          icon={<Scissors />}
          title="No services yet"
          text="Add what customers can book: name, time and price."
          action={
            <Button size="md" onClick={() => open()}>
              <Plus aria-hidden="true" /> Add a service
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2">
          {groupServices(services).map((group) => (
            <section key={group.category} className="mb-6" aria-labelledby={`cat-${group.category}`}>
              <SectionTitle as="h2" title={<span id={`cat-${group.category}`}>{group.category}</span>} />
              <Card padding="none" className="divide-y divide-line overflow-hidden">
                {group.services.map((s) => (
                  <div key={s.id} className={cn('flex items-center gap-2 pr-2', !s.active && 'bg-bg/70')}>
                    <button
                      type="button"
                      onClick={() => open(s)}
                      className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors hover:bg-bg"
                      aria-label={`Edit ${s.name}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate text-[15px] font-semibold', !s.active && 'text-muted')}>{s.name}</span>
                        <span className="block truncate text-[13px] text-muted">
                          {durationLabel(s.durationMin)}
                          {s.gender !== 'unisex' && ` · ${s.gender === 'men' ? 'Men' : 'Women'}`}
                        </span>
                        {!s.active && (
                          <span className="mt-1 inline-flex h-5 items-center rounded-full bg-ended-bg px-2 text-[11px] font-semibold text-ended-fg">
                            Hidden
                          </span>
                        )}
                        {s.active && staffQ.isSuccess && activeStaffDoing(staffQ.data, s.id).length === 0 && (
                          <span className="mt-1 inline-flex h-5 items-center rounded-full bg-pending-bg px-2 text-[11px] font-semibold text-pending-fg">
                            No stylist does this yet
                          </span>
                        )}
                      </span>
                      <Price paise={s.pricePaise} className={cn('shrink-0 text-[15px] font-semibold', !s.active && 'text-muted')} />
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      loading={busyId === s.id}
                      onClick={() => void setActive(s, !s.active)}
                      aria-label={s.active ? `Hide ${s.name}` : `Show ${s.name}`}
                      title={s.active ? 'Hide from customers' : 'Show to customers'}
                    >
                      {busyId !== s.id && (s.active ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />)}
                    </Button>
                  </div>
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}

      {sheet && salonId && (
        <ServiceSheet
          key={sheet.key}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          salonId={salonId}
          service={sheet.service}
          staff={staffQ.data}
          onSaved={() => refresh(salonId)}
        />
      )}
    </Page>
  );
}
