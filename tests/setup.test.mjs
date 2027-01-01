import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSettings } from '../connect.mjs';
test('one-key setup accepts the original open window with an empty client field', () => {
  const key = 're_' + 'x'.repeat(32),
    owner = 'owner@example.org';
  for (const settings of [
    { client: '', key, owner },
    { key, owner },
  ])
    assert.deepEqual(validateSettings(settings), { RESEND_API_KEY: key, OWNER_EMAIL: owner });
  assert.throws(() => validateSettings({ key: 'wrong', owner }));
  assert.throws(() => validateSettings({ key, owner: 'one@example.org,two@example.org' }));
});
