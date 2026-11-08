import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApplication } from '../src/application.js';

test('creates a validated account through the real HTTP boundary', async () => {
  // Given
  const app = await createApplication();
  await app.listen(0, '127.0.0.1');
  try {
    // When
    const response = await fetch(`${await app.getUrl()}/accounts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: ' Fixture ', bank: ' Demo ', account: '0000123456' }),
    });
    // Then
    assert.equal(response.status, 201);
    const body: unknown = await response.json();
    assert.ok(typeof body === 'object' && body !== null && 'account' in body);
    assert.equal(body.account, '0000123456');
  } finally {
    await app.close();
  }
});
