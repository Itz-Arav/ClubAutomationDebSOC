import { formats, validate, clean, capacity } from './src/draw.mjs';
export const initial = {
  active: 0,
  sessions: [
    { title: 'Weekly spar', format: 'BP', motion: '', roster: [], history: [], round: null },
  ],
};
function expect(condition) {
  if (!condition) throw Error('Invalid board. Check names, roles and room assignments.');
}
function text(value, max, optional = false) {
  expect(typeof value === 'string' && value.length <= max && (optional || clean(value)));
  return clean(value);
}
function shape(round) {
  const { format, rooms, wait } = round;
  expect(
    Object.hasOwn(formats, format) &&
      Array.isArray(rooms) &&
      rooms.length > 0 &&
      rooms.length <= 17 &&
      Array.isArray(wait),
  );
  const layout = formats[format].roles;
  const result = {
    format,
    rooms: rooms.map((r, i) => {
      expect(Array.isArray(r.teams) && r.teams.length === layout.length);
      return {
        label: text(r.label ?? `Room ${String(i + 1).padStart(2, '0')}`, 36),
        chair: text(r.chair, 36),
        teams: r.teams.map((team, k) => {
          expect(Array.isArray(team) && team.length === layout[k].length);
          return team.map((n) => text(n, 36));
        }),
      };
    }),
    wait: wait.map((n) => text(n, 36)),
  };
  const names = result.rooms.flatMap((r) => [r.chair, ...r.teams.flat()]).concat(result.wait);
  expect(names.length <= 120 && new Set(names).size === names.length);
  expect(new Set(result.rooms.map((r) => r.label.toLowerCase())).size === rooms.length);
  return result;
}
export function checkData(data) {
  expect(
    Array.isArray(data.sessions) &&
      data.sessions.length <= 50 &&
      Number.isInteger(data.active) &&
      data.sessions[data.active],
  );
  return {
    active: data.active,
    sessions: data.sessions.map((s) => {
      expect(Array.isArray(s.roster) && Array.isArray(s.history) && s.history.length <= 200);
      const roster = s.roster.map((p) => {
        expect(typeof p.present === 'boolean');
        return { name: text(p.name, 36), role: p.role, present: p.present };
      });
      validate(roster);
      const c = capacity(roster, s.format);
      const round = s.round ? shape(s.round) : null;
      if (round) {
        expect(round.format === s.format && c.rooms === round.rooms.length);
        const remaining = new Map(roster.filter((p) => p.present).map((p) => [p.name, p.role]));
        for (const room of round.rooms) {
          expect(remaining.get(room.chair) === 'chair');
          remaining.delete(room.chair);
          for (const n of room.teams.flat()) {
            expect(remaining.get(n) === 'speaker');
            remaining.delete(n);
          }
        }
        for (const name of round.wait) expect(remaining.delete(name));
        expect(!remaining.size);
      }
      const history = s.history.map((r) => {
        expect(Number.isSafeInteger(r.time) && r.time > 0 && r.time < 8640000000000000);
        return { ...shape(r), motion: text(r.motion, 320, true), time: r.time };
      });
      return {
        title: text(s.title, 45),
        format: s.format,
        motion: text(s.motion, 320, true),
        roster,
        round,
        history,
      };
    }),
  };
}
export function snapshot(data, updated) {
  const { title, format, motion, round, history } = data.sessions[data.active];
  expect(round);
  return { title, format, motion, round, number: history.length + 1, updated };
}
