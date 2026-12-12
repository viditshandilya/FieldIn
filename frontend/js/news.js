const el = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
async function load(url, id, empty, draw) {
  const box = document.getElementById(id);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error();
    const rows = await res.json();
    box.replaceChildren(...(rows.length ? draw(rows) : [el('p', empty)]));
  } catch { box.replaceChildren(el('p', 'Could not load. Please refresh.')); }
}
load('/api/news', 'news', 'No news yet.', (rows) => rows.flatMap((p) => [
  el('h3', p.title), el('small', new Date(p.createdAt).toLocaleDateString('en-IN')), el('p', p.body),
]));
load('/api/best-xi', 'xi', 'No player has 3 rated games yet.', (rows) => {
  const by = rows.reduce((m, r) => m.set(r.sport, [...(m.get(r.sport) || []), r]), new Map());
  return [...by].flatMap(([sport, list]) => {
    const ol = document.createElement('ol');
    ol.append(...list.map((r) => el('li', `${r.name}: ${r.rating} (${r.games} games)`)));
    return [el('h3', sport), ol];
  });
});
