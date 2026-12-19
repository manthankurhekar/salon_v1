import { randomUUID } from 'node:crypto';
import { env } from '../../config/env';

export interface ChargeRequest {
  amountPaise: number;
  /** our reference, e.g. invoice number */
  reference: string;
}

export interface ChargeResult {
  status: 'succeeded' | 'failed';
  providerRef: string;
}

/** Online payments. Payments are dummy for now: the Dummy provider always succeeds. */
export interface PaymentProvider {
  readonly name: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
}

export class DummyPaymentProvider implements PaymentProvider {
  readonly name = 'dummy';
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    if (req.amountPaise <= 0) return { status: 'failed', providerRef: '' };
    return { status: 'succeeded', providerRef: `dummy_${randomUUID().slice(0, 8)}` };
  }
}

/** Razorpay stub: off by default; configured only through env vars. */
export class RazorpayProvider implements PaymentProvider {
  readonly name = 'razorpay';
  async charge(_req: ChargeRequest): Promise<ChargeResult> {
    throw new Error('Razorpay is not enabled in this build');
  }
}

let provider: PaymentProvider | null = null;
export function getPaymentProvider(): PaymentProvider {
  if (!provider) provider = env.PAYMENTS_PROVIDER === 'razorpay' ? new RazorpayProvider() : new DummyPaymentProvider();
  return provider;
}
export function setPaymentProvider(p: PaymentProvider): void {
  provider = p;
}
