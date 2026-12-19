import type { InvoiceDTO } from '@salonos/shared';
import { statusToneClasses } from '@/components/ui';
import { cn } from '@/lib/cn';
import { invoiceStatusMeta } from './billing';

/** "Unpaid" / "Part paid" / "Paid" / "Void" pill. Always text + colour. */
export function InvoiceStatusTag({ invoice, className }: { invoice: Pick<InvoiceDTO, 'status' | 'paidPaise'>; className?: string }) {
  const meta = invoiceStatusMeta(invoice);
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap',
        statusToneClasses[meta.tone],
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
