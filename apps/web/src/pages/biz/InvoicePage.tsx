import {
  DEFAULT_TIMEZONE,
  formatDateShort,
  formatIndianPhone,
  formatINR,
  formatTime12,
  utcToZoned,
  type InvoiceDTO,
  type PaymentMethod,
} from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, ChevronRight, FileQuestion } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  ConfirmBar,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Page,
  PageHeader,
  Price,
  Skeleton,
  Time,
  toast,
} from '@/components/ui';
import { fieldErrorsOf, formErrorMessage } from '@/features/biz-setup/apiErrors';
import {
  amountDuePaise,
  canTakePayment,
  canVoid,
  checkPaymentAmount,
  gstLabel,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHOD_ORDER,
} from '@/features/biz-setup/billing';
import { InvoiceStatusTag } from '@/features/biz-setup/billingUi';
import { FormError } from '@/features/biz-setup/controls';
import { paiseToRupeesInput } from '@/features/biz-setup/forms';
import { setupKeys, useBizUser, useOwnerSalon } from '@/features/biz-setup/queries';
import { api, ApiError } from '@/lib/api';
import { useApiQuery } from '@/lib/useApi';

function Row({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className={strong ? 'flex items-center justify-between gap-3 text-[17px] font-bold' : 'flex items-center justify-between gap-3 text-[15px]'}>
      <dt className={strong ? '' : 'text-muted'}>{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

export default function InvoicePage() {
  const { id = '' } = useParams();
  const { salonId } = useBizUser();
  const salon = useOwnerSalon(salonId);
  const tz = salon.data?.timezone ?? DEFAULT_TIMEZONE;
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [payOpen, setPayOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);

  const q = useApiQuery<InvoiceDTO>(setupKeys.invoice(salonId ?? 'none', id), `/biz/salons/${salonId}/invoices/${id}`, {
    enabled: !!salonId && !!id,
  });

  const goBack = () => {
    if (location.key === 'default') void navigate('/biz/billing', { replace: true });
    else void navigate(-1);
  };

  const onChanged = (inv: InvoiceDTO) => {
    if (!salonId) return;
    qc.setQueryData(setupKeys.invoice(salonId, inv.id), inv);
    void qc.invalidateQueries({ queryKey: setupKeys.invoices(salonId) });
    // The booking's payment status changed too; let other screens reload it.
    if (inv.appointmentId) void qc.invalidateQueries({ predicate: (qq) => qq.queryKey.includes(inv.appointmentId!) });
    void qc.invalidateQueries({ queryKey: ['biz-setup', 'bill-appointments', salonId] });
  };

  if (q.isPending) {
    return (
      <Page>
        <PageHeader title="Invoice" onBack={goBack} />
        <div aria-busy="true" aria-label="Loading invoice" className="flex flex-col gap-4">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
      </Page>
    );
  }

  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Page>
        <PageHeader title="Invoice" onBack={goBack} />
        {notFound ? (
          <EmptyState
            icon={<FileQuestion />}
            title="Invoice not found"
            text="It may belong to another salon, or the link is wrong."
            action={
              <Button asChild size="md" variant="outline">
                <Link to="/biz/billing">All invoices</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState title="Couldn't load this invoice" error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
        )}
      </Page>
    );
  }

  const inv = q.data;
  const due = amountDuePaise(inv);
  const created = utcToZoned(inv.createdAt, tz);

  return (
    <Page>
      <PageHeader
        title={inv.number}
        subtitle={`${formatDateShort(created.date)} · ${formatTime12(inv.createdAt, tz)}`}
        onBack={goBack}
        right={<InvoiceStatusTag invoice={inv} />}
      />

      {inv.status === 'void' && (
        <p className="mb-4 flex items-center gap-2 rounded-2xl bg-ended-bg px-4 py-3 text-sm text-ended-fg">
          <Ban className="size-4 shrink-0" aria-hidden="true" /> This invoice is void. The booking can be billed again.
        </p>
      )}

      <Card className="mb-4">
        <p className="text-[13px] text-muted">Billed to</p>
        <p className="text-[17px] font-semibold">{inv.customer.name || 'Customer'}</p>
        {inv.customer.phone && (
          <a href={`tel:${inv.customer.phone}`} className="text-[15px] text-muted tabular-nums underline-offset-4 hover:underline">
            {formatIndianPhone(inv.customer.phone)}
          </a>
        )}
        {inv.appointmentId && (
          <Link
            to={`/biz/appointments/${inv.appointmentId}`}
            className="-mx-4 -mb-4 mt-3 flex min-h-12 items-center justify-between border-t border-line px-4 text-[15px] font-medium hover:bg-bg"
          >
            View booking
            <ChevronRight className="size-[18px] text-muted" aria-hidden="true" />
          </Link>
        )}
      </Card>

      <Card padding="none" className="mb-4">
        <h2 className="px-4 pt-4 text-[17px] font-semibold md:px-5">Items</h2>
        <ul className="divide-y divide-line px-4 md:px-5">
          {inv.items.map((item, i) => (
            <li key={i} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[15px] font-medium">{item.name}</p>
                <p className="text-[13px] text-muted tabular-nums">
                  {item.qty} × {formatINR(item.unitPaise)}
                </p>
              </div>
              <Price paise={item.totalPaise} className="shrink-0 text-[15px]" />
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-2 border-t border-line px-4 py-4 md:px-5">
          <Row label="Subtotal">
            <Price paise={inv.subtotalPaise} />
          </Row>
          {inv.discountPaise > 0 && (
            <Row label="Discount">
              −<Price paise={inv.discountPaise} />
            </Row>
          )}
          <Row label={gstLabel(inv)}>
            <Price paise={inv.taxPaise} />
          </Row>
          <div className="my-1 border-t border-line" />
          <Row label="Total" strong>
            <Price paise={inv.totalPaise} />
          </Row>
          {inv.status !== 'void' && (
            <>
              <Row label="Paid">
                <Price paise={inv.paidPaise} />
              </Row>
              {inv.status !== 'paid' && (
                <Row label="Amount due" strong>
                  <Price paise={due} />
                </Row>
              )}
            </>
          )}
        </dl>
      </Card>

      <Card padding="none" className="mb-4">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 md:px-5">
          <h2 className="text-[17px] font-semibold">Payments</h2>
          {canVoid(inv) && (
            <Button variant="ghost" size="sm" className="-my-2 -mr-2" onClick={() => setVoidOpen(true)}>
              <Ban aria-hidden="true" /> Void invoice
            </Button>
          )}
        </div>
        {inv.payments.length === 0 ? (
          <p className="px-4 pt-1 pb-4 text-sm text-muted md:px-5">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-line px-4 md:px-5">
            {inv.payments.map((p, i) => (
              <li key={`${p.ref}-${i}`} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium">{PAYMENT_METHOD_LABEL[p.method] ?? p.method}</p>
                  <p className="truncate text-[13px] text-muted">
                    {p.at ? (
                      <>
                        {formatDateShort(utcToZoned(p.at, tz).date)} · <Time iso={p.at} tz={tz} />
                      </>
                    ) : null}
                    {p.ref ? ` · Ref ${p.ref}` : ''}
                  </p>
                </div>
                <Price paise={p.amountPaise} className="shrink-0 text-[15px] font-semibold" />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canTakePayment(inv) && (
        <ConfirmBar summary="Amount due" summaryEnd={<Price paise={due} />}>
          <Button block onClick={() => setPayOpen(true)}>
            Mark paid
          </Button>
        </ConfirmBar>
      )}

      {payOpen && salonId && <PaySheet salonId={salonId} invoice={inv} onClose={() => setPayOpen(false)} onDone={onChanged} />}
      {voidOpen && salonId && <VoidSheet salonId={salonId} invoice={inv} onClose={() => setVoidOpen(false)} onDone={onChanged} />}
    </Page>
  );
}

function PaySheet({
  salonId,
  invoice,
  onClose,
  onDone,
}: {
  salonId: string;
  invoice: InvoiceDTO;
  onClose: () => void;
  onDone: (inv: InvoiceDTO) => void;
}) {
  const due = amountDuePaise(invoice);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [amount, setAmount] = useState(paiseToRupeesInput(due));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const check = checkPaymentAmount(amount, due);

  const save = async () => {
    setFormError(null);
    if (check.error !== null) {
      setAmountError(check.error);
      return;
    }
    setSaving(true);
    try {
      const updated = await api<InvoiceDTO>(`/biz/salons/${salonId}/invoices/${invoice.id}/payments`, {
        method: 'POST',
        body: { method, amountPaise: check.paise },
      });
      toast.success(updated.status === 'paid' ? `${updated.number} is paid` : `${formatINR(check.paise)} recorded`);
      onDone(updated);
      onClose();
    } catch (err) {
      const fe = fieldErrorsOf(err);
      if (fe.amountPaise) setAmountError(fe.amountPaise);
      else setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const label = check.paise !== null ? `Record ${formatINR(check.paise)}` : 'Record payment';

  return (
    <BottomSheet
      open
      onOpenChange={(o) => !o && !saving && onClose()}
      dismissible={!saving}
      title="Mark paid"
      description={`${invoice.number} · ${formatINR(due)} due`}
      footer={
        <>
          <Button variant="outline" size="md" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="md" onClick={() => void save()} loading={saving}>
            {label}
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
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-muted">How did they pay?</p>
          <div role="group" aria-label="Payment method" className="flex flex-wrap gap-2">
            {PAYMENT_METHOD_ORDER.map((m) => (
              <Chip key={m} selected={method === m} onClick={() => setMethod(m)}>
                {m === 'online' ? 'Online (test payment)' : PAYMENT_METHOD_LABEL[m]}
              </Chip>
            ))}
          </div>
          {method === 'online' && (
            <p className="text-[13px] text-muted">Test payment only. No real money moves.</p>
          )}
        </div>
        <Field
          label="Amount"
          error={amountError ?? undefined}
          hint={`Amount due is ${formatINR(due)}. You can take part of it now.`}
        >
          <Input
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setAmountError(null);
            }}
            inputMode="decimal"
            prefix="₹"
            maxLength={12}
          />
        </Field>
        <FormError>{formError}</FormError>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </BottomSheet>
  );
}

function VoidSheet({
  salonId,
  invoice,
  onClose,
  onDone,
}: {
  salonId: string;
  invoice: InvoiceDTO;
  onClose: () => void;
  onDone: (inv: InvoiceDTO) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await api<InvoiceDTO>(`/biz/salons/${salonId}/invoices/${invoice.id}/void`, { method: 'POST' });
      toast.success(`${updated.number} is void`);
      onDone(updated);
      onClose();
    } catch (err) {
      setError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open
      onOpenChange={(o) => !o && !saving && onClose()}
      dismissible={!saving}
      title={`Void ${invoice.number}?`}
      footer={
        <>
          <Button variant="outline" size="md" onClick={onClose} disabled={saving}>
            Keep it
          </Button>
          <Button variant="danger" size="md" onClick={() => void confirm()} loading={saving}>
            Void invoice
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <p className="text-[15px]">
          Use this when the bill was made by mistake. The invoice stays in your list marked “Void”, and the booking can be billed
          again.
        </p>
        <FormError>{error}</FormError>
      </div>
    </BottomSheet>
  );
}
