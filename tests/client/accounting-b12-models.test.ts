import { describe, expect, it } from 'vitest';

import { statusSteps } from '../../client/components/record-page/model';
import { taxSignature } from '../../client/pages/accounting/invoices/engine';
import {
  mergeAction,
  mergeCounts,
  mergeEditable,
  mergeTaskStatus,
  rowQuery,
} from '../../client/pages/accounting/ledger-merge/model';
import {
  canStartRepost,
  filledRows,
  isRetry,
  rowCounts,
  taskStatusOf,
} from '../../client/pages/accounting/repost/model';

const row = (key: string, values: Record<string, string>) => ({ key, values });

describe('the repost model (U11-B12)', () => {
  it('maps the repost state to the progress bar', () => {
    expect(taskStatusOf('queued')).toBe('queued');
    expect(taskStatusOf('inProgress')).toBe('running');
    expect(taskStatusOf('completed')).toBe('completed');
    expect(taskStatusOf('partiallyReposted')).toBe('failed');
    expect(taskStatusOf('cancelled')).toBe('canceled');
  });

  it('offers the run button to an approved repost that has not ended', () => {
    expect(canStartRepost('approved', 'queued')).toBe(true);
    expect(canStartRepost('approved', 'failed')).toBe(true);
    expect(canStartRepost('approved', 'completed')).toBe(false);
    expect(canStartRepost('approved', 'inProgress')).toBe(false);
    expect(canStartRepost('draft', 'queued')).toBe(false);
    expect(isRetry('failed')).toBe(true);
    expect(isRetry('queued')).toBe(false);
  });

  it('counts the rows that are done and the rows that failed, and drops the empty rows on save', () => {
    const rows = [
      row('a', { voucherNo: 'V1', status: 'reposted' }),
      row('b', { voucherNo: 'V2', status: 'failed' }),
      row('c', { voucherNo: ' ' }),
    ];
    expect(rowCounts(rows)).toEqual({ total: 3, done: 2, failed: 1 });
    expect(filledRows(rows).map((item) => item.key)).toEqual(['a', 'b']);
  });
});

describe('the ledger merge model (U11-B12)', () => {
  it('reads the status as the progress bar and the action it allows', () => {
    expect(mergeTaskStatus('pending', false)).toBe('queued');
    expect(mergeTaskStatus('pending', true)).toBe('running');
    expect(mergeTaskStatus('success', true)).toBe('completed');
    expect(mergeAction('pending', false)).toBe('start');
    expect(mergeAction('pending', true)).toBeUndefined();
    expect(mergeAction('partialSuccess', true)).toBe('retry');
    expect(mergeAction('success', true)).toBeUndefined();
  });

  it('keeps a merge editable until it succeeds or starts', () => {
    expect(mergeEditable({ status: 'pending' })).toBe(true);
    expect(mergeEditable({ status: 'pending', mergeStartedAt: 'x' })).toBe(false);
    expect(mergeEditable({ status: 'error' })).toBe(true);
    expect(mergeEditable({ status: 'success' })).toBe(false);
  });

  it('counts merged and failed rows', () => {
    expect(
      mergeCounts([
        row('a', { merged: 'true' }),
        row('b', { error: 'boom' }),
        row('c', {}),
      ]),
    ).toEqual({ total: 3, merged: 1, failed: 1 });
  });

  it('filters the account cell by the target and leaves out the accounts already taken', () => {
    expect(rowQuery({ rootType: 'asset' }, [], 'x')).toBeUndefined();
    const rows = [row('a', { account: 'A1' }), row('b', { account: 'A2' })];
    expect(
      rowQuery({ account: 'T', rootType: 'asset', isGroup: 'false', accountType: 'bank' }, rows, 'a'),
    ).toEqual({ rootType: 'asset', isGroup: 'false', accountType: 'bank', exclude: 'T,A2' });
    expect(rowQuery({ account: 'T', rootType: 'asset', isGroup: 'true', accountType: 'bank' }, [], 'a')).toEqual({
      rootType: 'asset',
      isGroup: 'true',
      exclude: 'T',
    });
  });
});

describe('the steps of a record page follow the type (U11-B12 step 0)', () => {
  const names = (steps: ReturnType<typeof statusSteps>) => steps.map((step) => step.status);
  it('leaves out review and execution for a type that has neither', () => {
    expect(names(statusSteps('approved', [], { review: false, execution: false }))).toEqual(['draft', 'approved']);
  });
  it('keeps a step the document went through', () => {
    const steps = statusSteps('approved', [{ from: 'review', to: 'approved' } as never], {
      review: false,
      execution: false,
    });
    expect(names(steps)).toContain('review');
  });
  it('keeps every step when nothing is said', () => {
    expect(names(statusSteps('draft'))).toContain('active');
  });
});

describe('the tax signature (U11-B12)', () => {
  it('changes with a hand edit of the rate and not with the computed amounts', () => {
    const base = row('t', { chargeType: 'onNetTotal', accountHead: 'VAT', rate: '10', taxAmount: '5' });
    const same = row('t', { chargeType: 'onNetTotal', accountHead: 'VAT', rate: '10', taxAmount: '99' });
    const edited = row('t', { chargeType: 'onNetTotal', accountHead: 'VAT', rate: '8', taxAmount: '5' });
    expect(taxSignature([base])).toBe(taxSignature([same]));
    expect(taxSignature([base])).not.toBe(taxSignature([edited]));
  });
});
