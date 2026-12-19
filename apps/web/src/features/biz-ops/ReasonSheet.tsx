import { useState, type ReactNode } from 'react';
import { BottomSheet, Button, Field, Textarea } from '@/components/ui';

export interface ReasonSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Text on the red button, e.g. "Reject booking". */
  confirmLabel: string;
  /** Text on the other button. Default "Keep booking". */
  keepLabel?: string;
  loading?: boolean;
  onConfirm: (reason: string | undefined) => void;
}

/** "Reject / cancel this booking?" with an optional reason (max 200 characters, like the API). */
export function ReasonSheet({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  keepLabel = 'Keep booking',
  loading = false,
  onConfirm,
}: ReasonSheetProps) {
  const [reason, setReason] = useState('');
  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => {
        if (!o) setReason('');
        onOpenChange(o);
      }}
      title={title}
      description={description}
      dismissible={!loading}
      footer={
        <>
          <Button variant="secondary" size="md" onClick={() => onOpenChange(false)} disabled={loading}>
            {keepLabel}
          </Button>
          <Button variant="danger" size="md" loading={loading} onClick={() => onConfirm(reason.trim() || undefined)}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label="Reason (optional)" hint="The customer may see this.">
        <Textarea value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="For example: stylist is unwell" />
      </Field>
    </BottomSheet>
  );
}
