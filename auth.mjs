import { randomBytes, randomInt, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { checkData, initial, snapshot } from './state.mjs';
const rand = () => randomBytes(32).toString('hex');
const hash = (s) => createHash('sha256').update(s).digest('hex');
const minute = 60000;
const escape = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
function response(data, status = 200, cookie) {
  const headers = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  if (cookie) headers['Set-Cookie'] = cookie;
  return Response.json(data, { status, headers });
}
const cookie = (name, value, seconds) =>
  `__Host-${name}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=Strict`;
function ownerEmail(r, url) {
  const summary = `${r.name} · ${r.email} · Request ${r.ref}`;
  const note =
    'Unverified name and email. Confirm the person and request number through a contact you already trust. Tap Verify to send a six-digit code to this inbox. Ignore unknown requests. This link expires in 15 minutes.';
  return {
    subject: `Sparboard · Admin request ${r.ref}`,
    text: `${summary}\n\n${note}\n${url}\n\nNever forward this link.`,
    html: `<div style="max-width:480px;margin:auto;font:16px/1.55 Arial;color:#101b31"><div style="padding:18px 22px;background:#101b31;color:white;font-size:21px"><b>Sparboard</b> · SMVIT DebSoc</div><div style="padding:22px;border:1px solid #d5d9df"><h2>Admin access request</h2><b>${escape(r.name)}</b><br>${escape(r.email)}<br>Request ${r.ref}<p>${note}</p><a href="${escape(url)}" style="display:inline-block;background:#194ac5;padding:13px 34px;color:white;border-radius:6px;font-weight:bold;text-decoration:none">Verify</a><p style="font-size:13px">Never forward this email. Verification by itself does not grant access.</p></div></div>`,
  };
}
export async function handle(request, options) {
  try {
    return await route(request, options);
  } catch (e) {
    return response(
      { error: e.status ? e.message : 'Unable to complete this action.' },
      e.status || 500,
    );
  }
}
async function route(request, { store, origin, send, now = Date.now }) {
  const url = new URL(request.url);
  const action = url.pathname.slice('/api/'.length);
  const read = ['status', 'admin', 'viewer'].includes(action);
  if (request.method !== (read ? 'GET' : 'POST')) fail(405, 'Method not allowed.');
  if (
    !read &&
    (request.headers.get('origin') !== origin ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json')
  )
    fail(403, 'Open the official Sparboard URL.');
  let b = {};
  if (!read) {
    const max = action === 'save' ? 900000 : 16000;
    if (+request.headers.get('content-length') > max) fail(413, 'Request is too large.');
    const decoder = new TextDecoder();
    let raw = '',
      size = 0;
    if (request.body)
      for await (const chunk of request.body) {
        size += chunk.byteLength;
        if (size > max) fail(413, 'Request is too large.');
        raw += decoder.decode(chunk, { stream: true });
      }
    raw += decoder.decode();
    try {
      b = JSON.parse(raw);
      if (!b || typeof b !== 'object') throw Error();
    } catch {
      fail(400, 'Invalid form.');
    }
  }
  const cookies = Object.fromEntries(
    (request.headers.get('cookie') || '').split(/; */).map((part) => part.split('=')),
  );
  const current = (k) => {
    const x = store.get(k);
    return x?.until > now() ? x : null;
  };
  const ticket = 'r:' + hash(cookies['__Host-request'] || '');
  const session = 's:' + hash(cookies['__Host-admin'] || '');
  const r = current(ticket),
    admin = current(session);
  const proof = (id, value) =>
    createHmac('sha256', store.get('pepper'))
      .update(id + value)
      .digest('hex');
  const configured = !!send;
  function limit(id, n, duration = 15 * minute) {
    const record = current(id) || { count: 0, until: now() + duration };
    if (record.count >= n) fail(429, 'Request limit reached. Please try later.');
    record.count++;
    store.put(id, record);
  }
  if (action === 'status')
    return response({ state: admin ? 'admin' : r?.state || 'none', ref: r?.ref, configured });
  if (action === 'request') {
    if (!configured) fail(503, 'The owner has not connected email yet. No request was sent.');
    if (r || admin) fail(409, 'You already have a request or session. Reload this page.');
    const name = typeof b.name === 'string' ? b.name.trim().normalize('NFC') : '';
    const email = typeof b.email === 'string' ? b.email.trim() : '';
    if (!/^[\p{L}][\p{L}\p{M} .’'\-]{1,59}$/u.test(name))
      fail(400, 'Enter your name using 2–60 characters.');
    if (
      email.length > 150 ||
      !/^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9\-]+(?:\.[a-zA-Z0-9\-]+)+$/.test(email) ||
      email.includes('..')
    )
      fail(400, 'Enter a valid email address.');
    // This is a contact label, never evidence of account ownership.
    const ip = request.headers.get('cf-connecting-ip');
    if (ip) limit('ip:' + hash(ip), 6);
    limit('email:' + hash(email.toLowerCase()), 3);
    limit('rate:all', 12);
    limit('requests:day', 40, 24 * 60 * minute);
    if (!store.get('pepper')) store.put('pepper', rand());
    const link = rand(),
      browser = rand(),
      id = 'r:' + hash(browser),
      key = 'link:' + hash(link);
    const entry = {
      ref: hash(browser).slice(0, 8),
      name,
      email,
      until: now() + 15 * minute,
      state: 'pending',
      key,
    };
    store.put(id, entry);
    store.put(key, { id, until: entry.until });
    try {
      await send(ownerEmail(entry, origin + '/verify#' + link));
    } catch {
      store.del(id);
      store.del(key);
      fail(503, 'Owner notification failed. Refresh to try again.');
    }
    return response({ state: 'pending' }, 200, cookie('request', browser, 1800));
  }
  if (action === 'issue') {
    const key = 'link:' + hash(String(b.token)),
      id = current(key)?.id,
      entry = id && current(id);
    if (!entry || entry.state !== 'pending' || entry.key !== key)
      fail(410, 'This link is expired or has already been used. Check your inbox for the code.');
    const code = String(randomInt(100000, 1000000));
    entry.state = 'sending';
    store.put(id, entry);
    try {
      await send({
        subject: `Sparboard · Code for ${entry.ref}`,
        text: `${entry.name} · ${entry.email} · Request ${entry.ref} (identity not verified)\n\nSparboard code: ${code}\n\nConfirm this request number directly with a known organiser before sharing the code. Do not rely on the email address above. It works once in the requesting browser for ten minutes. Ignore it if you did not intend to approve this request.`,
      });
    } catch {
      if (current(id)) {
        entry.state = 'pending';
        store.put(id, entry);
      }
      fail(503, 'Code delivery failed. Open the email button again to retry.');
    }
    if (!current(id)) fail(410, 'The request was cancelled or expired.');
    store.del(key);
    store.put(id, {
      ...entry,
      state: 'approved',
      proof: proof(id, code),
      attempts: 0,
      until: now() + 10 * minute,
    });
    return response({ sent: true, ref: entry.ref });
  }
  if (action === 'verify') {
    if (r?.state !== 'approved') fail(403, 'No verified request in this browser.');
    if (!timingSafeEqual(Buffer.from(proof(ticket, String(b.code))), Buffer.from(r.proof))) {
      if (++r.attempts >= 5) store.del(ticket);
      else store.put(ticket, r);
      fail(
        403,
        r.attempts >= 5
          ? 'Request locked. Request a new code.'
          : 'Incorrect code. Check with the owner.',
      );
    }
    store.del(ticket);
    const sid = rand();
    store.put('s:' + hash(sid), { until: now() + 240 * minute, ref: r.ref });
    return response({ ok: true }, 200, cookie('admin', sid, 14400));
  }
  if (action === 'logout') {
    if (r) store.del(r.key);
    store.del(ticket);
    store.del(session);
    return response({ ok: true }, 200, cookie('admin', '', 0));
  }
  if (action === 'viewer') return response({ board: store.get('published') || null });
  if (!admin) fail(401, 'Admin approval required.');
  const version = store.get('version') || 0;
  if (action === 'admin')
    return response({
      version,
      data: store.get('draft') || initial,
      published: store.get('published')?.title || null,
    });
  if (action === 'save') {
    if (version !== b.version)
      fail(409, 'Another admin updated this workspace. Reload before saving.');
    if (!['hide', 'publish', 'draft'].includes(b.action)) fail(400, 'Unknown save mode.');
    if (b.action === 'hide') store.del('published');
    else {
      let data, published;
      try {
        data = checkData(b.data);
        if (b.action === 'publish') published = snapshot(data, now());
      } catch {
        fail(400, 'Check seat assignments, attendance and room labels.');
      }
      store.put('draft', data);
      if (published) store.put('published', published);
    }
    store.put('version', version + 1);
    return response({ version: version + 1, published: store.get('published')?.title || null });
  }
  fail(404, 'Not found.');
}
