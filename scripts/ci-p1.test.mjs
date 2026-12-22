import assert from 'node:assert/strict';
import test from 'node:test';
import { docsOnly, peerRef } from './ci-p1.mjs';

test('default to main or accept one full SHA from a standalone PR line', () => {
  for (const peer of ['Backend', 'Web']) {
    const key = 'Wolfari-' + peer + '-SHA';
    const sha = '1a'.repeat(20);
    assert.equal(peerRef(null, peer), 'main');
    assert.equal(peerRef('A PR without any pin', peer), 'main');
    assert.equal(peerRef('Title\r\n' + key + ': ' + sha.toUpperCase() + '\r\n', peer), sha);
    for (const bad of [
      'HEAD',
      '',
      '0'.repeat(40),
      'a'.repeat(39),
      sha + 'x',
      sha + '; command',
      sha + '\n' + key + ': ' + sha,
    ])
      assert.throws(() => peerRef(key + ': ' + bad, peer), /full commit SHA/);
  }
});

test('docs hint excludes code, API contracts and mixed or unknown changes', () => {
  assert.equal(docsOnly(['README.md', 'docs/readme/assets/hero.gif']), true);
  assert.equal(docsOnly([]), false);
  for (const other of [
    'docs/api/trip.openapi.yaml',
    'src/lib/config.ts',
    'apps/x/migrations/V027.sql',
    '.github/workflows/ci.yml',
  ])
    assert.equal(docsOnly(['README.md', other]), false);
});
