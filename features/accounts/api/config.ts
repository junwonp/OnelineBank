export type AccountsConfig = {
  readonly useRemote: boolean;
  readonly apiUrl: string;
  readonly buster: string;
};

const DEFAULT_API_URL = 'http://localhost:3000';

export function getAccountsConfig(
  flag: string | undefined,
  url: string | undefined,
): AccountsConfig {
  const useRemote = flag === '1';
  const apiUrl = (url ?? DEFAULT_API_URL).replace(/\/+$/, '');

  if (useRemote) {
    let parsed: URL;
    try {
      parsed = new URL(apiUrl);
    } catch (error) {
      if (error instanceof TypeError) throw new TypeError('Invalid accounts API URL');
      throw error;
    }

    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.username ||
      parsed.password ||
      apiUrl.includes('?') ||
      apiUrl.includes('#')
    ) {
      throw new TypeError('Invalid accounts API URL');
    }
  }

  return {
    useRemote,
    apiUrl,
    buster: `accounts-v1:${useRemote ? `remote:${apiUrl}` : 'firebase'}`,
  };
}

export const accountsConfig = getAccountsConfig(
  process.env.EXPO_PUBLIC_USE_REMOTE_ACCOUNTS,
  process.env.EXPO_PUBLIC_API_URL,
);
