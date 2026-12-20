// Core helpers: DOM builder (XSS-safe: text is always set via textContent), API client, session, formatting.
import { tr, getLang, setLang, available } from './i18n.js';
import './i18n-errors.js';
export { tr };
const TR_ATTRS = new Set(['placeholder', 'title', 'aria-label', 'alt']);
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'cls') continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : TR_ATTRS.has(k) ? tr(v) : v);
  }
  if (attrs?.cls) el.classList.add(...attrs.cls.split(' '));
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(tr(String(kid))));
  }
  return el;
}

// replaceChildren()/append() turn `false` into the text "false" (h() already skips it).
// Filter false/null once here so `cond && h(...)` is safe everywhere.
for (const fn of ['replaceChildren', 'append', 'prepend']) {
  const orig = Element.prototype[fn];
  Element.prototype[fn] = function (...nodes) {
    return orig.apply(this, nodes.flat(Infinity).filter((n) => n != null && n !== false && n !== true));
  };
}

// ---- navigation: real URLs (History API), so every page has its own address that Google and shared links understand ----
export const here = () => location.pathname + location.search;
export function go(to, { replace = false } = {}) {
  let url; try { url = new URL(to, location.origin); } catch { return; }
  if (url.origin !== location.origin) { location.assign(to); return; }
  const next = url.pathname + url.search + url.hash;
  if (next !== here() + location.hash) history[replace ? 'replaceState' : 'pushState'](null, '', next);
  window.dispatchEvent(new Event('fieldin:route'));
}

export const state = { user: null, access: null, sports: [], unread: 0 };
export const rupees = (p) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const fmtDateTime = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
export const hourLabel = (hr) => `${((hr + 11) % 12) + 1}:00 ${hr < 12 || hr === 24 ? 'AM' : 'PM'}`;
export const istToday = (offset = 0) => new Date(Date.now() + 330 * 60000 + offset * 86400000).toISOString().slice(0, 10);
export const initials = (n) => (n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export const cap = (s) => (s ? s[0] + s.slice(1).toLowerCase() : '');

export function toast(msg, isErr) {
  const t = h('div', { class: 'toast' + (isErr ? ' err' : ''), role: isErr ? 'alert' : 'status' }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), isErr ? 6000 : 3500);
}

// The server always replies in English; translate its text here so every toast, form hint and error box follows the chosen language.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(tr(message)); this.status = status; this.code = code;
    this.details = Array.isArray(details) ? details.map((d) => (d && typeof d.message === 'string' ? { ...d, message: tr(d.message) } : d)) : details;
  }
}

// The refresh token now lives in an HttpOnly cookie that page scripts cannot read. localStorage only keeps a harmless "was logged in" flag,
// so a first-time visitor does not make a pointless refresh call. (Older sessions that still have the token in localStorage are moved to the cookie once.)
const WEB = { 'X-Fieldin-Web': '1' };
const hasSession = () => { try { return localStorage.getItem('fieldin_session') === '1' || !!localStorage.getItem('fieldin_rt'); } catch { return false; } };
const markSession = (on) => { try { if (on) localStorage.setItem('fieldin_session', '1'); else localStorage.removeItem('fieldin_session'); localStorage.removeItem('fieldin_rt'); } catch { /* storage blocked */ } };
let refreshing = null;
async function refreshSession() {
  if (!hasSession()) return false;
  const legacy = (() => { try { return localStorage.getItem('fieldin_rt'); } catch { return null; } })();
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json', ...WEB }, body: JSON.stringify(legacy ? { refreshToken: legacy } : {}) })
    .then(async (r) => { if (!r.ok) throw new Error('x'); const j = await r.json(); state.access = j.accessToken; markSession(true); return true; })
    .catch(() => { clearSession(); return false; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api(path, { method = 'GET', body, auth = true, raw = false } = {}, retried = false) {
  const headers = { ...WEB };
  const isBlob = typeof Blob !== 'undefined' && body instanceof Blob;
  if (body !== undefined) headers['Content-Type'] = isBlob ? body.type : 'application/json';
  if (auth && state.access) headers.Authorization = 'Bearer ' + state.access;
  let res;
  try { res = await fetch('/api' + path, { method, headers, body: body !== undefined ? (isBlob ? body : JSON.stringify(body)) : undefined }); }
  catch { throw new ApiError(0, 'OFFLINE', 'You appear to be offline. Check your connection and try again.'); }
  if (res.status === 401 && auth && !retried && hasSession()) {
    if (await refreshSession()) return api(path, { method, body, auth, raw }, true);
  }
  if (raw && res.ok) return res;
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error?.code, data.error?.message || 'Something went wrong', data.error?.details);
  return data;
}

// The language follows the account: use the saved one on a new phone, or save this phone's choice if the account has none yet.
export function applyAccountLanguage() {
  const u = state.user; if (!u) return;
  if (u.language && u.language !== getLang() && available().includes(u.language)) { setLang(u.language, true); return; }
  if (!u.language && getLang() !== 'en') api('/users/me/language', { method: 'PUT', body: { language: getLang() } }).then(() => { u.language = getLang(); }).catch(() => {});
}
// Used by every language picker: saves to the account (when logged in), then switches.
export async function chooseLang(code) {
  if (state.user && available().includes(code)) { try { await api('/users/me/language', { method: 'PUT', body: { language: code } }); } catch { /* device still switches */ } }
  setLang(code, true);
}
export function setSession(j) { state.access = j.accessToken; state.user = j.user; markSession(true); applyAccountLanguage(); }
export function clearSession() { state.access = null; state.user = null; markSession(false); }
export async function restoreSession() {
  if (!hasSession()) return;
  if (await refreshSession()) { try { state.user = (await api('/users/me')).user; applyAccountLanguage(); } catch { clearSession(); } }
}
export const isAdmin = () => state.user?.role === 'ADMIN';

// small UI parts
export const spinner = () => h('div', { class: 'skeleton', 'aria-label': 'Loading' });
export const empty = (title, text, action) => h('div', { class: 'card center' }, h('h3', null, title), h('p', { class: 'muted' }, text), action);
export const errorBox = (e) => h('div', { class: 'alert err', role: 'alert' },
  h('p', { cls: 'u-759e41' }, navigator.onLine === false ? 'You appear to be offline. Check your connection and try again.' : e.message || 'Something went wrong'),
  h('button', { type: 'button', class: 'btn sm outline', onclick: () => location.reload() }, 'Try again'));
let fieldSeq = 0;
export function field(label, input, hint) {
  const lab = h('label', null, label);
  const ctl = input?.matches?.('input,select,textarea') ? input : input?.querySelector?.('input,select,textarea');
  if (ctl) { if (!ctl.id) ctl.id = 'fld' + ++fieldSeq; lab.htmlFor = ctl.id; }
  return h('div', { class: 'field' }, lab, input, hint && h('div', { class: 'hint' }, hint));
}
export function formErrors(e, form) {
  form.querySelectorAll('.err').forEach((n) => n.remove());
  if (e.details?.length) {
    for (const d of e.details) { const el = form.querySelector(`[name="${d.field}"]`); if (el) el.closest('.field')?.append(h('div', { class: 'err' }, d.message)); }
  }
  toast(e.message, true);
}
export function avatar(name, online) { return h('span', { class: 'avatar' + (online ? ' online' : ''), 'aria-hidden': 'true' }, initials(name)); }
export function sportChips(selected, onChange) {
  const wrap = h('div', { class: 'checks', role: 'group' });
  for (const s of state.sports) {
    const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': selected.has(s.slug) ? 'true' : 'false', onclick: () => {
      selected.has(s.slug) ? selected.delete(s.slug) : selected.add(s.slug);
      b.setAttribute('aria-pressed', selected.has(s.slug) ? 'true' : 'false'); onChange?.(); } }, s.name);
    wrap.append(b);
  }
  return wrap;
}
export function confetti() {
  const colors = ['#52E979', '#01D3CD', '#39AFE3', '#F59E0B', '#FFFFFF'];
  for (let i = 0; i < 70; i++) {
    const c = h('i', { class: 'confetti' }); c.style.left = Math.random() * 100 + 'vw'; c.style.background = colors[i % colors.length];
    c.style.animationDelay = Math.random() * 0.5 + 's'; c.style.transform = `rotate(${Math.random() * 360}deg)`; document.body.append(c); setTimeout(() => c.remove(), 2600);
  }
}
export async function download(path, filename) {
  const res = await api(path, { raw: true });
  const blob = await res.blob(); const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function copy(text) { navigator.clipboard?.writeText(text).then(() => toast('Link copied'), () => toast('Could not copy. Long-press the link instead.', true)); }
export const waLink = (t) => 'https://wa.me/?text=' + encodeURIComponent(t);

// ---- payments: mock provider pays instantly; Razorpay opens its secure checkout, then the server verifies the signature ----
let rzpLoading = null;
const loadRazorpay = () => window.Razorpay ? Promise.resolve() : (rzpLoading ||= new Promise((ok, bad) => {
  const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok;
  s.onerror = () => { rzpLoading = null; bad(new Error('Could not load the payment window. Check your connection and try again.')); };
  document.head.appendChild(s);
}));
export async function payForShare(token) {
  const idempotencyKey = crypto.randomUUID();
  const o = await api(`/shares/${token}/order`, { method: 'POST', body: {} });
  if (o.provider !== 'razorpay' || o.free) return api(`/shares/${token}/pay`, { method: 'POST', body: { idempotencyKey } });
  await loadRazorpay();
  const r = await new Promise((resolve, reject) => {
    const rz = new window.Razorpay({
      key: o.keyId, order_id: o.orderId, amount: o.amountPaise, currency: o.currency, name: 'FieldIn', description: 'Booking share',
      prefill: { name: state.user?.fullName, email: state.user?.email }, handler: resolve,
      modal: { ondismiss: () => reject(new Error('Payment cancelled. You have not been charged.')) },
    });
    rz.on('payment.failed', (e) => reject(new Error(e?.error?.description || 'Payment failed. You have not been charged.')));
    rz.open();
  });
  return api(`/shares/${token}/pay`, { method: 'POST', body: { idempotencyKey, razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature } });
}

// ---- password box with a show/hide eye (so people can check what they typed, which matters on phone keyboards) ----
const EYE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-7 0-11-7-11-7a19.8 19.8 0 0 1 5.06-5.94M9.9 4.24A10.6 10.6 0 0 1 12 4c7 0 11 7 11 7a19.9 19.9 0 0 1-3.17 4.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/></svg>';
export function passwordInput(props = {}) {
  const input = h('input', { type: 'password', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', ...props });
  const btn = h('button', { type: 'button', class: 'pw-toggle', 'aria-label': 'Show password', 'aria-pressed': 'false', title: 'Show password' });
  btn.innerHTML = EYE; // fixed markup written above, never user text
  btn.addEventListener('click', () => {
    const show = input.type === 'password'; input.type = show ? 'text' : 'password';
    btn.innerHTML = show ? EYE_OFF : EYE; const label = show ? 'Hide password' : 'Show password';
    btn.setAttribute('aria-label', label); btn.setAttribute('title', label); btn.setAttribute('aria-pressed', show ? 'true' : 'false'); input.focus();
  });
  return h('div', { class: 'pw-wrap' }, input, btn);
}

// ---- venue photos: small thumbnail for lists, and a friendly picture if a photo ever fails to load ----
export const thumbUrl = (u) => (u && u.startsWith('/uploads/venues/') ? u.replace('/uploads/venues/', '/uploads/venues/thumb/') : u);
export function venuePhoto(url, alt, { thumb = false, eager = false } = {}) {
  const img = h('img', { src: thumb ? thumbUrl(url) : url, alt, loading: eager ? 'eager' : 'lazy', decoding: 'async' });
  img.addEventListener('error', () => {
    if (thumb && img.dataset.retry !== '1') { img.dataset.retry = '1'; img.src = url; return; } // thumbnail missing: try the full photo once
    const box = img.parentElement; img.remove();
    if (box) { box.classList.add('noimg'); box.setAttribute('role', 'img'); box.setAttribute('aria-label', alt); }
  });
  return img;
}
