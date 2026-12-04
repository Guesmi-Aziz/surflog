/**
 * Captures d'écran du dossier de rendu, prises dans Chrome headless (protocole
 * DevTools, sans dépendance). L'application doit tourner en version de
 * production (front-end : npm run build && npm run preview ; back-end : npm
 * start sur une base de démo neuve).
 *
 * Usage : node docs/rendu/captures.mjs [http://localhost:4173]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:4173';
const OUT = new URL('./captures/', import.meta.url).pathname;
const CHROME = process.env.CHROME ?? 'google-chrome';
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'surflog-captures-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=2', 'about:blank'], { stdio: 'ignore' });

let target;
for (let i = 0; i < 50 && !target; i += 1) {
  await sleep(200);
  target = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;

async function open(path, { width, height, mobile }) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
  await send('Page.navigate', { url: BASE + path });
  await sleep(1800);
}

async function shot(name, { full = false } = {}) {
  const params = { format: 'png' };
  if (full) {
    const h = await evaluate('document.documentElement.scrollHeight');
    const w = await evaluate('document.documentElement.clientWidth');
    params.clip = { x: 0, y: 0, width: w, height: Math.min(h, 2400), scale: 1 };
    params.captureBeyondViewport = true;
  }
  const { data } = await send('Page.captureScreenshot', params);
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  console.log('✓', name);
}

const PHONE = { width: 390, height: 844, mobile: true };
const DESK = { width: 1280, height: 860, mobile: false };

await send('Page.enable');
// Horloge figée en fin de matinée : des captures prises la nuit montreraient une session à 3 h.
const FROZEN = new Date();
FROZEN.setHours(10, 47, 0, 0);
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const shift = ${FROZEN.getTime()} - Date.now();
  const Real = Date;
  class Fixed extends Real {
    constructor(...a) { super(...(a.length ? a : [Real.now() + shift])); }
    static now() { return Real.now() + shift; }
  }
  globalThis.Date = Fixed;
})();` });
await send('Runtime.enable');
// Pas de service worker pour les captures : toujours la version servie.
await send('Network.enable');
await send('Network.setBypassServiceWorker', { bypass: true });

await open('/', PHONE);
const spot = await evaluate(`fetch('/api/spots?q=cote%20des%20basques&limit=1').then(r => r.json()).then(r => r.spots[0])`);
const set = (key, value) => evaluate(`localStorage.setItem('surflog.${key}', ${JSON.stringify(JSON.stringify(value))})`);
await evaluate('localStorage.clear()');

// 1. Premier lancement
await open('/', PHONE);
await shot('01-accueil');

// 2. Avant la session : conditions
await set('profile', { waterman: 'lea.b' });
await set('spot', spot);
await set('activity', 'surf');
await open('/conditions', PHONE);
await shot('02-conditions');

// 3. Prêt·e : spot choisi
await open('/', PHONE);
await shot('03-session');

// 4. Dans l'eau : le chrono tourne
await set('live', { startedAt: new Date(FROZEN.getTime() - (52 * 60 + 14) * 1000).toISOString(), spot, activity: 'surf' });
await open('/', PHONE);
await shot('04-chrono');

// 5. Retour : la fiche Surfrider en quelques touches
await set('live', null);
const now = new Date(FROZEN);
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const start = new Date(now.getTime() - 95 * 60_000);
await set('draft', {
  clientId: 'capture-demo', spot, activity: 'surf', date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
  startTime: hhmm(start), endTime: hhmm(now), timer: true, wasteLevel: 'quelques', pollution: ['dechets_plastiques', 'mousse'],
  attendance: { swimmers: 0, nauticalUsers: 14 }, products: ['creme_solaire'],
});
await open('/', PHONE);
await shot('05-fiche');
await set('draft', null);

// 6. Après : mes sessions (suivi santé) et mes stats
await open('/sessions', PHONE);
await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Signaler un symptôme'))?.click()`);
await sleep(400);
await shot('06-sessions');
await open('/stats', PHONE);
await shot('07-stats');

// 7. Espace Surfrider (ordinateur)
await open('/surfrider', DESK);
await shot('08-tableau-de-bord');
await open('/surfrider/verification', DESK);
await shot('09-verification');
await open('/surfrider/anomalies/ANOM-002', DESK);
await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Simuler'))?.click()`);
await sleep(900);
// Hide the long rule, explanation and evidence: the capture shows the anomaly, then before / after.
await evaluate(`['why-title', 'evidence-title'].forEach((id) => document.getElementById(id)?.closest('section')?.remove())`);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1120, deviceScaleFactor: 2, mobile: false });
await sleep(300);
await shot('10-simulation');

ws.close();
chrome.kill();
await sleep(300);
rmSync(profile, { recursive: true, force: true });
