import { DurableObject } from 'cloudflare:workers';
import { handle } from './auth.mjs';

// No addresses from the request are ever used as recipients.
function mailer(env) {
  if (!env.RESEND_API_KEY || !env.OWNER_EMAIL) return null;
  return async ({ subject, text, html }) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Sparboard <onboarding@resend.dev>',
        to: [env.OWNER_EMAIL],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
      redirect: 'manual',
    });
    if (!res.ok) {
      console.error(JSON.stringify({ event: 'mail_failed', status: res.status }));
      throw Error('Delivery failed');
    }
    await res.body?.cancel();
  };
}

// A club is one editing workspace: all organisers share a draft and a version counter.
export class Club extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      sql.exec(
        'CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER)',
      );
      sql.exec('CREATE INDEX IF NOT EXISTS expiry ON records(expires) WHERE expires IS NOT NULL');
    });
    this.store = {
      get(id) {
        const row = sql.exec('SELECT value FROM records WHERE id=?', id).toArray()[0];
        return row ? JSON.parse(row.value) : undefined;
      },
      put(id, value) {
        sql.exec(
          'INSERT OR REPLACE INTO records VALUES (?,?,?)',
          id,
          JSON.stringify(value),
          value?.until ?? null,
        );
      },
      del(id) {
        sql.exec('DELETE FROM records WHERE id=?', id);
      },
    };
  }
  async serve(req) {
    if (req.method === 'POST' && (await this.ctx.storage.getAlarm()) === null)
      await this.ctx.storage.setAlarm(Date.now() + 900000);
    return handle(req, {
      store: this.store,
      origin: this.env.PUBLIC_ORIGIN,
      send: mailer(this.env),
    });
  }
  async alarm() {
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM records WHERE expires<=?', Date.now());
    const { soonest } = sql
      .exec('SELECT MIN(expires) AS soonest FROM records WHERE expires IS NOT NULL')
      .one();
    if (soonest) await this.ctx.storage.setAlarm(Math.max(Date.now() + 60000, soonest + 1000));
  }
}

function secure(res) {
  const headers = new Headers(res.headers);
  headers.set(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'none'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
  );
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Cache-Control', 'no-store');
  return new Response(res.body, { status: res.status, headers });
}
export default {
  async fetch(req, env) {
    const { pathname: path } = new URL(req.url);
    try {
      if (path.startsWith('/api/')) return await env.CLUB.getByName('smvit-debsoc').serve(req);
      if (!['GET', 'HEAD'].includes(req.method)) return new Response(null, { status: 405 });
      const page = ['/', '/admin', '/verify'].includes(path);
      if (!page && !/^\/(?:src|assets)\/[a-zA-Z0-9._-]+$/.test(path))
        return new Response(null, { status: 404 });
      const asset = await env.ASSETS.fetch(
        new Request(new URL(page ? '/' : path, req.url), { method: req.method }),
      );
      return secure(asset);
    } catch {
      console.error(JSON.stringify({ event: 'request_failed' }));
      return Response.json(
        { error: 'Sparboard is temporarily unavailable. Please retry.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  },
};
