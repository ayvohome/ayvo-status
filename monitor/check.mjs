// Prüft alle Dienste von außen und schreibt das Ergebnis fort: node monitor/check.mjs status.json [meldungen.json]
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const KEEP_DAYS = 90, KEEP_HOURS = 24, KEEP_INCIDENTS = 60;
export const day = (at) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(at);

/** Stunde in UTC, damit die Zeitumstellung keine Stunde doppelt oder gar nicht zählt */
export const hour = (at) => at.toISOString().slice(0, 13);

/** Eine Messung einrechnen. results: [{ id, ok, ms }] */
export function merge(state, results, now = new Date()) {
  const at = now.toISOString(), today = day(now), first = day(new Date(now - (KEEP_DAYS - 1) * 864e5));
  const thisHour = hour(now), firstHour = hour(new Date(now - (KEEP_HOURS - 1) * 36e5));
  const next = { since: state?.since ?? at, updated: at, services: {}, incidents: structuredClone(state?.incidents ?? []) };
  for (const { id, ok, ms } of results) {
    const old = state?.services?.[id];
    const days = Object.fromEntries(Object.entries(old?.days ?? {}).filter(([d]) => d >= first));
    const [n, good] = days[today] ?? [0, 0];
    days[today] = [n + 1, good + (ok ? 1 : 0)];
    const hours = Object.fromEntries(Object.entries(old?.hours ?? {}).filter(([h]) => h >= firstHour));
    const [hn, hgood] = hours[thisHour] ?? [0, 0];
    hours[thisHour] = [hn + 1, hgood + (ok ? 1 : 0)];
    next.services[id] = { ok, ms: ok ? ms : null, days, hours };
  }
  const down = results.filter((r) => !r.ok).map((r) => r.id);
  const open = next.incidents.find((i) => !i.end);
  if (down.length && open) open.services = [...new Set([...open.services, ...down])];
  else if (down.length) next.incidents.unshift({ start: at, end: null, services: down });
  else if (open) open.end = at;
  next.incidents = next.incidents.slice(0, KEEP_INCIDENTS);
  return next;
}

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function ask(url, ok) {
  const t = performance.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'Ayvo-Status/1.0' } });
    await r.arrayBuffer();
    return { ok: ok.includes(r.status), ms: Math.round(performance.now() - t) };
  } catch { return { ok: false, ms: null }; }
}
/** Erst nach drei Fehlversuchen gilt ein Dienst als gestört, damit ein einzelner Aussetzer keinen Ausfall meldet. */
export async function probe(service, pause = 10_000) {
  let r;
  for (let i = 0; i < 3; i++) {
    if (i) await wait(pause);
    r = await ask(service.check, service.ok);
    if (r.ok) break;
  }
  return { id: service.id, ...r };
}

/** Meldungen aus dem Panel (websites.ayvo-home.eu). Nur bekannte Felder, alles andere fällt weg. null: keine gültige Liste. */
export function notes(list) {
  if (!Array.isArray(list)) return null;
  const date = (z) => typeof z === 'string' && !Number.isNaN(Date.parse(z));
  return list.filter((n) => typeof n?.titel === 'string' && typeof n.stand === 'string' && Array.isArray(n.schritte)).slice(0, 30)
    .map((n) => ({ titel: n.titel.slice(0, 200), stand: n.stand, schritte: n.schritte.filter((s) => date(s?.zeit) && typeof s.text === 'string').slice(-20).map((s) => ({ zeit: s.zeit, text: s.text.slice(0, 1000) })) })).filter((n) => n.schritte.length);
}
const PANEL = 'https://team.ayvo-home.eu/api/site/meldungen';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  const services = JSON.parse(await readFile(new URL('../public/dienste.json', import.meta.url), 'utf8'));
  const results = await Promise.all(services.map((s) => probe(s)));
  // Ist gar nichts erreichbar, erst prüfen, ob die Messstelle selbst Internet hat
  if (results.every((r) => !r.ok) && !(await ask('https://api.github.com/zen', [200, 403, 429])).ok) throw new Error('Die Messstelle hat kein Internet. Nichts gespeichert.');
  const state = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : null;
  await writeFile(file, JSON.stringify(merge(state, results)));
  // Ist der Ayvo-Server nicht erreichbar, bleiben die zuletzt geholten Meldungen stehen
  if (process.argv[3]) {
    const list = await fetch(PANEL, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'Ayvo-Status/1.0' } }).then((r) => (r.ok ? r.json() : null)).then(notes).catch(() => null);
    if (list) await writeFile(process.argv[3], JSON.stringify(list));
    console.log(list ? `${list.length} Meldungen geholt` : 'Meldungen nicht abgeholt, die bisherigen bleiben');
  }
  console.log(results.map((r) => `${r.ok ? 'ok    ' : 'FEHLER'} ${r.id} ${r.ms ?? '-'} ms`).join('\n'));
}
