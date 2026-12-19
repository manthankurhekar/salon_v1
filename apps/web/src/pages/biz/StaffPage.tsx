import type { StaffDTO } from '@salonos/shared';
import { ChevronRight, KeyRound, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Avatar, Button, Card, EmptyState, ErrorState, Page, PageHeader, Skeleton } from '@/components/ui';
import {
  StaffSheet,
  useBizUser,
  useOwnerSalon,
  useRefreshSalonData,
  useSalonServices,
  useSalonStaff,
  weekSummary,
} from '@/features/biz-setup';
import { cn } from '@/lib/cn';
import { useWideScreen } from '@/features/biz-setup/useWideScreen';

/** Owner: everyone who takes customers. Tap a person to edit their schedule, services, leave and login. */
export default function StaffPage() {
  const wide = useWideScreen();
  const { user, salonId } = useBizUser();
  const navigate = useNavigate();
  const staffQ = useSalonStaff(salonId);
  const servicesQ = useSalonServices(salonId);
  const salonQ = useOwnerSalon(salonId);
  const refresh = useRefreshSalonData();
  const [sheetKey, setSheetKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);

  const staff = staffQ.data ?? [];
  const canAdd = !!salonQ.data && servicesQ.isSuccess;
  const openSheet = () => {
    setSheetKey((k) => k + 1);
    setSheetOpen(true);
  };
  const ownerLinked = staff.some((s) => user && s.userId === user.id);
  const activeCount = staff.filter((s) => s.active).length;

  return (
    <Page width="wide">
      <PageHeader
        title="Staff"
        subtitle={staffQ.isSuccess && staff.length > 0 ? `${activeCount} active${staff.length > activeCount ? ` · ${staff.length - activeCount} inactive` : ''}` : undefined}
        back={wide ? false : '/biz/more'}
        right={
          staff.length > 0 && (
            <Button size="sm" onClick={openSheet} disabled={!canAdd}>
              <Plus aria-hidden="true" /> Add
            </Button>
          )
        }
      />

      {staffQ.isPending ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2" role="status" aria-label="Loading staff">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : staffQ.isError ? (
        <ErrorState title="Couldn't load your staff" error={staffQ.error} onRetry={() => void staffQ.refetch()} retrying={staffQ.isFetching} />
      ) : staff.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="No stylists yet"
          text="Add each person who takes customers, including yourself if you do."
          action={
            <Button size="md" onClick={openSheet} disabled={!canAdd}>
              <Plus aria-hidden="true" /> Add a stylist
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {staff.map((s) => (
            <li key={s.id}>
              <StaffCard staff={s} isMe={!!user && s.userId === user.id} servicesTotal={(servicesQ.data ?? []).filter((x) => x.active).length} />
            </li>
          ))}
        </ul>
      )}

      {sheetKey > 0 && salonId && salonQ.data && (
        <StaffSheet
          key={sheetKey}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          salonId={salonId}
          services={servicesQ.data ?? []}
          salonHours={salonQ.data.openingHours}
          canLinkToMe={!ownerLinked}
          ownerName={user?.name}
          onSaved={(created) => {
            refresh(salonId);
            void navigate(`/biz/staff/${created.id}`);
          }}
        />
      )}
    </Page>
  );
}

function StaffCard({ staff: s, isMe, servicesTotal }: { staff: StaffDTO; isMe: boolean; servicesTotal: number }) {
  return (
    <Card asChild interactive className={cn('flex items-start gap-3', !s.active && 'bg-bg/70')}>
      <Link to={`/biz/staff/${s.id}`} aria-label={`${s.name}${s.active ? '' : ', inactive'}`}>
        <Avatar initials={s.initials} name={s.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className={cn('truncate text-[15px] font-semibold', !s.active && 'text-muted')}>
              {s.name}
              {isMe && <span className="ml-1.5 font-medium text-muted">(you)</span>}
            </p>
            {!s.active && <span className="inline-flex h-5 items-center rounded-full bg-ended-bg px-2 text-[11px] font-semibold text-ended-fg">Inactive</span>}
            {s.hasLogin && (
              <span className="inline-flex h-5 items-center gap-1 rounded-full bg-walkin-bg px-2 text-[11px] font-semibold text-walkin-fg">
                <KeyRound className="size-3" aria-hidden="true" /> Has login
              </span>
            )}
          </div>
          {s.title && <p className="truncate text-[13px] text-muted">{s.title}</p>}
          <p className="mt-1 text-[13px] text-muted">
            {s.serviceIds.length === 0
              ? 'No services picked'
              : s.serviceIds.length >= servicesTotal && servicesTotal > 0
                ? 'Does all services'
                : `Does ${s.serviceIds.length} service${s.serviceIds.length === 1 ? '' : 's'}`}
          </p>
          <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{weekSummary(s.workingHours, 'off')}</p>
        </div>
        <ChevronRight className="mt-3 size-[18px] shrink-0 text-muted" aria-hidden="true" />
      </Link>
    </Card>
  );
}
