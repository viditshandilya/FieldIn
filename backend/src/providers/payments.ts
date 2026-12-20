import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

/**
 * Payment provider abstraction. The booking code only ever talks to this interface.
 * Razorpay flow: server creates an ORDER -> browser pays in Razorpay Checkout -> browser sends order id, payment id and
 * signature back -> server verifies the HMAC signature with the secret key before marking anything paid.
 * A signed webhook is the safety net for people who pay and then close the tab.
 */
export interface PaymentProof { orderId: string; paymentId: string; signature?: string; webhookVerified?: boolean }
export interface ChargeResult { providerRef: string }
export interface PaymentProvider {
  readonly name: string;
  createOrder?(input: { amountPaise: number; receipt: string }): Promise<{ orderId: string }>;
  charge(input: { amountPaise: number; reference: string; payerId: string; proof?: PaymentProof }): Promise<ChargeResult>;
  refund(input: { providerRef: string; amountPaise: number }): Promise<ChargeResult>;
}

/** Development provider: always succeeds instantly. No real money moves. */
export class MockProvider implements PaymentProvider {
  readonly name = 'mock';
  async charge() { return { providerRef: 'mock_' + crypto.randomBytes(8).toString('hex') }; }
  async refund() { return { providerRef: 'mock_rf_' + crypto.randomBytes(8).toString('hex') }; }
}

const hmacHex = (secret: string, data: string | Buffer) => crypto.createHmac('sha256', secret).update(data).digest('hex');
function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8'), y = Buffer.from(b, 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
/** Razorpay checkout signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export const verifyCheckoutSignature = (orderId: string, paymentId: string, signature: string, secret: string) =>
  safeEqualHex(hmacHex(secret, `${orderId}|${paymentId}`), signature);
/** Webhook signature = HMAC_SHA256(raw request body, webhook_secret), sent in X-Razorpay-Signature. */
export const verifyWebhookSignature = (rawBody: Buffer, signature: string, secret: string) =>
  safeEqualHex(hmacHex(secret, rawBody), signature);

async function rzp(path: string, body: unknown) {
  const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const r = await fetch('https://api.razorpay.com/v1' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Basic ${auth}` },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', j?.error?.description || 'The payment provider could not process this request');
  return j;
}

export class RazorpayProvider implements PaymentProvider {
  readonly name = 'razorpay';
  async createOrder({ amountPaise, receipt }: { amountPaise: number; receipt: string }) {
    const o = await rzp('/orders', { amount: amountPaise, currency: 'INR', receipt: receipt.slice(0, 40) });
    return { orderId: String(o.id) };
  }
  async charge(i: { amountPaise: number; reference: string; payerId: string; proof?: PaymentProof }): Promise<ChargeResult> {
    if (i.amountPaise === 0) return { providerRef: 'free_' + crypto.randomBytes(8).toString('hex') }; // 100% discount: nothing to collect
    const p = i.proof;
    if (!p) throw new AppError(400, 'PAYMENT_PROOF_REQUIRED', 'Payment details are missing');
    if (!p.webhookVerified && !(p.signature && verifyCheckoutSignature(p.orderId, p.paymentId, p.signature, env.RAZORPAY_KEY_SECRET!))) {
      throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID', 'We could not verify this payment');
    }
    return { providerRef: p.paymentId };
  }
  async refund({ providerRef, amountPaise }: { providerRef: string; amountPaise: number }): Promise<ChargeResult> {
    if (amountPaise === 0 || providerRef.startsWith('free_')) return { providerRef: 'free_refund' };
    try {
      const r = await rzp(`/payments/${encodeURIComponent(providerRef)}/refund`, { amount: amountPaise, speed: 'normal' });
      return { providerRef: String(r.id) };
    } catch (e) {
      // If a previous attempt already refunded this payment, treat it as done so cancellation can finish.
      if (e instanceof AppError && /already.*refund|fully refunded/i.test(e.message)) return { providerRef: 'already_refunded' };
      throw e;
    }
  }
}

let override: PaymentProvider | null = null;
export const setProviderForTests = (p: PaymentProvider | null) => { override = p; };
export function getProvider(): PaymentProvider {
  if (override) return override;
  return env.PAYMENT_PROVIDER === 'razorpay' ? new RazorpayProvider() : new MockProvider();
}
