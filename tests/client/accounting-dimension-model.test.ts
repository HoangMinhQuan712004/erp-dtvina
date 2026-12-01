// The pure parts of the B11 screens: the report filters of dimensions and projects, the total of an allocation, and what a change in
// a dimension form does to the rest of it.
import { describe, expect, it, vi } from 'vitest';

// The dimensions the screen knows (its first read of them names them): the URL carries one list per `fieldname`.
vi.mock('../../client/pages/accounting/dimensions/use-dimensions.js', () => ({
  knownDimensionFieldnames: () => ['department', 'region'],
  useDimensions: () => ({ active: [], enabled: true, ready: true, isCell: () => false }),
}));

import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { afterSet } from '../../client/pages/catalogs/form-derive.js';
import { percentTotal } from '../../client/pages/accounting/allocation/total.js';
import {
  dimensionFilterCount,
  dimensionQuery,
  readDimensionFilters,
} from '../../client/pages/accounting/reports/dimension-filters.js';
import {
  ledgerQuery,
  readLedgerFilters,
  readTrialFilters,
  trialQuery,
} from '../../client/pages/accounting/reports/model.js';
import { readAgingFilters, agingQuery } from '../../client/pages/accounting/reports/aging-model.js';
import { readTaxFilters, taxQuery } from '../../client/pages/accounting/reports/tax-model.js';

const url = (text: string) => new URLSearchParams(text);

describe('the project and dimension filters of the reports', () => {
  it('read from the URL and go to every report request under the same names', () => {
    const params = url('projects=p1,p2&department=d1&region=d3');
    const filters = readDimensionFilters(params);
    expect(filters.projects).toEqual(['p1', 'p2']);
    expect(filters.dimensions.department).toEqual(['d1']);
    expect(filters.dimensions.other).toBeUndefined();
    expect(dimensionQuery(filters)).toEqual({
      projects: 'p1,p2',
      department: 'd1',
      region: 'd3',
    });
    expect(dimensionFilterCount(filters)).toBe(3);
    const expected = { projects: 'p1,p2', department: 'd1', region: 'd3' };
    expect(ledgerQuery(readLedgerFilters(params, 'generalLedger'), 'generalLedger')).toMatchObject(expected);
    expect(trialQuery(readTrialFilters(params))).toMatchObject(expected);
    expect(agingQuery(readAgingFilters(params, 'receivable'))).toMatchObject(expected);
    expect(taxQuery(readTaxFilters(params))).toMatchObject(expected);
  });

  it('send nothing when none is on, and the ledger asks for no dimension columns only when they are turned off', () => {
    const none = url('');
    expect(dimensionQuery(readDimensionFilters(none))).toEqual({});
    expect(ledgerQuery(readLedgerFilters(none, 'generalLedger'), 'generalLedger')).not.toHaveProperty('includeDimensions');
    expect(
      ledgerQuery(readLedgerFilters(url('includeDimensions=0'), 'generalLedger'), 'generalLedger'),
    ).toMatchObject({ includeDimensions: 'false' });
  });
});

describe('the total of a cost centre allocation', () => {
  const row = (percentage: string) => ({ key: percentage, values: { percentage } });
  it('adds the shares to six places and ignores a blank or a word', () => {
    expect(percentTotal([row('60'), row('40')])).toBe(100);
    expect(percentTotal([row('33.333333'), row('66.666667')])).toBe(100);
    expect(percentTotal([row('60'), row(''), row('abc')])).toBe(60);
    expect(percentTotal([])).toBe(0);
  });
});

describe('what a change in a dimension form does to the rest', () => {
  const dimension = CATALOG_CONFIGS.accountingDimension!;
  const filter = CATALOG_CONFIGS.accountingDimensionFilter!;
  it('names a new dimension after the catalog it is made of, and leaves a saved one alone', () => {
    const draft = { values: { documentType: 'warehouse', name: '' }, lines: {} };
    expect(
      afterSet(dimension, draft, 'documentType', { creating: true, title: 'Kho' }).values.name,
    ).toBe('Kho');
    expect(
      afterSet(dimension, draft, 'documentType', { creating: false, title: 'Kho' }).values.name,
    ).toBe('');
  });
  it('starts a filter over when its dimension changes, and clears the values when no restriction is asked', () => {
    const draft = {
      values: { accountingDimension: 'project', applyRestrictionOnValues: 'true', allowOrRestrict: 'allow' },
      lines: { dimensions: [{ key: 'a', values: { dimensionValue: 'x' } }] },
    };
    expect(afterSet(filter, draft, 'accountingDimension', { creating: true }).lines.dimensions).toEqual([]);
    const off = afterSet(
      filter,
      { ...draft, values: { ...draft.values, applyRestrictionOnValues: 'false' } },
      'applyRestrictionOnValues',
      { creating: true },
    );
    expect(off.values.allowOrRestrict).toBe('restrict');
    expect(off.lines.dimensions).toEqual([]);
  });
});
