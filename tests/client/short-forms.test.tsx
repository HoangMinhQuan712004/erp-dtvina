// The short forms of a project with `fullEntry` off (chủ dự án 2026-12-22): a barcode names its own type, "CK (%)" keeps the
// price it is taken off, Enter walks the lines of a table, and a day is typed without its year.
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { DatePicker } from '../../client/components/date-picker.js';
import {
  DocLines,
  type DocLineColumn,
  type DocLineRow,
} from '../../client/components/document-form/doc-lines.js';
import enUS from '../../client/locales/en-US.js';
import {
  codeProblem,
  repeatsCode,
  typeOfCode,
  withCode,
  withType,
} from '../../client/pages/catalogs/item-barcodes.js';
import {
  boxPrice,
  withDiscount,
  withPrice,
} from '../../client/pages/sales/selling/quotation-price.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const options = {
  namespace: packageMetadata.name,
  namespaces: { [packageMetadata.name]: enUS },
};

describe('a barcode of the short item form', () => {
  it('names its type only when the length and the check digit both agree', () => {
    expect(typeOfCode('8936012345674')).toBe('ean13');
    expect(typeOfCode('036000291452')).toBe('upcA');
    expect(typeOfCode('96385074')).toBe('ean8');
    expect(typeOfCode('10614141000415')).toBe('gtin14');
    expect(typeOfCode('8936012345675')).toBe('');
    expect(typeOfCode('SON-XANH-01')).toBe('');
  });

  it('follows the code until a person chooses, and says the right last digit', () => {
    const scanned = withCode({}, '8936012345674');
    expect(scanned.barcodeType).toBe('ean13');
    expect(withCode(scanned, 'SON-XANH-01').barcodeType).toBe('');
    const chosen = withType(withCode({}, '8936012345675'), 'ean13');
    expect(withCode(chosen, 'ABC').barcodeType).toBe('ean13');
    expect(codeProblem(chosen)).toMatchObject({
      kind: 'checkDigit',
      expected: '4',
    });
    expect(
      repeatsCode([{ values: scanned }, { values: scanned }], 1),
    ).toBeTruthy();
  });
});

describe('"CK (%)" of a quotation line', () => {
  it('keeps the price it is taken off and leaves the net to be worked out', () => {
    const line = withDiscount({ rate: '85000000' }, '5');
    expect(line).toMatchObject({
      discountPercentage: '5',
      priceListRate: '85000000',
      rate: '',
    });
    // A second discount is taken off the same price, not off the net one.
    expect(withDiscount(line, '10').priceListRate).toBe('85000000');
    // A price typed again is still the one before the discount: the discount stays.
    expect(withPrice(line, '80000000')).toMatchObject({
      priceListRate: '80000000',
      rate: '',
      discountPercentage: '5',
    });
    // The box of a discounted line shows the price before it, a saved one too (the server answers with the net in `rate`).
    expect(boxPrice({ ...line, rate: '80750000' })).toBe('85000000');
    // Taking the discount away leaves the number that was on screen.
    expect(boxPrice(withDiscount(line, ''))).toBe('85000000');
  });

  it('takes a typed price as the net one while the row has no discount', () => {
    expect(withPrice({ rate: '100' }, '90')).toMatchObject({ rate: '90' });
  });
});

interface Row extends DocLineRow {
  readonly item: string;
  readonly qty: string;
}

const columns: readonly DocLineColumn[] = [
  { key: 'item', header: 'Item', role: 'name' },
  { key: 'qty', header: 'Qty', role: 'quantity' },
];

function Lines({ start }: { readonly start: readonly Row[] }): ReactElement {
  const [rows, setRows] = useState(start);
  return (
    <DocLines<Row>
      mode='edit'
      rows={rows}
      columns={columns}
      renderCell={(row, column) => (
        <input
          aria-label={`${column.key} ${row.id}`}
          defaultValue={column.key === 'item' ? row.item : row.qty}
        />
      )}
      enterFlow={{ item: 'item', stops: ['qty'], picked: (row) => row.item }}
      onAdd={() =>
        setRows((held) => [
          ...held,
          { id: `r${held.length + 1}`, item: '', qty: '' },
        ])
      }
    />
  );
}

describe('Enter in the lines of a short form', () => {
  it('goes to the item of the next line and adds one after the last', async () => {
    const user = userEvent.setup();
    await renderWithApp(
      <Lines
        start={[
          { id: 'r1', item: 'a', qty: '1' },
          { id: 'r2', item: 'b', qty: '2' },
        ]}
      />,
      options,
    );
    await user.click(screen.getByLabelText('qty r1'));
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('item r2')).toHaveFocus();
    await user.click(screen.getByLabelText('qty r2'));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByLabelText('item r3')).toHaveFocus());
  });

  it('adds no line after one with nothing picked, and leaves Tab alone', async () => {
    const user = userEvent.setup();
    await renderWithApp(
      <Lines start={[{ id: 'r1', item: '', qty: '' }]} />,
      options,
    );
    await user.click(screen.getByLabelText('item r1'));
    await user.tab();
    expect(screen.getByLabelText('qty r1')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByLabelText('item r2')).not.toBeInTheDocument();
  });
});

function Day(): ReactElement {
  const [value, setValue] = useState('');
  return (
    <>
      <DatePicker typable label='Needed' value={value} onChange={setValue} />
      <output data-testid='value'>{value}</output>
    </>
  );
}

describe('a day typed in the field', () => {
  it('takes this year when the year is left out', async () => {
    const user = userEvent.setup();
    const year = new Date().getFullYear();
    await renderWithApp(<Day />, options);
    const box = screen.getByRole('textbox', { name: 'Needed' });
    // The viewer's order: month first in English.
    await user.type(box, '12/28');
    expect(screen.getByTestId('value').textContent).toBe(`${year}-12-28`);
    await user.clear(box);
    await user.type(box, '1228');
    expect(screen.getByTestId('value').textContent).toBe(`${year}-12-28`);
  });
});
