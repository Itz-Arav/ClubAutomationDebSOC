// Positions are indexed in bench order. AP replies are chosen by the team.
export const formats = {
  BP: {
    title: 'British Parliamentary',
    benches: [
      'Opening Government',
      'Opening Opposition',
      'Closing Government',
      'Closing Opposition',
    ],
    roles: [
      ['PM', 'DPM'],
      ['LO', 'DLO'],
      ['MG', 'GW'],
      ['MO', 'OW'],
    ],
  },
  AP: {
    title: 'Asian Parliamentary',
    benches: ['Government', 'Opposition'],
    roles: [
      ['PM', 'DPM', 'GW'],
      ['LO', 'DLO', 'OW'],
    ],
  },
};
export function capacity(roster, format) {
  if (!Object.hasOwn(formats, format)) throw Error('Choose a valid format.');
  const count = (role) => roster.filter((p) => p.present && p.role === role).length;
  const speakers = count('speaker'),
    chairs = count('chair'),
    size = formats[format].roles.flat().length;
  const rooms = Math.min(chairs, Math.floor(speakers / size));
  return {
    speakers,
    chairs,
    size,
    rooms,
    spare: speakers - rooms * size,
    issue: rooms
      ? ''
      : `Need ${[speakers < size && `${size - speakers} more speaker${size - speakers === 1 ? '' : 's'}`, !chairs && 'a chair'].filter(Boolean).join(' and ')} for one ${format} room.`,
  };
}

export function clean(s) {
  return s.normalize('NFC').trim().replace(/\s+/gu, ' ');
}
export function validate(roster) {
  if (roster.length > 120) throw Error('A session can hold up to 120 people.');
  const seen = new Set();
  for (const p of roster) {
    const name = clean(p.name).toLowerCase();
    if (!name || name.length > 36) throw Error('Each name must be 1–36 characters.');
    if (seen.has(name))
      throw Error(`Duplicate name: ${clean(p.name)}. Add an initial to distinguish members.`);
    if (!['chair', 'speaker'].includes(p.role)) throw Error('Choose speaker or chair.');
    seen.add(name);
  }
}

function shuffle(items, rng) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function pairs(team, visit) {
  team.forEach((a, i) => team.slice(i + 1).forEach((b) => visit(JSON.stringify([a, b].sort()))));
}
function stats(history) {
  const played = new Map(),
    chaired = new Map(),
    partners = new Map(),
    lastSide = new Map();
  const inc = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const round of history)
    for (const room of round.rooms) {
      inc(chaired, room.chair);
      room.teams.forEach((team, i) => {
        for (const name of team) {
          inc(played, name);
          lastSide.set(name, i % 2);
        }
        pairs(team, (key) => inc(partners, key));
      });
    }
  return { played, chaired, partners, lastSide };
}
export function repeats(round, history) {
  const { partners } = stats(history);
  let total = 0;
  for (const room of round.rooms)
    for (const team of room.teams) {
      pairs(team, (k) => {
        if (partners.has(k)) total++;
      });
    }
  return total;
}
// Improve a legal seating by trading two speakers only if the two affected
// benches improve. At most three passes; no factorial search or retry loop.
function improve(teams, record) {
  function cost(team, index) {
    let score = team.filter((p) => record.lastSide.get(p) === index % 2).length;
    pairs(team, (k) => {
      score += 10 * (record.partners.get(k) || 0);
    });
    return score;
  }
  const swap = (a, i, b, j) => {
    [a[i], b[j]] = [b[j], a[i]];
  };
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let x = 0; x < teams.length; x++)
      for (let y = x + 1; y < teams.length; y++) {
        const a = teams[x],
          b = teams[y];
        let best = cost(a, x) + cost(b, y);
        for (let i = 0; i < a.length; i++)
          for (let j = 0; j < b.length; j++) {
            if (!best) break;
            swap(a, i, b, j);
            const score = cost(a, x) + cost(b, y);
            if (score < best) {
              best = score;
              changed = true;
            } else swap(a, i, b, j);
          }
      }
    if (!changed) break;
  }
}
export function draw(roster, format, history = [], rng = Math.random) {
  validate(roster);
  const { rooms: n, size, issue } = capacity(roster, format);
  if (issue) throw Error(issue);
  const names = (role) => roster.filter((p) => p.present && p.role === role).map((p) => p.name);
  const record = stats(history);
  // Stable sort preserves random order for ties. Select seats before optimising.
  const rank = (role, counts) =>
    shuffle(names(role), rng).sort((a, b) => (counts.get(a) || 0) - (counts.get(b) || 0));
  const chairs = rank('chair', record.chaired),
    speakers = rank('speaker', record.played);
  const seated = shuffle(speakers.splice(0, n * size), rng);
  const rooms = Array.from({ length: n }, () => ({
    chair: chairs.shift(),
    teams: formats[format].roles.map((t) => seated.splice(0, t.length)),
  }));
  if (history.length)
    improve(
      rooms.flatMap((r) => r.teams),
      record,
    );
  return { format, rooms, wait: speakers.concat(chairs) };
}
export function trade(round, roster, a, b) {
  const role = (name) => roster.find((p) => p.present && p.name === name)?.role;
  if (!role(a) || role(a) !== role(b))
    throw Error('Select two present members with the same role.');
  const change = (name) => (name === a ? b : name === b ? a : name);
  return {
    ...round,
    wait: round.wait.map(change),
    rooms: round.rooms.map((r) => ({
      ...r,
      ...r,
      chair: change(r.chair),
      teams: r.teams.map((t) => t.map(change)),
    })),
  };
}
export const pad = (n) => String(n).padStart(2, '0');
export const reply =
  'Replies: Opposition first, then Government. Each team chooses its first or second speaker.';
export function order(room, format) {
  const lines = [];
  for (let i = 0; i < room.teams.length; i += 2) {
    for (let j = 0; j < room.teams[i].length; j++)
      for (const k of [i, i + 1]) {
        lines.push(`${formats[format].roles[k][j]}: ${room.teams[k][j]}`);
      }
  }
  return lines;
}
export function message(title, number, round, motion) {
  const lines = [
    `SMVIT DebSoc • ${title}`,
    `Round ${pad(number)} · ${formats[round.format].title}`,
  ];
  if (motion) lines.push('', motion);
  round.rooms.forEach((r, i) =>
    lines.push(
      '',
      `${r.label || 'Room ' + pad(i + 1)} · Chair: ${r.chair}`,
      ...order(r, round.format),
    ),
  );
  if (round.format === 'AP') lines.push('', reply);
  if (round.wait.length) lines.push('', `Resting: ${round.wait.join(', ')}`);
  return lines.join('\n');
}
// The default is intentionally deterministic: first team, second team, etc.
export function manual(roster, format) {
  validate(roster);
  const c = capacity(roster, format);
  if (c.issue) throw Error(c.issue);
  const names = (role) => roster.filter((p) => p.present && p.role === role).map((p) => p.name);
  const speakers = names('speaker'),
    chairs = names('chair');
  const rooms = Array.from({ length: c.rooms }, (_, i) => ({
    label: `Room ${pad(i + 1)}`,
    chair: chairs.shift(),
    teams: formats[format].roles.map((roles) => speakers.splice(0, roles.length)),
  }));
  return { format, rooms, wait: [...speakers, ...chairs] };
}
