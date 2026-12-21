// Chạy thử qt-mold mục 8: the asset card drew a "purchaseInvoice" picker with the raw field name as its label while Kế toán was
// locked (the manifest hides `asset.purchaseInvoice` there, so the description has no such field). The picker now follows the
// description: no field, no picker.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { AssetFields } from '../../client/pages/accounting/assets/fields.js';
import { draftOf } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';
import assetDescription from './fixtures/asset-description.json' with { type: 'json' };

const closed = assetDescription as unknown as DocumentTypeDescription;
const open: DocumentTypeDescription = {
  ...closed,
  fields: [
    ...closed.fields,
    {
      name: 'purchaseInvoice',
      type: 'string',
      title: 'documents.columns.number',
      common: false,
      required: false,
      filterable: false,
      searchable: false,
    },
  ],
};

function Card({
  description,
}: {
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const [draft, setDraft] = useState(draftOf(description));
  return (
    <AssetFields
      description={description}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='a'
    />
  );
}

const show = (description: DocumentTypeDescription) =>
  renderWithApp(<Card description={description} />, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(() => new Response(null, { status: 404 })),
    services: authorizationServices,
  });

describe('the purchase invoice of an asset card', () => {
  it('is not drawn when the description has no such field (Kế toán locked)', async () => {
    await show(closed);
    await waitFor(() =>
      expect(document.querySelector('[id^="a-"]')).not.toBeNull(),
    );
    expect(document.getElementById('a-purchaseInvoice')).toBeNull();
    expect(screen.queryByText('purchaseInvoice')).not.toBeInTheDocument();
  });

  it('is drawn when the field is in the description', async () => {
    await show(open);
    await waitFor(() =>
      expect(document.querySelector('[id^="a-"]')).not.toBeNull(),
    );
    expect(document.getElementById('a-purchaseInvoice')).not.toBeNull();
  });
});
