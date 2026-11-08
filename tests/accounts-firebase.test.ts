import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import * as reactQuery from '@tanstack/react-query';

import * as cache from '../features/accounts/api/cache';
import * as client from '../features/accounts/api/client';
import { getAccountsConfig } from '../features/accounts/api/config';
import * as remote from '../features/accounts/api/remote';

const UID = 'synthetic-uid';
const sourcePath = resolve('features/accounts/api/index.ts');
const source = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
  fileName: sourcePath,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const accountSchema = z.object({
  id: z.string(),
  uid: z.string(),
  name: z.string(),
  bank: z.string(),
  account: z.string(),
});

type RawRow = { readonly id: string; readonly data: Readonly<Record<string, unknown>> };
type Fixture = {
  readonly uid: string | undefined;
  readonly rows?: readonly RawRow[];
  readonly readError?: Error;
};
type Constraint =
  | {
      readonly kind: 'where';
      readonly field: string;
      readonly operator: string;
      readonly value: string;
    }
  | { readonly kind: 'orderBy'; readonly field: string; readonly direction: string };

function firebaseFixture({ uid, rows = [], readError }: Fixture) {
  const docs = rows.map(({ id, data }) => ({
    id,
    data: () => data,
    get: (field: string) => data[field],
  }));
  const snapshotDocs = docs.filter((doc) => doc.get('uid') === uid);
  const indexError = new Error('synthetic failed-precondition: composite index required');
  let sdkCalls = 0;
  let remoteCalls = 0;
  const firestore = {
    getFirestore: () => {
      sdkCalls += 1;
      return {};
    },
    collection: (_db: unknown, path: string) => {
      assert.equal(path, 'accounts');
      return {};
    },
    where: (field: string, operator: string, value: string): Constraint => ({
      kind: 'where',
      field,
      operator,
      value,
    }),
    orderBy: (field: string, direction: string): Constraint => ({
      kind: 'orderBy',
      field,
      direction,
    }),
    query: (_collection: unknown, ...constraints: Constraint[]) => ({ constraints }),
    getDocs: async ({ constraints }: { readonly constraints: readonly Constraint[] }) => {
      if (constraints.some(({ kind }) => kind === 'orderBy')) throw indexError;
      assert.deepEqual(constraints, [{ kind: 'where', field: 'uid', operator: '==', value: uid }]);
      if (readError) throw readError;
      return { docs: snapshotDocs };
    },
  };
  const module: { exports: Record<string, unknown> } = { exports: {} };

  runInNewContext(
    source,
    {
      module,
      exports: module.exports,
      fetch: async () => {
        remoteCalls += 1;
        throw new Error('remote transport must not be used');
      },
      require: (specifier: string): unknown => {
        switch (specifier) {
          case '@react-native-firebase/auth':
            return { getAuth: () => ({ currentUser: uid ? { uid } : null }) };
          case '@react-native-firebase/firestore':
            return firestore;
          case '@tanstack/react-query':
            return reactQuery;
          case './cache':
            return cache;
          case './client':
            return client;
          case './config':
            return { accountsConfig: getAccountsConfig(undefined, undefined) };
          case './remote':
            return remote;
          default:
            throw new TypeError(`Unexpected dependency: ${specifier}`);
        }
      },
    },
    { filename: sourcePath },
  );

  const prefetchAccounts = z
    .custom<(queryClient: reactQuery.QueryClient) => Promise<void>>(
      (value) => typeof value === 'function',
    )
    .parse(module.exports.prefetchAccounts);
  const queryClient = new reactQuery.QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    prefetchAccounts,
    queryClient,
    snapshotDocs,
    get sdkCalls() {
      return sdkCalls;
    },
    get remoteCalls() {
      return remoteCalls;
    },
  };
}

test('prefetches only the signed-in UID without requiring a composite index', async () => {
  // Given out-of-order records, a name tie, an unrelated UID, and leading-zero account numbers
  const fixture = firebaseFixture({
    uid: UID,
    rows: [
      {
        id: 'c',
        data: { uid: UID, name: 'Beta', bank: 'Demo Bank', account: '0003', id: 'wrong-id' },
      },
      { id: 'b', data: { uid: UID, name: 'Alpha', bank: 'Demo Bank', account: '0002' } },
      {
        id: 'other',
        data: { uid: 'another-uid', name: 'Alpha', bank: 'Demo Bank', account: '9999' },
      },
      { id: 'a', data: { uid: UID, name: 'Alpha', bank: 'Demo Bank', account: '0001' } },
    ],
  });

  // When the actual Firebase-backed export prefetches into TanStack Query
  await fixture.prefetchAccounts(fixture.queryClient);

  // Then the full accounts remain UID-scoped and lexically sorted by name and document ID
  const result = z
    .array(accountSchema)
    .parse(fixture.queryClient.getQueryData(cache.accountKeys.all));
  assert.deepEqual(
    Array.from(result, ({ id, uid, name, bank, account }) => ({ id, uid, name, bank, account })),
    [
      { id: 'a', uid: UID, name: 'Alpha', bank: 'Demo Bank', account: '0001' },
      { id: 'b', uid: UID, name: 'Alpha', bank: 'Demo Bank', account: '0002' },
      { id: 'c', uid: UID, name: 'Beta', bank: 'Demo Bank', account: '0003' },
    ],
  );
  assert.equal(fixture.remoteCalls, 0);
});

test('excludes only missing names without mutating the original snapshot', async () => {
  // Given a missing field alongside present null and empty name fields
  const fixture = firebaseFixture({
    uid: UID,
    rows: [
      { id: 'missing', data: { uid: UID, bank: 'Demo Bank', account: '0001' } },
      { id: 'null', data: { uid: UID, name: null, bank: 'Demo Bank', account: '0002' } },
      { id: 'empty', data: { uid: UID, name: '', bank: 'Demo Bank', account: '0003' } },
    ],
  });
  const originalDocs = Array.from(fixture.snapshotDocs);

  // When the Firebase list is prefetched
  await fixture.prefetchAccounts(fixture.queryClient);

  // Then only the absent field is filtered; null and empty survive as Firestore returned them
  const result = z
    .array(accountSchema.extend({ name: z.string().nullable() }))
    .parse(fixture.queryClient.getQueryData(cache.accountKeys.all));
  assert.deepEqual(
    Array.from(result, ({ id, name }) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id)),
    [
      { id: 'empty', name: '' },
      { id: 'null', name: null },
    ],
  );
  assert.deepEqual(fixture.snapshotDocs, originalDocs);
});

test('prefetches an empty account array when no documents match', async () => {
  // Given no documents for the signed-in UID
  const fixture = firebaseFixture({ uid: UID });

  // When the Firebase list is prefetched
  await fixture.prefetchAccounts(fixture.queryClient);

  // Then the cache holds an array, not a legacy null value
  assert.deepEqual(
    z.array(accountSchema).parse(fixture.queryClient.getQueryData(cache.accountKeys.all)),
    [],
  );
  assert.equal(fixture.remoteCalls, 0);
});

test('retains the SDK read error in query state without falling back to remote', async () => {
  // Given a Firebase read failure and remote access guarded by a throwing fetch
  const readError = new Error('synthetic SDK read failure');
  const fixture = firebaseFixture({ uid: UID, readError });

  // When prefetchQuery swallows the rejected query promise by contract
  await fixture.prefetchAccounts(fixture.queryClient);

  // Then the original SDK error remains observable and no remote call was made
  const state = fixture.queryClient.getQueryState(cache.accountKeys.all);
  assert.equal(state?.status, 'error');
  assert.strictEqual(state.error, readError);
  assert.equal(fixture.remoteCalls, 0);
});

test('rejects a missing auth UID before any Firestore or remote I/O', async () => {
  // Given no authenticated user
  const fixture = firebaseFixture({ uid: undefined });

  // When prefetchAccounts is requested
  await fixture.prefetchAccounts(fixture.queryClient);

  // Then the identity error is cached and neither transport is contacted
  const state = fixture.queryClient.getQueryState(cache.accountKeys.all);
  assert.equal(state?.status, 'error');
  assert.ok(state.error instanceof client.AccountIdentityError);
  assert.equal(state.error.reason, 'missing');
  assert.equal(fixture.sdkCalls, 0);
  assert.equal(fixture.remoteCalls, 0);
});
