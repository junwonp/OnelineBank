import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = new URL(process.env.API_URL ?? 'http://127.0.0.1:3000');
const scope = `smoke-${randomUUID()}`;
const fixture = { name: 'Fixture', bank: 'Demo', account: '0000123456' };
async function check(path, options, expected) {
  const response = await fetch(new URL(path, base), {
    ...options,
    headers: { 'content-type': 'application/json', 'x-demo-uid': scope, ...options?.headers },
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, expected);
  assert.match(response.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
  // Status summaries only: never print records or response bodies.
  process.stdout.write(
    `${options?.method ?? 'GET'} ${path.startsWith('/accounts/') ? '/accounts/:id' : path}: ${response.status}\n`,
  );
  return response;
}

await check('/health', {}, 200);
await check('/docs-json', {}, 200);
const created = await (
  await check('/accounts', { method: 'POST', body: JSON.stringify(fixture) }, 201)
).json();
assert.equal(typeof created.id, 'string');
assert.equal(created.account, fixture.account);
assert.equal(created.uid, scope);
const path = `/accounts/${created.id}`;
try {
  const listed = await (await check('/accounts', {}, 200)).json();
  assert.equal(listed.length, 1);
  await check(path, {}, 200);
  await check(path, { headers: { 'x-demo-uid': `${scope}-other` } }, 404);
  const patched = await (
    await check(path, { method: 'PATCH', body: '{"name":"Updated"}' }, 200)
  ).json();
  assert.equal(patched.name, 'Updated');
  await check(path, { method: 'PATCH', body: '{"uid":"spoof"}' }, 400);
  await check(
    '/accounts',
    { method: 'POST', body: JSON.stringify({ ...fixture, account: 1234567890 }) },
    400,
  );
  await check('/accounts', { method: 'POST', body: '{' }, 400);
} finally {
  await check(path, { method: 'DELETE' }, 204);
}
