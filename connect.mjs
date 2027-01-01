// Local command only; never bundled into the Worker or public assets.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
export function validateSettings({ key, owner }) {
  if (!/^re_[a-zA-Z0-9_-]{16,190}$/.test(key)) throw Error('key');
  if (!/^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}$/.test(owner)) throw Error('owner');
  return { RESEND_API_KEY: key, OWNER_EMAIL: owner };
}
async function connect() {
  const {
    name,
    vars: { PUBLIC_ORIGIN: origin },
  } = JSON.parse(readFileSync('wrangler.jsonc'));
  const values = validateSettings(JSON.parse(readFileSync(0, 'utf8')));
  const { RESEND_API_KEY: key, OWNER_EMAIL: owner } = values;
  // Test the sending key against its one permitted recipient before activating sign-in.
  const check = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      from: 'Sparboard <onboarding@resend.dev>',
      to: [owner],
      subject: 'Sparboard · Delivery check',
      text: `Sparboard can send to this inbox. This is a setup check, not a request. Once setup finishes, try ${origin}/admin in your browser. No access has been granted.`,
    }),
  });
  if (!check.ok) return 3;
  const result = spawnSync(
    process.execPath,
    ['node_modules/wrangler/bin/wrangler.js', 'secret', 'bulk', '--name', name],
    {
      input: JSON.stringify(values),
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
      timeout: 90000,
    },
  );
  if (result.status !== 0) return 4;
  for (let i = 0; i < 8; i++) {
    await new Promise((done) => setTimeout(done, 2000));
    const r = await fetch(origin + '/api/status', { signal: AbortSignal.timeout(5000) });
    if (r.ok && (await r.json()).configured === true) return 0;
  }
  return 5;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await connect();
  } catch (e) {
    process.exitCode = { key: 8, owner: 9 }[e.message] || 6;
  }
}
