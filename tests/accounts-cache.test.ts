import assert from 'node:assert/strict';
import test from 'node:test';

import { sortAccounts, upsertAccount } from '../features/accounts/api/cache';

const first = { id: 'b', uid: 'synthetic-uid', name: 'Alpha', bank: 'Demo Bank', account: '0001' };
const second = { id: 'a', uid: 'synthetic-uid', name: 'Alpha', bank: 'Demo Bank', account: '0002' };
const third = { id: 'c', uid: 'synthetic-uid', name: 'Beta', bank: 'Demo Bank', account: '0003' };

test('makes the first created account visible without cached data', () => {
  // Given no list, or a legacy null list
  // When the first full account is created
  const fromAbsent = upsertAccount(undefined, first);
  const fromNull = upsertAccount(null, first);

  // Then both cache states become an array containing the complete server ID
  assert.deepEqual(fromAbsent, [first]);
  assert.deepEqual(fromNull, [first]);
});

test('sorts by lexical name and ID without mutating the source list', () => {
  // Given records out of order, including equal names
  const original = [third, first, second];

  // When the list is sorted
  const result = sortAccounts(original);

  // Then equal names use ID as a deterministic tiebreaker
  assert.deepEqual(
    result.map(({ id }) => id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    original.map(({ id }) => id),
    ['c', 'b', 'a'],
  );
});

test('replaces a duplicate ID immutably instead of appending another copy', () => {
  // Given an existing account and a newer version of the same ID
  const original = [first, third];
  const revised = { ...first, name: 'Zeta' };

  // When the cache receives the newer account
  const result = upsertAccount(original, revised);

  // Then the ID stays unique and the source remains unchanged
  assert.deepEqual(result, [third, revised]);
  assert.deepEqual(original, [first, third]);
});
