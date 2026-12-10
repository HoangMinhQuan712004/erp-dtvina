import { useTranslation } from '@nocobase/i18n/client';
import { useToaster } from '@nocobase/app-client';
import { FileDownIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { useExcelExport } from '#components/excel/use-excel-export';
import { ConfirmDialog } from '#components/overlay';
import { PrintButton } from '#components/print/print-button';
import type {
  RecordPageContextValue,
  RecordSummaryItem,
} from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import type { RecordTab } from '#components/record-page/record-page';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Spinner } from '#components/ui/spinner';
import { Textarea } from '#components/ui/textarea';

import { formatAmount } from '../../catalogs/form-model.js';
import {
  useNote,
  type NoteRowView,
  type NoteTableView,
  type NoteViewData,
} from './use-note.js';

const str = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** "Tóm tắt" of the record: the form, the year and the state. */
// eslint-disable-next-line react-refresh/only-export-components -- shared with the catalog parts, one module per screen.
export function useNoteSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t } = useTranslation();
  if (!bundle) return [];
  const record = bundle.record;
  const state = str(record.noteState) === 'final' ? 'final' : 'draft';
  const form = str(record.noteForm);
  return [
    {
      label: t('catalogs.fields.noteForm'),
      value: <span>{t(`catalogs.options.noteForm.${form}`)}</span>,
      text: t(`catalogs.options.noteForm.${form}`),
    },
    {
      label: t('catalogs.fields.noteState'),
      value: (
        <StatusBadge tone={state === 'final' ? 'success' : 'warning'} size='sm'>
          {t(`accounting.financialNotes.state.${state}`)}
        </StatusBadge>
      ),
      text: t(`accounting.financialNotes.state.${state}`),
    },
  ];
}

/** Digits typed by a person (`1.500.000`, `1 500 000`, `-200`) as a number; an empty box clears the figure. */
function parseAmount(text: string): number | null | undefined {
  const cleaned = text.replace(/[\s.,]/gu, '');
  if (!cleaned) return null;
  return /^-?\d+$/u.test(cleaned) ? Number(cleaned) : undefined;
}

/** A figure the person types: saved when the box loses focus, and only when it changed. */
function AmountBox({
  value,
  language,
  label,
  onSave,
}: {
  readonly value: number | null;
  readonly language: string;
  readonly label: string;
  readonly onSave: (amount: number | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const shown = value === null ? '' : formatAmount(String(value), language);
  const [draft, setDraft] = useState<string>();
  const text = draft ?? shown;
  const invalid = draft !== undefined && parseAmount(draft) === undefined;
  return (
    <Input
      inputMode='numeric'
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={t('accounting.financialNotes.amountPlaceholder')}
      className='h-9 min-w-28 text-right tabular-nums pointer-coarse:h-11'
      value={text}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft === undefined) return;
        const amount = parseAmount(draft);
        setDraft(undefined);
        if (amount === undefined || amount === value) return;
        onSave(amount);
      }}
    />
  );
}

/** A part the person writes; saved when the box loses focus. */
function TextBox({
  value,
  label,
  editable,
  onSave,
}: {
  readonly value: string;
  readonly label: string;
  readonly editable: boolean;
  readonly onSave: (text: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string>();
  if (!editable)
    return (
      <p className='whitespace-pre-wrap text-sm text-foreground'>
        {value || <span className='text-muted-foreground'>–</span>}
      </p>
    );
  return (
    <Textarea
      aria-label={label}
      placeholder={t('accounting.financialNotes.textPlaceholder')}
      className='min-h-16'
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft === undefined) return;
        const text = draft;
        setDraft(undefined);
        if (text !== value) onSave(text);
      }}
    />
  );
}

/** Words a person puts in one box: the name of a line the circular leaves to them (`typedName`), or a cell in a column of words. */
function NameBox({
  value,
  label,
  placeholder,
  editable,
  onSave,
}: {
  readonly value: string;
  readonly label: string;
  readonly placeholder?: string;
  readonly editable: boolean;
  readonly onSave: (name: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string>();
  if (!editable)
    return (
      <span>
        {value || (
          <span className='text-muted-foreground'>
            {t('accounting.financialNotes.noName')}
          </span>
        )}
      </span>
    );
  return (
    <Input
      aria-label={label}
      placeholder={placeholder ?? t('accounting.financialNotes.typedName')}
      className='h-9 min-w-40 pointer-coarse:h-11'
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft === undefined) return;
        const name = draft.trim();
        setDraft(undefined);
        if (name !== value) onSave(name || null);
      }}
    />
  );
}

interface Block {
  readonly kind: 'row' | 'table';
  readonly row?: NoteRowView;
  readonly table?: NoteTableView;
  readonly rows?: readonly NoteRowView[];
}

/** The rows in the order of the form, the lines of one table gathered after the title of the table. */
function blocksOf(view: NoteViewData): Block[] {
  const tables = new Map(view.tables.map((table) => [table.id, table]));
  const out: Block[] = [];
  let open: { table: NoteTableView; rows: NoteRowView[] } | undefined;
  const close = (): void => {
    if (open) out.push({ kind: 'table', ...open });
    open = undefined;
  };
  for (const item of view.rows) {
    const id = item.row.table;
    if (item.row.type === 'tableTitle' && id && tables.has(id)) {
      close();
      out.push({ kind: 'row', row: item });
      open = { table: tables.get(id)!, rows: [] };
    } else if (open && id === open.table.id) {
      open.rows.push(item);
    } else {
      close();
      out.push({ kind: 'row', row: item });
    }
  }
  close();
  return out;
}

function NoteTable({
  table,
  rows,
  editable,
  language,
  write,
}: {
  readonly table: NoteTableView;
  readonly rows: readonly NoteRowView[];
  readonly editable: boolean;
  readonly language: string;
  readonly write: (path: string, body: object) => Promise<boolean>;
}): ReactElement {
  const { t } = useTranslation();
  const width = table.columns.length + 1;
  return (
    <div className='overflow-x-auto rounded-lg border border-border'>
      <table className='w-full min-w-120 border-collapse text-sm'>
        <thead>
          {table.columnGroups ? (
            <tr className='border-b border-border bg-muted/50 text-muted-foreground'>
              <td className='border-r border-border' />
              {table.columns.map((_, index) => {
                const group = table.columnGroups?.find((item) =>
                  item.columns.includes(index),
                );
                if (group && group.columns[0] !== index) return null;
                return (
                  <th
                    key={index}
                    scope={group ? 'colgroup' : undefined}
                    colSpan={group?.columns.length ?? 1}
                    className='border-r border-border px-3 py-2 text-center font-medium last:border-r-0'
                  >
                    {group?.label}
                  </th>
                );
              })}
            </tr>
          ) : null}
          <tr className='bg-muted/50 text-muted-foreground'>
            <th
              scope='col'
              className='border-r border-border px-3 py-2 text-left font-medium'
            >
              {table.firstColumn ?? ''}
            </th>
            {table.columns.map((column, index) => (
              <th
                key={index}
                scope='col'
                className='border-r border-border px-3 py-2 text-right font-medium last:border-r-0'
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => {
            if (item.row.type === 'tableLabel')
              return (
                <tr key={item.key} className='border-t border-border'>
                  <td colSpan={width} className='px-3 py-2'>
                    <p className='mb-1 text-muted-foreground'>
                      {item.row.name}
                    </p>
                  </td>
                </tr>
              );
            const total = item.row.type === 'tableTotal';
            const label = item.name ?? item.row.name ?? '';
            return (
              <tr
                key={item.key}
                className={`border-t border-border ${total ? 'bg-muted/30 font-semibold' : ''}`}
              >
                <td className='border-r border-border px-3 py-2 align-middle'>
                  {/* A table of many columns scrolls sideways; the names keep a readable width instead of one word a line. */}
                  <div className='min-w-40 sm:min-w-56'>
                    {item.typedName ? (
                      <NameBox
                        value={item.name ?? ''}
                        label={label}
                        editable={editable}
                        onSave={(name) =>
                          void write('cell', {
                            rowKey: item.key,
                            column: -1,
                            name,
                          })
                        }
                      />
                    ) : (
                      <span>{label}</span>
                    )}
                    {item.hint ? (
                      <p className='mt-0.5 text-xs text-muted-foreground'>
                        {t(`accounting.financialNotes.hints.${item.hint}`)}
                      </p>
                    ) : null}
                  </div>
                </td>
                {item.cells.map((cell, index) => (
                  <td
                    key={index}
                    className='border-r border-border px-3 py-2 text-right tabular-nums align-middle last:border-r-0'
                  >
                    {table.textColumns?.includes(index) ? (
                      cell.source === 'manual' ? (
                        <NameBox
                          value={cell.text ?? ''}
                          label={`${label} ${table.columns[index] ?? ''}`.trim()}
                          placeholder={table.columns[index]}
                          editable={editable}
                          onSave={(name) =>
                            void write('cell', {
                              rowKey: item.key,
                              column: index,
                              name,
                            })
                          }
                        />
                      ) : null
                    ) : cell.source === 'manual' && editable ? (
                      <AmountBox
                        value={cell.value}
                        language={language}
                        label={`${label} ${table.columns[index] ?? ''}`.trim()}
                        onSave={(amount) =>
                          void write('cell', {
                            rowKey: item.key,
                            column: index,
                            amount,
                          })
                        }
                      />
                    ) : cell.value === null ? (
                      <span className='text-muted-foreground'>–</span>
                    ) : (
                      formatAmount(String(cell.value), language)
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The tab of the record: the note as the form of the circular lays it out, the ledger's figures and the person's own. */
function NoteBody({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const exporter = useExcelExport();
  const id = String(page.bundle.record.id);
  const { view, failed, saving, write } = useNote(id);
  const [asking, setAsking] = useState<'finalize' | 'reopen'>();
  const [busy, setBusy] = useState(false);
  if (failed && !view)
    return (
      <p className='text-sm text-muted-foreground'>
        {t('accounting.financialNotes.loadFailed')}
      </p>
    );
  if (!view)
    return (
      <div className='flex justify-center py-12'>
        <Spinner aria-hidden />
      </div>
    );
  const language = i18n.language;
  // The four quarters of B09a-DN print on one form.
  const interim = view.note.formKey.startsWith('b09aq');
  const framework =
    interim || view.note.formKey === 'b09dn' || view.note.formKey === 'b09dnklt'
      ? 'tt99'
      : 'tt133';
  const report = `${framework}.${interim ? 'b09a' : view.note.formKey}` as
    'tt99.b09dn' | 'tt99.b09a';
  const final = view.note.state === 'final';
  const mayChange = page.bundle.permissions.update;
  const editable = mayChange && !final;
  const move = async (action: 'finalize' | 'reopen'): Promise<void> => {
    setBusy(true);
    const ok = await write(action, {});
    setBusy(false);
    setAsking(undefined);
    if (ok) {
      toaster.show({
        type: 'success',
        title: t(
          action === 'finalize'
            ? 'accounting.financialNotes.finalized'
            : 'accounting.financialNotes.reopened',
        ),
      });
      page.reload();
    }
  };
  const blocks = blocksOf(view);
  return (
    <div data-slot='financial-note' className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
          <StatusBadge tone={final ? 'success' : 'warning'} size='sm'>
            {t(`accounting.financialNotes.state.${view.note.state}`)}
          </StatusBadge>
          {/* The interim notes are text only: no column comes from anywhere. */}
          {view.tables.length > 0 && (
            <span>
              {t(
                view.comparison === 'priorNote'
                  ? 'accounting.financialNotes.fromPriorNote'
                  : 'accounting.financialNotes.fromLedger',
              )}
            </span>
          )}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <span
            role='status'
            aria-live='polite'
            className='text-xs text-muted-foreground'
          >
            {saving === 'saving'
              ? t('accounting.financialNotes.saving')
              : saving === 'saved'
                ? t('accounting.financialNotes.saved')
                : ''}
          </span>
          <Button
            type='button'
            variant='secondary'
            data-slot='note-export'
            className='pointer-coarse:min-h-11'
            onClick={() =>
              void exporter.start(
                'accounting/reports/export',
                {
                  report: `${framework}${view.note.formKey}`,
                  filters: { noteId: id },
                  format: 'xlsx',
                  ...(['vi-VN', 'en-US', 'zh-CN'].includes(language)
                    ? { locale: language }
                    : {}),
                },
                view.note.name,
              )
            }
          >
            <FileDownIcon aria-hidden />
            {t('accounting.financialNotes.exportExcel')}
          </Button>
          <PrintButton
            target={{
              kind: 'report',
              report,
              filters: { noteId: id },
              fileName: view.note.name,
              title: view.note.name,
            }}
            title={view.note.name}
          />
          {mayChange ? (
            <Button
              type='button'
              variant={final ? 'outline' : 'default'}
              className='pointer-coarse:min-h-11'
              disabled={busy}
              onClick={() => setAsking(final ? 'reopen' : 'finalize')}
            >
              {t(
                final
                  ? 'accounting.financialNotes.reopen'
                  : 'accounting.financialNotes.finalize',
              )}
            </Button>
          ) : null}
        </div>
      </div>
      {view.checks.length ? (
        <div
          role='alert'
          className='rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) p-3 text-sm text-(--status-warning)'
        >
          <p className='font-medium'>
            {t('accounting.financialNotes.checkTitle')}
          </p>
          <ul className='mt-1 list-disc pl-5'>
            {view.checks.map((check, index) => (
              <li key={index} className='tabular-nums'>
                {t('accounting.financialNotes.checkLine', {
                  label: check.label,
                  column:
                    view.tables.find((table) => table.id === check.table)
                      ?.columns[check.column] ?? check.table,
                  note: formatAmount(String(check.note), language),
                  statement: formatAmount(String(check.statement), language),
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {blocks.length ? (
        blocks.map((block, index): ReactNode => {
          if (block.kind === 'table')
            return (
              <NoteTable
                key={`table-${block.table!.id}`}
                table={block.table!}
                rows={block.rows!}
                editable={editable}
                language={language}
                write={write}
              />
            );
          const item = block.row!;
          const { type, name, number, order } = item.row;
          if (type === 'section')
            return (
              <h3
                key={index}
                className='mt-4 border-b border-border pb-1 text-base font-semibold'
              >
                {name}
              </h3>
            );
          if (type === 'tableTitle')
            return (
              <h4 key={index} className='mt-2 text-sm font-medium'>
                {name}
              </h4>
            );
          if (type === 'part' || type === 'text')
            return (
              <div key={index} className='flex flex-col gap-1.5'>
                <p className='text-sm font-medium'>{name ?? number}</p>
                <TextBox
                  value={view.texts[String(order)] ?? ''}
                  label={name ?? String(order)}
                  editable={editable}
                  onSave={(text) => void write('text', { part: order, text })}
                />
              </div>
            );
          return null;
        })
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('accounting.financialNotes.empty')}
        </p>
      )}
      <ConfirmDialog
        open={asking !== undefined}
        onClose={() => setAsking(undefined)}
        tone='neutral'
        eyebrow={t('accounting.financialNotes.eyebrow')}
        title={t(
          asking === 'reopen'
            ? 'accounting.financialNotes.reopenAsk'
            : 'accounting.financialNotes.finalizeAsk',
        )}
        description={t(
          asking === 'reopen'
            ? 'accounting.financialNotes.reopenText'
            : 'accounting.financialNotes.finalizeText',
        )}
        confirmLabel={t(
          asking === 'reopen'
            ? 'accounting.financialNotes.reopen'
            : 'accounting.financialNotes.finalize',
        )}
        cancelLabel={t('accounting.financialNotes.keep')}
        busy={busy}
        onConfirm={() => asking && void move(asking)}
      />
      {exporter.dialog}
    </div>
  );
}

/** The notes tab, between "Thông tin" and "Nhật ký". */
export const FINANCIAL_NOTE_TABS = (
  t: (key: string) => string,
): readonly RecordTab[] => [
  {
    value: 'note',
    label: t('accounting.financialNotes.tab'),
    content: (page) => <NoteBody page={page} />,
  },
];
