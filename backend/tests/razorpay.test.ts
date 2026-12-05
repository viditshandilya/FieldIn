import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { api, bearer, registerUser, makeVenue, book } from './helpers.js';
import { setProviderForTests, RazorpayProvider, verifyCheckoutSignature, verifyWebhookSignature, type PaymentProvider } from '../src/providers/payments.js';
import * as B from '../src/services/bookingService.js';

const SECRET = 'test_key_secret_123';
const sign = (o: string, p: string) => crypto.createHmac('sha256', SECRET).update(`${o}|${p}`).digest('hex');

describe('signature verification', () => {
  it('accepts the real signature and rejects tampering', () => {
    const sig = sign('order_ABC123456', 'pay_XYZ123456');
    expect(verifyCheckoutSignature('order_ABC123456', 'pay_XYZ123456', sig, SECRET)).toBe(true);
    expect(verifyCheckoutSignature('order_ABC123456', 'pay_OTHER12345', sig, SECRET)).toBe(false);
    expect(verifyCheckoutSignature('order_ABC123456', 'pay_XYZ123456', sig, 'wrong')).toBe(false);
    expect(verifyCheckoutSignature('order_ABC123456', 'pay_XYZ123456', 'abc', SECRET)).toBe(false);
  });
  it('verifies webhook bodies byte for byte', () => {
    const body = Buffer.from('{"event":"payment.captured"}');
    const sig = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
    expect(verifyWebhookSignature(body, sig, 'whsec')).toBe(true);
    expect(verifyWebhookSignature(Buffer.from('{"event":"payment.captured" }'), sig, 'whsec')).toBe(false);
  });
});

/** A Razorpay-shaped provider that never touches the network: orders are fake, signatures are checked for real. */
class FakeRzp extends RazorpayProvider {
  n = 0; refunds: string[] = [];
  async createOrder() { return { orderId: 'order_Fake' + String(++this.n).padStart(8, '0') }; }
  async charge(i: any) {
    if (!i.proof?.webhookVerified && !(i.proof?.signature && verifyCheckoutSignature(i.proof.orderId, i.proof.paymentId, i.proof.signature, SECRET))) {
      const { AppError } = await import('../src/utils/errors.js'); throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID', 'We could not verify this payment');
    }
    return { providerRef: i.proof.paymentId };
  }
  async refund(i: any) { this.refunds.push(i.providerRef); return { providerRef: 'rfnd_fake' }; }
}

describe('razorpay payment flow (gateway faked, verification real)', () => {
  const fake = new FakeRzp();
  beforeAll(() => setProviderForTests(fake as PaymentProvider));
  afterAll(() => setProviderForTests(null));

  async function setup() {
    const { venue } = await makeVenue();
    const host = await registerUser();
    const b = (await book(host.accessToken, venue.id)).body.booking;
    return { host, b, token: b.shares[0].token as string };
  }
  const pay = (token: string, who: string, body: object) => api().post(`/api/shares/${token}/pay`).set(bearer(who)).send(body);

  it('creates an order bound to the share, and settles only with a valid signature', async () => {
    const { host, b, token } = await setup();
    const o = await api().post(`/api/shares/${token}/order`).set(bearer(host.accessToken)).send({});
    expect(o.status).toBe(200);
    expect(o.body.orderId).toMatch(/^order_/);
    expect(o.body.amountPaise).toBe(b.totalPaise);
    const orderId = o.body.orderId, paymentId = 'pay_Real00000001';
    const bad = await pay(token, host.accessToken, { razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: 'f'.repeat(64) });
    expect(bad.status).toBe(400); expect(bad.body.error.code).toBe('PAYMENT_SIGNATURE_INVALID');
    const none = await pay(token, host.accessToken, {});
    expect(none.status).toBe(400); expect(none.body.error.code).toBe('PAYMENT_ORDER_MISMATCH');
    const ok = await pay(token, host.accessToken, { razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: sign(orderId, paymentId) });
    expect(ok.status).toBe(200); expect(ok.body.booking.status).toBe('CONFIRMED');
    const replay = await pay(token, host.accessToken, { razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: sign(orderId, paymentId) });
    expect(replay.status).toBe(200);
  });

  it('refuses a payment made against someone else\'s order or a different share', async () => {
    const a = await setup(), c = await setup();
    const oa = (await api().post(`/api/shares/${a.token}/order`).set(bearer(a.host.accessToken)).send({})).body.orderId;
    const x = await pay(c.token, c.host.accessToken, { razorpayOrderId: oa, razorpayPaymentId: 'pay_Real00000002', razorpaySignature: sign(oa, 'pay_Real00000002') });
    expect(x.status).toBe(400); expect(x.body.error.code).toBe('PAYMENT_ORDER_MISMATCH');
    const other = await registerUser();
    expect((await api().post(`/api/shares/${a.token}/order`).set(bearer(other.accessToken)).send({})).status).toBe(403);
  });

  it('webhook settles a payment whose tab was closed, and is idempotent', async () => {
    const { host, token, b } = await setup();
    const orderId = (await api().post(`/api/shares/${token}/order`).set(bearer(host.accessToken)).send({})).body.orderId;
    expect(await B.settleFromWebhook(orderId, 'pay_Hook00000001', b.totalPaise)).toBe('settled');
    expect(await B.settleFromWebhook(orderId, 'pay_Hook00000001', b.totalPaise)).toBe('already_paid');
    expect(await B.settleFromWebhook('order_Nope00000000', 'pay_x', 1)).toBe('unknown_order');
    expect(await B.settleFromWebhook(orderId, 'pay_Hook00000001', b.totalPaise + 1)).toBe('amount_mismatch');
  });

  it('webhook rejects bad signatures with 400', async () => {
    const r = await api().post('/api/webhooks/razorpay').set('x-razorpay-signature', 'a'.repeat(64)).send({ event: 'payment.captured' });
    expect(r.status).toBe(400);
  });
});
