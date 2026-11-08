import assert from 'node:assert/strict';
import test from 'node:test';

import { getAccountsConfig } from '../features/accounts/api/config';

test('defaults to Firebase and the local API when the flag is absent', () => {
  // Given an unset feature flag and URL
  // When the account backend is configured
  const config = getAccountsConfig(undefined, undefined);

  // Then Firebase remains the active backend with a versioned snapshot key
  assert.equal(config.useRemote, false);
  assert.equal(config.apiUrl, 'http://localhost:3000');
  assert.equal(config.buster, 'accounts-v1:firebase');
});

test('only the exact opt-in selects the remote backend', () => {
  // Given other truthy-looking flag values
  // When the account backend is configured
  const configs = ['true', '0', ' 1', ''].map((flag) => getAccountsConfig(flag, undefined));

  // Then none selects Nest
  assert.ok(configs.every((config) => !config.useRemote));
});

test('normalizes a trailing slash and keys remote snapshots by URL', () => {
  // Given two spellings of the same endpoint and a different endpoint
  const base = getAccountsConfig('1', 'http://127.0.0.1:3001');
  // When the remote backend is configured
  const trailing = getAccountsConfig('1', 'http://127.0.0.1:3001///');
  const changed = getAccountsConfig('1', 'http://127.0.0.1:3002');

  // Then an equivalent URL reuses its snapshot but another backend cannot hydrate it
  assert.equal(trailing.apiUrl, base.apiUrl);
  assert.equal(trailing.buster, base.buster);
  assert.notEqual(changed.buster, base.buster);
  assert.notEqual(base.buster, getAccountsConfig(undefined, undefined).buster);
});

test('rejects invalid, relative, or non-HTTP remote URLs', () => {
  // Given invalid URL classes
  const urls = [
    '',
    '/accounts',
    'api.example.com',
    'http://',
    'http://localhost:99999',
    'ftp://example.com',
    'file:///accounts',
  ];

  // When remote mode is enabled
  // Then none can become a fetch base URL
  for (const url of urls) {
    assert.throws(() => getAccountsConfig('1', url), TypeError);
  }
});

test('rejects credentials, query, and fragment in remote URLs', () => {
  // Given URLs carrying forbidden components
  const urls = [
    'https://user@example.com',
    'https://example.com?limit=1',
    'https://example.com#section',
    'https://example.com?',
    'https://example.com#',
  ];

  // When the remote backend is configured
  // Then no identity or unexpected request suffix is accepted
  for (const url of urls) {
    assert.throws(() => getAccountsConfig('1', url), TypeError);
  }
});

test('accepts an HTTPS API path and trims its trailing slash', () => {
  // Given a valid HTTPS base URL
  // When the remote backend is configured
  const config = getAccountsConfig('1', 'https://api.example.com/v1///');

  // Then the account path can be appended exactly once
  assert.equal(config.apiUrl, 'https://api.example.com/v1');
});

test('does not validate an unused URL when Firebase is selected', () => {
  // Given an invalid remote URL but no opt-in
  // When Firebase remains active
  const config = getAccountsConfig(undefined, 'not a URL');

  // Then rollback can still start
  assert.equal(config.useRemote, false);
  assert.equal(config.buster, 'accounts-v1:firebase');
});
