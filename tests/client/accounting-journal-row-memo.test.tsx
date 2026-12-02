// The journal entry draws only the lines that changed: adding a line to a long voucher no longer redraws the old ones, and a
// line that was not redrawn still writes onto the newest draft (docs/design/perf-client.md, section 11).
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { JOURNAL_LINE_RULES } from '../../client/pages/accounting/journal/config.js';
import { JournalFields } from '../../client/pages/accounting/journal/form.js';
import * as conditions from '../../client/pages/catalogs/conditions.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import journal from './fixtures/journal-entry-description.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

// Every call of the party cell's rule is one draw of a line's party cell.
const partyDraws = vi.hoisted(() => ({ count: 0, rule: undefined as unknown }));
vi.mock('../../client/pages/catalogs/conditions.js', async (original) => {
  const real =
    await original<
      typeof import('../../client/pages/catalogs/conditions.js')
    >();
  return {
    ...real,
    holds: (rule: Parameters<typeof real.holds>[0], ...rest: unknown[]) => {
      if (rule !== undefined && rule === partyDraws.rule) partyDraws.count += 1;
      return (real.holds as (...args: unknown[]) => boolean)(rule, ...rest);
    },
  };
});

const description = journal as unknown as DocumentTypeDescription;
const NO_REFS = {} as never;
const api = vi.fn((_call: ApiCall) => ({ data: [] }));

function Harness({
  initial,
  onDraft,
}: {
  readonly initial: CatalogDraft;
  readonly onDraft: (draft: CatalogDraft) => void;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <JournalFields
      description={description}
      draft={draft}
      onChange={(next) => {
        setDraft(next);
        onDraft(next);
      }}
      problems={{}}
      refs={NO_REFS}
      idPrefix='t'
      bar={{ onSave: () => undefined, edited: 0 }}
    />
  );
}

const lines = (count: number): CatalogDraft => {
  const base = draftOf(description, undefined, { postingDate: '2026-11-29' });
  return {
    ...base,
    lines: {
      accounts: Array.from({ length: count }, (_, at) => ({
        key: `l${at}`,
        values: { account: '', debitInAccountCurrency: String(at + 1) },
      })),
    },
  };
};

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

beforeEach(() => {
  partyDraws.rule = JOURNAL_LINE_RULES.depends?.party;
  partyDraws.count = 0;
});

describe('the lines of a journal entry', () => {
  it('adding a line draws the new line and the one that was last, not the other eighteen', async () => {
    expect(conditions.holds).toBeTypeOf('function');
    let last: CatalogDraft | undefined;
    await show(
      <Harness initial={lines(20)} onDraft={(next) => (last = next)} />,
    );
    await waitFor(() => expect(partyDraws.count).toBeGreaterThanOrEqual(20));
    partyDraws.count = 0;
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Add line' }));
    await waitFor(() => expect(last?.lines.accounts).toHaveLength(21));
    await waitFor(() =>
      expect(document.querySelectorAll('[data-doc-row]')).toHaveLength(21),
    );
    // A line's party cell is drawn once per drawing of the line: the new one, and nothing like twenty more.
    expect(partyDraws.count).toBeLessThanOrEqual(4);
  });

  it('a change in one line and then in another keeps both: a line not redrawn writes onto the newest draft', async () => {
    let last: CatalogDraft | undefined;
    await show(
      <Harness initial={lines(4)} onDraft={(next) => (last = next)} />,
    );
    const user = userEvent.setup();
    const rowOf = (key: string): HTMLElement =>
      document.querySelector<HTMLElement>(`[data-doc-row="${key}"]`)!;
    const first = within(rowOf('l0')).getByRole('textbox', {
      name: /^Debit 1/u,
    });
    await user.clear(first);
    await user.type(first, '500');
    await user.tab();
    await waitFor(() =>
      expect(last?.lines.accounts?.[0].values.debitInAccountCurrency).toBe(
        '500',
      ),
    );
    // Line 3 was not redrawn by that change; typing in it must not bring back the 1 of line 1.
    const third = within(rowOf('l2')).getByRole('textbox', {
      name: /^Debit 3/u,
    });
    await user.clear(third);
    await user.type(third, '700');
    await user.tab();
    await waitFor(() =>
      expect(last?.lines.accounts?.[2].values.debitInAccountCurrency).toBe(
        '700',
      ),
    );
    expect(last?.lines.accounts?.[0].values.debitInAccountCurrency).toBe('500');
    expect(last?.lines.accounts).toHaveLength(4);
  });
});
