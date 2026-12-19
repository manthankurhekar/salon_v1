import type { CSSProperties } from 'react';
import { Toaster as SonnerToaster, toast } from 'sonner';

/** Call from anywhere: `toast.success('Booking confirmed')`, `toast.error(getErrorMessage(err))`. */
export { toast };

const style = {
  '--normal-bg': '#ffffff',
  '--normal-border': '#e8dfd3',
  '--normal-text': '#2b2a28',
  '--border-radius': '16px',
} as CSSProperties;

/** Mount once (App.tsx does). Toasts appear at the top, clear of the tab bar and the confirm bar. */
export function Toaster() {
  return (
    <SonnerToaster
      position="top-center"
      gap={8}
      offset={16}
      mobileOffset={{ top: 12, left: 12, right: 12 }}
      style={style}
      toastOptions={{
        classNames: {
          toast: 'shadow-[0_8px_24px_rgba(43,42,40,0.10)]!',
          title: 'text-[15px]! font-semibold!',
          description: 'text-sm! text-muted!',
          actionButton: 'bg-ink! text-white! rounded-lg! font-semibold!',
          cancelButton: 'bg-beige! text-ink! rounded-lg!',
          error: 'text-danger!',
        },
      }}
    />
  );
}
