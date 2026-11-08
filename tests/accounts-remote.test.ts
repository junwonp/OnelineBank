import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';

import { AccountsHttpError, createRemoteAccounts } from '../features/accounts/api/remote';

const uid = 'synthetic-uid';
const input = { name: 'Alpha', bank: 'Demo Bank', account: '00000000' };
const account = { ...input, id: 'account-a', uid };

test('GET sends the demo UID and query signal and returns an empty array', async () => {
  // Given an empty remote address book and a query cancellation signal
  const controller = new AbortController();
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url, 'http://127.0.0.1:3001/accounts');
    assert.equal(init?.method, 'GET');
    assert.equal(new Headers(init?.headers).get('x-demo-uid'), uid);
    assert.equal(init?.signal, controller.signal);
    return Response.json([]);
  };

  // When the list is requested
  const result = await createRemoteAccounts('http://127.0.0.1:3001', fetcher).list(
    uid,
    controller.signal,
  );

  // Then the validated result is an array, not null
  assert.deepEqual(result, []);
});

test('POST sends only the account input and returns the server-generated ID', async () => {
  // Given a successful server response
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url, 'http://127.0.0.1:3001/accounts');
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('x-demo-uid'), uid);
    assert.equal(new Headers(init?.headers).get('content-type'), 'application/json');
    assert.deepEqual(JSON.parse(String(init?.body)), input);
    return Response.json(account, { status: 201 });
  };

  // When an account is created
  const result = await createRemoteAccounts('http://127.0.0.1:3001', fetcher).create(uid, input);

  // Then the complete returned account can be cached
  assert.deepEqual(result, account);
});

test('POST excludes extra fields from a structurally compatible input', async () => {
  // Given a caller carrying fields beyond the request contract
  const inputWithExtras = { ...input, uid: 'untrusted-uid', id: 'untrusted-id' };
  const fetcher: typeof fetch = async (_, init) => {
    assert.deepEqual(JSON.parse(String(init?.body)), input);
    return Response.json(account, { status: 201 });
  };

  // When the remote account is created
  const result = await createRemoteAccounts('http://127.0.0.1:3001', fetcher).create(
    uid,
    inputWithExtras,
  );

  // Then only the three allowed fields were sent and the server account is returned
  assert.deepEqual(result, account);
});

test('rejects a malformed account response rather than trusting HTTP success', async () => {
  // Given a list containing an empty ID and a non-string field
  const fetcher: typeof fetch = async () => Response.json([{ ...account, id: '', bank: 42 }]);

  // When the response is parsed
  // Then a bad field (not just a bad list shape) is rejected
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).list(uid),
    (error: unknown) =>
      error instanceof z.ZodError &&
      error.issues.some((issue) => issue.path[0] === 0 && issue.path[1] === 'id') &&
      error.issues.some((issue) => issue.path[0] === 0 && issue.path[1] === 'bank'),
  );
});

test('rejects a GET response belonging to another UID', async () => {
  // Given a server record in the wrong demo partition
  const fetcher: typeof fetch = async () => Response.json([{ ...account, uid: 'another-uid' }]);

  // When the list is parsed
  // Then an account from another partition is rejected at the boundary
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).list(uid),
    z.ZodError,
  );
});

test('rejects a POST response belonging to another UID', async () => {
  // Given a create response in the wrong demo partition
  const fetcher: typeof fetch = async () =>
    Response.json({ ...account, uid: 'another-uid' }, { status: 201 });

  // When the created account is parsed
  // Then the response cannot be cached under this user
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).create(uid, input),
    z.ZodError,
  );
});

test('throws a structured error on an unsuccessful HTTP response', async () => {
  // Given the agreed error envelope
  const envelope = {
    statusCode: 422,
    code: 'INVALID_ACCOUNT',
    message: 'Synthetic invalid request',
    path: '/accounts',
    timestamp: '2026-01-01T00:00:00.000Z',
  };
  const fetcher: typeof fetch = async () => Response.json(envelope, { status: 422 });

  // When the server refuses a create request
  // Then the parsed HTTP error is propagated, not a Firebase fallback
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).create(uid, input),
    (error: unknown) =>
      error instanceof AccountsHttpError &&
      error.code === envelope.code &&
      error.message === envelope.message &&
      error.statusCode === envelope.statusCode &&
      error.path === envelope.path &&
      error.timestamp === envelope.timestamp,
  );
});

test('uses the HTTP status without exposing a non-JSON error body', async () => {
  // Given an HTTP failure with an untrusted HTML response
  const fetcher: typeof fetch = async () =>
    new Response('<html>internal detail</html>', { status: 503 });

  // When the response is read
  // Then the error describes the status without reflecting the body
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).list(uid),
    (error: unknown) =>
      error instanceof AccountsHttpError &&
      error.statusCode === 503 &&
      error.code === 'HTTP_ERROR' &&
      error.message.includes('503') &&
      !error.message.includes('internal detail'),
  );
});

test('uses the HTTP status instead of an invalid error envelope', async () => {
  // Given a JSON error response that does not match the agreed envelope
  const fetcher: typeof fetch = async () =>
    Response.json({ statusCode: 'unexpected', message: 'internal detail' }, { status: 429 });

  // When the response is read
  // Then malformed error data cannot leak through a Zod error or its message
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).create(uid, input),
    (error: unknown) =>
      error instanceof AccountsHttpError &&
      error.statusCode === 429 &&
      error.code === 'HTTP_ERROR' &&
      !error.message.includes('internal detail'),
  );
});

test('preserves an abort while reading an unsuccessful response', async () => {
  // Given an HTTP failure whose body stream is cancelled
  const aborted = new DOMException('cancelled', 'AbortError');
  const fetcher: typeof fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.error(aborted);
        },
      }),
      { status: 503 },
    );

  // When the error response body is read
  // Then cancellation remains distinguishable from an HTTP error
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).list(uid),
    (error: unknown) => error === aborted,
  );
});

test('propagates an aborted query rather than retrying through another transport', async () => {
  // Given a fetch rejected by its AbortSignal
  const controller = new AbortController();
  const aborted = new DOMException('cancelled', 'AbortError');
  const fetcher: typeof fetch = async (_, init) => {
    assert.equal(init?.signal, controller.signal);
    controller.abort(aborted);
    throw aborted;
  };

  // When the query is cancelled
  // Then its abort error remains observable
  await assert.rejects(
    createRemoteAccounts('http://127.0.0.1:3001', fetcher).list(uid, controller.signal),
    (error: unknown) => error === aborted,
  );
});
