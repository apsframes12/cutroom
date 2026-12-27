// Cutroom sign-in: one email + password that works the same on every device.
// Accounts are approved by hand: a new account waits until an admin lets it in.
// Your edits and clips still live only on your device; the account only opens the door.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { esc } from './util.js';

const CACHE = 'cutroom.access';
let sb = null, recovering = /type=recovery/.test(location.hash);

export function client() {
  if (!sb) {
    if (!window.supabase?.createClient) throw new Error('Sign-in could not load. Check your connection and reload.');
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') recovering = true; });
  }
  return sb;
}

const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE)); } catch { return null; } };
const offline = (e) => !navigator.onLine || /fetch|network|load failed/i.test(e?.message || '');

async function status() {
  const { data, error } = await client().rpc('cutroom_status');
  if (error) throw error;
  return data; // { status: team|approved|pending|denied|none|signed_out, admin }
}

export async function user() { const { data } = await client().auth.getSession(); return data.session?.user || null; }

export async function signOut() {
  localStorage.removeItem(CACHE);
  try { await client().auth.signOut(); } catch { /* offline: local session is cleared anyway */ }
  location.reload();
}

// Admin tools (only work for accounts the server says are admins)
export async function requests() {
  const { data, error } = await client().from('cutroom_access').select('user_id,email,full_name,status,requested_at,decided_at').order('requested_at', { ascending: false });
  if (error) throw error;
  return data;
}
export async function decide(id, st) {
  const { error } = await client().rpc('cutroom_decide', { p_user: id, p_status: st });
  if (error) throw error;
}

// Resolves with { user, status, admin } once this account may use Cutroom.
export async function gate() {
  let shell = null;
  const show = (html, bind) => {
    if (!shell) { shell = document.createElement('div'); shell.className = 'cr-login'; document.body.appendChild(shell); }
    shell.innerHTML = `<div class="box"><div class="mark"><img src="icons/icon-192.png" alt=""></div>${html}</div>`;
    bind?.(shell);
  };
  const done = (v) => { if (shell) { shell.classList.add('out'); setTimeout(() => shell.remove(), 260); } return v; };

  return new Promise((resolve) => {
    const check = async () => {
      let u;
      try { client(); u = await user(); }
      catch (e) { return show(`<h1>Cut<i>room</i></h1><p>${esc(e.message)}</p><button class="btn primary" id="rl">Reload</button>`, (s) => { s.querySelector('#rl').onclick = () => location.reload(); }); }
      if (recovering && u) return newPassword(u);
      if (!u) return login('in');
      let st;
      try { st = await status(); localStorage.setItem(CACHE, JSON.stringify({ uid: u.id, ...st })); }
      catch (e) {
        const c = readCache();
        if (offline(e) && c?.uid === u.id && (c.status === 'team' || c.status === 'approved')) st = c;
        else return show(`<h1>Cut<i>room</i></h1><p>Couldn't check your account just now. ${esc(e.message || '')}</p><button class="btn primary" id="again">Try again</button><button class="linkish" id="out">Sign out</button>`, (s) => { s.querySelector('#again').onclick = check; s.querySelector('#out').onclick = signOut; });
      }
      if (st.status === 'none') {
        try { const { data } = await client().rpc('cutroom_request'); st.status = data || 'pending'; } catch { st.status = 'pending'; }
      }
      if (st.status === 'team' || st.status === 'approved') return resolve(done({ user: u, status: st.status, admin: !!st.admin }));
      if (st.status === 'denied') return show(`<div class="kicker">Signed in as ${esc(u.email)}</div><h1>No access<i>.</i></h1><p>This account isn't approved for Cutroom.</p><button class="btn" id="out">Sign out</button>`, (s) => { s.querySelector('#out').onclick = signOut; });
      show(`<div class="kicker">Signed in as ${esc(u.email)}</div><h1>Almost in<i>.</i></h1><p>Your account is waiting for approval. This page opens Cutroom by itself once you're approved.</p><button class="btn primary" id="again">Check again</button><button class="linkish" id="out">Sign out</button>`, (s) => {
        s.querySelector('#again').onclick = check; s.querySelector('#out').onclick = signOut;
      });
      clearTimeout(check.t); check.t = setTimeout(check, 30000);
    };

    const login = (mode, msg = '', ok = false) => {
      const up = mode === 'up', reset = mode === 'reset';
      show(`<div class="kicker">AI video editor</div><h1>Cut<i>room</i></h1>
        <p>${up ? 'Create your account. One email and password works on every device.' : reset ? 'Enter your email and we will send a reset link.' : 'Sign in with your email and password.'}</p>
        <form novalidate>
          ${up ? '<input class="input" id="nm" placeholder="Full name" autocomplete="name">' : ''}
          <input class="input" id="em" type="email" placeholder="Email" autocomplete="email" autocapitalize="off">
          ${reset ? '' : `<input class="input" id="pw" type="password" placeholder="Password" autocomplete="${up ? 'new-password' : 'current-password'}">`}
          <p class="err ${ok ? 'ok' : ''}" id="er">${esc(msg)}</p>
          <button class="btn primary" type="submit">${up ? 'Create account' : reset ? 'Send reset link' : 'Sign in'}</button>
        </form>
        <div class="alt">${mode === 'in' ? '<button class="linkish" data-m="up">Create an account</button><button class="linkish" data-m="reset">Forgot password</button>' : '<button class="linkish" data-m="in">Back to sign in</button>'}</div>`, (s) => {
        s.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => login(b.dataset.m); });
        const f = s.querySelector('form'), er = s.querySelector('#er');
        s.querySelector(up ? '#nm' : '#em').focus();
        f.onsubmit = async (e) => {
          e.preventDefault();
          const em = s.querySelector('#em').value.trim(), pw = s.querySelector('#pw')?.value || '';
          const back = location.origin + location.pathname;
          const fail = (t) => { er.className = 'err'; er.textContent = t; f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); };
          if (!/^\S+@\S+\.\S+$/.test(em)) return fail('Enter your email.');
          const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
          try {
            if (reset) {
              const r = await client().auth.resetPasswordForEmail(em, { redirectTo: back });
              return r.error ? fail(r.error.message) : login('in', 'Check your email for a reset link.', true);
            }
            if (pw.length < 8) return fail('Use a password with at least 8 characters.');
            if (up) {
              const nm = s.querySelector('#nm').value.trim();
              if (!nm) return fail('Enter your full name.');
              const r = await client().auth.signUp({ email: em, password: pw, options: { data: { full_name: nm, app: 'cutroom' }, emailRedirectTo: back } });
              if (r.error) return fail(r.error.message);
              if (!r.data.session) return login('in', 'Check your email to confirm your account, then sign in here.', true);
              return check();
            }
            const r = await client().auth.signInWithPassword({ email: em, password: pw });
            if (r.error) return fail(r.error.message === 'Email not confirmed' ? 'Confirm your email first. Check your inbox for the link.' : r.error.message === 'Invalid login credentials' ? 'That email and password don\'t match.' : r.error.message);
            check();
          } catch (err) { fail(offline(err) ? 'You look offline. Connect to sign in.' : err.message); }
          finally { btn.disabled = false; }
        };
      });
    };

    const newPassword = (u) => show(`<div class="kicker">${esc(u.email)}</div><h1>New password<i>.</i></h1><p>Pick a new password for your account.</p>
      <form novalidate><input class="input" id="pw" type="password" placeholder="New password" autocomplete="new-password"><p class="err" id="er"></p><button class="btn primary" type="submit">Save password</button></form>`, (s) => {
      const f = s.querySelector('form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const pw = s.querySelector('#pw').value, er = s.querySelector('#er');
        if (pw.length < 8) { er.textContent = 'Use at least 8 characters.'; return; }
        const r = await client().auth.updateUser({ password: pw });
        if (r.error) { er.textContent = r.error.message; return; }
        recovering = false; history.replaceState(null, '', location.pathname); check();
      };
    });

    // let supabase-js read a confirm/reset link in the address bar first
    setTimeout(check, /access_token|type=recovery|code=/.test(location.href) ? 400 : 0);
  });
}
