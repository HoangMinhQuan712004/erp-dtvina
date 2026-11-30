import { describe, expect, it } from 'vitest';

import {
  companyBankAccount,
  partyBankAccount,
} from '../../client/pages/accounting/payments/bank-defaults';

// bank_account.py 114 to 144: the order ERPNext picks the bank accounts of a payment.
describe('company bank account of a payment', () => {
  const rows = [
    {
      id: 'off',
      isCompanyAccount: true,
      isDefaultAccount: true,
      active: false,
    },
    { id: 'plain', isCompanyAccount: true, isDefaultAccount: false },
    { id: 'default', isCompanyAccount: true, isDefaultAccount: true },
    { id: 'party', isCompanyAccount: false, isDefaultAccount: true },
  ];

  it('takes the account the party names while it is in use', () => {
    expect(companyBankAccount({ id: 'plain' }, rows)).toBe('plain');
  });

  it('falls back to the default company account when the party names none', () => {
    expect(companyBankAccount(undefined, rows)).toBe('default');
  });

  it('falls back when the account the party names is switched off', () => {
    expect(companyBankAccount({ id: 'off', active: false }, rows)).toBe(
      'default',
    );
  });

  it('answers nothing when there is no default company account', () => {
    expect(companyBankAccount(undefined, [rows[0]!, rows[1]!, rows[3]!])).toBe(
      undefined,
    );
  });
});

describe('bank account of the party', () => {
  const rows = [
    { id: 'a', partyType: 'customer', party: 'c1', isDefaultAccount: false },
    { id: 'b', partyType: 'customer', party: 'c1', isDefaultAccount: true },
    {
      id: 'c',
      partyType: 'supplier',
      party: 'c1',
      isDefaultAccount: true,
    },
    {
      id: 'd',
      partyType: 'customer',
      party: 'c1',
      isDefaultAccount: true,
      active: false,
    },
  ];

  it('is the default one of that party type and party, in use', () => {
    expect(partyBankAccount(rows, 'customer', 'c1')).toBe('b');
    expect(partyBankAccount(rows, 'supplier', 'c1')).toBe('c');
    expect(partyBankAccount(rows, 'customer', 'c2')).toBeUndefined();
  });
});
