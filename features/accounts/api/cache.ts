import type { Account } from './index';

export const accountKeys = {
  all: ['account'] as const,
  detail: (userId: string) => [...accountKeys.all, userId] as const,
};

export function sortAccounts(accounts: readonly Account[]): Account[] {
  return [...accounts].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}

export function upsertAccount(
  previous: readonly Account[] | null | undefined,
  account: Account,
): Account[] {
  return sortAccounts([...(previous ?? []).filter(({ id }) => id !== account.id), account]);
}
