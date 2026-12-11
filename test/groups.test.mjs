import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAULTS } from '../public/js/data/faults.js';
import { GROUPS } from '../public/js/data/groups.js';

test('every fault is in exactly one database section, and every section id is a real fault', () => {
  const ids = new Set(FAULTS.map((fault) => fault.id));
  const seen = new Map();
  for (const group of GROUPS) {
    for (const id of group.ids) {
      assert.ok(ids.has(id), `${id} in "${group.name}" is not a fault`);
      assert.ok(!seen.has(id), `${id} is in both "${seen.get(id)}" and "${group.name}"`);
      seen.set(id, group.name);
    }
  }
  const missing = [...ids].filter((id) => !seen.has(id));
  assert.deepEqual(missing, [], `faults with no section: ${missing.join(', ')}`);
});
