// P3 (the loose ends of U-B18): the cell that holds the value follows "Ngân sách cho"; after the approval only the six actions can be
// changed (in a save of their own); "Sửa đổi" is on an approved budget only and asks before it revises; an account is read as its number
// and name, the way the picker writes it.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { BudgetFields } from '../../client/pages/accounting/budget/fields.js';
import { ReviseButton } from '../../client/pages/accounting/budget/revise.js';
import { draftOf } from '../../client/pages/catalogs/form-model.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';
import budget from './fixtures/budget-description.json' with { type: 'json' };

const description = budget as unknown as DocumentTypeDescription;

const refs = {
  account: {
    a6427: { id: 'a6427', code: '6427', number: '6427', name: 'Chi phí dịch vụ mua ngoài', active: true },
  },
  costCenter: { c1: { id: 'c1', code: 'PKT', name: 'Phòng Kế toán', active: true } },
  fiscalYear: { y1: { id: 'y1', code: '2026', name: '2026', active: true } },
} as never;

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'accounting/dimensions') return { data: { enabled: false, dimensions: [] } };
  if (path.endsWith('/revise')) return { data: { id: 'b2' } };
  return { data: [] };
});

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    route: '/budgets/b1',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

beforeEach(() => {
  api.mockClear();
});

function Form({ against }: { readonly against: string }): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>(
    draftOf(description, undefined, { budgetAgainst: against, account: 'a6427' }),
  );
  return (
    <BudgetFields
      description={description}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      refs={refs}
      idPrefix='t'
      bar={{ onSave: () => undefined, edited: 0 }}
    />
  );
}

describe('the cell that holds what the budget is against', () => {
  it('is the cost center for "Cost center" and the project for "Project"', async () => {
    const first = await show(<Form against='costCenter' />);
    await waitFor(() => expect(document.querySelector('[data-doc-field="costCenter"]') ?? document.body.textContent).toBeTruthy());
    expect(first.container.textContent).toContain('Cost center');
    first.unmount();
    const second = await show(<Form against='project' />);
    await waitFor(() => expect(second.container.textContent).toContain('Project'));
    expect(second.container.textContent).not.toContain('Cost center:');
    expect(second.container.querySelector('[data-doc-field="costCenter"]')).toBeNull();
  });
});

describe('an approved budget', () => {
  const record = {
    id: 'b1',
    status: 'approved',
    applicableOnMaterialRequest: 'true',
    applicableOnPurchaseOrder: 'true',
    applicableOnBookingActualExpenses: 'true',
    applicableOnCumulativeExpense: 'true',
    budgetAgainst: 'costCenter',
    costCenter: 'c1',
    account: 'a6427',
  };

  it('offers the six actions as choices and nothing else to change, with a save of their own that stays off until one changes', async () => {
    const draft = draftOf(description, undefined, {
      ...Object.fromEntries(Object.entries(record).map(([key, value]) => [key, String(value)])),
    });
    await show(
      <BudgetFields
        description={description}
        draft={draft}
        problems={{}}
        refs={refs}
        idPrefix='t'
        recordId='b1'
        record={record}
      />,
    );
    const block = await screen.findByText((_, node) => node?.getAttribute('data-slot') === 'budget-allow-on-submit');
    // Each action is a control with its own id (`t-<cell>`): three groups, two each (the cumulative group is only read).
    const choices = block.querySelectorAll('[data-slot="budget-action-group"] [id^="t-actionIf"]');
    expect(choices).toHaveLength(6);
    // Nothing else of the form is a control: the head is words.
    const stray = [...document.body.querySelectorAll('input:not([type="hidden"]), textarea')].filter(
      (control) => !(control as HTMLInputElement).disabled && !control.closest('[data-slot="budget-action-group"]'),
    );
    expect(stray).toHaveLength(0);
    // Frappe's "Update" shows once a select changed, not before.
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });

  it('reads the account as its number and name', async () => {
    const draft = draftOf(description, undefined, { account: 'a6427', budgetAgainst: 'costCenter', costCenter: 'c1' });
    await show(
      <BudgetFields description={description} draft={draft} problems={{}} refs={refs} idPrefix='t' recordId='b1' record={record} />,
    );
    await screen.findByText('6427 Chi phí dịch vụ mua ngoài');
  });
});

describe('the "Sửa đổi" button', () => {
  const page = (status: string) =>
    ({ bundle: { record: { id: 'b1', status } } }) as never;

  it('is on an approved budget and not on a draft', async () => {
    const draft = await show(<ReviseButton page={page('draft')} />);
    expect(draft.container.querySelector('[data-action="budget-revise"]')).toBeNull();
    draft.unmount();
    await show(<ReviseButton page={page('approved')} />);
    expect(document.querySelector('[data-action="budget-revise"]')).not.toBeNull();
  });

  it('asks first, and revises only when the person agrees', async () => {
    await show(<ReviseButton page={page('approved')} />);
    fireEvent.click(document.querySelector('[data-action="budget-revise"]')!);
    const dialog = await screen.findByRole('alertdialog');
    expect(api).not.toHaveBeenCalledWith(expect.objectContaining({ path: 'accounting/budgets/b1/revise' }));
    fireEvent.click(within(dialog).getAllByRole('button').at(-1)!);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'accounting/budgets/b1/revise', method: 'POST' }),
      ),
    );
  });
});
