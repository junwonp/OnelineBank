import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';

export interface AccountInput {
  readonly name: string;
  readonly bank: string;
  readonly account: string;
}
export interface Account extends AccountInput {
  readonly id: string;
  readonly uid: string;
}

@Injectable()
export class AccountsService {
  private records: readonly Account[] = [];

  create(uid: string, input: AccountInput): Account {
    const record = {
      name: input.name,
      bank: input.bank,
      account: input.account,
      uid,
      id: randomUUID(),
    };
    this.records = [...this.records, record];
    return { ...record };
  }

  list(uid: string): readonly Account[] {
    return this.records
      .filter((record) => record.uid === uid)
      .map((record) => ({ ...record }))
      .sort((a, b) => lexical(a.name, b.name) || lexical(a.id, b.id));
  }

  find(uid: string, id: string): Account {
    const record = this.records.find((item) => item.uid === uid && item.id === id);
    if (!record) throw new NotFoundException();
    return { ...record };
  }

  update(uid: string, id: string, input: Partial<AccountInput>): Account {
    const current = this.find(uid, id);
    const updated = {
      ...current,
      name: input.name ?? current.name,
      bank: input.bank ?? current.bank,
      account: input.account ?? current.account,
    };
    this.records = this.records.map((record) => (record.id === id ? updated : record));
    return { ...updated };
  }

  remove(uid: string, id: string): void {
    this.find(uid, id);
    this.records = this.records.filter((record) => record.id !== id);
  }
}

function lexical(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
