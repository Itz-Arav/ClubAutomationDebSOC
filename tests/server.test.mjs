import test from 'node:test';
import assert from 'node:assert/strict';
import * as app from '../auth.mjs';
const origin = 'https://sparboard.example.org';
function fixture() {
  const db = new Map(),
    mail = [];
  let time = Date.now();
  const store = {
    get: (key) => structuredClone(db.get(key)),
    put: (key, value) => db.set(key, structuredClone(value)),
    del: (key) => db.delete(key),
  };
  const options = {
    store,
    origin,

    send: async (message) => mail.push(message),
    now: () => time,
  };
  async function call(route, data, cookie = '') {
    const res = await app.handle(
      new Request(origin + '/api/' + route, {
        method: data ? 'POST' : 'GET',
        headers: { origin, cookie, 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
      }),
      options,
    );
    return {
      status: res.status,
      cookie: res.headers.get('set-cookie')?.split(';')[0],
      body: await res.json(),
    };
  }
  return { call, options, mail, advance: (ms) => (time += ms) };
}
const contact = { name: 'Test Organiser', email: 'speaker@example.org' };
const ask = (f) => f.call('request', contact);
test('invalid contact data cannot send mail or bypass owner review', async () => {
  const f = fixture();
  for (const data of [
    { email: contact.email },
    { ...contact, email: 'bad' },
    { ...contact, name: 'Admin\nVerify' },
    { ...contact, name: 'https://fake.org' },
    { ...contact, email: 'a@x.org\nb@x.org' },
    { ...contact, email: 'a@x.org,b@x.org' },
  ])
    assert.equal((await f.call('request', data)).status, 400);
  assert.equal(f.mail.length, 0);
  f.options.send = null;
  assert.equal((await ask(f)).status, 503);
  assert.equal((await f.call('status')).body.configured, false);
});
test('unverified request details and reference go to owner; only original browser can redeem', async () => {
  const f = fixture();
  const { call, mail } = f;
  const requester = await ask(f);
  assert.equal(requester.status, 200);
  assert.equal(mail.length, 1);
  assert.match(mail[0].text, /speaker@example.org/);
  assert.match(mail[0].html, /Test Organiser/);
  assert.match(mail[0].html, /unverified/i);
  assert.equal((await call('admin', null, requester.cookie)).status, 401);
  assert.equal((await call('request', contact, requester.cookie)).status, 409);
  assert.equal((await call('status', null, requester.cookie)).body.state, 'pending');
  const token = mail[0].text.split('/verify#')[1].split(/\s/)[0];
  assert.ok(mail[0].html.includes('>Verify</a>'));
  assert.equal((await call('issue')).status, 405);
  assert.equal(mail.length, 1);
  const result = await call('issue', { token });
  assert.equal(result.status, 200);
  assert.equal(mail.length, 2);
  const code = mail[1].text.match(/code: (\d{6})/)[1];
  assert.ok(!JSON.stringify(result.body).includes(code));
  assert.equal((await call('issue', { token })).status, 410);
  assert.equal((await call('verify', { code })).status, 403);
  const auth = await call('verify', { code }, requester.cookie);
  assert.equal(auth.status, 200);
  assert.equal((await call('verify', { code }, requester.cookie)).status, 403);
  assert.equal((await call('admin', null, auth.cookie)).status, 200);
  await call('logout', {}, auth.cookie);
  assert.equal((await call('admin', null, auth.cookie)).status, 401);
});

async function approved(f) {
  const r = await ask(f);
  const token = f.mail[0].text.split('/verify#')[1].split(/\s/)[0];
  await f.call('issue', { token });
  return { requester: r.cookie, code: f.mail[1].text.match(/code: (\d{6})/)[1] };
}
test('only published snapshots are visible to the viewer; edits and absentees remain private', async () => {
  const f = fixture();
  const { call } = f;
  const { requester, code } = await approved(f);
  const auth = (await call('verify', { code }, requester)).cookie;
  assert.equal((await call('viewer')).body.board, null);
  assert.equal((await call('save', { action: 'publish' })).status, 401);
  const { data } = structuredClone((await call('admin', null, auth)).body);
  const s = data.sessions[0];
  s.format = 'AP';
  s.motion = 'Test motion';
  s.roster = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Absent'].map((name, i) => ({
    name,
    role: i === 6 ? 'chair' : 'speaker',
    present: i !== 7,
  }));
  s.round = {
    format: 'AP',
    rooms: [
      {
        label: 'Hall',
        chair: 'G',
        teams: [
          ['A', 'B', 'C'],
          ['D', 'E', 'F'],
        ],
      },
    ],
    wait: [],
  };
  assert.equal((await call('save', { data, action: 'draft', version: 0 }, auth)).status, 200);
  assert.equal((await call('viewer')).body.board, null);
  assert.equal((await call('save', { data, action: 'publish', version: 0 }, auth)).status, 409);
  assert.equal((await call('save', { data, action: 'publish', version: 1 }, auth)).status, 200);
  const pub = (await call('viewer')).body.board;
  assert.ok(!JSON.stringify(pub).includes('Absent'));
  assert.equal(pub.motion, 'Test motion');
  await call('save', { action: 'hide', version: 2 }, auth);
  assert.equal((await call('viewer')).body.board, null);
});

test('cancelled, expired and guessed codes cannot unlock another browser', async () => {
  const f = fixture();
  const { requester, code } = await approved(f);
  for (let i = 0; i < 5; i++) await f.call('verify', { code: '000000' }, requester);
  assert.equal((await f.call('verify', { code }, requester)).status, 403);
  const g = fixture();
  const r = await approved(g);
  g.advance(610000);
  assert.equal((await g.call('verify', { code: r.code }, r.requester)).status, 403);
  const h = fixture();
  const original = await ask(h);
  await h.call('logout', {}, original.cookie);
  assert.equal(
    (await h.call('issue', { token: h.mail[0].text.split('/verify#')[1].split(/\s/)[0] })).status,
    410,
  );
});
test('limit streamed request bodies by bytes even without Content-Length', async () => {
  const f = fixture();
  const result = await f.call('request', { value: 'अ'.repeat(6100) });
  assert.equal(result.status, 413);
});
test('request quotas and mail failure both fail closed', async () => {
  const f = fixture();
  for (let i = 0; i < 3; i++) assert.equal((await ask(f)).status, 200);
  assert.equal((await ask(f)).status, 429);
  assert.equal(f.mail.length, 3);
  f.advance(901000);
  f.options.send = async () => {
    throw Error('provider failed');
  };
  assert.equal((await ask(f)).status, 503);
  assert.equal((await f.call('admin')).status, 401);
});
