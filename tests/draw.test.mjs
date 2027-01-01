import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../src/draw.mjs';

const roster = (n, chairs = 1) =>
  Array.from({ length: n + chairs }, (_, i) => ({
    name: `Member ${i + 1}`,
    role: i < n ? 'speaker' : 'chair',
    present: true,
  }));
const people = (rooms) => rooms.flatMap((r) => [r.chair, ...r.teams.flat()]);

test('BP seats four pairs and a chair per room, keeping spare people visible', () => {
  assert.equal(typeof engine.draw, 'function', 'Missing draw engine');
  const list = roster(17, 3);
  const d = engine.draw(list, 'BP');
  assert.deepEqual(
    d.rooms.map((r) => r.teams.map((t) => t.length)),
    [
      [2, 2, 2, 2],
      [2, 2, 2, 2],
    ],
  );
  assert.equal(d.wait.length, 2);
  assert.deepEqual([...people(d.rooms), ...d.wait].sort(), list.map((p) => p.name).sort());
  for (const r of d.rooms) assert.equal(list.find((p) => p.name === r.chair).role, 'chair');
});
test('AP uses two trios; absentees never take seats; no unchaired rooms', () => {
  const list = roster(13);
  list[0].present = false;
  const d = engine.draw(list, 'AP');
  assert.deepEqual(
    d.rooms[0]?.teams.map((t) => t.length),
    [3, 3],
  );
  assert.equal(d.wait.length, 6);
  assert.ok(!people(d.rooms).concat(d.wait).includes('Member 1'));
  assert.throws(() => engine.draw(roster(6, 0), 'AP'), /chair/i);
  assert.throws(() => engine.draw(roster(7), 'BP'), /speaker/i);
  assert.throws(() => engine.draw(roster(8), 'XX'), /format/i);
});
function generator(seed) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
}
test('rotate rests and chairs before optimising repeated partners', () => {
  const list = roster(9, 2),
    rng = generator(26);
  const first = engine.draw(list, 'BP', [], rng);
  const next = engine.draw(list, 'BP', [first], rng);
  for (const name of first.wait)
    assert.ok(people(next.rooms).includes(name), `${name} should rotate in`);
  for (const pair of first.rooms[0].teams)
    assert.ok(!next.rooms[0].teams.some((t) => pair.every((p) => t.includes(p))));
  assert.equal(engine.repeats(next, [first]), 0);
  assert.equal(engine.repeats(first, [first]), 4);
  assert.equal(first.format, 'BP');
});
test('invalid or duplicate names cannot collide in the history', () => {
  const list = roster(8);
  list[0].name = '  member   2 ';
  assert.throws(() => engine.draw(list, 'BP'), /duplicate/i);
  list[0].name = '   ';
  assert.throws(() => engine.draw(list, 'BP'), /name/i);
});
test('manual swaps can bring a resting speaker in but never cross roles', () => {
  const list = roster(9),
    d = engine.draw(list, 'BP');
  const first = d.rooms[0].teams[0][0],
    other = d.wait[0];
  const swapped = engine.trade(d, list, first, other);
  assert.equal(swapped.rooms[0].teams[0][0], other);
  assert.equal(swapped.wait[0], first);
  assert.equal(d.wait[0], other);
  assert.throws(() => engine.trade(d, list, first, d.rooms[0].chair), /role/i);
  assert.throws(() => engine.trade(d, list, first, 'missing'));
});
test('shared AP message preserves speaking order and reply eligibility', () => {
  const d = engine.draw(roster(7), 'AP');
  const text = engine.message('Weekly spar', 2, d, 'A motion');
  const [g, o] = d.rooms[0].teams;
  assert.ok(text.includes('Weekly spar') && text.includes('A motion') && text.includes(d.wait[0]));
  let index = -1;
  for (const name of [g[0], o[0], g[1], o[1], g[2], o[2]]) {
    const at = text.split('\n').findIndex((line) => line.endsWith(': ' + name));
    assert.ok(at > index);
    index = at;
  }
  assert.match(text, /Opposition first/i);
});
test('exactly one assignment or rest for every present person across varied room sizes', () => {
  for (const format of ['AP', 'BP'])
    for (let n = 8; n <= 106; n += 7) {
      const list = roster(n, Math.ceil(n / 9));
      const history = [],
        rng = generator(n);
      for (let i = 0; i < 5; i++) {
        const d = engine.draw(list, format, history, rng);
        assert.deepEqual([...people(d.rooms), ...d.wait].sort(), list.map((p) => p.name).sort());
        assert.equal(
          d.rooms.length,
          Math.min(Math.ceil(n / 9), Math.floor(n / (format === 'BP' ? 8 : 6))),
        );
        history.push(d);
      }
    }
});
test('a complete rest cycle gives nine BP speakers exactly one rest each', () => {
  const list = roster(9),
    history = [],
    rng = generator(441);
  for (let i = 0; i < 9; i++) history.push(engine.draw(list, 'BP', history, rng));
  assert.equal(new Set(history.flatMap((d) => d.wait)).size, 9);
});
test('BP speech order follows the two halves of the house', () => {
  const d = engine.draw(roster(8), 'BP');
  assert.deepEqual(
    engine.order(d.rooms[0], 'BP').map((line) => line.split(':')[0]),
    ['PM', 'LO', 'DPM', 'DLO', 'MG', 'MO', 'GW', 'OW'],
  );
});
test('manual mode uses only the entered order, without shuffling', () => {
  const list = roster(7);
  const manual = engine.manual(list, 'AP');
  assert.deepEqual(manual.rooms[0].teams, [
    ['Member 1', 'Member 2', 'Member 3'],
    ['Member 4', 'Member 5', 'Member 6'],
  ]);
  assert.deepEqual(manual.wait, ['Member 7']);
  assert.equal(manual.rooms[0].chair, 'Member 8');
});
