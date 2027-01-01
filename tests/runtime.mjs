// Real Workers runtime + SQLite, isolated mail sink.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare, Response as MFResponse } from 'miniflare';
import { readFileSync, existsSync } from 'node:fs';
const origin = 'http://127.0.0.1:8793';
const config = JSON.parse(readFileSync('wrangler.jsonc'));
assert.ok(existsSync(config.main), 'Missing the Worker that connects auth, assets and SQLite');
const built = await build({
  entryPoints: [config.main],
  write: false,
  platform: 'browser',
  format: 'esm',
  bundle: true,
  external: ['cloudflare:*', 'node:*'],
});
const mail = [];
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: '127.0.0.1',
    port: 8793,
    modules: true,
    script: built.outputFiles[0].text,
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    bindings: {
      PUBLIC_ORIGIN: origin,
      RESEND_API_KEY: 'local-test-only',
      OWNER_EMAIL: 'owner@example.org',
    },
    durableObjects: { CLUB: { className: 'Club', useSQLite: true } },
    serviceBindings: {
      ASSETS: async (req) => {
        const path = new URL(req.url).pathname;
        const ext = path.split('.').at(-1);
        try {
          return new MFResponse(readFileSync('public' + (path === '/' ? '/index.html' : path)), {
            headers: {
              'Content-Type':
                {
                  mjs: 'text/javascript',
                  css: 'text/css',
                  svg: 'image/svg+xml',
                  woff2: 'font/woff2',
                }[ext] || 'text/html',
            },
          });
        } catch {
          return new MFResponse('', { status: 404 });
        }
      },
    },
    outboundService: async (req) => {
      if (req.url === 'https://api.resend.com/emails') {
        mail.push(await req.json());
        return MFResponse.json({ id: 'test-only' });
      }
      return new MFResponse('', { status: 404 });
    },
  }),
);
const post = (path, data, cookie = '') =>
  fetch(origin + '/api/' + path, {
    method: 'POST',
    headers: { origin, cookie, 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
const cookie = (r) => r.headers.get('set-cookie').split(';')[0];
try {
  await mf.ready;
  for (const url of ['/', '/admin', '/verify'])
    assert.equal((await fetch(origin + url)).status, 200);
  assert.equal((await fetch(origin + '/auth.mjs')).status, 404);
  const r = await post('request', {
    name: 'Speaker One',
    email: 'organiser@example.org',
    to: ['stranger@example.org'],
  });
  assert.equal(r.status, 200, await r.text());
  assert.deepEqual(mail[0].to, ['owner@example.org']);
  assert.ok(mail[0].html.includes(origin + '/verify#'));
  const token = mail[0].html.match(/verify#([a-f0-9]+)/)[1];
  const approve = await post('issue', { token });
  assert.equal(approve.status, 200, await approve.text());
  assert.deepEqual(mail[1].to, ['owner@example.org']);
  const code = mail[1].text.match(/code: (\d{6})/)[1];
  assert.equal((await post('verify', { code })).status, 403);
  const a = await post('verify', { code }, cookie(r));
  assert.equal(a.status, 200);
  const info = await fetch(origin + '/api/admin', { headers: { cookie: cookie(a) } });
  assert.equal(info.status, 200);
  assert.equal(
    (await post('save', { ...(await info.json()), action: 'draft' }, cookie(a))).status,
    200,
  );
  assert.equal((await fetch(origin + '/api/admin')).status, 401);
  console.log(
    'PASS Worker + SQLite, name and email, owner-only delivery, isolated access and private save',
  );
  if (process.argv.includes('--browser'))
    await (await import('./browser.mjs')).exercise({ origin, mail });
} finally {
  await mf.dispose();
}
