import { Router } from 'express';
import { env } from '../config/env.js';
import { verifyWebhookSignature } from '../providers/payments.js';
import * as B from '../services/bookingService.js';

const r = Router();
// Razorpay -> us. Authenticated ONLY by the HMAC signature over the raw body. Always 200 for valid signatures so Razorpay stops retrying.
r.post('/razorpay', async (req, res, next) => {
  try {
    const raw: Buffer | undefined = (req as any).rawBody;
    const sig = req.header('x-razorpay-signature');
    const secret = env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !raw || !sig || !verifyWebhookSignature(raw, sig, secret)) {
      return res.status(400).json({ error: { code: 'BAD_SIGNATURE', message: 'Invalid signature' } });
    }
    const p = req.body?.payload?.payment?.entity;
    if (req.body?.event === 'payment.captured' && p?.id && p?.order_id && Number.isInteger(p?.amount)) {
      await B.settleFromWebhook(String(p.order_id), String(p.id), p.amount);
    }
    res.json({ ok: true });
  } catch (e) { next(e); }
});
export default r;
