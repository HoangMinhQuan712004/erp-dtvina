import { copyText, useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, ClipboardPaste, Copy } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Textarea } from '#components/ui/textarea';

import type { Values } from '../../catalogs/lines-editor.js';
import {
  PASTE_COLUMNS,
  matchParty,
  parsePaste,
  sourceOf,
  templateHeader,
  type Head,
} from './model.js';

/**
 * "Dán từ Excel": rows copied from a sheet land here as text, are read into columns (named in the dialog, so the person knows what
 * to copy), and join the table. A first line that names the columns is left out. Without "Tạo đối tượng nếu chưa có" the first
 * column is looked up among the customers or suppliers by name or code; one that is not found is left empty on its row, where the
 * person picks it (or the server says it is missing). With it, the first column is the name the party will be made under.
 */
export function PasteDialog({
  open,
  purchasing = false,
  head,
  today,
  onClose,
  onAdd,
}: {
  readonly open: boolean;
  readonly purchasing?: boolean;
  readonly head: Head;
  readonly today: string;
  readonly onClose: () => void;
  readonly onAdd: (rows: readonly Values[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [unmatched, setUnmatched] = useState(0);
  const purchase = head.invoiceType === 'purchase';
  const columns = PASTE_COLUMNS.filter(
    (field) => purchase || field !== 'supplierInvoiceDate',
  );
  const names = columns.map((field) =>
    t(
      field === 'party'
        ? head.createMissingParty
          ? 'accountingOpening.fields.partyName'
          : purchase
            ? 'accountingOpening.fields.supplier'
            : 'accountingOpening.fields.customer'
        : `accountingOpening.fields.${field}`,
    ),
  );
  const parsed = useMemo(
    () => parsePaste(text, today, purchase),
    [text, today, purchase],
  );
  const unreadable = parsed.rows.filter((row) => row.unreadable.length).length;

  async function add(): Promise<void> {
    setBusy(true);
    setUnmatched(0);
    try {
      const rows: Values[] = [];
      let missed = 0;
      const known = new Map<string, string | undefined>();
      for (const row of parsed.rows) {
        const values: Record<string, string> = { ...row.values };
        if (row.party) {
          if (head.createMissingParty) values.partyName = row.party;
          else {
            if (!known.has(row.party)) {
              const source = sourceOf(head.invoiceType, 'party');
              let id: string | undefined;
              try {
                const { data } = await api.request<{
                  data: { id: string; code?: string | null; name: string }[];
                }>({
                  path: source ?? '',
                  query: { search: row.party },
                });
                id = matchParty(row.party, data);
              } catch {
                id = undefined;
              }
              known.set(row.party, id);
            }
            const id = known.get(row.party);
            if (id) values.party = id;
            else missed += 1;
          }
        }
        rows.push(values);
      }
      setUnmatched(missed);
      setText('');
      onAdd(rows);
    } finally {
      setBusy(false);
    }
  }

  async function copy(): Promise<void> {
    const ok = await copyText(templateHeader(names));
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 2500);
  }

  return (
    <FormDialog
      open={open}
      onClose={() => {
        setText('');
        onClose();
      }}
      busy={busy}
      size='lg'
      dirty={text.trim() !== ''}
      header={
        <OverlayHeader
          lead={<TileLead icon={ClipboardPaste} tone='green' />}
          eyebrow={t(
            purchasing
              ? 'purchasingPay.payables.openingDebts'
              : 'accountingOpening.title',
          )}
          title={t('accountingOpening.paste.title')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label:
              parsed.rows.length > 0
                ? t('accountingOpening.paste.add', {
                    count: parsed.rows.length,
                  })
                : t('accountingOpening.paste.addNone'),
            disabled: parsed.rows.length === 0,
            busy,
            onClick: () => void add(),
          }}
          cleanText={
            unmatched > 0
              ? t('accountingOpening.paste.unmatched', { count: unmatched })
              : t('accountingOpening.paste.note')
          }
        />
      }
    >
      <FormSection description={t('accountingOpening.paste.intro')}>
        <div data-slot='paste-columns' className='flex flex-col gap-2'>
          <p className='text-[13px] font-medium'>
            {t('accountingOpening.paste.columns')}
          </p>
          <ol className='flex flex-wrap gap-x-2 gap-y-1 text-[13px]'>
            {names.map((name, index) => (
              <li
                key={name}
                className='flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1'
              >
                <span className='tabular-nums text-muted-foreground'>
                  {index + 1}
                </span>
                {name}
              </li>
            ))}
          </ol>
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => void copy()}
              data-action='copy-template'
              className='pointer-coarse:h-11'
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {t(
                copied
                  ? 'accountingOpening.paste.copied'
                  : 'accountingOpening.paste.copyHeader',
              )}
            </Button>
            <span className='text-xs text-muted-foreground'>
              {t('accountingOpening.paste.templateWhy')}
            </span>
          </div>
        </div>
        <FormField
          id='opening-paste'
          label={t('accountingOpening.paste.label')}
          hint={t('accountingOpening.paste.hint')}
        >
          <Textarea
            id='opening-paste'
            rows={8}
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            className='min-h-40 font-mono text-[13px]'
            spellCheck={false}
            placeholder={t('accountingOpening.paste.placeholder')}
          />
        </FormField>
        {parsed.rows.length > 0 ? (
          <p
            role='status'
            data-slot='paste-read'
            className='text-[13px] text-muted-foreground'
          >
            {t('accountingOpening.paste.read', { count: parsed.rows.length })}
            {parsed.header
              ? ` ${t('accountingOpening.paste.headerSkipped')}`
              : ''}
            {unreadable > 0 ? (
              <span className='block text-(--status-warning)'>
                {t('accountingOpening.paste.unreadable', { count: unreadable })}
              </span>
            ) : null}
          </p>
        ) : null}
      </FormSection>
    </FormDialog>
  );
}
