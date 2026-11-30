// The frame of a document as Frappe has it: save the draft first, and only then is there a Submit button ("Lưu và duyệt" is
// gone); the Submit button is there while a rule blocks it and the refusal comes back when it is pressed (F1, F10).
import '@testing-library/jest-dom/vitest';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApprovalSubmitActions } from '../../client/components/approval/submit-actions.js';
import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { landingOf } from '../../client/pages/accounting/invoices/edited.js';
import { InvoiceForm } from '../../client/pages/accounting/invoices/form.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import sales from './fixtures/sales-invoice-description.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const salesDescription = sales as unknown as DocumentTypeDescription;

const process = (allowed: boolean) => ({
  status: 'draft',
  version: 1,
  submitLabel: 'submit',
  transitions: [
    {
      name: 'submit',
      allowed,
      permitted: true,
      blockers: allowed
        ? []
        : [{ code: 'ACCOUNTING_JE_UNBALANCED', message: 'Not balanced' }],
      label: 'Submit',
    },
  ],
  history: [],
});

const render = (ui: ReactElement, answer: (call: ApiCall) => unknown) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(answer),
    services: authorizationServices,
  });

describe('where the add form lands', () => {
  it('goes to the new invoice, keeping the list view, and asks nothing of its page', () => {
    expect(landingOf('/sales/sales-invoices', 'a b', '')).toEqual({
      pathname: '/sales/sales-invoices/a%20b',
      search: '',
    });
    expect(landingOf('/sales/sales-invoices', 'x', '?tab=draft').search).toBe(
      '?tab=draft',
    );
  });
});

describe('the add form', () => {
  it('has the one save button and no second way to save', async () => {
    function Harness(): ReactElement {
      const base = draftOf(salesDescription, undefined, {
        postingDate: '2026-11-29',
        customer: 'c1',
      });
      const [draft, setDraft] = useState<CatalogDraft>(base);
      return (
        <InvoiceForm
          kind={INVOICE_KINDS.sales}
          description={salesDescription}
          draft={draft}
          onChange={setDraft}
          problems={{}}
          idPrefix='t'
          save={{
            primary: { label: 'Save invoice', onSelect: () => undefined },
            edited: 0,
          }}
        />
      );
    }
    await render(<Harness />, ({ path }) => {
      if (path === 'accounting/settings')
        return { data: { roundingMethod: 'bankers' } };
      if (path === 'accounting/company') return { data: {} };
      if (/\/options\//u.test(path)) return { data: [] };
      return new Response(null, { status: 404 });
    });
    await screen.findByRole('button', { name: 'Save invoice' });
    expect(screen.queryByRole('button', { name: 'More ways to save' })).toBeNull();
    expect(screen.queryByText(/Save and approve/u)).toBeNull();
  });
});

describe('the Submit button of a document with a gate', () => {
  it('stays pressable while a rule blocks the step, sends it, and hands the refusal to the page', async () => {
    const calls: ApiCall[] = [];
    const onError = vi.fn(() => true);
    await render(
      <ApprovalSubmitActions
        type='journalEntry'
        recordId='je1'
        gate={{ onError }}
      />,
      (call) => {
        calls.push(call);
        if (call.path === 'documents/journalEntry/records/je1/process')
          return { data: process(false) };
        if (call.path.endsWith('/transitions/submit'))
          return new Response(
            JSON.stringify({
              error: { reason: 'ACCOUNTING_JE_UNBALANCED' },
            }),
            { status: 422, headers: { 'content-type': 'application/json' } },
          );
        return new Response(null, { status: 404 });
      },
    );
    const button = await screen.findByRole('button', {
      name: /Submit|Confirm|Send/u,
    });
    expect(button).toBeEnabled();
    await userEvent.setup().click(button);
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(calls.some((call) => call.path.endsWith('/transitions/submit'))).toBe(
      true,
    );
  });
});
