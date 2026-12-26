// @vitest-environment jsdom
/** The scan box of a short form (de-bai-quet-ma): codes wait their turn, Tab and Enter, and a code nothing has. */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ScanInput, type ScanMatch } from '#components/scan-input';
import { ShortScanContext } from '#components/short-form/scan-context';

import type { LineDraft } from '../../client/pages/catalogs/form-model.js';

const rights = { attach: true };

const match = (item: string): ScanMatch => ({
  kind: 'item',
  source: 'itemCode',
  itemCode: item,
  itemName: item,
  itemNumber: item,
  uom: 'kg',
  uomName: 'kg',
  conversionFactor: 1,
  stockUom: 'kg',
  barcode: null,
  batchNo: null,
  serialNo: null,
  warehouse: null,
  warehouseName: null,
});

const api = {
  request: ({ path }: { path: string }) => {
    const code = decodeURIComponent(path.split('code=')[1] ?? '');
    return Promise.resolve({
      data: { matches: code.startsWith('X') ? [] : [match(code)] },
    });
  },
};

vi.mock('@nocobase/app-client', () => ({
  useApiClient: () => api,
  useSubmission: () => ({ run: () => Promise.resolve(true) }),
}));
vi.mock('@nocobase/i18n/client', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('#hooks/use-erp-settings', () => ({ useErpSettings: () => ({}) }));
vi.mock('#hooks/use-list-data', () => ({
  useListData: () => ({ data: undefined }),
}));
vi.mock('#lib/features', () => ({ useFeatureOff: () => false }));
vi.mock('#components/scan-beep', () => ({
  scanBeep: () => undefined,
  armScanSound: () => undefined,
}));
vi.mock('../../client/routing/document-view-access.js', () => ({
  useDocumentCan: () => ({ can: rights.attach }),
}));
vi.mock('../../client/pages/stock/catalog-rows.js', () => ({
  useCatalogRows: () => ({ name: (id?: string) => id ?? '' }),
}));

function Voucher({ short = true }: { short?: boolean }): ReactElement {
  const [rows, setRows] = useState<readonly LineDraft[]>([]);
  return (
    <ShortScanContext.Provider value={short}>
      <ScanInput
        rows={rows}
        onRows={setRows}
        fields={{ item: 'itemCode', qty: 'qty', uom: 'uom' }}
      />
      {rows.map((row) => (
        <div key={row.key} data-doc-row={row.key}>
          <div data-doc-col='qty'>
            <input
              aria-label={`qty ${row.values.itemCode}`}
              value={row.values.qty}
              readOnly
            />
          </div>
        </div>
      ))}
    </ShortScanContext.Provider>
  );
}

const box = () => screen.getByLabelText('k57.scan.label');
const read = (code: string) => {
  fireEvent.change(box(), { target: { value: code } });
  fireEvent.keyDown(box(), { key: 'Enter' });
};

afterEach(() => {
  cleanup();
  rights.attach = true;
});

describe('the scan box of a short form', () => {
  it('keeps both of two codes read one after the other', async () => {
    globalThis.CSS ??= { escape: (value: string) => value } as typeof CSS;
    Element.prototype.scrollIntoView ??= () => undefined;
    render(<Voucher />);
    read('A');
    read('B');
    await waitFor(() => expect(screen.getByLabelText('qty B')).toBeTruthy());
    expect(screen.getByLabelText('qty A')).toBeTruthy();
  });

  it('neither joins nor loses two quick scans in the box of a full voucher', async () => {
    render(<Voucher short={false} />);
    read('A');
    expect((box() as HTMLInputElement).disabled).toBe(false);
    read('B');
    await waitFor(() => expect(screen.getByLabelText('qty B')).toBeTruthy());
    expect(screen.getByLabelText('qty A')).toBeTruthy();
    expect((box() as HTMLInputElement).value).toBe('');
  });

  it('leaves a refused code selected, so the next scan replaces it', async () => {
    render(<Voucher />);
    read('X1');
    await screen.findByRole('alert');
    const input = box() as HTMLInputElement;
    await waitFor(() => expect(input.selectionEnd).toBe(2));
    expect(input.value).toBe('X1');
    expect(input.selectionStart).toBe(0);
  });

  it('goes to the quantity on Tab and back on Enter', async () => {
    render(<Voucher />);
    read('A');
    const qty = await screen.findByLabelText('qty A');
    box().focus();
    fireEvent.keyDown(box(), { key: 'Tab' });
    expect(document.activeElement).toBe(qty);
    fireEvent.keyDown(qty, { key: 'Enter' });
    await waitFor(() => expect(document.activeElement).toBe(box()));
  });

  it('offers to attach an unknown code to who may edit items', async () => {
    render(<Voucher />);
    read('X1');
    expect(await screen.findByText('stockShort.scan.attach')).toBeTruthy();
  });

  it('does not offer it to who may not', async () => {
    rights.attach = false;
    render(<Voucher />);
    read('X1');
    await screen.findByRole('alert');
    expect(screen.queryByText('stockShort.scan.attach')).toBeNull();
  });
});
