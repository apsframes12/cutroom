// Cutroom start-up: sign in first, then load the editor.
// The editor's code on this website is encrypted. The key is handed out only to accounts allowed to use
// Cutroom, and kept on the device so the editor still opens offline.
import * as Auth from './auth.js';
import { esc } from './util.js';

const CACHE = 'cutroom-code', KEY = 'key';
const abs = (p) => new URL(p, location.href).href;
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function cachedKey() {
  try { const r = await (await caches.open(CACHE)).match(KEY); return r ? await r.json() : null; } catch { return null; }
}
async function keepKey(k) { try { await (await caches.open(CACHE)).put(KEY, new Response(JSON.stringify(k), { headers: { 'Content-Type': 'application/json' } })); } catch { /* private mode */ } }

// The key for the current version, from the server (only for allowed accounts); the last one is kept for offline use.
async function editorKey() {
  try {
    const { data, error } = await Auth.client().rpc('cutroom_code');
    if (error) throw error;
    if (!data?.key) throw new Error('The editor is not available right now.');
    await keepKey(data); return data;
  } catch (e) {
    const have = await cachedKey();
    if (have && (!navigator.onLine || /fetch|network|load failed/i.test(e.message || ''))) return have;
    throw e;
  }
}

async function loadEditor() {
  // working copy with the source next to it (local testing): load it directly
  if (window.__CUTROOM_TEST__ || window.__CUTROOM_SRC__) return import('./main.js');
  const k = await editorKey();
  const res = await fetch('editor.enc?v=' + encodeURIComponent(k.version));
  if (!res.ok) throw new Error('Could not download the editor.');
  const enc = new Uint8Array(await res.arrayBuffer());
  const ck = await crypto.subtle.importKey('raw', b64(k.key), 'AES-GCM', false, ['decrypt']);
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: enc.slice(0, 12) }, ck, enc.slice(12)); }
  catch { throw new Error('The editor was just updated. Reload to get the new version.'); }
  let body = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  body = body.replaceAll('"../vendor/', `"${abs('vendor/')}`).replaceAll("'../vendor/", `'${abs('vendor/')}`);
  const url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
  try { return await import(url); } finally { URL.revokeObjectURL(url); }
}

(async () => {
  const account = window.__CUTROOM_TEST__ ? { user: { email: 'test@example.com' }, status: 'team', admin: true } : await Auth.gate();
  try {
    const mod = await loadEditor();
    await mod.start(account, Auth);
  } catch (e) {
    console.error(e);
    document.body.insertAdjacentHTML('beforeend', `<div class="cr-login"><div class="box"><h1>Cut<i>room</i></h1><p>Couldn't open the editor. ${esc(e.message || '')}</p><button class="btn primary" onclick="location.reload()">Try again</button></div></div>`);
  }
})();
