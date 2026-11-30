import { describe, expect, it } from 'vitest';

import {
  editedCells,
  overAllocated,
  preselected,
  FILTER_DELAY_MS,
} from '../../client/pages/accounting/payments/allocation.js';
import type { Outstanding } from '../../client/pages/accounting/payments/calc.js';
import { HEAD_SURFACE } from '../../client/pages/accounting/payments/kinds.js';
import {
  CARRIED_DEDUCTION,
  CARRIED_HEAD,
  CARRIED_REFERENCE,
  CARRIED_TAX,
  DEDUCTION_PLACES,
  HEAD_PLACE_COUNTS,
  HEAD_PLACES,
  PLACED_HEAD_FIELDS,
  REFERENCE_PLACES,
  TAX_PLACES,
} from '../../client/pages/accounting/payments/placement.js';
import {
  PAYMENT_DEDUCTION_FIELDS,
  PAYMENT_HEADER_FIELDS,
  PAYMENT_REFERENCE_FIELDS,
  PAYMENT_TAX_FIELDS,
} from '../../server/accounting/payment-fields.js';

/** The payment document screen places every stage-1 field (so-va-thanh-toan.md 3.1 to 3.4), and its allocation helpers. */

const doc = (
  id: string,
  dueDate: string | null,
  outstanding: number,
): Outstanding => ({
  type: 'salesInvoice',
  id,
  number: id,
  dueDate,
  total: outstanding,
  outstanding,
  billNo: '',
  account: '',
  postingDate: null,
});

describe('payment screen covers every stage-1 field', () => {
  it('each group holds the number of fields the design counts', () => {
    for (const [group, count] of Object.entries(HEAD_PLACE_COUNTS))
      expect([
        group,
        HEAD_PLACES[group as keyof typeof HEAD_PLACES].length,
      ]).toEqual([group, count]);
  });

  it('the head: every server field has a place, and the screen invents none', () => {
    const placed = new Set<string>([...PLACED_HEAD_FIELDS, ...CARRIED_HEAD]);
    const server = Object.keys(PAYMENT_HEADER_FIELDS).filter(
      (name) => name !== 'company',
    );
    expect(server.filter((name) => !placed.has(name))).toEqual([]);
    const tables = ['references', 'deductions', 'taxes'];
    expect(
      [...placed].filter(
        (name) => !server.includes(name) && !tables.includes(name),
      ),
    ).toEqual([]);
    const surface = new Set<string>(Object.values(HEAD_SURFACE).flat());
    expect(server.filter((name) => !surface.has(name))).toEqual([]);
  });

  it('the three line tables place every server column', () => {
    const referenceNames = Object.keys(PAYMENT_REFERENCE_FIELDS);
    const placedReferences = new Set<string>([
      ...REFERENCE_PLACES.columns,
      ...REFERENCE_PLACES.expansion,
      ...REFERENCE_PLACES.system,
      ...CARRIED_REFERENCE,
    ]);
    expect(
      referenceNames.filter((name) => !placedReferences.has(name)),
    ).toEqual([]);
    const deductions = new Set<string>([
      ...DEDUCTION_PLACES.columns,
      'isExchangeGainLoss',
      ...CARRIED_DEDUCTION,
    ]);
    expect(
      Object.keys(PAYMENT_DEDUCTION_FIELDS).filter(
        (name) => !deductions.has(name),
      ),
    ).toEqual([]);
    const taxes = new Set<string>([
      ...TAX_PLACES.columns,
      ...TAX_PLACES.expansion,
      ...TAX_PLACES.system,
      ...CARRIED_TAX,
    ]);
    expect(
      Object.keys(PAYMENT_TAX_FIELDS).filter((name) => !taxes.has(name)),
    ).toEqual([]);
  });
});

describe('allocation helpers', () => {
  const documents = [
    doc('late', '2026-12-30', 400),
    doc('early', '2026-11-01', 300),
    doc('middle', '2026-12-01', 500),
  ];

  it('spreads the amount over the oldest due first, only as many as it needs', () => {
    expect([...preselected(documents, 500, true)].sort()).toEqual([
      'early',
      'middle',
    ]);
    expect([...preselected(documents, 250, true)]).toEqual(['early']);
  });

  it('selects nothing without an amount or with the spread off', () => {
    expect(preselected(documents, 0, true).size).toBe(0);
    expect(preselected(documents, 500, false).size).toBe(0);
  });

  it('a row never takes more than its document owes', () => {
    const row = (owed: string, taken: string) => ({
      key: 'r',
      values: { outstandingAmount: owed, allocatedAmount: taken },
    });
    expect(overAllocated(row('100', '150'))).toBe(100);
    expect(overAllocated(row('100', '100'))).toBeUndefined();
    expect(overAllocated(row('-50', '50'))).toBeUndefined();
  });

  it('the filter waits a third of a second after the last key', () => {
    expect(FILTER_DELAY_MS).toBe(300);
  });

  it('counts a changed cell once and ignores what the engine derives', () => {
    const base = { values: { paidAmount: '10' }, lines: {} };
    expect(editedCells(base, base)).toBe(0);
    expect(editedCells(base, { values: { paidAmount: '20' }, lines: {} })).toBe(
      1,
    );
    expect(
      editedCells(base, {
        values: { paidAmount: '10', differenceAmount: '5' },
        lines: {},
      }),
    ).toBe(0);
  });
});
