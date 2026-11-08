import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from '../src/config.js';
import { parseDemoUid } from '../src/demo-uid.js';

test('uses safe defaults when no runtime configuration is supplied', () => {
  // Given / When
  const config = validateConfig({});
  // Then
  assert.deepEqual(config, { PORT: 3000, HOST: '127.0.0.1' });
});
test('parses explicit loopback runtime settings', () => {
  // Given / When
  const config = validateConfig({ PORT: '3001', HOST: '::1' });
  // Then
  assert.deepEqual(config, { PORT: 3001, HOST: '::1' });
});
for (const PORT of ['', '0', '65536', '1.5', 'wat', ' 3001', 3001]) {
  test(`rejects invalid port ${JSON.stringify(PORT)}`, () => {
    // Given / When / Then
    assert.throws(() => validateConfig({ PORT }));
  });
}
for (const HOST of ['', '0.0.0.0', 'https://localhost', ' localhost', 123]) {
  test(`rejects unsafe host ${JSON.stringify(HOST)}`, () => {
    // Given / When / Then
    assert.throws(() => validateConfig({ HOST }));
  });
}
for (const header of ['', ' ', 'a,b', ['a', 'b'], 'x'.repeat(129), 'a\tb', 'a\nb']) {
  test(`rejects invalid demo scope ${JSON.stringify(header)}`, () => {
    // Given / When / Then
    assert.throws(() => parseDemoUid(header));
  });
}
test('defaults only an absent scope and trims a valid scope', () => {
  // Given / When / Then
  assert.equal(parseDemoUid(undefined), 'demo-user');
  assert.equal(parseDemoUid(' scope-a '), 'scope-a');
  assert.equal(parseDemoUid('x'.repeat(128)), 'x'.repeat(128));
});
