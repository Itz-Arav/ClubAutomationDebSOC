import { board, esc, icon } from './ui.mjs';
const main = document.querySelector('main');
const $ = (s) => document.querySelector(s);
const logo = `<a class="logo" href="/"><svg viewBox="0 0 46 39" aria-hidden="true"><path fill="#ffd056" d="M1 2h20v23L6 38l4-15H1zM25 2h20v23L30 38l4-15h-9z"/></svg>Sparboard</a>`;
const art = '/assets/mic.svg';
export async function api(path, body) {
  const response = await fetch('/api/' + path, {
    cache: 'no-store',
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.error || 'Request failed.'), { status: response.status });
  return result;
}
function shell(viewer = false) {
  $('header').innerHTML =
    `<div class="wrap bar">${logo}<a class="outline" href="${viewer ? '/admin' : '/'}">${icon(viewer ? 'roster' : 'screen')}${viewer ? 'Admin access' : 'Viewer board'}</a></div>`;
  $('footer').innerHTML =
    `<div class="wrap foot"><span>SMVIT DebSoc · Weekly spars</span><a href="https://www.smvitdebsoc.com/session">Motion engine ${icon('external')}</a><a href="https://www.smvitdebsoc.com/debate-timer">Debate timer ${icon('external')}</a></div>`;
}
function formPage(title, content) {
  main.innerHTML = `<section class="auth"><div class="mast"><div class="eyebrow">SMVIT DEBSOC</div><h1>${title}</h1><img src="${art}" alt=""></div><div class="panel">${content}<div role="alert"></div></div></section>`;
}
function error(e) {
  const alert = $('[role=alert]');
  if (alert) alert.textContent = e.message;
  else main.textContent = e.message;
}
function submit(fn) {
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    const b = e.target.querySelector('button');
    b.disabled = true;
    try {
      await fn();
    } catch (err) {
      error(err);
    } finally {
      b.disabled = false;
    }
  };
}
async function viewer() {
  shell(true);
  let last;
  async function tick() {
    try {
      const { board: s } = await api('viewer');
      const signature = JSON.stringify(s);
      if (last !== signature) {
        main.innerHTML =
          `<section class="heading"><div><div class="eyebrow">SMVIT DEBSOC · VIEWER</div><h1>${esc(s?.title || 'Draw board')}</h1></div><span id="refresh" role="status"></span></section>` +
          (s
            ? board(s, art, true)
            : `<section class="motion waiting"><img src="${art}" alt=""><div><div class="eyebrow">Weekly spar</div><h2>No draw published yet</h2><p>The motion, rooms and speaking roles will appear here when the organiser publishes the draw.</p></div></section>`);
        last = signature;
      }
      $('#refresh').textContent = s
        ? 'Published ' +
          new Date(s.updated).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) +
          ' · Auto-refresh on'
        : 'Waiting for the organiser · Auto-refresh on';
    } catch {
      if ($('#refresh')) $('#refresh').textContent = 'Connection lost · Retrying';
      else main.textContent = 'Reconnecting to the draw board…';
    }
    setTimeout(() => {
      if (document.hidden) document.addEventListener('visibilitychange', tick, { once: true });
      else tick();
    }, 10000);
  }
  await tick();
}
async function verifyOwner() {
  shell();
  const token = location.hash.slice(1);
  history.replaceState(null, '', '/verify');
  if (!/^[a-f0-9]{64}$/.test(token)) {
    formPage(
      'Owner review',
      '<h2>Open the email</h2><p>Tap Verify in the latest Sparboard request. If you already did, check your inbox for a second email with the code.</p>',
    );
    return;
  }
  formPage(
    'Owner review',
    '<h2>Verifying request…</h2><p>Keep this tab open while we send your code.</p>',
  );
  try {
    const { ref } = await api('issue', { token });
    formPage(
      'Owner review',
      `<h2>Check your inbox</h2><p>We sent a six-digit code for request <b>${esc(ref)}</b> to the owner’s email.</p><p>The name and email are unverified. Confirm the request number with someone you know before sharing the Sparboard code privately. It expires in ten minutes.</p><p class="fine">No one gets access until they enter the code. You can close this tab.</p>`,
    );
  } catch (e) {
    formPage(
      'Owner review',
      `<h2>Check the request</h2><p>${esc(e.message)}</p><p>If no code arrived, ask the organiser to cancel and request access again.</p>`,
    );
  }
}
function requestForm(expired, ready) {
  formPage(
    'Admin access',
    `<h2>Request access</h2>
 ${expired ? '<p>Your previous request expired or was closed.</p>' : ''}
 <p>Send your details to the organiser. If approved, they’ll share a six-digit code with you privately.</p>
 <form class="requestForm">
 <label>Your name<input id="name" autocomplete="name" minlength="2" maxlength="60" required></label>
 <label>Email address<input id="email" type="email" autocomplete="email" maxlength="150" required></label>
 <button class="primary" ${ready ? '' : 'disabled'}>Request admin access ${icon('next')}</button>
 </form>
 <p class="fine" id="delivery">${ready ? 'Only the owner receives the email. Access lasts four hours.' : 'Requests are paused until the owner connects email. This page will update automatically.'}</p>`,
  );
  if (!ready) {
    async function check() {
      try {
        const status = await api('status');
        if (status.configured) {
          $('form button').disabled = false;
          $('#delivery').textContent =
            'Only the owner receives the email. Access lasts four hours.';
          return;
        }
      } catch {}
      setTimeout(check, 12000);
    }
    setTimeout(check, 12000);
  }
  submit(async () => {
    $('[role=alert]').textContent = '';
    await api('request', { name: $('#name').value.trim(), email: $('#email').value.trim() });
    location.replace('/admin');
  });
}
async function admin() {
  shell();
  let last = '';
  async function poll() {
    const { state, ref, configured } = await api('status');
    if (state === 'admin') {
      const info = await api('admin');
      const { mount } = await import('./app.mjs');
      mount(info);
      return;
    }
    if (state === 'none') {
      requestForm(!!last, configured);
      return;
    }
    if (last !== state) {
      if (state === 'approved') {
        formPage(
          'Admin access',
          `<h2>Enter your access code</h2><p>Ask the owner for the six-digit Sparboard code for request <b>${esc(ref)}</b>. It expires in ten minutes.</p><form><label>One-time code<input inputmode="numeric" id="code" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></label><button class="primary">Verify code</button></form><button class="quiet" id="cancel">Cancel request</button>`,
        );
        submit(async () => {
          await api('verify', { code: $('#code').value });
          location.replace('/admin');
        });
      } else {
        formPage(
          'Admin access',
          `<h2 id="pending">Waiting for approval</h2><p>Request <b>${esc(ref)}</b> sent to the owner. Keep this browser open. The code field will appear here when the owner taps Verify.</p><p class="fine">The request expires in 15 minutes. You won’t receive an automatic email.</p><button class="line" id="cancel">Cancel request</button>`,
        );
      }
      $('#cancel').onclick = async () => {
        try {
          await api('logout', {});
          location.replace('/admin');
        } catch (e) {
          error(e);
        }
      };
      last = state;
    }
    setTimeout(retry, 3000);
  }
  function retry() {
    poll().catch((e) => {
      error(e);
      setTimeout(retry, 5000);
    });
  }
  await poll();
}
const enter =
  location.pathname === '/admin' ? admin : location.pathname === '/verify' ? verifyOwner : viewer;
enter().catch(error);
