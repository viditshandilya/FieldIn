import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';

export interface EmailMessage { to: string; subject: string; text: string; html: string; idempotencyKey?: string }
export interface EmailProvider { readonly name: string; send(m: EmailMessage): Promise<void> }

/** Development provider: nothing is sent. Outside production it prints the message so you can click the link. */
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = 'console';
  async send(m: EmailMessage) {
    logger.info({ to: m.to, subject: m.subject }, 'email NOT sent (EMAIL_PROVIDER=console)');
    if (env.NODE_ENV !== 'production') logger.info('\n' + m.text); // never print links in production logs
  }
}

/** Resend: POST https://api.resend.com/emails. The Idempotency-Key header stops a retried request from sending twice. */
export class ResendEmailProvider implements EmailProvider {
  readonly name = 'resend';
  async send(m: EmailMessage) {
    let res: Response;
    try {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_API_KEY}`, ...(m.idempotencyKey ? { 'idempotency-key': m.idempotencyKey.slice(0, 256) } : {}) },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
      });
    } catch { throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email right now. Please try again in a minute.'); }
    if (!res.ok) {
      const j: any = await res.json().catch(() => ({}));
      logger.error({ status: res.status, resend: j?.message || j?.name }, 'resend rejected the email');
      throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email right now. Please try again in a minute.');
    }
  }
}

/** Brevo (free plan, no domain needed): HTTPS API on port 443, so it also works on hosts that block SMTP (e.g. Render free). The sender address must be verified once inside Brevo. */
export class BrevoEmailProvider implements EmailProvider {
  readonly name = 'brevo';
  async send(m: EmailMessage) {
    const m1 = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(env.EMAIL_FROM);
    const sender = m1 ? { name: m1[1].replace(/^"|"$/g, '') || 'FieldIn', email: m1[2] } : { name: 'FieldIn', email: env.EMAIL_FROM.trim() };
    let res: Response;
    try {
      res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { 'content-type': 'application/json', accept: 'application/json', 'api-key': env.BREVO_API_KEY || '' },
        body: JSON.stringify({ sender, to: [{ email: m.to }], subject: m.subject, htmlContent: m.html, textContent: m.text }),
      });
    } catch { throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email right now. Please try again in a minute.'); }
    if (!res.ok) {
      const j: any = await res.json().catch(() => ({}));
      logger.error({ status: res.status, brevo: j?.message || j?.code }, 'brevo rejected the email');
      throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email right now. Please try again in a minute.');
    }
  }
}

/** SMTP (e.g. Gmail with an App Password): works without owning a domain. Fine for demos and low volume; Gmail caps daily sends. */
export class SmtpEmailProvider implements EmailProvider {
  readonly name = 'smtp';
  private transport = nodemailer.createTransport({
    host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 10_000, socketTimeout: 15_000,
  });
  async send(m: EmailMessage) {
    try {
      await this.transport.sendMail({ from: env.EMAIL_FROM, to: m.to, subject: m.subject, text: m.text, html: m.html });
    } catch (e) {
      logger.error({ smtp: (e as Error)?.message }, 'smtp rejected the email');
      throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email right now. Please try again in a minute.');
    }
  }
}

let override: EmailProvider | null = null;
export const setEmailProviderForTests = (p: EmailProvider | null) => { override = p; };
export function getEmailProvider(): EmailProvider {
  if (override) return override;
  if (env.EMAIL_PROVIDER === 'resend') return new ResendEmailProvider();
  if (env.EMAIL_PROVIDER === 'brevo') return new BrevoEmailProvider();
  if (env.EMAIL_PROVIDER === 'smtp') return new SmtpEmailProvider();
  return new ConsoleEmailProvider();
}
