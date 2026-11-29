import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, LayoutTemplate } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { DocDialog, DocField } from '#components/document-form';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { useLatest } from '#hooks/use-latest';

import {
  isBlankLine,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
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
 * "Từ mẫu" (ERPNext's `from_template` of the journal entry): the button and its dialog. The dialog picks a template; the
 * entry then takes the template's kind, its opening flag and its account rows, the old rows replaced. When the entry already
 * holds lines the dialog says so and its button reads "Thay bằng mẫu": nothing is replaced before that press, and the toast that
 * follows has "Hoàn tác" that puts the old entry back. Nothing is saved here; the entry is saved as any entry.
 */
export function useTemplateFill({
  draft,
  onApply,
}: {
  readonly draft: CatalogDraft;
  readonly onApply: (next: CatalogDraft) => void;
}): {
  readonly button: ReactElement | null;
  readonly dialog: ReactElement | null;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  // A person who may not read templates has no button (the server asks the same).
  const canView = useDocumentCan('journalEntryTemplate', 'view').can;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const latest = useLatest(draft);
  const held = (draft.lines.accounts ?? []).filter(
    (row) => !isBlankLine(row),
  ).length;

  function close(): void {
    setOpen(false);
    setChosen(null);
    setProblem('');
  }

  async function apply(): Promise<void> {
    if (!chosen || busy) return;
    setBusy(true);
    setProblem('');
    try {
      const { data } = await api.request<{ data: Filled }>({
        path: `accounting/journalEntryTemplates/${encodeURIComponent(chosen)}/fill`,
      });
      const before = latest();
      const next = await toDraft(api, before, data);
      onApply(next);
      close();
      toaster.show({
        type: 'success',
        title: t('accounting.recurring.template.done', {
          count: next.lines.accounts?.length ?? 0,
        }),
        action: {
          label: t('accounting.recurring.template.undo'),
          onClick: () => onApply(before),
        },
      });
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      setProblem(
        t(`docs.errors.${reason}`, {
          defaultValue: t('accounting.recurring.template.failed'),
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  const button = !canView ? null : (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      data-action='journal-from-template'
      className='pointer-coarse:h-11'
      onClick={() => setOpen(true)}
    >
      <LayoutTemplate data-icon='inline-start' aria-hidden />
      {t('accounting.recurring.template.button')}
    </Button>
  );

  const dialog = open ? (
    <DocDialog
      open
      onClose={close}
      size='md'
      kind={t('accounting.recurring.template.kind')}
      title={t('accounting.recurring.template.title')}
      busy={busy}
      dirty={false}
      primary={{
        label: t(
          held > 0
            ? 'accounting.recurring.template.replace'
            : 'accounting.recurring.template.use',
        ),
        onSelect: () => void apply(),
        disabled: !chosen || busy,
      }}
    >
      <div className='grid gap-4' data-slot='journal-template-dialog'>
        <DocField
          name='fromTemplate'
          label={t('accounting.recurring.template.pick')}
          htmlFor='journal-template-pick'
        >
          <CatalogPicker
            id='journal-template-pick'
            label={t('accounting.recurring.template.pick')}
            noun={t('accounting.recurring.template.noun')}
            source='documents/journalEntry/options/fromTemplate'
            value={chosen}
            onChange={(id) => setChosen(id)}
            icon={LayoutTemplate}
            tone={catalogModule('accounting').tone}
            defaultOpen
          />
        </DocField>
        {held > 0 ? (
          <Alert data-slot='journal-template-replace'>
            <CircleAlert />
            <AlertDescription>
              {t('accounting.recurring.template.held', { count: held })}
            </AlertDescription>
          </Alert>
        ) : null}
        {problem ? (
          <Alert variant='destructive' data-slot='journal-template-problem'>
            <CircleAlert />
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  ) : null;

  return { button, dialog };
}
