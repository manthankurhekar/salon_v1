import type { OwnerSalonDTO } from '@salonos/shared';

/** Salon setup wizard steps, in order. */
export const WIZARD_STEPS = ['details', 'location', 'hours', 'services', 'staff', 'review'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export const STEP_TITLES: Record<WizardStep, string> = {
  details: 'Salon details',
  location: 'Location',
  hours: 'Opening hours',
  services: 'Services',
  staff: 'Stylists',
  review: 'Review and publish',
};

export function stepIndex(step: WizardStep): number {
  return WIZARD_STEPS.indexOf(step);
}

export interface ResumeInput {
  /** null = no salon created yet */
  salon: Pick<OwnerSalonDTO, 'status' | 'location'> | null;
  /** active services */
  servicesCount: number;
  /** active stylists */
  staffCount: number;
  /**
   * Furthest step this browser saved (from local storage), or null. Hours always have defaults on the server, so
   * this is the only way to tell "hours were saved" from "hours not looked at yet".
   */
  reached: WizardStep | null;
}

/**
 * Where to open the wizard for an owner coming back:
 * - no salon → Details
 * - no location → Location
 * - already live → Review (shows the "live" state)
 * - no services → Services if this browser already saved hours, else Hours
 * - no stylists → Stylists
 * - everything there → Review
 */
export function resumeStep({ salon, servicesCount, staffCount, reached }: ResumeInput): WizardStep {
  if (!salon) return 'details';
  if (!salon.location) return 'location';
  if (salon.status === 'active') return 'review';
  if (servicesCount === 0) return reached && stepIndex(reached) >= stepIndex('hours') ? 'services' : 'hours';
  if (staffCount === 0) return 'staff';
  return 'review';
}

const storageKey = (salonId: string) => `salonos:onboarding:${salonId}`;

/** The furthest step saved in this browser for a salon (null when unknown or storage is blocked). */
export function readReachedStep(salonId: string): WizardStep | null {
  try {
    const v = window.localStorage.getItem(storageKey(salonId));
    return (WIZARD_STEPS as readonly string[]).includes(v ?? '') ? (v as WizardStep) : null;
  } catch {
    return null;
  }
}

/** Remember a step as reached (only ever moves forward). */
export function saveReachedStep(salonId: string, step: WizardStep): void {
  try {
    const prev = readReachedStep(salonId);
    if (prev && stepIndex(prev) >= stepIndex(step)) return;
    window.localStorage.setItem(storageKey(salonId), step);
  } catch {
    // Private mode or storage full: resume falls back to what the server knows.
  }
}

/** Publish checklist items in the order the owner sees them, with the step that fixes each one. */
export const CHECKLIST_ITEMS: ReadonlyArray<{ key: keyof OwnerSalonDTO['publishChecklist']; label: string; step: WizardStep }> = [
  { key: 'location', label: 'Salon location', step: 'location' },
  { key: 'hours', label: 'Opening hours (at least one open day)', step: 'hours' },
  { key: 'services', label: 'At least one service', step: 'services' },
  { key: 'staff', label: 'At least one stylist', step: 'staff' },
];
