import { formats, capacity, reply, pad, repeats } from './draw.mjs';

const paths = {
  draw: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 15h7v5h-7z',
  roster:
    'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M16 4a3.5 3.5 0 0 1 0 7m2 3q4 1 4 6',
  history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
  plus: 'M12 4v16M4 12h16',
  shuffle: 'M3 6h2c7 0 7 12 14 12h2m-4-4 4 4-4 4M3 18h2q2 0 4-3m5-6q2-3 5-3h2m-4-4 4 4-4 4',
  share: 'M9 12h13m-5-5 5 5-5 5M14 6V4H3v16h11v-2',
  edit: 'M4 16 16 4q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4',
  down: 'm6 9 6 6 6-6',
  next: 'M3 12h17m-7-7 7 7-7 7',
  gavel: 'M7 6l7 7M12 2l7 7M8 7l5-5m0 10 5-5m-7 3-8 8q-1 2 1 3l1-1 8-8m0 8h9',
  check: 'm4 12 5 5L20 6',
  x: 'M5 5l14 14M19 5 5 19',
  copy: 'M9 9h12v12H9zM15 6V3H3v12h3',
  screen: 'M3 4h18v13H3zM8 21h8m-4 0v-4',
  clock: 'M21 14a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 10v4l2 1M10 2h4',
  swap: 'M3 8h18l-4-4M21 16H3l4 4',
  print: 'M6 8V3h12v5M6 17H2V8h20v9h-4M6 14h12v7H6z',
  external: 'M6 18 18 6M6 6h12v12',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v6m0-10v.5',
  folder: 'M2 6h7l2 2h11l-2 12H2zM2 6V4h6l2 2',
  undo: 'M3 10h12a6 6 0 0 1 0 12M9 4l-6 6 6 6',
};
export function icon(id) {
  return id
    ? `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[id]}"/></svg>`
    : '';
}
export function esc(text) {
  return String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}
export function btn(act, text, symbol, cls = '', extra = '') {
  return `<button type="button" data-act="${act}" class="${cls}" ${extra}>${icon(symbol)}${text}</button>`;
}
export function tool(act, label, symbol, extra = '') {
  return btn(act, '', symbol, 'tool', `aria-label="${esc(label)}" title="${esc(label)}" ${extra}`);
}
export function bar(view) {
  return `<div class="wrap bar"><div class="logo"><svg viewBox="0 0 46 39" aria-hidden="true"><path fill="#ffd056" d="M1 2h20v23L6 38l4-15H1zM25 2h20v23L30 38l4-15h-9z"/></svg>Sparboard</div>
<nav aria-label="Workspace">${[
    ['draw', 'Draw board'],
    ['roster', 'Roster'],
    ['history', 'History'],
  ]
    .map(([id, label]) =>
      btn(id, label, id, view === id ? 'active' : '', view === id ? 'aria-current="page"' : ''),
    )
    .join('')}</nav>
<div class="actions">${tool('sessions', 'Saved sessions', 'folder')}${btn('new', 'New session', 'plus', 'outline')}</div></div>`;
}
export function heading(s, view) {
  return `<section class="heading"><div><div class="eyebrow">SMVIT DEBSOC <span class="sample">Admin workspace</span></div>
<div class="title"><h1>${esc(s.title)}</h1>${tool('edit', 'Edit session', 'edit')}</div></div>
<div class="actions">${view === 'draw' && s.round ? btn('shuffle', 'Auto-pair', 'shuffle', 'line') + btn('share', 'Share draw', 'share', 'primary') : ''}</div></section>`;
}
function card(room, i, format, interactive) {
  const f = formats[format];
  const player = (name, label = '') => {
    const content = `${label ? `<span class="role">${label}</span>` : ''}<span>${esc(name)}</span>`;
    return interactive
      ? btn('swap', content, '', 'person', `data-name="${esc(name)}" title="Swap ${esc(name)}"`)
      : `<div class="person">${content}</div>`;
  };
  return `<article class="room"><div class="room-head"><h3>${esc(room.label || 'Room ' + pad(i + 1))}${interactive ? tool('room', 'Edit room name', 'edit', `data-index="${i}"`) : ''}</h3><div class="chair">${icon('gavel')}Chair${player(room.chair)}</div></div>
 <div class="teams">${room.teams.map((team, k) => `<section class="team ${k % 2 ? 'opp' : 'gov'}"><h4><i></i>${f.benches[k]}</h4>${team.map((p, j) => player(p, f.roles[k][j])).join('')}</section>`).join('')}</div></article>`;
}
export function rooms(round, interactive = false) {
  return `<div class="rooms">${round.rooms.map((r, i) => card(r, i, round.format, interactive)).join('')}</div>
${round.format === 'AP' ? `<p>${reply}</p>` : ''}${round.wait.length ? `<div class="rest"><strong>Resting this round</strong> ${round.wait.map((n) => (interactive ? btn('swap', esc(n), '', 'line', `data-name="${esc(n)}"`) : esc(n))).join(interactive ? '' : ', ')}</div>` : ''}`;
}
export function board(s, art, project = false) {
  const r = s.round;
  if (!r)
    return `<section class="empty"><h2>No draw yet</h2><p>Add speakers and at least one chair to your roster.</p>${btn('roster', 'Open roster', 'roster', 'primary')}</section>`;
  const c = { rooms: r.rooms.length, size: formats[s.format].roles.flat().length },
    count = project ? 0 : repeats(r, s.history);
  return `<section class="motion ${s.motion.length > 95 ? 'long' : ''}"><img src="${art}" alt=""><div><div class="eyebrow">Motion ${project ? '' : tool('motion', 'Edit motion', 'edit')}</div><h2>${esc(s.motion || 'Motion to be announced')}</h2></div></section>
 <div class="strip"><strong>Round ${pad(s.number ?? s.history.length + 1)}</strong><span>${formats[s.format].title}</span><span>${icon('roster')}${c.rooms * c.size} speakers</span><span>${icon('gavel')}${c.rooms} chair${c.rooms === 1 ? '' : 's'}</span>${project ? '' : btn('project', 'Present', 'screen', 'quiet')}</div>
 ${rooms(r, !project)}
 ${project ? '' : `<section class="lower"><div class="hint">${icon('swap')}Select a name to swap seats.</div>${btn('details', s.history.length ? `${count} repeat pair${count === 1 ? '' : 's'}` : 'Pairing rules', 'info', 'quiet')}${btn('finish', `Finish round ${icon('next')}`, '', 'primary')}</section>`}`;
}
export function historyView(s) {
  return `<div class="sectionTitle"><h2>Completed rounds</h2><span>Current session</span></div>${!s.history.length ? '<section class="empty"><h3>No completed rounds</h3><p>Finish a round on the draw board to save its seats and motion here.</p></section>' : ''}${s.history
    .map(
      (r, i) =>
        `<details ${i === s.history.length - 1 ? 'open' : ''}><summary>Round ${pad(i + 1)} · ${r.format} <span>${esc(new Date(r.time).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}</span></summary><h2 class="quote">${esc(r.motion || 'No motion recorded')}</h2>${rooms(r)}${btn('past', 'Share this round', 'share', 'line', `data-index="${i}"`)}</details>`,
    )
    .reverse()
    .join('')}`;
}
export function rosterView(list, format, dirty, round) {
  const c = capacity(list, format);
  const count = (n, role) => `${n} ${role}${n === 1 ? '' : 's'}`;
  const resting = [
    c.spare && count(c.spare, 'speaker'),
    c.chairs - c.rooms && count(c.chairs - c.rooms, 'chair'),
  ].filter(Boolean);
  const note =
    c.issue || (resting.length ? `Resting: ${resting.join(' and ')}.` : 'Everyone has a seat.');
  return `<section class="setup"><div class="addbox"><h2>Check-in</h2><label for="names">Enter names in team order, one per line or separated by commas.</label><textarea id="names" rows="5" maxlength="6000" placeholder="Paste or type names here"></textarea>
 <div class="actions"><select id="role" aria-label="Add as"><option value="speaker">Speaker</option><option value="chair">Chair</option></select>${btn('add', 'Add', 'plus', 'line')}</div><div role="alert" id="error"></div>
 <div class="summary"><p>${format === 'BP' ? 'Pairs: opening government, opening opposition, closing government, closing opposition.' : 'Trios: government, then opposition.'} Chairs follow their own list order.</p><b>${format} · ${c.rooms} room${c.rooms === 1 ? '' : 's'}</b><p>${count(c.speakers, 'speaker')} · ${count(c.chairs, 'chair')}</p><p>${note}</p></div>
 ${btn('generate', `${dirty && round ? 'Replace draw' : round ? 'View draw' : 'Seat in roster order'} ${icon('next')}`, '', 'primary', c.issue ? 'disabled' : '')}
 ${dirty ? btn('saveRoster', 'Apply without seating', '', 'quiet') : ''}</div>
 <div class="list"><div class="sectionTitle"><h2>Roster (${list.length})</h2>${dirty ? btn('discard', 'Discard changes', 'undo', 'quiet') : '<span>Tick to check in</span>'}</div>
 ${list.length ? '' : '<p>Start with ' + c.size + ' speakers and one chair. Untick anyone who is absent.</p>'}
 ${list.map((p, i) => `<div class="member ${p.present ? '' : 'away'}"><label><input type="checkbox" data-check="${i}" ${p.present ? 'checked' : ''}>${esc(p.name)}</label><select data-role="${i}" aria-label="Role for ${esc(p.name)}"><option value="speaker">Speaker</option><option value="chair" ${p.role === 'chair' ? 'selected' : ''}>Chair</option></select>${tool('rename', 'Rename ' + p.name, 'edit', `data-index="${i}"`)}${tool('remove', 'Remove ' + p.name, 'x', `data-index="${i}"`)}</div>`).join('')}</div></section>`;
}
