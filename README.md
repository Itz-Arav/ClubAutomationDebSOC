# Sparboard | Weekly spars at SMVIT DebSoc

A student prototype for a shared room draw. The public board is at `/`; the private workspace is at `/admin`. No participant records are seeded. The browser tests use fixtures only in a separate, temporary database.

## Run a session

1. Open `/admin` in Chrome, Edge or Safari. Enter your name and email and select Request admin access. These details are self-reported, not verified. Leave the tab open. Confirm the request reference with the owner in person or over an existing trusted contact. Do not rely on the submitted address.
2. The owner taps **Verify** in the request email on any device. A second email goes only to that inbox. Share just the six-digit Sparboard code with the person you have confirmed, not the link or a Google sign-in code. Ignore unexpected requests. The link lasts 15 minutes; the code lasts 10 minutes and works in the original browser only. Five wrong attempts close the request. Sign out after the session; access expires after four hours.
3. Enter real names in the roster. Select British Parliamentary (8 speakers per room) or Asian Parliamentary (6). Both need one chair per room. Check attendance and assign a chair. Edit the title, room and motion. Use roster order for a manual draw, or shuffle actual attendees. No invented attendance or scores.
4. Save a draft, then open the public board in another browser. Only **Publish draw** updates it. A visible viewer checks about every ten seconds. Unpublish to clear it. Published names, including the waiting list, are accessible to anyone with the link; get consent first. Unpublishing does not delete private history. Approved organisers can edit all sessions. If someone saved first, a version conflict prevents overwriting their changes.

## How it works

- `src/draw.mjs`: take the smaller of available chairs and complete speaker groups. The shuffle can improve pairings using prior rounds; a repeated partnership costs ten times a repeated side. It is a heuristic, not an optimality guarantee.
- `src/access.mjs`: three views, contact form, status checks and the phone link. The email carries a one-use token after `#`. It is removed from browser history and sent in a same-origin POST. A plain GET cannot grant access. Even if a mail scanner runs the page, no session is granted without the owner relaying the code.
- `auth.mjs`: validates a self-reported name and email. Neither field grants access. Random request/session cookies are HttpOnly and Secure. Checks the code against a keyed digest. Limits requests by IP, contact email and across the club. No requester-controlled recipient address.
- `worker.mjs`: serves assets, sends through Resend and coordinates one SQLite Durable Object for this club. Expiry alarms clean old tickets. `state.mjs` validates rosters and assignments and builds the narrower public snapshot. The private draft is never sent to the viewer.

## Reproduce locally

Use Node 24 with npm. From this directory:

```sh
npm ci
npm test
npm run test:runtime
npm run test:browser
npm run dev
```

`test:browser` requires Microsoft Edge. Runtime and browser tests use local workerd, SQLite and an isolated in-memory mail sink. They do not send real email. `npm run dev` serves http://127.0.0.1:8794 and starts with sign-in disabled. Do not use a loopback URL in real approval emails. Never put credentials in `public/`, source files or a shared archive.

## Live setup (owner only)

The production URL is `vars.PUBLIC_ORIGIN` in `wrangler.jsonc`. To deploy a separate copy, change the Worker name and origin to your own first. Sign in to your Cloudflare account using `npx wrangler login`, confirm it with `npx wrangler whoami` and use `npm run deploy`. This creates the SQLite-backed object through the v1 migration. Do not deploy the test harness.

No Google setup is needed. For the default Resend sender, the recipient must be the email of the Resend account owner. Use a sending-only key. Disable click tracking for private approval emails. Set `OWNER_EMAIL` and `RESEND_API_KEY` as Worker secrets in Cloudflare, or on the owner's Windows PC run `Connect Sparboard.pyw` (Python 3 with Tk) and enter the owner's Resend email and sending key. The launcher sends a test message before storing Worker secrets and checks the live configuration status. A delivery check alone does not verify the entire approval flow. Verify an actual request end-to-end before a session. Old localhost links cannot be used.

Free quotas apply to requests, storage and email. No custom domain or paid subscription is needed for the single owner inbox. Use a fresh request if a link has expired. If a key is exposed, revoke it at Resend and reconnect. Do not share the private setup window or secrets in a demo.