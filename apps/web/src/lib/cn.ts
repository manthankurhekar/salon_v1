import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Join class names and let later Tailwind classes win over earlier ones (`cn('px-4', 'px-6')` → `px-6`). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
