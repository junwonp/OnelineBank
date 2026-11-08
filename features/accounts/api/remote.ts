import { z } from 'zod';

import type { AccountTransport } from './client';

const accountSchema = z.object({
  id: z.string().min(1),
  uid: z.string().min(1),
  name: z.string(),
  bank: z.string(),
  account: z.string(),
});

const errorSchema = z.object({
  statusCode: z.number(),
  code: z.string(),
  message: z.string(),
  path: z.string(),
  timestamp: z.string(),
});

export class AccountsHttpError extends Error {
  readonly name = 'AccountsHttpError';
  readonly statusCode: number;
  readonly code: string;
  readonly path?: string;
  readonly timestamp?: string;

  constructor(envelope: {
    readonly statusCode: number;
    readonly code: string;
    readonly message: string;
    readonly path?: string;
    readonly timestamp?: string;
  }) {
    super(envelope.message);
    this.statusCode = envelope.statusCode;
    this.code = envelope.code;
    this.path = envelope.path;
    this.timestamp = envelope.timestamp;
  }
}

export function createRemoteAccounts(apiUrl: string, fetcher: typeof fetch): AccountTransport {
  async function request(uid: string, init: RequestInit): Promise<unknown> {
    const headers = new Headers(init.headers);
    headers.set('x-demo-uid', uid);

    const response = await fetcher(`${apiUrl}/accounts`, { ...init, headers });
    if (!response.ok) {
      const genericError = new AccountsHttpError({
        statusCode: response.status,
        code: 'HTTP_ERROR',
        message: `Accounts request failed (HTTP ${response.status})`,
      });
      let errorBody: unknown;
      try {
        errorBody = await response.json();
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') throw error;
        throw genericError;
      }

      const parsed = errorSchema.safeParse(errorBody);
      throw parsed.success ? new AccountsHttpError(parsed.data) : genericError;
    }

    const body: unknown = await response.json();
    return body;
  }

  return {
    list: async (uid, signal) => {
      const scopedAccount = accountSchema.refine((account) => account.uid === uid, {
        path: ['uid'],
      });
      const body = await request(uid, { method: 'GET', signal });
      return z.array(scopedAccount).parse(body);
    },
    create: async (uid, input) => {
      const scopedAccount = accountSchema.refine((account) => account.uid === uid, {
        path: ['uid'],
      });
      return scopedAccount.parse(
        await request(uid, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name: input.name,
            bank: input.bank,
            account: input.account,
          }),
        }),
      );
    },
  };
}
