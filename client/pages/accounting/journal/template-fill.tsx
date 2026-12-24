import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { LayoutTemplate } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { useLatest } from '#hooks/use-latest';

import { refusalData } from '#lib/refusal-metadata';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { catalogModule } from '../../catalogs/modules.js';
import { JOURNAL_LINES_SPEC } from './lines-spec.js';

interface Filled {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: { readonly accounts: readonly Record<string, unknown>[] };
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value : value === true ? 'true' : '';

/**
 * What a template's answer is as the entry's form holds it: the head cells as text, and each row with what its account says
 * about it (`accountType` and `reportType` steer the party cells, as when the person picks the account by hand).
 */
async function toDraft(
  api: ReturnType<typeof useApiClient>,
  base: CatalogDraft,
  filled: Filled,
): Promise<CatalogDraft> {
  const apply = JOURNAL_LINES_SPEC.fetchOnPick?.account?.apply;
  const ids = [
    ...new Set(
      filled.lines.accounts.map((row) => text(row.account)).filter(Boolean),
    ),
  ];
  const found = new Map<string, Record<string, unknown>>();
  await Promise.all(
    ids.map(async (id) => {
      try {
        const { data } = await api.request<{ data: Record<string, unknown> }>({
          path: `documents/account/records/${encodeURIComponent(id)}`,
        });
        found.set(id, data);
      } catch {
        // The row keeps the account; its cells are filled when the person picks it again.
      }
    }),
  );
  const rows: LineDraft[] = filled.lines.accounts.map((row, index) => {
    const values: Record<string, string> = Object.fromEntries(
      Object.entries(row).map(([name, value]) => [name, text(value)]),
    );
    const account = found.get(text(row.account));
    // The template's own party stays when the account allows one; the account decides the rest.
    const party = {
      partyType: values.partyType ?? '',
      party: values.party ?? '',
    };
    const applied = account && apply ? apply(account, { ...values }) : values;
    return {
      key: `template-${Date.now()}-${index}`,
      values: {
        ...applied,
        ...(party.partyType && applied.partyType === party.partyType
          ? { party: party.party }
          : {}),
      },
    };
  });
  return {
    ...base,
    values: {
      ...base.values,
      ...Object.fromEntries(
        Object.entries(filled.values).map(([name, value]) => [
          name,
          text(value),
        ]),
      ),
    },
    lines: { ...base.lines, accounts: rows },
  };
}

/**
 * "Từ mẫu" (ERPNext's `from_template` of the journal entry, journal_entry.js:109-123): choosing a template loads it at once. The
 * entry takes the template's kind, its opening flag and its account rows, the old rows cleared; nothing is asked first and
 * nothing offers to undo it. Nothing is saved here; the entry is saved as any entry.
 */
export function useTemplateFill({
  draft,
  onApply,
}: {
  readonly draft: CatalogDraft;
  readonly onApply: (next: CatalogDraft) => void;
}): {
  readonly button: ReactElement | null;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  // A person who may not read templates has no field (the server asks the same).
  const canView = useDocumentCan('journalEntryTemplate', 'view').can;
  const [busy, setBusy] = useState(false);
  const latest = useLatest(draft);

  async function apply(chosen: string): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await api.request<{ data: Filled }>({
        path: `accounting/journalEntryTemplates/${encodeURIComponent(chosen)}/fill`,
      });
      onApply(await toDraft(api, latest(), data));
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t('accounting.recurring.template.failed'),
        }),
      });
    } finally {
      setBusy(false);
    }
  }

  const button = !canView ? null : (
    <div data-action='journal-from-template' className='w-56 max-w-full'>
      <CatalogPicker
        id='journal-template-pick'
        label={t('accounting.recurring.template.button')}
        noun={t('accounting.recurring.template.noun')}
        source='documents/journalEntry/options/fromTemplate'
        value={null}
        disabled={busy}
        onChange={(id) => {
          if (id) void apply(id);
        }}
        icon={LayoutTemplate}
        tone={catalogModule('accounting').tone}
      />
    </div>
  );

  return { button };
}
