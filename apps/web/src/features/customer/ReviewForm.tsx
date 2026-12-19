import type { AppointmentDTO, ReviewDTO } from '@salonos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Button, Card, Field, Textarea, toast } from '@/components/ui';
import { api, ApiError, getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { customerKeys } from './queries';

const RATING_WORDS = ['', 'Poor', 'Okay', 'Good', 'Very good', 'Excellent'] as const;

/** 1–5 stars + optional text for a completed visit → POST /me/bookings/:id/review. */
export function ReviewForm({ bookingId, className }: { bookingId: string; className?: string }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const labelId = useId();

  const send = useMutation<ReviewDTO, ApiError, { rating: number; text?: string }>({
    mutationFn: (body) =>
      api<ReviewDTO>(`/me/bookings/${encodeURIComponent(bookingId)}/review`, { method: 'POST', body, realm: 'customer' }),
    onSuccess: () => {
      qc.setQueryData<AppointmentDTO>(customerKeys.booking(bookingId), (prev) => (prev ? { ...prev, reviewed: true } : prev));
      void qc.invalidateQueries({ queryKey: customerKeys.booking(bookingId) });
      toast.success('Thanks for your review');
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (rating < 1) {
      setError('Tap a star to rate your visit');
      return;
    }
    setError(null);
    const trimmed = text.trim();
    send.mutate(trimmed ? { rating, text: trimmed } : { rating });
  };

  return (
    <Card padding="lg" className={className}>
      <form onSubmit={onSubmit} noValidate>
        <h2 id={labelId} className="text-base font-semibold text-ink">
          How was your visit?
        </h2>
        <div role="group" aria-labelledby={labelId} className="mt-2 flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={n === 1 ? '1 star' : `${n} stars`}
              aria-pressed={rating === n}
              onClick={() => {
                setRating(n);
                if (error) setError(null);
              }}
              className="-ml-1 inline-flex size-11 items-center justify-center rounded-full transition-colors hover:bg-bg"
            >
              <Star aria-hidden="true" className={cn('size-7', n <= rating ? 'fill-ink text-ink' : 'text-line-strong')} strokeWidth={1.75} />
            </button>
          ))}
          <span className="ml-2 text-sm text-muted" aria-live="polite">
            {RATING_WORDS[rating] ?? ''}
          </span>
        </div>
        <Field label="Tell others about it (optional)" className="mt-3">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} placeholder="What did you like?" />
        </Field>
        {error && (
          <p role="alert" className="mt-2 text-[13px] font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="md" className="mt-4" loading={send.isPending}>
          Send review
        </Button>
      </form>
    </Card>
  );
}
