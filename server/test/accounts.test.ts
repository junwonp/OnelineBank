import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AccountsService } from '../src/accounts.service.js';
import { NotFoundException } from '@nestjs/common';

test('creates a copy with a generated UUID and its demo scope', () => {
  // Given
  const service = new AccountsService();
  const input = { name: 'Fixture', bank: 'Demo', account: '0000123456' };
  // When
  const result = service.create('scope-a', input);
  // Then
  assert.deepEqual(result, { ...input, uid: 'scope-a', id: result.id });
  assert.match(result.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(result, input);
});

test('keeps returned copies isolated from storage and prior versions', () => {
  // Given
  const service = new AccountsService();
  const original = service.create('a', { name: 'Old', bank: 'Demo', account: '0000123456' });
  // When
  const updated = service.update('a', original.id, { name: 'New' });
  Reflect.set(updated, 'bank', 'Changed');
  Reflect.set(original, 'name', 'Changed');
  const list = service.list('a');
  if (list[0]) Reflect.set(list[0], 'name', 'Changed');
  // Then
  assert.equal(service.find('a', original.id).name, 'New');
  assert.equal(service.find('a', original.id).bank, 'Demo');
});

test('sorts names lexically with UUID tie breaking', () => {
  // Given
  const service = new AccountsService();
  const input = { name: 'Z', bank: 'Demo', account: '0000123456' };
  const z = service.create('a', input);
  const a = service.create('a', { ...input, name: 'A' });
  const b = service.create('a', { ...input, name: 'A' });
  // When
  const result = service.list('a');
  // Then
  const ties = [a.id, b.id].sort();
  assert.deepEqual(
    result.map((item) => item.id),
    [...ties, z.id],
  );
  assert.deepEqual(service.list('b'), []);
});

for (const operation of ['find', 'update', 'remove'] as const) {
  test(`hides cross-scope records on ${operation}`, () => {
    // Given
    const service = new AccountsService();
    const saved = service.create('a', { name: 'Demo', bank: 'Demo', account: '0000123456' });
    // When / Then
    assert.throws(() => service[operation]('b', saved.id, { name: 'Other' }), NotFoundException);
  });
}

test('removes only the scoped record', () => {
  // Given
  const service = new AccountsService();
  const saved = service.create('a', { name: 'Demo', bank: 'Demo', account: '0000123456' });
  const retained = service.create('b', saved);
  // When
  service.remove('a', saved.id);
  // Then
  assert.deepEqual(service.list('a'), []);
  assert.deepEqual(service.list('b'), [retained]);
});
