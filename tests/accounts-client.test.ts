import assert from 'node:assert/strict';
import test from 'node:test';

import { accountKeys } from '../features/accounts/api/cache';
import { type AccountTransport, createAccountsClient } from '../features/accounts/api/client';
import { getAccountsConfig } from '../features/accounts/api/config';

const account = {
  id: 'id-a',
  uid: 'synthetic-uid',
  name: 'Alpha',
  bank: 'Demo Bank',
  account: '00000000',
};

test('keeps the existing list and per-user query keys', () => {
  // Given the public account keys
  // When a list and a user detail are addressed
  const list = accountKeys.all;
  const detail = accountKeys.detail('synthetic-uid');

  // Then existing consumers can continue using the same cache keys
  assert.deepEqual(list, ['account']);
  assert.deepEqual(detail, ['account', 'synthetic-uid']);
});

test('uses Firebase by default without contacting Nest', async () => {
  // Given both transports and an authenticated synthetic UID
  let called = '';
  const firebase: AccountTransport = {
    list: async (uid) => {
      called = `firebase:${uid}`;
      return [account];
    },
    create: async () => account,
  };
  const remote: AccountTransport = {
    list: async () => {
      called = 'remote';
      return [];
    },
    create: async () => account,
  };
  const client = createAccountsClient(getAccountsConfig(undefined, undefined), () => account.uid, {
    firebase,
    remote,
  });

  // When the list is loaded
  const result = await client.list();

  // Then only Firebase handles it
  assert.equal(called, `firebase:${account.uid}`);
  assert.deepEqual(result, [account]);
});

test('does not fall back to Firebase when the selected remote transport fails', async () => {
  // Given a failing remote transport
  let firebaseCalls = 0;
  const failure = new Error('synthetic network failure');
  const client = createAccountsClient(getAccountsConfig('1', undefined), () => account.uid, {
    firebase: {
      list: async () => {
        firebaseCalls += 1;
        return [account];
      },
      create: async () => {
        firebaseCalls += 1;
        return account;
      },
    },
    remote: {
      list: async () => {
        throw failure;
      },
      create: async () => {
        throw failure;
      },
    },
  });

  // When a list request fails
  await assert.rejects(client.list(), (error: unknown) => error === failure);

  // Then no other transport was contacted
  assert.equal(firebaseCalls, 0);
});

test('does not fall back to Firebase when a remote create fails', async () => {
  // Given a failing remote create and an available Firebase transport
  let firebaseCalls = 0;
  const failure = new Error('synthetic network failure');
  const client = createAccountsClient(getAccountsConfig('1', undefined), () => account.uid, {
    firebase: {
      list: async () => [],
      create: async () => {
        firebaseCalls += 1;
        return account;
      },
    },
    remote: {
      list: async () => [],
      create: async () => {
        throw failure;
      },
    },
  });

  // When the create request fails
  await assert.rejects(
    client.create({ name: account.name, bank: account.bank, account: account.account }),
    (error: unknown) => error === failure,
  );

  // Then Firebase was not contacted
  assert.equal(firebaseCalls, 0);
});

test('rejects missing UID before invoking either transport', async () => {
  // Given no current Firebase user
  let calls = 0;
  const transport: AccountTransport = {
    list: async () => {
      calls += 1;
      return [];
    },
    create: async () => {
      calls += 1;
      return account;
    },
  };
  const client = createAccountsClient(getAccountsConfig('1', undefined), () => undefined, {
    firebase: transport,
    remote: transport,
  });

  // When either operation is attempted
  await assert.rejects(client.list(), /User not authenticated/);
  await assert.rejects(
    client.create({ name: 'Alpha', bank: 'Demo Bank', account: '00000000' }),
    /User not authenticated/,
  );

  // Then no request leaves the app
  assert.equal(calls, 0);
});

test('rejects a response after the current UID changes', async () => {
  // Given a request which completes after the active user changes
  let uid = account.uid;
  const transport: AccountTransport = {
    list: async () => {
      uid = 'another-uid';
      return [account];
    },
    create: async () => account,
  };
  const client = createAccountsClient(getAccountsConfig('1', undefined), () => uid, {
    firebase: transport,
    remote: transport,
  });

  // When the response arrives
  // Then it cannot populate the new user's cache
  await assert.rejects(client.list(), /User changed during account request/);
});

test('rejects a created account after the current UID changes', async () => {
  // Given a create request that completes after the active user changes
  let uid = account.uid;
  const transport: AccountTransport = {
    list: async () => [],
    create: async () => {
      uid = 'another-uid';
      return account;
    },
  };
  const client = createAccountsClient(getAccountsConfig('1', undefined), () => uid, {
    firebase: transport,
    remote: transport,
  });

  // When the create response arrives
  // Then it cannot populate the new user's cache
  await assert.rejects(
    client.create({ name: account.name, bank: account.bank, account: account.account }),
    /User changed during account request/,
  );
});
