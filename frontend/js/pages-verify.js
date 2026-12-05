// Email verification: the banner shown until the email is confirmed, and the page the emailed link opens.
import { h, api, state, toast, spinner } from './core.js';

export function verifyBanner() {
  if (!state.user || state.user.emailVerified !== false) return null;
  const btn = h('button', { class: 'btn outline sm', type: 'button', onclick: async () => {
    btn.disabled = true;
    try { const r = await api('/auth/email/send-verification', { method: 'POST', body: {} }); if (r.alreadyVerified) { state.user.emailVerified = true; banner.remove(); } else toast('Email sent. Check your inbox and your spam folder.'); }
    catch (e) { toast(e.message, true); }
    setTimeout(() => { btn.disabled = false; }, 15000);
  } }, 'Send the email again');
  const banner = h('div', { class: 'verify-banner', role: 'status' },
    h('span', null, `Please confirm your email (${state.user.email}). We sent you a link. It takes one tap.`), btn);
  return banner;
}

export async function verifyEmail(main, _p, query) {
  const token = query.get('token') || '';
  main.replaceChildren(h('div', { class: 'card center stack' }, h('h2', null, 'Confirming your email…'), spinner()));
  const show = (title, text, ok, extra) => main.replaceChildren(h('div', { class: 'card center stack' },
    h('h2', null, (ok ? '✓ ' : '') + title), h('p', { class: ok ? '' : 'muted' }, text), extra));
  if (token.length < 20) return show('This link is incomplete', 'Open the link from your email again, or ask for a new email from the banner at the top of the site.', false, h('a', { class: 'btn', href: '#/' }, 'Go to FieldIn'));
  try {
    await api('/auth/email/verify', { method: 'POST', body: { token }, auth: false });
    if (state.user) { try { state.user = (await api('/users/me')).user; } catch { state.user.emailVerified = true; } }
    document.querySelector('.verify-banner')?.remove();
    show('Email confirmed', 'Thank you. You can now book grounds, list venues and host tournaments.', true, h('a', { class: 'btn', href: '#/venues' }, 'Find a venue'));
  } catch (e) {
    const resend = state.user ? h('button', { class: 'btn', type: 'button', onclick: async (ev) => { ev.target.disabled = true; try { await api('/auth/email/send-verification', { method: 'POST', body: {} }); toast('New email sent. Use the newest link.'); } catch (er) { toast(er.message, true); ev.target.disabled = false; } } }, 'Send me a new link')
      : h('a', { class: 'btn', href: '#/login' }, 'Log in to get a new link');
    show(e.code === 'TOKEN_EXPIRED' ? 'This link has expired' : 'We could not confirm your email', e.message, false, resend);
  }
}
