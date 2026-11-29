import { describe, expect, it } from 'vitest';

import {
  CARRIED_HEAD,
  CARRIED_LINE,
  HEAD_PLACE_COUNTS,
  HEAD_PLACES,
  LINE_PLACE_COUNTS,
  LINE_PLACES,
  PLACED_HEAD_FIELDS,
  PLACED_LINE_FIELDS,
} from '../../client/pages/accounting/journal/placement.js';
import { editedCells } from '../../client/pages/accounting/journal/edited.js';
import {
  startOf,
  totalsOf,
} from '../../client/pages/accounting/journal/lines-spec.js';
import { createJournalEntryType } from '../../server/accounting/journal-entry.js';

// Where every stage-1 field of the journal entry stands (so-va-thanh-toan.md 4.1 and 4.2): the counts are the design's own, and the
// union of the places is the server's field list, so a column added on the server cannot be left without a place.

const type = createJournalEntryType(() => ({}) as never);

describe('journal entry screen covers every stage-1 field', () => {
  it('4.1: each group holds the number of fields the design counts (company is no column here)', () => {
    for (const [group, count] of Object.entries(HEAD_PLACE_COUNTS))
      expect([
        group,
        HEAD_PLACES[group as keyof typeof HEAD_PLACES].length,
      ]).toEqual([group, count]);
    expect(PLACED_HEAD_FIELDS).toHaveLength(25);
  });

  it('4.2: 5 columns, 6 typed, 3 read only, 5 system', () => {
    for (const [group, count] of Object.entries(LINE_PLACE_COUNTS))
      expect([
        group,
        LINE_PLACES[group as keyof typeof LINE_PLACES].length,
      ]).toEqual([group, count]);
    expect(PLACED_LINE_FIELDS).toHaveLength(19);
  });

  it('the head: every server field has a place, and the screen invents none', () => {
    const placed = new Set<string>([...PLACED_HEAD_FIELDS, ...CARRIED_HEAD]);
    const server = Object.keys(type.fields);
    expect(server.filter((name) => !placed.has(name))).toEqual([]);
    expect(
      [...placed].filter(
        (name) => name !== 'accounts' && !server.includes(name),
      ),
    ).toEqual([]);
  });

  it('the lines: every server field has a place, and the screen invents none', () => {
    const placed = new Set<string>([...PLACED_LINE_FIELDS, ...CARRIED_LINE]);
    const server = Object.keys(type.lines[0].fields);
    expect(server.filter((name) => !placed.has(name))).toEqual([]);
    expect([...placed].filter((name) => !server.includes(name))).toEqual([]);
  });
});

describe('the balance and the edited count', () => {
  const row = (key: string, side: 'debit' | 'credit', amount: string) => ({
    key,
    values: {
      account: 'a',
      [side === 'debit' ? 'debitInAccountCurrency' : 'creditInAccountCurrency']:
        amount,
    },
  });

  it('a new line carries the difference on the side that is short', () => {
    expect(startOf([row('1', 'debit', '1000')])).toEqual({
      creditInAccountCurrency: '1000',
    });
    expect(startOf([row('1', 'credit', '250.5')])).toEqual({
      debitInAccountCurrency: '250.5',
    });
    expect(startOf([row('1', 'debit', '5'), row('2', 'credit', '5')])).toEqual(
      {},
    );
    expect(
      totalsOf([row('1', 'debit', '0.1'), row('2', 'credit', '0.1')])
        .difference,
    ).toBe(0);
  });

  it('a new form is not edited by its defaults, a typed cell is, a saved 0 side is not', () => {
    const base = {
      values: {
        postingDate: '2026-11-29',
        voucherType: 'journalEntry',
        title: 'x',
      },
      lines: {
        accounts: [
          {
            key: 'k',
            values: {
              account: 'a',
              debitInAccountCurrency: '10',
              creditInAccountCurrency: '0',
            },
          },
        ],
      },
    };
    expect(editedCells(base, base)).toBe(0);
    const sameButBlank = {
      ...base,
      lines: {
        accounts: [
          {
            key: 'k',
            values: {
              account: 'a',
              debitInAccountCurrency: '10',
              creditInAccountCurrency: '',
            },
          },
        ],
      },
    };
    expect(editedCells(base, sameButBlank)).toBe(0);
    expect(
      editedCells(base, {
        ...base,
        values: { ...base.values, title: 'y', userRemark: 'a' },
      }),
    ).toBe(1);
    expect(
      editedCells(base, {
        ...base,
        lines: {
          accounts: [
            ...base.lines.accounts,
            { key: 'n', values: { account: 'b' } },
          ],
        },
      }),
    ).toBe(1);
  });
});
