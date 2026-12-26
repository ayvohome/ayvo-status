// Ayvo Status: liest die Messwerte aus dem Branch "data" des Repositories, unabhängig vom Ayvo-Server.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const DATA = LOCAL ? 'status.json' : 'https://raw.githubusercontent.com/ayvohome/ayvo-status/data/status.json';
const STALE = 20 * 60_000; // älter: keine Aussage mehr. GitHub lässt geplante Messungen oft stundenlang aus
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  bag: '<path d="M5 8h14l1 12H4zM9 8V7a3 3 0 0 1 6 0v1"/>',
  chat: '<path d="M4 5h16v11H11l-5 4v-4H4z"/>',
  video: '<rect x="3" y="6" width="12" height="12" rx="3"/><path d="m15 11 6-3v8l-6-3"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-12 2-12 6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3.5 3.5 0 0 1 0 6.500M18 14.500c2 .8 3 2.700 3 5.500"/>',
  ticket: '<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v12"/>',
  folder: '<path d="M3 6h6l2 3h10v10H3z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 8 8 5 8-5"/>',
  flask: '<path d="M9 3h6M10 3v6l-5 10h14L14 9V3M8 14h8"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  alert: '<path d="M12 7v6M12 17v.01"/><circle cx="12" cy="12" r="9"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v != null) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.filter((k) => k != null));
  return n;
}
function svg(tag, props = {}, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
}
function icon(name, cls = '') { // feste Zeichnungen von oben, nie fremder Text
  const n = svg('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: cls });
  n.innerHTML = ICONS[name];
  return n;
}
const tile = (name, color) => el('span', { className: `tile ${color}` }, icon(name));

const TZ = { timeZone: 'Europe/Berlin' };
const dayKey = (d) => new Intl.DateTimeFormat('sv-SE', TZ).format(d);
const dayText = (key, o = { day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...o }).format(new Date(`${key}T12:00:00Z`));
const clock = (d) => new Intl.DateTimeFormat('de-DE', { ...TZ, hour: '2-digit', minute: '2-digit' }).format(d);
const lastDays = (n) => { const base = new Date(`${dayKey(new Date())}T12:00:00Z`); return Array.from({ length: n }, (_, i) => new Date(base - (n - 1 - i) * 864e5).toISOString().slice(0, 10)); };
const hourText = (key) => { const a = new Date(`${key}:00:00Z`), h = (d) => new Intl.DateTimeFormat('de-DE', { ...TZ, hour: 'numeric' }).format(d).replace(/\D/g, ''); return `${dayText(dayKey(a))}, ${Number(h(a))} bis ${Number(h(new Date(+a + 36e5))) || 24} Uhr`; };
const lastHours = (n) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 36e5).toISOString().slice(0, 13));
/** Zeitraum der Balken: Werte aus der Messung, Achse und Beschriftung */
const RANGES = {
  stunden: { values: 'hours', keys: () => lastHours(24), text: hourText, span: () => 'Letzte 24 Stunden', trouble: 'Stunden mit Störungen', title: 'Erreichbar in den letzten 24 Stunden', quiet: 'In den letzten 24 Stunden keine Störung gemessen.' },
  tage: { values: 'days', keys: () => lastDays(90), text: dayText, span: () => (matchMedia('(max-width: 720px)').matches ? 'Letzte 30 Tage' : 'Letzte 90 Tage'), trouble: 'Tage mit Störungen', title: 'Erreichbar seit Beginn der Messung, höchstens 90 Tage', quiet: 'Seit Beginn der Messung keine Störung.' },
};
let range = 'tage';
try { if (localStorage.getItem('zeitraum') === 'stunden') range = 'stunden'; } catch { /* Speicher gesperrt */ }
/** Nie aufrunden: 100 % steht nur da, wenn wirklich jede Messung gut war. */
const percent = ([n, ok]) => (n ? `${(Math.floor((ok / n) * 1e4) / 100).toLocaleString('de-DE')} %` : 'Offen');
function span(ms) {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} ${m === 1 ? 'Minute' : 'Minuten'}`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`;
  return `${Math.round(h / 24)} Tage`;
}
const names = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} und ${list.at(-1)}`);

let services = [], data = null, first = true;
const notes = { panel: [], hand: [] };
const openRows = new Set();

function hero() {
  const box = $('jetzt'), age = data ? Date.now() - Date.parse(data.updated) : Infinity;
  const known = services.filter((s) => data?.services[s.id]), down = known.filter((s) => !data.services[s.id].ok);
  const set = (state, title, text) => { box.dataset.state = state; if ($('titel').textContent !== title) $('titel').textContent = title; if ($('satz').textContent !== text) $('satz').textContent = text; };
  if (!data) set('alt', 'Kein Stand verfügbar', 'Die Messwerte lassen sich gerade nicht laden. Wir versuchen es jede Minute neu.');
  else if (age > STALE) set('alt', 'Keine aktuellen Werte', `Die letzte Prüfung ist ${span(age)} her. Ob gerade alles läuft, wissen wir deshalb nicht.`);
  else if (!down.length) set('gut', 'Alles läuft', `Alle ${known.length} Dienste sind erreichbar.`);
  else if (down.length === known.length) set('aus', 'Großer Ausfall', 'Zurzeit ist keiner unserer Dienste erreichbar.');
  else set('teil', 'Teilweise gestört', down.length <= 3 ? `Nicht erreichbar: ${names(down.map((s) => s.name))}.` : `${down.length} von ${known.length} Diensten sind nicht erreichbar.`);
  $('zeit').textContent = data ? `Zuletzt geprüft um ${clock(new Date(data.updated))} Uhr${age > 864e5 ? ` am ${dayText(dayKey(new Date(data.updated)))}` : ''}` : '';
  document.title = `${$('titel').textContent} | Ayvo Status`;
  house(first && data);
}

/** Haus mit einem Fenster je Dienst. Licht an: erreichbar. */
function house(start) {
  const cols = 4, w = 34, h = 34, gap = 12, left = 40;
  const rows = Math.ceil(services.length / cols), top = 86, height = top + rows * (h + gap) + 10;
  const g = svg('svg', { viewBox: `0 0 252 ${height}` });
  g.append(svg('path', { class: 'wall', d: `M8 ${height}V82a22 22 0 0 1 10-18.500L114 4a22 22 0 0 1 24 0l96 59.500A22 22 0 0 1 244 82v${height - 82}z` }));
  services.forEach((s, i) => {
    const x = left + (i % cols) * (w + gap), y = top + Math.floor(i / cols) * (h + gap), off = data?.services[s.id] && !data.services[s.id].ok;
    const p = svg('g', { class: off ? 'off' : '', 'data-id': s.id }, svg('rect', { class: 'pane', x, y, width: w, height: h, rx: 9 }));
    p.firstChild.style.setProperty('--i', i);
    if (off) p.append(svg('path', { class: 'cross', d: `M${x + 12} ${y + 12}l10 10m0-10-10 10` }));
    g.append(p);
  });
  $('haus').replaceChildren(g);
  $('haus').classList.toggle('start', !!start);
}
const glow = (id, on) => $('haus').querySelector(`[data-id="${id}"]`)?.classList.toggle('hot', on);

function bar(key, value) {
  const i = el('i', { className: value ? 'has' : 'none' });
  i.dataset.key = key;
  i.dataset.text = value ? (value[0] === value[1] ? 'Durchgehend erreichbar' : `${percent(value)} erreichbar`) : 'Keine Messung';
  if (value && value[1] < value[0]) { // gestörter Anteil als Füllhöhe, mindestens zwei Fünftel, damit er auffällt
    const part = Math.max(40, 100 * (1 - value[1] / value[0]));
    i.append(svg('svg', { viewBox: '0 0 10 100', preserveAspectRatio: 'none' }, svg('rect', { class: 'cut', x: 0, y: 92 - part, width: 10, height: 8 }), svg('rect', { x: 0, y: 100 - part, width: 10, height: part })));
  }
  return i;
}

function row(s, keys) {
  const R = RANGES[range], m = data?.services[s.id], values = Object.fromEntries(Object.entries(m?.[R.values] ?? {}).filter(([k]) => k >= keys[0])), all = Object.values(values).reduce((a, [n, ok]) => [a[0] + n, a[1] + ok], [0, 0]);
  const fresh = data && Date.now() - Date.parse(data.updated) <= STALE, bad = m && !m.ok && fresh, id = `mehr-${s.id}`, open = openRows.has(s.id);
  const button = el('button', { className: 'row', type: 'button', 'aria-expanded': String(open), 'aria-controls': id },
    tile(s.icon, s.color),
    el('span', { className: 'name' }, el('b', {}, s.name), el('small', { className: bad ? 'bad' : '' }, bad ? 'Nicht erreichbar' : s.text)),
    el('span', { className: `bars ${R.values}`, 'aria-hidden': 'true' }, ...keys.map((k) => bar(k, values[k]))),
    el('span', { className: 'share', title: R.title }, percent(all)),
    icon('down', 'chev'));
  const item = el('div', { className: `item${open ? ' open' : ''}` }, button);
  const troubled = Object.entries(values).filter(([, [n, ok]]) => ok < n).sort().reverse();
  const more = el('div', { className: 'more', id, hidden: !open },
    el('dl', { className: 'facts' },
      el('div', {}, el('dt', {}, 'Gerade'), el('dd', {}, !m || !fresh ? 'Unbekannt' : m.ok ? 'Erreichbar' : 'Gestört')),
      el('div', {}, el('dt', {}, 'Antwortzeit'), el('dd', {}, m?.ms ? `${(m.ms / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s` : 'Keine')),
      el('div', {}, el('dt', {}, 'Messungen'), el('dd', {}, all[0].toLocaleString('de-DE')))),
    troubled.length
      ? el('table', {}, el('caption', {}, R.trouble), el('tbody', {}, ...troubled.slice(0, 10).map(([d, v]) => el('tr', {}, el('th', { scope: 'row' }, R.text(d)), el('td', {}, `${percent(v)} erreichbar`)))))
      : el('p', { className: 'quiet' }, all[0] ? R.quiet : 'Noch keine Messwerte.'),
    el('a', { className: 'visit', href: s.url }, `${s.name} öffnen`));
  button.onclick = () => { const on = !openRows.has(s.id); on ? openRows.add(s.id) : openRows.delete(s.id); more.hidden = !on; item.classList.toggle('open', on); button.setAttribute('aria-expanded', String(on)); };
  item.onpointerenter = () => glow(s.id, true);
  item.onpointerleave = () => glow(s.id, false);
  item.append(more);
  return item;
}

function list() {
  const keys = RANGES[range].keys(), groups = [...new Set(services.map((s) => s.group))], focus = document.activeElement?.getAttribute('aria-controls');
  $('dienste').replaceChildren(...groups.map((g) => el('section', { className: 'group' },
    el('div', { className: 'group-head' }, el('h2', {}, g)),
    el('div', { className: 'card' }, ...services.filter((s) => s.group === g).map((s) => row(s, keys))))));
  $('zeitraum').hidden = false;
  $('spanne').textContent = RANGES[range].span();
  for (const b of document.querySelectorAll('[data-range]')) b.setAttribute('aria-pressed', String(b.dataset.range === range));
  if (focus) document.querySelector(`[aria-controls="${focus}"]`)?.focus({ preventScroll: true });
}

function history() {
  $('verlauf').hidden = !data;
  if (!data) return;
  const label = (id) => services.find((s) => s.id === id)?.name ?? id;
  const when = (a, b) => { const x = dayKey(a), y = b && dayKey(b); return `${dayText(x)}, ${clock(a)}${b ? ` bis ${x === y ? '' : `${dayText(y)}, `}${clock(b)} Uhr` : ' Uhr'}`; };
  const rows = data.incidents.slice(0, 15).map((i) => {
    const a = new Date(i.start), b = i.end && new Date(i.end), many = i.services.length === services.length;
    return el('div', { className: 'event' }, tile(b ? 'check' : 'alert', b ? 'green' : 'orange'),
      el('span', {}, el('b', {}, many ? 'Alle Dienste' : names(i.services.map(label))), el('small', {}, when(a, b))),
      el('span', {}, b ? span(b - a) : 'Dauert an'));
  });
  $('ausfaelle').replaceChildren(...(rows.length ? rows : [el('div', { className: 'event' }, tile('check', 'green'), el('span', {}, el('b', {}, 'Bisher keine Ausfälle gemessen'), el('small', {}, `Messung seit ${dayText(dayKey(new Date(data.since)), { day: 'numeric', month: 'long', year: 'numeric' })}`)), el('span', {}))]));
}

/** Meldungen aus dem Panel (Branch data) und von Hand gepflegte aus meldungen.json. Erledigte verschwinden nach drei Tagen. */
function messages() {
  const WORDS = { pruefung: 'Wir prüfen das', behebung: 'Wird behoben', beobachtung: 'Wird beobachtet', geplant: 'Geplante Wartung', erledigt: 'Erledigt' };
  const show = [...notes.hand, ...notes.panel].filter((n) => n.stand !== 'erledigt' || Date.now() - Date.parse(n.schritte?.at(-1)?.zeit) < 3 * 864e5);
  $('meldungen').replaceChildren(...show.map((n) => el('article', { className: 'message' },
    el('span', { className: `state${n.stand === 'geplant' || n.stand === 'erledigt' ? ' plan' : ''}` }, WORDS[n.stand] ?? 'Hinweis'),
    el('h2', {}, n.titel),
    el('ol', {}, ...[...(n.schritte ?? [])].reverse().map((s) => el('li', {}, el('time', { dateTime: s.zeit }, `${dayText(dayKey(new Date(s.zeit)))}, ${clock(new Date(s.zeit))} Uhr`), s.text))))));
}

const load = async (url) => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };
async function refresh() {
  const t = Math.floor(Date.now() / 60_000);
  const [d, n, p] = await Promise.allSettled([load(`${DATA}?t=${t}`), load('meldungen.json'), LOCAL ? [] : load(`${DATA.replace('status.json', 'meldungen.json')}?t=${t}`)]);
  if (d.status === 'fulfilled') data = d.value;
  if (n.status === 'fulfilled') notes.hand = n.value;
  if (p.status === 'fulfilled') notes.panel = p.value;
  hero(); messages(); list(); history();
  first = false;
}

const tip = $('tipp');
document.addEventListener('pointermove', (e) => {
  const b = e.pointerType === 'mouse' && e.target.closest?.('.bars i');
  tip.hidden = !b;
  if (!b) return;
  tip.replaceChildren(el('b', {}, RANGES[range].text(b.dataset.key)), b.dataset.text);
  const r = b.getBoundingClientRect(), t = tip.getBoundingClientRect();
  const x = Math.min(innerWidth - t.width - 12, Math.max(12, r.left + r.width / 2 - t.width / 2));
  tip.style.transform = `translate(${x}px, ${r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8}px)`;
});
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
matchMedia('(max-width: 720px)').addEventListener('change', list);

for (const b of document.querySelectorAll('[data-range]')) b.onclick = () => { range = b.dataset.range; try { localStorage.setItem('zeitraum', range); } catch { /* gilt dann nur für diesen Besuch */ } list(); };
load('dienste.json').then((s) => { services = s; house(false); return refresh(); }).catch(() => hero());
setInterval(() => { if (!document.hidden && services.length) refresh(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && services.length) refresh(); });
