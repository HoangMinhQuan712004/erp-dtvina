// "Lưu và duyệt" of the add form: the draft is saved, then its page approves it on its own through the usual questions.
// Three seams: the form offers the second action, the landing address carries `approve=1`, and the approval step starts
// by itself once, only when it is allowed.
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

import {
  ApprovalSubmitActions,
  type SubmitGate,
} from '../../client/components/approval/submit-actions.js';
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
    { name: 'submit', allowed, permitted: true, blockers: [], label: 'Submit' },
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

describe('where "Lưu và duyệt" lands', () => {
  it('goes to the new invoice, keeping the list view, and asks for the approval only when told to', () => {
    expect(landingOf('/sales/sales-invoices', 'a b', '', false)).toEqual({
      pathname: '/sales/sales-invoices/a%20b',
      search: '',
    });
    expect(landingOf('/sales/sales-invoices', 'x', '', true).search).toBe(
      '?approve=1',
    );
    expect(landingOf('/sales/sales-invoices', 'x', '?tab=draft', true).search).toBe(
      '?tab=draft&approve=1',
    );
  });
});

describe('the approval step starts by itself for "Lưu và duyệt"', () => {
  const page = (gate: SubmitGate, allowed: boolean) =>
    render(
      <ApprovalSubmitActions
        type='salesInvoice'
        recordId='inv1'
        gate={gate}
      />,
      ({ path }) =>
        path === 'documents/salesInvoice/records/inv1/process'
          ? { data: process(allowed) }
          : new Response(null, { status: 404 }),
    );

  it('goes through the gate once, as a click would, and tells the page', async () => {
    const before = vi.fn();
    const started = vi.fn();
    await page({ autoStart: true, before, onAutoStarted: started }, true);
    await waitFor(() => expect(before).toHaveBeenCalledTimes(1));
    expect(started).toHaveBeenCalledTimes(1);
    // The button is still there for a click; nothing starts a second time.
    await screen.findByRole('button', { name: /Submit|Confirm|Send/u });
    expect(before).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the step is not allowed (a blocker, no right), and still lets go of the request', async () => {
    const before = vi.fn();
    const started = vi.fn();
    await page({ autoStart: true, before, onAutoStarted: started }, false);
    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    expect(before).not.toHaveBeenCalled();
  });

  it('does not start without the request', async () => {
    const before = vi.fn();
    await page({ before }, true);
    await screen.findByRole('button');
    expect(before).not.toHaveBeenCalled();
  });
});

describe('the add form offers the second action', () => {
  function Harness({ onApprove }: { onApprove: () => void }): ReactElement {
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
          menu: [
            {
              key: 'approve',
              label: 'Save and approve',
              onSelect: onApprove,
            },
          ],
          edited: 0,
        }}
      />
    );
  }

  it('lists "Save and approve" next to the main button and runs it', async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();
    await render(<Harness onApprove={onApprove} />, ({ path }) => {
      if (path === 'accounting/settings')
        return { data: { roundingMethod: 'bankers' } };
      if (path === 'accounting/company') return { data: {} };
      if (/\/options\//u.test(path)) return { data: [] };
      return new Response(null, { status: 404 });
    });
    await screen.findByRole('button', { name: 'Save invoice' });
    await user.click(
      await screen.findByRole('button', { name: 'More ways to save' }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: /Save and approve/u }),
    );
    expect(onApprove).toHaveBeenCalledTimes(1);
  });
});
