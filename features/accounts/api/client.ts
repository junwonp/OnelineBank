import { sortAccounts } from './cache';
import type { AccountsConfig } from './config';
import type { Account } from './index';

export type CreateAccountInput = Pick<Account, 'name' | 'bank' | 'account'>;

export type AccountTransport = {
  readonly list: (uid: string, signal?: AbortSignal) => Promise<Account[]>;
  readonly create: (uid: string, input: CreateAccountInput) => Promise<Account>;
};

export class AccountIdentityError extends Error {
  readonly name = 'AccountIdentityError';

  constructor(readonly reason: 'missing' | 'changed') {
    super(reason === 'missing' ? 'User not authenticated' : 'User changed during account request');
  }
}

export function createAccountsClient(
  config: AccountsConfig,
  getUid: () => string | undefined,
  transports: { readonly firebase: AccountTransport; readonly remote: AccountTransport },
) {
  const transport = config.useRemote ? transports.remote : transports.firebase;

  async function withCurrentUid<T>(request: (uid: string) => Promise<T>): Promise<T> {
    const uid = getUid();
    if (!uid) throw new AccountIdentityError('missing');

    const result = await request(uid);
    if (getUid() !== uid) throw new AccountIdentityError('changed');
    return result;
  }

  return {
    list: (signal?: AbortSignal) =>
      withCurrentUid(async (uid) => sortAccounts(await transport.list(uid, signal))),
    create: (input: CreateAccountInput) => withCurrentUid((uid) => transport.create(uid, input)),
  };
}
