// The invoice on the shared frame of wave 2 (record-layout.md rules 3, 24, 28, 36): the facts line is text only and its pairs
// wrap whole; the "Thanh toán" tab counts only the payment entries below the invoice and offers the box the form draws the
// schedule and the advances into; a figure row and a read row stand label left, value right.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { RecordFacts } from '../../client/components/document-form/doc-view.js';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '../../client/components/record-frame/groups.js';
import { InvoicePaymentsTab } from '../../client/pages/accounting/invoices/payments-tab.js';
import { paymentsOf } from '../../client/pages/accounting/invoices/payments-of.js';

const item = (
  type: string,
  id: string,
  extra: Partial<{ forbidden: boolean; status: string | null }> = {},
) => ({
  type,
  typeTitle: type,
  tone: null,
  id,
  number: `N-${id}`,
  status: extra.status ?? 'approved',
  forbidden: extra.forbidden ?? false,
});

describe('the facts line', () => {
  it('is text only, one pair per fact, and drops a fact with no value', () => {
    render(
      <RecordFacts
        items={[
          {
            key: 'party',
            label: 'Khách hàng',
            value: 'Đại Phát',
            sub: 'MST 1',
          },
          { key: 'postingDate', label: 'Ngày hạch toán', value: '01/06/2026' },
          { key: 'billNo', label: 'Số hoá đơn', value: '' },
        ]}
      />,
    );
    const line = document.querySelector('[data-slot=record-facts]')!;
    const pairs = line.querySelectorAll('[data-slot=record-fact]');
    expect(pairs).toHaveLength(2);
    expect(line.querySelectorAll('input, textarea, select')).toHaveLength(0);
    // The pair is one wrapping unit: its label and value are inside the same box.
    expect(
      within(pairs[0] as HTMLElement).getByText('Khách hàng'),
    ).toBeTruthy();
    expect(within(pairs[0] as HTMLElement).getByText('Đại Phát')).toBeTruthy();
    expect(within(pairs[0] as HTMLElement).getByText('MST 1')).toBeTruthy();
    expect(line.className).toContain('flex-wrap');
  });
});

describe('the Thanh toán tab', () => {
  it('counts only the payment entries the viewer may open', () => {
    const found = paymentsOf([
      item('paymentEntry', 'p1'),
      item('paymentEntry', 'p2', { forbidden: true }),
      item('journalEntry', 'j1'),
      item('paymentEntry', 'p3'),
    ]);
    expect(found.map((entry) => entry.id)).toEqual(['p1', 'p3']);
  });

  it('gives the form its box, and lists the recorded payments with their count', () => {
    let box: HTMLDivElement | null = null;
    render(
      <MemoryRouter>
        <InvoicePaymentsTab
          setSlot={(node) => {
            box = node;
          }}
          payments={paymentsOf([item('paymentEntry', 'p1')])}
          linkTo={(type, id) => `/${type}/${id}`}
        />
      </MemoryRouter>,
    );
    expect(box).not.toBeNull();
    const link = screen.getByRole('link', { name: 'N-p1' });
    expect(link.getAttribute('href')).toBe('/paymentEntry/p1');
  });

  it('draws no payments section while nothing is recorded (a draft)', () => {
    render(
      <MemoryRouter>
        <InvoicePaymentsTab
          setSlot={() => {}}
          payments={[]}
          linkTo={() => ''}
        />
      </MemoryRouter>,
    );
    expect(document.querySelector('[data-slot=doc-section]')).toBeNull();
  });
});

describe('the rows of a group', () => {
  it('stands a figure and a read row label left and value right, and an address under its label', () => {
    render(
      <PropertyGroup title='Tiền'>
        <FigureRow big label='Tổng cộng' value='13.500.000' />
        <ReadRow label='Khu vực'>Đà Nẵng</ReadRow>
        <ReadRow label='Địa chỉ' long>
          77 Nguyễn Văn Linh
        </ReadRow>
      </PropertyGroup>,
    );
    expect(screen.getByText('13.500.000').className).toContain('tabular-nums');
    expect(screen.getByText('Đà Nẵng').className).toContain('text-right');
    expect(screen.getByText('77 Nguyễn Văn Linh').className).not.toContain(
      'text-right',
    );
  });
});

describe('the group body is one column', () => {
  it('declares its single column, so a wide child (the amount in words) never creates a second one', () => {
    render(
      <PropertyGroup title='Tiền'>
        <p>Bằng chữ</p>
      </PropertyGroup>,
    );
    const body = document.querySelector('[data-slot=property-group-body]')!;
    expect(body.className).toContain('grid-cols-[minmax(0,1fr)]');
    // Nothing in a group asks for two columns of its own.
    expect(body.querySelector('.col-span-2')).toBeNull();
  });
});
