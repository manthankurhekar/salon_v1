import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface BottomSheetProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Optional element that opens the sheet (rendered with asChild). */
  trigger?: ReactNode;
  /** Required for screen readers. Use hideTitle to keep it visually hidden. */
  title: ReactNode;
  hideTitle?: boolean;
  description?: ReactNode;
  children?: ReactNode;
  /** Sticky actions at the bottom of the sheet (respects the safe area). */
  footer?: ReactNode;
  /** false = tapping outside / Esc does not close it (e.g. while saving). Default true. */
  dismissible?: boolean;
  className?: string;
}

/** Bottom sheet on phones, centred dialog on >= 768px. Built on Radix Dialog (focus trap, Esc, scroll lock). */
export function BottomSheet({
  open,
  onOpenChange,
  trigger,
  title,
  hideTitle = false,
  description,
  children,
  footer,
  dismissible = true,
  className,
}: BottomSheetProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const block = (e: Event) => {
    if (!dismissible) e.preventDefault();
  };
  // Focus the sheet itself (not its first button) on open, so no focus ring flashes on the close button.
  const focusSheet = (e: Event) => {
    e.preventDefault();
    contentRef.current?.focus();
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/40 data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <Dialog.Content
          ref={contentRef}
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={focusSheet}
          onPointerDownOutside={block}
          onEscapeKeyDown={block}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl bg-white text-ink shadow-[0_-8px_32px_rgba(43,42,40,0.12)] outline-none',
            'data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in',
            'md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[85dvh] md:w-[min(92vw,30rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl md:shadow-[0_16px_48px_rgba(43,42,40,0.18)]',
            'md:data-[state=closed]:animate-dialog-out md:data-[state=open]:animate-dialog-in',
            className,
          )}
        >
          <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-line md:hidden" />
          <div className={cn('flex items-start gap-3 px-5 pt-3 md:pt-5', hideTitle && 'justify-end')}>
            <Dialog.Title className={cn('min-w-0 flex-1 pt-2 text-lg leading-snug font-bold', hideTitle && 'sr-only')}>
              {title}
            </Dialog.Title>
            {dismissible && (
              <Dialog.Close
                aria-label="Close"
                className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-bg hover:text-ink"
              >
                <X className="size-5" aria-hidden="true" />
              </Dialog.Close>
            )}
          </div>
          {description && (
            <Dialog.Description className="px-5 text-sm text-muted">{description}</Dialog.Description>
          )}
          <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 pt-3', footer ? 'pb-4' : 'pb-[calc(1.25rem_+_env(safe-area-inset-bottom,0px))]')}>
            {children}
          </div>
          {footer && (
            <div className="flex gap-3 border-t border-line px-5 pt-3 pb-[calc(0.75rem_+_env(safe-area-inset-bottom,0px))] [&>*]:flex-1">
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Wrap a button to make it close the surrounding BottomSheet: `<BottomSheetClose asChild><Button/></BottomSheetClose>`. */
export const BottomSheetClose = Dialog.Close;
