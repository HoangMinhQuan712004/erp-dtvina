// qt-mold re-check, item 2: with Kế toán off the posting date of an invoice reads "Ngày hoá đơn" in the description, so the
// list's filter menu names it as its column does.
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import {
  FeaturesContext,
  NOTHING_OFF,
  type FeaturesAnswer,
} from '../../client/lib/features.js';
import { useVisibleDescription } from '../../client/lib/visible-type.js';

const description = (): DocumentTypeDescription =>
  ({
    key: 'x',
    fields: [
      {
        name: 'postingDate',
        type: 'date',
        title: 'accounting.invoice.fields.postingDate',
        filterable: true,
      },
    ],
    lines: [],
  }) as unknown as DocumentTypeDescription;

const titleOf = (type: string, answer: FeaturesAnswer): string | undefined => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <FeaturesContext.Provider
      value={{ status: 'ready', answer, reload: () => Promise.resolve() }}
    >
      {children}
    </FeaturesContext.Provider>
  );
  const { result } = renderHook(
    () => useVisibleDescription(type, description()),
    { wrapper },
  );
  return result.current.fields.find((field) => field.name === 'postingDate')
    ?.title;
};

describe('the posting date of a document while Kế toán is off', () => {
  const off: FeaturesAnswer = { disabled: ['accounting'] };
  it.each([
    ['salesInvoice', 'accountingInvoice.columns.postingDatePlain'],
    ['purchaseInvoice', 'accountingInvoice.columns.postingDatePlain'],
    ['paymentEntry', 'stockScreens.documentDate'],
    ['stockEntry', 'stockScreens.documentDate'],
  ])('is named plainly on %s', (type, title) => {
    expect(titleOf(type, off)).toBe(title);
  });
  it('keeps its own name with Kế toán on, and on a type with its own word', () => {
    expect(titleOf('salesInvoice', NOTHING_OFF)).toBe(
      'accounting.invoice.fields.postingDate',
    );
    expect(titleOf('deliveryNote', off)).toBe(
      'accounting.invoice.fields.postingDate',
    );
  });
});
