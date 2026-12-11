// docs/design/cai-dat-gon.md, "Menu góc phải": the person's own Excel history is the last row of every table's Excel button.
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ExcelExportMenu } from '../../client/components/excel/export-menu.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

async function open(canImport: boolean) {
  const user = userEvent.setup();
  await renderWithApp(
    <ExcelExportMenu
      type='customer'
      typeTitle='Customers'
      query={{ columns: [{ field: 'name', title: 'Name' }] }}
      pageRows={3}
      totalRows={10}
      canImport={canImport}
      start={async () => undefined}
    />,
    {
      namespace: packageMetadata.name,
      namespaces: {
        [packageMetadata.name]: { 'en-US': async () => ({ default: enUS }) },
      },
    },
  );
  await user.click(
    await screen.findByRole('button', { name: /Export to Excel/u }),
  );
}

describe('the Excel button of a table', () => {
  for (const canImport of [false, true])
    it(`ends with "My exports and imports", which opens /excel (import ${canImport ? 'allowed' : 'not allowed'})`, async () => {
      await open(canImport);
      const items = await screen.findAllByRole('menuitem');
      const last = items.at(-1)!;
      expect(last).toHaveTextContent('My exports and imports');
      expect(last).toHaveAttribute('href', '/excel');
    });
});
