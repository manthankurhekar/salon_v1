import { cva } from 'class-variance-authority';
import { cn } from '@/lib/cn';

/** "Priya Sharma" → "PS", "Neha R." → "NR", "Rohan" → "R". */
export function initialsOf(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]!.charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : '';
  return (first + last).toUpperCase();
}

const avatarVariants = cva(
  'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-beige font-semibold text-ink select-none',
  {
    variants: {
      size: {
        sm: 'size-9 text-xs',
        md: 'size-11 text-sm',
        lg: 'size-13 text-[15px]',
        xl: 'size-16 text-lg',
      },
      selected: {
        true: 'ring-2 ring-ink ring-offset-2 ring-offset-bg',
        false: '',
      },
    },
    defaultVariants: { size: 'md', selected: false },
  },
);

export interface AvatarProps {
  /** Used for the initials (and the tooltip). */
  name?: string;
  /** Use these exactly instead of computing from name, e.g. "Any". */
  initials?: string;
  /** Optional photo. */
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Charcoal ring (e.g. the chosen stylist). */
  selected?: boolean;
  className?: string;
}

/** Initials in a beige circle. Decorative: put the person's name as text next to it. */
export function Avatar({ name, initials, src, size, selected, className }: AvatarProps) {
  const text = initials ?? (name ? initialsOf(name) : '?');
  return (
    <span aria-hidden="true" title={name} className={cn(avatarVariants({ size, selected }), className)}>
      {src ? <img src={src} alt="" className="size-full object-cover" /> : text}
    </span>
  );
}
