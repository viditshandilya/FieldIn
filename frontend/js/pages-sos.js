import { h, api, toast, field, go, state } from './core.js';

export async function sos() {
  const main = document.getElementById('main');
  if (!state.user) return go('/login');
  const { contact } = await api('/sos/contact');
  const name = h('input', { type: 'text', value: contact?.name || '' });
  const mobile = h('input', { type: 'tel', value: contact?.mobile || '' });
  const save = async () => {
    try { await api('/sos/contact', { method: 'PUT', body: { name: name.value, mobile: mobile.value } }); toast('Contact saved'); }
    catch (e) { toast(e.message, true); }
  };
  const send = async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true;
    const pos = await new Promise((ok) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, () => ok(null), { timeout: 5000 }) : ok(null)));
    try {
      await api('/sos/alert', { method: 'POST', body: pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : {} });
      toast('Alert sent to your contact');
    } catch (e) { toast(e.message, true); }
    btn.disabled = false;
  };
  main.replaceChildren(h('div', { class: 'card stack' },
    h('h2', null, 'SOS'),
    h('p', null, 'In danger, call ', h('a', { href: 'tel:112' }, '112'), ' first.'),
    h('button', { class: 'btn', type: 'button', onclick: send }, 'Send alert to my contact'),
    field('Contact name', name), field('Contact mobile', mobile),
    h('button', { class: 'btn ghost', type: 'button', onclick: save }, 'Save contact')));
}
