// Hand clips from another tool on this website (Legacy Studio) to Cutroom.
// The other tool imports this file directly:
//   import { sendToCutroom } from '../cutroom/js/handoff.js';
//   await sendToCutroom({ clips: [File, ...], style: 'cinematic', music: File, ... });
// It saves the files in this browser (nothing is uploaded) and opens Cutroom, which builds the edit.
//
// Fields:
//   clips: File[] (videos or photos)                      style: one of the LCS names, e.g. "cinematic", "audio mic'd up",
//   music: File (mp3 or other song) | null                 "talking mic'd up", "huddle", "captions throughout",
//   musicFromClip: index into clips whose sound is the     "game tape feature", "broadcast", "mixtape"
//     song (a song that came as an mp4) | null           noMusic: true for an edit with no song
//   captions: true only when captions were asked for       hook / title: words for "captions throughout" (lines split with |)
//   sub, athlete, position, school, colors: ['#c1', '#c2'], length (seconds), aspect ('9:16' | '16:9' | '1:1' | '4:5')
//   open: 'tab' (default: new tab, call it straight from the click) | 'same' (this tab) | false (just save; returns the address)
const DB = 'cutroom-inbox', STORE = 'jobs';

function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode); const out = fn(t.objectStore(STORE)); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); }); };

export function cutroomUrl(id) { return new URL('/cutroom/?handoff=' + encodeURIComponent(id), location.origin).href; }

export async function sendToCutroom(job = {}) {
  const clips = (job.clips || []).filter(Boolean);
  if (!clips.length) throw new Error('Pick at least one clip to send to Cutroom.');
  // open the tab right away, while the click still counts (browsers block tabs opened after a wait)
  const win = job.open === 'same' || job.open === false ? null : window.open('about:blank', '_blank');
  const id = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const named = (f, i, base) => (f instanceof File ? f : new File([f], `${base}-${i + 1}.${(f.type.split('/')[1] || 'mp4').replace('quicktime', 'mov').replace('mpeg', 'mp3')}`, { type: f.type }));
  const rec = { ...job, id, created: Date.now(), clips: clips.map((f, i) => named(f, i, 'clip')), music: job.music ? named(job.music, 0, 'music') : null, open: undefined };
  await tx('readwrite', (s) => s.put(rec));
  // old jobs nobody opened (over 2 days) are cleared
  tx('readwrite', (s) => { const r = s.openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return; if (Date.now() - c.value.created > 2 * 864e5) c.delete(); c.continue(); }; }).catch(() => {});
  const url = cutroomUrl(id);
  if (job.open === 'same' || (job.open !== false && !win)) location.href = url;
  else if (win) win.location.href = url;
  return url;
}

// Cutroom side: read the job once and remove it.
export async function takeHandoff(id) {
  const rec = await tx('readonly', (s) => s.get(id));
  if (rec) await tx('readwrite', (s) => s.delete(id));
  return rec || null;
}
