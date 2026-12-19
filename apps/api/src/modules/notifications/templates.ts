import type { NotificationType } from '@salonos/shared';

/**
 * One short English message per notification type. `{name}` is filled from the row's params.
 * The key (templateKey) is the notification type. Later, WhatsApp needs Meta-approved templates,
 * so each key will map to an approved template name.
 */
export const TEMPLATES: Record<NotificationType, string> = {
  booking_requested:
    'Hi {customerName}, we got your booking request at {salonName} for {date} at {time} with {stylistName} ({services}). The salon will confirm it soon.',
  booking_confirmed:
    'Hi {customerName}, your booking at {salonName} on {date} at {time} with {stylistName} is confirmed. Total {total}.',
  booking_rejected:
    'Hi {customerName}, sorry, {salonName} could not accept your booking for {date} at {time}. Please pick another time.',
  booking_expired:
    'Hi {customerName}, your booking request at {salonName} for {date} at {time} was not confirmed in time, so it has been released. Please book again.',
  booking_cancelled: 'Hi {customerName}, your booking at {salonName} on {date} at {time} has been cancelled.',
  booking_rescheduled:
    'Hi {customerName}, your booking at {salonName} is now on {date} at {time} with {stylistName}. Total {total}.',
  reminder_24h: 'Reminder: {customerName}, your {services} at {salonName} is tomorrow, {date} at {time}, with {stylistName}.',
  reminder_2h: 'Reminder: {customerName}, your {services} at {salonName} is today at {time} with {stylistName}. Call {salonPhone} if you are running late.',
  feedback_request: 'Hi {customerName}, thanks for visiting {salonName}. How was your {services} with {stylistName}? Please rate your visit in the app.',
  follow_up: 'Hi {customerName}, it has been 3 weeks since your visit to {salonName}. Time for your next {services}? Book again in the app.',
};

export function isTemplateKey(key: string): key is NotificationType {
  return Object.prototype.hasOwnProperty.call(TEMPLATES, key);
}

/** Fills `{name}` placeholders. A missing param becomes an empty string; an unknown key gives ''. */
export function renderTemplate(templateKey: string, params: Record<string, unknown>): string {
  if (!isTemplateKey(templateKey)) return '';
  return TEMPLATES[templateKey].replace(/\{(\w+)\}/g, (_m, name: string) => {
    const v = params[name];
    return v == null ? '' : String(v);
  });
}
