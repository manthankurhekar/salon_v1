import { maskPhone, type OtpPurpose } from '@salonos/shared';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';

/** Sends a one-time code. Swap in a real SMS/WhatsApp provider later without touching the auth service. */
export interface OtpProvider {
  readonly name: string;
  send(phone: string, code: string, purpose: OtpPurpose): Promise<void>;
}

/** Development only: prints the code to the API console. Refused at startup in production. */
export class ConsoleOtpProvider implements OtpProvider {
  readonly name = 'console';
  async send(phone: string, code: string, purpose: OtpPurpose): Promise<void> {
    logger.info(`[OTP] ${purpose} code for ${maskPhone(phone)}: ${code}`);
    // eslint-disable-next-line no-console
    if (env.NODE_ENV === 'development') console.log(`\n  🔐  OTP for ${phone} (${purpose}): ${code}\n`);
  }
}

let provider: OtpProvider | null = null;
export function getOtpProvider(): OtpProvider {
  if (!provider) {
    switch (env.OTP_PROVIDER) {
      case 'console':
      default:
        provider = new ConsoleOtpProvider();
    }
  }
  return provider;
}
export function setOtpProvider(p: OtpProvider): void {
  provider = p;
}
