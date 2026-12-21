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

  it('leaves other paths alone', () => {
    expect(paperProblems({ itemId: 'x' }, 'manufactureEntry', 1)).toEqual({ itemId: 'x' });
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
