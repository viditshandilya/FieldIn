// Throwaway mailbox services. Not complete (new ones appear daily); the real protection is email verification + rate limits.
const DOMAINS = new Set(['mailinator.com','guerrillamail.com','guerrillamail.net','guerrillamail.org','sharklasers.com','grr.la','10minutemail.com','10minutemail.net','tempmail.com','temp-mail.org','temp-mail.io','tempmailo.com','tempail.com','throwawaymail.com','yopmail.com','yopmail.net','yopmail.fr','getnada.com','nada.email','dispostable.com','trashmail.com','trashmail.net','trashmail.de','maildrop.cc','mailnesia.com','mintemail.com','mohmal.com','fakeinbox.com','fakemail.net','emailondeck.com','spamgourmet.com','mytemp.email','burnermail.io','discard.email','moakt.com','mailcatch.com','inboxkitten.com','tmpmail.org','tmpmail.net','tmail.ws','dropmail.me','emailfake.com','crazymailing.com','luxusmail.org','harakirimail.com','33mail.com','anonaddy.me','spambox.us','mailtemp.net','email-temp.com','mail.tm','owlymail.com','gettempmail.com','tempinbox.com','1secmail.com','1secmail.net','1secmail.org','vomoto.com','zeroe.ml','cuvox.de','armyspy.com','dayrep.com','einrot.com','fleckens.hu','gustr.com','jourrapide.com','rhyta.com','superrito.com','teleworm.us']);
export function isDisposableEmail(email: string): boolean {
  const d = email.trim().toLowerCase().split('@').pop() ?? '';
  const parts = d.split('.');
  // match the domain itself and any sub-domain of a listed domain
  for (let i = 0; i < parts.length - 1; i++) if (DOMAINS.has(parts.slice(i).join('.'))) return true;
  return false;
}
