import { maskPhone } from '@salonos/shared';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';

export type MessagingChannel = 'whatsapp' | 'sms' | 'console';

export interface OutgoingMessage {
  to: string;
  templateKey: string;
  params: Record<string, string>;
  /** rendered plain text, used by console/SMS */
  text: string;
}

export interface SendResult {
  providerMessageId: string;
}

/** One provider per channel. WhatsApp and SMS are stubs that stay off until real keys are configured. */
export interface MessagingProvider {
  readonly channel: MessagingChannel;
  readonly enabled: boolean;
  send(msg: OutgoingMessage): Promise<SendResult>;
}

export class ConsoleMessagingProvider implements MessagingProvider {
  readonly channel = 'console' as const;
  readonly enabled = true;
  async send(msg: OutgoingMessage): Promise<SendResult> {
    logger.info({ template: msg.templateKey }, `[MESSAGE → ${maskPhone(msg.to)}] ${msg.text}`);
    return { providerMessageId: `console-${Date.now()}` };
  }
}

/** WhatsApp Cloud API. Needs Meta-approved templates; templateKey maps to the approved template name. */
export class WhatsAppCloudProvider implements MessagingProvider {
  readonly channel = 'whatsapp' as const;
  get enabled(): boolean {
    return env.WHATSAPP_ENABLED && !!env.WHATSAPP_TOKEN && !!env.WHATSAPP_PHONE_NUMBER_ID;
  }
  async send(_msg: OutgoingMessage): Promise<SendResult> {
    if (!this.enabled) throw new Error('WhatsApp provider is disabled');
    // Intentionally not implemented in the MVP: POST https://graph.facebook.com/<ver>/<PHONE_NUMBER_ID>/messages
    throw new Error('WhatsApp sending is not implemented yet');
  }
}

/** SMS provider stub (e.g. MSG91). */
export class SmsProvider implements MessagingProvider {
  readonly channel = 'sms' as const;
  get enabled(): boolean {
    return env.SMS_ENABLED && !!env.SMS_API_KEY;
  }
  async send(_msg: OutgoingMessage): Promise<SendResult> {
    if (!this.enabled) throw new Error('SMS provider is disabled');
    throw new Error('SMS sending is not implemented yet');
  }
}

export interface MessagingProviders {
  whatsapp: MessagingProvider;
  sms: MessagingProvider;
  console: MessagingProvider;
}

let providers: MessagingProviders | null = null;
export function getMessagingProviders(): MessagingProviders {
  if (!providers) {
    providers = { whatsapp: new WhatsAppCloudProvider(), sms: new SmsProvider(), console: new ConsoleMessagingProvider() };
  }
  return providers;
}
export function setMessagingProviders(p: MessagingProviders): void {
  providers = p;
}
