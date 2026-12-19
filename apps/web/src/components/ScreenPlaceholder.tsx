import { Hammer } from 'lucide-react';
import { useParams } from 'react-router';
import { EmptyState, Page, PageHeader } from '@/components/ui';

export interface ScreenPlaceholderProps {
  title: string;
  /** Show the Back pill (default true). Tab roots pass false. */
  back?: boolean;
  /** What this screen will do (shown under the heading). */
  note?: string;
  width?: 'narrow' | 'default' | 'wide';
}

/** Temporary body for pages that are still being built. Replace the whole page file when you build it. */
export function ScreenPlaceholder({ title, back = true, note, width }: ScreenPlaceholderProps) {
  const params = useParams();
  const shown = Object.entries(params).filter(([key, value]) => key !== '*' && value);
  return (
    <Page width={width}>
      <PageHeader title={title} back={back} />
      <EmptyState icon={<Hammer />} title="This screen is being built" text={note} />
      {shown.length > 0 && (
        <p className="mt-4 text-center font-mono text-xs text-muted">
          {shown.map(([key, value]) => `${key}: ${value}`).join(' · ')}
        </p>
      )}
    </Page>
  );
}
