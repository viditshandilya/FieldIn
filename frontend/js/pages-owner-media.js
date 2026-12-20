// Venue photos, amenities and FAQs. Owners tick ready-made choices; typing is only needed when nothing fits.
import { h, api, toast, spinner, venuePhoto, field, formErrors } from './core.js';

let catalogue = null;
const getCatalogue = async () => (catalogue ||= await api('/catalogue', { auth: false }));
const OWN = '__own__';

// ---------- public bits shown on the venue page ----------
export function gallery(v) {
  const imgs = v.images || [];
  if (!imgs.length) return null;
  const main = venuePhoto(imgs[0].url, `${v.name}: photo 1 of ${imgs.length}`, { eager: true }); main.classList.add('gallery-main');
  return h('div', { class: 'gallery', 'aria-label': 'Venue photos' }, main,
    imgs.length > 1 && h('div', { class: 'gallery-thumbs' }, imgs.map((im, i) => h('button', { type: 'button', class: 'gallery-thumb', 'aria-label': `Show photo ${i + 1}`, onclick: () => { main.src = im.url; main.alt = `${v.name}: photo ${i + 1} of ${imgs.length}`; } }, venuePhoto(im.url, '', { thumb: true })))));
}
export function faqList(v) {
  const faqs = v.faqs || [];
  if (!faqs.length) return null;
  return h('div', { class: 'card stack venue-faq' }, h('h3', null, 'Good to know'), faqs.map((f) => h('details', null, h('summary', null, f.question), h('p', null, f.answer))));
}

// ---------- owner panel ----------
export function venueManager(v) {
  const body = h('div', { class: 'stack' }, spinner());
  const box = h('details', { class: 'manage' }, h('summary', null, 'Photos, amenities and FAQs'), body);
  let loaded = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || loaded) return; loaded = true;
    try {
      const [{ venue }, cat] = await Promise.all([api('/venues/' + v.id), getCatalogue()]);
      body.replaceChildren(photosBlock(venue), amenitiesBlock(venue, cat), faqBlock(venue, cat));
    } catch (e) { loaded = false; body.replaceChildren(h('p', { class: 'alert err' }, e.message)); }
  });
  return box;
}

function photosBlock(v) {
  const grid = h('div', { class: 'photo-grid' });
  const status = h('p', { class: 'small muted', 'aria-live': 'polite' });
  let images = v.images || [];
  const paint = () => grid.replaceChildren(...(images.length ? images.map((im, i) => h('figure', { class: 'photo' },
    venuePhoto(im.url, `Photo ${i + 1}`, { thumb: true }),
    i === 0 ? h('span', { class: 'pill green' }, 'Cover photo') : h('button', { type: 'button', class: 'btn outline sm', onclick: async () => { try { images = (await api(`/owner/venues/${v.id}/images/${im.id}/cover`, { method: 'POST', body: {} })).images; paint(); toast('Cover photo changed'); } catch (e) { toast(e.message, true); } } }, 'Make cover'),
    h('button', { type: 'button', class: 'btn danger sm', onclick: async () => { if (!confirm('Delete this photo?')) return; try { images = (await api(`/owner/venues/${v.id}/images/${im.id}`, { method: 'DELETE' })).images; paint(); } catch (e) { toast(e.message, true); } } }, 'Delete'))) : [h('p', { class: 'muted' }, 'No photos yet. Good photos get more bookings.')]));
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, 'aria-label': 'Choose photos to upload', onchange: async () => {
    const files = [...input.files]; input.value = '';
    for (const f of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { toast(`${f.name}: use a JPEG, PNG or WebP photo`, true); continue; }
      if (f.size > 5 * 1024 * 1024) { toast(`${f.name} is over 5 MB. Choose a smaller photo.`, true); continue; }
      status.textContent = `Uploading ${f.name}…`;
      try { images = (await api(`/owner/venues/${v.id}/images`, { method: 'POST', body: f })).images; paint(); }
      catch (e) { toast(e.message, true); break; }
    }
    status.textContent = '';
  } });
  paint();
  return h('section', { class: 'stack' }, h('h4', null, 'Photos'), h('p', { class: 'small muted' }, 'Up to 8 photos (JPEG, PNG or WebP, 5 MB each). The first is your cover photo. Hidden location data is removed automatically.'), grid, input, status);
}

function amenitiesBlock(v, cat) {
  const known = new Map(cat.amenities.map((a) => [a.label.toLowerCase(), a.id]));
  const have = new Set((v.amenities || []).map((a) => a.toLowerCase()));
  const boxes = new Map();
  const groups = [...new Set(cat.amenities.map((a) => a.group))];
  const extraInput = h('input', { placeholder: 'e.g. Prayer room, Ice bath', value: (v.amenities || []).filter((a) => !known.has(a.toLowerCase())).join(', '), 'aria-label': 'Other amenities' });
  return h('section', { class: 'stack' }, h('h4', null, 'Amenities'), h('p', { class: 'small muted' }, 'Tick everything your venue offers.'),
    groups.map((g) => h('fieldset', { class: 'chips' }, h('legend', { class: 'small muted' }, g),
      cat.amenities.filter((a) => a.group === g).map((a) => { const cb = h('input', { type: 'checkbox' }); cb.checked = have.has(a.label.toLowerCase()); boxes.set(a.id, cb); return h('label', { class: 'chip-check' }, cb, ' ', a.label); }))),
    h('label', { class: 'field' }, h('span', null, 'Something missing? Add your own (up to 5, separated by commas)'), extraInput),
    h('button', { type: 'button', class: 'btn sm', onclick: async () => {
      try {
        const extra = extraInput.value.split(',').map((x) => x.trim()).filter(Boolean);
        await api(`/owner/venues/${v.id}/amenities`, { method: 'PUT', body: { amenities: [...boxes].filter(([, cb]) => cb.checked).map(([id]) => id), extra } });
        toast('Amenities saved');
      } catch (e) { toast(e.message, true); }
    } }, 'Save amenities'));
}

function faqBlock(v, cat) {
  const saved = new Map((v.faqs || []).filter((f) => f.presetId).map((f) => [f.presetId, f.answer]));
  const rows = [];
  const presetRows = cat.faqPresets.map((p) => {
    const cb = h('input', { type: 'checkbox' }); cb.checked = saved.has(p.id);
    const sel = h('select', { 'aria-label': `Answer for: ${p.question}` }, p.answers.map((a, i) => h('option', { value: i }, a)), h('option', { value: OWN }, 'Write my own answer…'));
    const own = h('input', { maxlength: 400, placeholder: 'Type your answer', 'aria-label': 'Your own answer' });
    const sync = () => { sel.style.display = cb.checked ? '' : 'none'; own.style.display = cb.checked && sel.value === OWN ? '' : 'none'; };
    const prior = saved.get(p.id);
    if (prior) { const i = p.answers.indexOf(prior); if (i >= 0) sel.value = String(i); else { sel.value = OWN; own.value = prior; } }
    cb.onchange = sel.onchange = sync; sync();
    rows.push(() => !cb.checked ? null : (sel.value === OWN ? { presetId: p.id, answer: own.value.trim() } : { presetId: p.id, answerIndex: Number(sel.value) }));
    return h('div', { class: 'faq-pick' }, h('label', { class: 'chip-check' }, cb, ' ', p.question), sel, own);
  });
  const customBox = h('div', { class: 'stack' });
  const customs = [];
  const addCustom = (q = '', a = '') => {
    const qi = h('input', { maxlength: 150, placeholder: 'Your question', value: q, 'aria-label': 'Your own question' });
    const ai = h('input', { maxlength: 400, placeholder: 'Your answer', value: a, 'aria-label': 'Answer to your question' });
    const row = h('div', { class: 'faq-custom' }, qi, ai, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { row.remove(); customs.splice(customs.indexOf(get), 1); } }, 'Remove'));
    const get = () => (qi.value.trim() || ai.value.trim() ? { question: qi.value.trim(), answer: ai.value.trim() } : null);
    customs.push(get); customBox.append(row);
  };
  (v.faqs || []).filter((f) => !f.presetId).forEach((f) => addCustom(f.question, f.answer));
  return h('section', { class: 'stack' }, h('h4', null, 'Questions players ask'),
    h('p', { class: 'small muted' }, 'Tick the questions that apply and choose an answer. We have written the common answers for you. If none fits, pick “Write my own answer” or add your own question below.'),
    presetRows, h('h5', null, 'Your own questions'), customBox,
    h('button', { type: 'button', class: 'btn outline sm', onclick: () => addCustom() }, '+ Add your own question'),
    h('button', { type: 'button', class: 'btn sm', onclick: async () => {
      try {
        const items = [...rows, ...customs].map((f) => f()).filter(Boolean);
        await api(`/owner/venues/${v.id}/faqs`, { method: 'PUT', body: { items } });
        toast('Questions saved');
      } catch (e) { toast(e.message, true); }
    } }, 'Save questions'));
}


// Owners fix a wrong price, opening hours, name or address themselves. New prices apply to new bookings only.
export function venueEditor(v) {
  const f = (n, val, p = {}) => h('input', { name: n, value: val, ...p });
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(form));
    try {
      await api(`/owner/venues/${v.id}`, { method: 'PUT', body: { name: d.name, address: d.address, description: d.description, pricePerHourPaise: Math.round(+d.price * 100), openHour: +d.openHour, closeHour: +d.closeHour } });
      toast('Venue updated. New price applies to new bookings.');
      window.dispatchEvent(new Event('fieldin:route')); // redraw with the saved values
    } catch (er) { formErrors(er, form); toast(er.message, true); }
  } },
    h('div', { class: 'form-grid' }, field('Venue name', f('name', v.name, { required: true, maxlength: 120 })), field('Address', f('address', v.address, { required: true, maxlength: 250 })),
      field('Price per hour (₹)', f('price', v.pricePerHourPaise / 100, { type: 'number', min: 100, step: 50, required: true })),
      field('Opens (hour, 0-23)', f('openHour', v.openHour, { type: 'number', min: 0, max: 23, required: true })), field('Closes (hour, 1-24)', f('closeHour', v.closeHour, { type: 'number', min: 1, max: 24, required: true }))),
    field('Description', h('textarea', { name: 'description', rows: 3, maxlength: 1000 }, v.description || '')),
    h('button', { class: 'btn sm', type: 'submit' }, 'Save changes'));
  return h('details', { class: 'manage' }, h('summary', null, 'Edit price, hours and details'), form);
}
