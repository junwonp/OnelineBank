import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApplication } from '../src/application.js';
import type { RequestLog } from '../src/request-logging.js';
import { AccountsService } from '../src/accounts.service.js';

const logs: RequestLog[] = [];
const app = await createApplication({ log: (entry) => logs.push(entry) });
let url = '';
before(async () => {
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
});
after(async () => {
  await app.close();
});
const fixture = { name: ' Fixture ', bank: ' Demo ', account: '0000-123456' };
async function request(path: string, options: RequestInit = {}): Promise<Response> {
  return fetch(`${url}${path}`, { ...options, signal: AbortSignal.timeout(5000) });
}
async function create(): Promise<string> {
  const response = await request('/accounts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(fixture),
  });
  assert.equal(response.status, 201);
  const body: unknown = await response.json();
  assert.ok(body && typeof body === 'object' && 'id' in body && typeof body.id === 'string');
  return body.id;
}

test('serves Terminus health without a database', async () => {
  // Given / When
  const response = await request('/health');
  // Then
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', info: {}, error: {}, details: {} });
});
test('serves Swagger UI and correct partial request schemas', async () => {
  // Given / When
  const response = await request('/docs-json');
  const schema = JSON.stringify(await response.json());
  // Then
  assert.equal(response.status, 200);
  assert.match(schema, /CreateAccountDto/);
  assert.match(schema, /UpdateAccountDto/);
  assert.match(schema, /x-demo-uid/);
  assert.equal((await request('/docs')).status, 200);
});
test('strips id and uid, trims names, and preserves leading zeroes', async () => {
  // Given / When
  const response = await request('/accounts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-demo-uid': 'scope-a' },
    body: JSON.stringify({ ...fixture, id: 'spoof', uid: 'spoof' }),
  });
  const body: unknown = await response.json();
  // Then
  assert.equal(response.status, 201);
  assert.ok(body && typeof body === 'object' && 'id' in body);
  assert.deepEqual(body, {
    ...fixture,
    id: body.id,
    uid: 'scope-a',
    name: 'Fixture',
    bank: 'Demo',
  });
  assert.notEqual(body.id, 'spoof');
});
for (const body of [
  null,
  [],
  {},
  { ...fixture, account: 1234567890 },
  { ...fixture, account: '123abc7890' },
  { ...fixture, account: '123' },
  { ...fixture, name: ' ' },
  { ...fixture, bank: 'a'.repeat(11) },
]) {
  test(`rejects invalid create ${JSON.stringify(body)}`, async () => {
    // Given / When
    const response = await request('/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    // Then
    assert.equal(response.status, 400);
  });
}
for (const body of [
  null,
  {},
  { uid: 'spoof' },
  { name: null },
  { bank: '' },
  { account: 1234567890 },
]) {
  test(`rejects invalid partial update ${JSON.stringify(body)}`, async () => {
    // Given
    const id = await create();
    // When
    const response = await request(`/accounts/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    // Then
    assert.equal(response.status, 400);
  });
}
test('updates only supplied fields without allowing ownership reassignment', async () => {
  // Given
  const id = await create();
  // When
  const response = await request(`/accounts/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: ' New ', uid: 'spoof', id: 'spoof' }),
  });
  // Then
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    id,
    uid: 'demo-user',
    name: 'New',
    bank: 'Demo',
    account: fixture.account,
  });
});
for (const method of ['GET', 'PATCH', 'DELETE']) {
  test(`returns cross-scope 404 for ${method}`, async () => {
    // Given
    const id = await create();
    // When
    const response = await request(`/accounts/${id}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-demo-uid': 'other' },
      ...(method === 'PATCH' ? { body: '{"name":"New"}' } : {}),
    });
    // Then
    assert.equal(response.status, 404);
  });
}
test('deletes with an empty 204 response', async () => {
  // Given
  const id = await create();
  // When
  const response = await request(`/accounts/${id}`, { method: 'DELETE' });
  // Then
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
});
test('lists only the selected demo partition', async () => {
  // Given / When
  const response = await request('/accounts', { headers: { 'x-demo-uid': 'empty-fixture' } });
  // Then
  assert.deepEqual(await response.json(), []);
});
for (const path of ['/missing?private=fixture', '/accounts/not-a-uuid']) {
  test(`normalizes errors and generates request IDs at ${path}`, async () => {
    // Given / When
    const response = await request(path, { headers: { 'x-request-id': 'spoof' } });
    const body: unknown = await response.json();
    // Then
    assert.ok(
      body &&
        typeof body === 'object' &&
        'statusCode' in body &&
        'timestamp' in body &&
        'path' in body,
    );
    assert.equal(body.statusCode, response.status);
    assert.equal(body.path, path.split('?')[0]);
    assert.match(String(body.timestamp), /^\d{4}-/);
    assert.match(response.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
  });
}
test('normalizes malformed JSON before interceptors run', async () => {
  // Given / When
  const response = await request('/accounts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{private-fixture',
  });
  // Then
  assert.equal(response.status, 400);
  assert.ok(response.headers.get('x-request-id'));
  assert.doesNotMatch(await response.text(), /private-fixture|SyntaxError|stack/);
});
test('rejects a combined or empty demo header', async () => {
  // Given / When
  const results = await Promise.all(
    ['a,b', ''].map((value) => request('/accounts', { headers: { 'x-demo-uid': value } })),
  );
  // Then
  assert.deepEqual(
    results.map((response) => response.status),
    [400, 400],
  );
});
test('logs actual error status and route templates without private data', async () => {
  // Given
  const id = await create();
  // When
  await request(`/accounts/${id}?private=fixture`, {
    headers: { 'x-demo-uid': 'private-fixture' },
  });
  // Then
  const entry = logs.at(-1);
  assert.ok(entry);
  assert.equal(entry.route, '/accounts/:id');
  assert.equal(entry.status, 404);
  assert.deepEqual(Object.keys(entry).sort(), [
    'durationMs',
    'method',
    'requestId',
    'route',
    'status',
  ]);
  assert.doesNotMatch(JSON.stringify(logs), /private-fixture|0000-123456|private=fixture/);
});

test('sanitizes unexpected service exceptions', async (context) => {
  // Given
  const id = await create();
  context.mock.method(app.get(AccountsService), 'find', () => {
    throw new Error('private-fixture');
  });
  // When
  const response = await request(`/accounts/${id}`);
  const body: unknown = await response.json();
  // Then
  assert.equal(response.status, 500);
  assert.ok(body && typeof body === 'object' && 'code' in body);
  assert.equal(body.code, 'INTERNAL_ERROR');
  assert.doesNotMatch(JSON.stringify(body), /private-fixture|stack/);
  assert.equal(logs.at(-1)?.status, 500);
});

test('normalizes oversized bodies without logging their contents', async () => {
  // Given / When
  const response = await request('/accounts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...fixture, name: 'x'.repeat(17000) }),
  });
  // Then
  assert.equal(response.status, 413);
  assert.equal(logs.at(-1)?.status, 413);
});
