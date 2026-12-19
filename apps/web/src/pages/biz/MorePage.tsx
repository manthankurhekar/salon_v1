import { formatIndianPhone } from '@salonos/shared';
import { ChevronRight, Crown, ExternalLink, KeyRound, ReceiptIndianRupee, Scissors, Settings, Store, Users, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useBizAuth } from '@/auth';
import { Avatar, Button, Card, Page, PageHeader } from '@/components/ui';
import { useOwnerSalon, useSalonPlan } from '@/features/biz-setup/queries';

interface MenuRow {
  to: string;
  label: string;
  icon: LucideIcon;
  /** muted text on the right, e.g. the plan name */
  detail?: ReactNode;
  /** opens in a new tab (the customer salon page) */
  external?: boolean;
}

function Menu({ rows, label }: { rows: MenuRow[]; label: string }) {
  return (
    <nav aria-label={label}>
      <Card padding="none" className="mb-4 divide-y divide-line overflow-hidden">
        {rows.map(({ to, label: text, icon: Icon, detail, external }) => (
          <Link
            key={to}
            to={to}
            {...(external ? { target: '_blank', rel: 'noopener' } : {})}
            className="flex min-h-14 items-center gap-3 px-4 text-[15px] font-medium transition-colors hover:bg-bg active:bg-beige/50"
          >
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-beige text-ink">
              <Icon className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1 truncate">{text}</span>
            {detail && <span className="shrink-0 text-sm font-normal text-muted">{detail}</span>}
            {external ? (
              <ExternalLink className="size-[18px] shrink-0 text-muted" aria-label="opens in a new tab" />
            ) : (
              <ChevronRight className="size-[18px] shrink-0 text-muted" aria-hidden="true" />
            )}
          </Link>
        ))}
      </Card>
    </nav>
  );
}

/** "More" tab: owner → salon setup links + account; staff → their profile + account. */
export default function MorePage() {
  const { user, logout } = useBizAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const isOwner = user?.role === 'owner';
  const salonId = user?.salonId ?? null;
  const plan = useSalonPlan(isOwner ? salonId : null, isOwner);
  const salon = useOwnerSalon(isOwner ? salonId : null);

  const salonRows: MenuRow[] = [
    { to: '/biz/staff', label: 'Staff', icon: Users },
    { to: '/biz/services', label: 'Services', icon: Scissors },
    { to: '/biz/billing', label: 'Billing', icon: ReceiptIndianRupee },
    { to: '/biz/settings', label: 'Settings', icon: Settings },
    { to: '/biz/settings?tab=plan', label: 'Plan', icon: Crown, detail: plan.data?.current?.name },
  ];
  if (salon.data?.slug) {
    salonRows.push({
      to: `/salons/${salon.data.slug}`,
      label: salon.data.status === 'active' ? 'See my salon page' : 'Preview my salon page',
      icon: Store,
      external: true,
    });
  }


  return (
    <Page>
      <PageHeader title={isOwner ? 'More' : 'My profile'} back={false} />
      {user && (
        <Card className="mb-4 flex items-center gap-3">
          <Avatar name={user.name} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold">{user.name}</p>
            <p className="text-sm text-muted">
              {isOwner ? 'Salon owner' : 'Staff'}
              {isOwner && salon.data?.name ? ` · ${salon.data.name}` : ''}
            </p>
            {user.phone && <p className="mt-0.5 truncate text-sm text-muted tabular-nums">{formatIndianPhone(user.phone)}</p>}
            {user.email && <p className="truncate text-sm text-muted">{user.email}</p>}
          </div>
        </Card>
      )}

      {isOwner && (
        <>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Your salon</h2>
          <Menu label="Your salon" rows={salonRows} />
        </>
      )}

      <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Account</h2>
      <Menu label="Account" rows={[{ to: '/biz/change-password?next=%2Fbiz%2Fmore', label: 'Change password', icon: KeyRound }]} />

      <Button
        variant="outline"
        block
        loading={leaving}
        onClick={async () => {
          setLeaving(true);
          await logout();
          void navigate('/biz/login', { replace: true });
        }}
      >
        Log out
      </Button>
    </Page>
  );
}
