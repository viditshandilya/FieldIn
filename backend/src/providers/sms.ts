import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';

/** Anything that can send a text message. Add a new provider by implementing this and adding it to getSmsProvider(). */
export interface SmsProvider { readonly name: string; send(toE164: string, text: string): Promise<void> }

/** Development driver: sends nothing. Outside production the message is printed so you can read the OTP. */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'console';
  async send(to: string, text: string) {
    logger.info({ to: to.slice(0, 5) + '*****' }, 'SMS NOT sent (SMS_PROVIDER=console)');
    if (env.NODE_ENV !== 'production') logger.info('\n' + text);
  }
}

const FAIL = () => new AppError(502, 'SMS_FAILED', 'We could not send the SMS right now. Please try again in a minute.');

/** MSG91 Flow API. Put MSG91_AUTH_KEY and MSG91_TEMPLATE_ID in .env. Not tested against the live service. */
export class Msg91SmsProvider implements SmsProvider {
  readonly name = 'msg91';
  async send(to: string, text: string) {
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', authkey: env.MSG91_AUTH_KEY! },
      body: JSON.stringify({ template_id: env.MSG91_TEMPLATE_ID, recipients: [{ mobiles: to.replace('+', ''), message: text }] }),
    }).catch(() => null);
    if (!res || !res.ok) { logger.error({ status: res?.status }, 'msg91 rejected the SMS'); throw FAIL(); }
  }
}

/** Twilio Messages API. Put TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM in .env. Not tested against the live service. */
export class TwilioSmsProvider implements SmsProvider {
  readonly name = 'twilio';
  async send(to: string, text: string) {
    const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: env.TWILIO_FROM!, Body: text }),
    }).catch(() => null);
    if (!res || !res.ok) { logger.error({ status: res?.status }, 'twilio rejected the SMS'); throw FAIL(); }
  }
}

let cached: SmsProvider | undefined;
export function getSmsProvider(): SmsProvider {
  if (cached) return cached;
  if (env.SMS_PROVIDER === 'msg91') cached = new Msg91SmsProvider();
  else if (env.SMS_PROVIDER === 'twilio') cached = new TwilioSmsProvider();
  else cached = new ConsoleSmsProvider();
  return cached;
}
