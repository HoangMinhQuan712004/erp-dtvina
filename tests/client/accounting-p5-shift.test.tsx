// P5: the shift allocation screen (asset_shift_allocation.js, `depends_on: eval:!doc.__islocal` on the table):
//   - a new document shows no table, only the line that says the schedule is filled at the first save;
//   - once saved and still a draft, each period that has no entry has a shift to pick;
//   - an approved or cancelled document (the screen is read only) shows the table as text, with no picker and no save bar.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { ShiftFields } from '../../client/pages/accounting/assets/shift-fields.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const field = (name: string, type: string, extra: Record<string, unknown> = {}) => ({
  name,
  type,
  title: `accounting.assetShiftAllocation.fields.${name}`,
  common: false,
  filterable: false,
  searchable: false,
  ...extra,
});

const description = {
  key: 'assetShiftAllocation',
  kind: 'document',
  title: 'accounting.assetShiftAllocation.title',
  subsystem: 'accounting',
  tone: 'green',
  statuses: [],
  fields: [
    field('asset', 'string', { required: true }),
    field('financeBook', 'catalog', { catalog: 'financeBook' }),
  ],
  lines: [
    {
      key: 'depreciationSchedule',
      title: 'accounting.assetShiftAllocation.lines.depreciationSchedule',
      fields: [
        field('scheduleDate', 'date'),
        field('depreciationAmount', 'decimal'),
        field('accumulatedDepreciationAmount', 'decimal'),
        field('shift', 'catalog', { catalog: 'assetShiftFactor' }),
        field('journalEntry', 'string'),
      ],
    },
  ],
} as unknown as DocumentTypeDescription;

const draft: CatalogDraft = {
  values: { asset: 'a1' },
  lines: {
    depreciationSchedule: [
      {
        key: 'r1',
        values: {
          scheduleDate: '2026-01-31',
          depreciationAmount: '1000000',
          accumulatedDepreciationAmount: '1000000',
          shift: 'sf-1',
          journalEntry: 'je-1',
        },
      },
      {
        key: 'r2',
        values: {
          scheduleDate: '2026-02-28',
          depreciationAmount: '1000000',
          accumulatedDepreciationAmount: '2000000',
          shift: 'sf-1',
          journalEntry: '',
        },
      },
    ],
  },
} as unknown as CatalogDraft;

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  return new Response(null, { status: 404 });
});

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

const props = {
  description,
  problems: {},
  idPrefix: 's',
  refs: { assetShiftFactor: { 'sf-1': { name: 'Ca đêm' } } },
} as const;

describe('the shift allocation screen', () => {
  it('shows no table before the first save, only the line that says why', async () => {
    await show(
      <ShiftFields
        {...props}
        draft={{ values: { asset: '' }, lines: {} } as unknown as CatalogDraft}
        onChange={() => undefined}
      />,
    );
    expect(await screen.findByText(enUS.accounting.assetShiftScreen.firstSave)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('2026-01-31')).not.toBeInTheDocument();
  });

  it('shows the table once saved: a picker for the period with no entry, text for the booked one', async () => {
    await show(
      <ShiftFields {...props} draft={draft} recordId='doc-1' onChange={() => undefined} />,
    );
    expect(await screen.findAllByText(/Ca đêm|Night/u)).not.toHaveLength(0);
    expect(screen.queryByText(enUS.accounting.assetShiftScreen.firstSave)).not.toBeInTheDocument();
    // One picker only: the booked period (journalEntry set) reads as text.
    const shiftLabel = enUS.accounting.assetShiftAllocation.fields.shift;
    expect(screen.getAllByRole('combobox', { name: shiftLabel })).toHaveLength(1);
  });

  it('reads as text, with no picker, once approved or cancelled (no onChange)', async () => {
    await show(<ShiftFields {...props} draft={draft} recordId='doc-1' />);
    expect(await screen.findAllByText('Ca đêm')).toHaveLength(2);
    expect(
      screen.queryByRole('combobox', { name: enUS.accounting.assetShiftAllocation.fields.shift }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(enUS.accounting.assetShiftScreen.firstSave)).not.toBeInTheDocument();
  });
});
