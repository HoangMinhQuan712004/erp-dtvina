// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { blankAccountsWhenClosed } from '../../server/print/stock-print.js';

/** Form 02 - VT keeps its "Nợ … Có …" line with nothing written while Kế toán is off, and the accounts while it is on. */
describe('02 - VT accounts when Kế toán is off', () => {
  const figures = () => ({ vt: { debit: '632', credit: '156', rows: [] as unknown[] } });

  it('blanks the debit and the credit when accounting is closed', () => {
    const made = figures();
    blankAccountsWhenClosed(made, new Set(['accounting']));
    expect(made.vt.debit).toBe('');
    expect(made.vt.credit).toBe('');
  });

  it('leaves the accounts while accounting is on, and a form with no such line', () => {
    const on = figures();
    blankAccountsWhenClosed(on, new Set(['purchasing']));
    expect(on.vt).toMatchObject({ debit: '632', credit: '156' });
    const none = { vt: { rows: [] as unknown[] } };
    blankAccountsWhenClosed(none, new Set(['accounting']));
    expect(none.vt).toEqual({ rows: [] });
    blankAccountsWhenClosed({}, undefined);
  });
});
