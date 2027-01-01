import { mkdirSync, copyFileSync } from 'node:fs';
// A whitelist keeps server logic, credentials, tests and local data out of public assets.
for (const dir of ['public', 'public/src', 'public/assets']) mkdirSync(dir, { recursive: true });
for (const path of [
  'index.html',
  'src/style.css',
  'src/app.mjs',
  'src/access.mjs',
  'src/ui.mjs',
  'src/draw.mjs',
  'assets/mic.svg',
  'assets/dm-sans.woff2',
  'assets/archivo.woff2',
  'assets/source-serif-4.woff2',
  'assets/dm-sans-LICENSE.txt',
  'assets/archivo-LICENSE.txt',
  'assets/source-serif-4-LICENSE.txt',
])
  copyFileSync(path, 'public/' + path);
