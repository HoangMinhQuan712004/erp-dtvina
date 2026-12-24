import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useListData } from '#hooks/use-list-data';

import { announceDataChange } from '#hooks/use-data-changes';
import { refusalData } from '#lib/refusal-metadata';

/** What `GET accounting/notes/:id` answers (server/accounting/notes/note-service.ts, `NoteView`). */
export interface NoteRowView {
  readonly key: string;
  readonly row: {
    readonly order: number;
    readonly type:
      | 'section'
      | 'part'
      | 'text'
      | 'tableTitle'
      | 'tableLabel'
      | 'tableRow'
      | 'tableTotal'
      | 'tableGroup';
    readonly level: number;
    readonly number: string | null;
    readonly name: string | null;
    readonly table: string | null;
    readonly cols: number;
  };
  readonly name: string | null;
  readonly typedName: boolean;
  readonly hint?: 'noLender';
  readonly cells: readonly {
    readonly value: number | null;
    readonly source: 'auto' | 'manual' | 'total';
    /** The words of a cell in a column of words (`textColumns`); its value stays null. */
    readonly text?: string | null;
  }[];
}

export interface NoteTableView {
  readonly id: string;
  readonly title: string;
  readonly firstColumn: string | null;
  readonly columns: readonly string[];
  /** Headings over groups of columns ("Cuối năm" over two of them), as the form prints them. */
  readonly columnGroups?:
    | readonly { readonly label: string; readonly columns: readonly number[] }[]
    | null;
  readonly textColumns?: readonly number[];
}

export interface NoteViewData {
  readonly note: {
    readonly id: string;
    readonly name: string;
    readonly form: string;
    readonly formKey:
      | 'b09dnn'
      | 'b09dnnklt'
      | 'b09dnsn'
      | 'b09dn'
      | 'b09dnklt'
      | 'b09aq1'
      | 'b09aq2'
      | 'b09aq3'
      | 'b09aq4';
    readonly state: 'draft' | 'final';
    readonly version: number;
    readonly finalizedAt: string | null;
  };
  readonly tables: readonly NoteTableView[];
  readonly rows: readonly NoteRowView[];
  readonly texts: Readonly<Record<string, string>>;
  readonly comparison: 'ledger' | 'priorNote';
  readonly checks: readonly {
    readonly table: string;
    readonly label: string;
    readonly column: number;
    readonly note: number;
    readonly statement: number;
  }[];
}

export type Saving = 'idle' | 'saving' | 'saved';

/**
 * The note of one record: the figures as the server draws them, and the writes. A write carries the version the screen last saw, so two people
 * typing in the same note cannot overwrite one another (the second is refused as stale and the screen reloads). Writes go one at a time,
 * and each is followed by a read, because a typed figure moves the Cộng and the checks.
 */
export function useNote(id: string) {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  const read = useListData<{ data: NoteViewData }>(
    `accounting/notes/${encodeURIComponent(id)}`,
    true,
  );
  const [saving, setSaving] = useState<Saving>('idle');
  const versionRef = useRef(0);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const view = read.data?.data;
  useEffect(() => {
    if (view) versionRef.current = view.note.version;
  }, [view]);

  const write = useCallback(
    (path: string, body: object): Promise<boolean> => {
      let ok = false;
      const run = async (): Promise<void> => {
        setSaving('saving');
        try {
          const { data } = await api.request<{ data?: { version: number } }>({
            path: `accounting/notes/${encodeURIComponent(id)}/${path}`,
            method: 'PUT',
            json: { ...body, version: versionRef.current },
          });
          if (data) versionRef.current = data.version;
          ok = true;
        } catch (error) {
          const reason = (error as { reason?: string } | null)?.reason;
          toaster.show({
            type: 'error',
            title:
              reason === 'ACCOUNTING_NOTE_STALE'
                ? t('accounting.financialNotes.stale')
                : t(`docs.errors.${reason}`, { ...refusalData(error),
                    defaultValue: t('accounting.financialNotes.failed'),
                  }),
          });
        }
        read.reload();
        setSaving(ok ? 'saved' : 'idle');
        if (ok) announceDataChange({ scopes: ['documents/financialNote'] });
      };
      const next = chainRef.current.then(run, run);
      chainRef.current = next;
      return next.then(() => ok);
    },
    [api, id, read, t, toaster],
  );

  return { view, failed: Boolean(read.error), saving, write };
}
