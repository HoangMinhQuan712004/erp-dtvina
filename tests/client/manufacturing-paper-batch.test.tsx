// Chạy thử qt-mold mục 2: the papers of a work order had no Lô column and answered with "entries.0.batchNo: …".
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { PaperFields } from '../../client/pages/manufacturing/paper/fields.js';
import { followHeadWarehouse } from '../../client/pages/manufacturing/paper/model.js';
import { paperProblems } from '../../client/pages/manufacturing/paper/problems.js';
import { draftOf } from '../../client/pages/catalogs/form-model.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

describe('where a ledger refusal of an entry lands on the paper', () => {
  it('puts an issue entry on the row it came from', () => {
    expect(
      paperProblems({ 'entries.1.batchNo': 'pick a lot' }, 'manufactureConsumption', 2),
    ).toEqual({ 'lines.items.1.batchNo': 'pick a lot' });
  });

  it('halves the index of a transfer, which makes two entries a row', () => {
    expect(
      paperProblems({ 'entries.3.batchNo': 'pick a lot' }, 'manufactureTransfer', 2),
    ).toEqual({ 'lines.items.1.batchNo': 'pick a lot' });
  });

  it('puts the finished good of an entry on the head', () => {
    expect(
      paperProblems(
        { 'entries.2.batchNo': 'name a lot', 'entries.2.expiryDate': 'needs a day' },
        'manufactureEntry',
        2,
      ),
    ).toEqual({ batchNo: 'name a lot', expiryDate: 'needs a day' });
  });

  // qt-mold re-check, item 5: the server answers a row of the paper by `items.0.…`, which read as a raw path.
  it('puts the paper own row answer on the row, named in words', () => {
    expect(
      paperProblems(
        { 'items.0.sourceWarehouseId': 'Each row needs a warehouse.' },
        'manufactureTransfer',
        1,
      ),
    ).toEqual({ 'lines.items.0.sourceWarehouseId': 'Each row needs a warehouse.' });
  });

  it('leaves other paths alone', () => {
    expect(paperProblems({ itemId: 'x' }, 'manufactureEntry', 1)).toEqual({ itemId: 'x' });
  });
});

describe('the warehouse of the head', () => {
  it('is the warehouse of every row, as ERPNext set_warehouse does', () => {
    const draft = {
      values: { fromWarehouseId: '' },
      lines: {
        items: [
          { key: 'a', values: { itemId: 'x', sourceWarehouseId: '' } },
          { key: 'b', values: { itemId: 'y', sourceWarehouseId: 'old' } },
        ],
      },
    };
    const next = followHeadWarehouse(draft, 'items', 'fromWarehouseId', 'sourceWarehouseId', 'wh-1');
    expect(next.values.fromWarehouseId).toBe('wh-1');
    expect(next.lines.items?.map((row) => row.values.sourceWarehouseId)).toEqual(['wh-1', 'wh-1']);
    expect(next.lines.items?.[1]?.values.itemId).toBe('y');
  });
});

const field = (name: string, type: DescribedField['type']): DescribedField => ({
  name,
  type,
  title: `manufacturing.manufactureConsumption.fields.${name}`,
  common: false,
  required: false,
  filterable: false,
  searchable: false,
});

const description: DocumentTypeDescription = {
  key: 'manufactureConsumption',
  kind: 'document',
  title: 'manufacturingScreens.paper.title',
  subsystem: 'manufacturing',
  statuses: [],
  fields: [field('workOrderId', 'string'), field('fromWarehouseId', 'string')],
  lines: [
    {
      key: 'items',
      title: 'Items',
      fields: [field('itemId', 'string'), field('qty', 'decimal'), field('batchNo', 'string')],
    },
  ],
};

describe('the rows of an issue paper', () => {
  it('draw a Lot column for an item kept by lot', async () => {
    const draft = draftOf(description);
    await renderWithApp(
      <RouteTreeProvider routes={[]}>
        <PaperFields
          type='manufactureConsumption'
          description={description}
          draft={{
            ...draft,
            lines: {
              items: [
                { key: 'a', values: { itemId: 'item-paint', qty: '2', batchNo: 'L-01' } },
              ],
            },
          }}
          problems={{}}
          idPrefix='paper'
        />
      </RouteTreeProvider>,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(({ url }) =>
          String(url).includes('documents/item/records/item-paint')
            ? Response.json({ data: { id: 'item-paint', hasBatchNo: true } })
            : Response.json({ data: [] }),
        ),
        services: authorizationServices,
      },
    );
    expect(await screen.findAllByText('L-01')).not.toHaveLength(0);
    expect(
      screen.getAllByText(enUS.manufacturingScreens.paper.columns.batch).length,
    ).toBeGreaterThan(0);
  });
});
