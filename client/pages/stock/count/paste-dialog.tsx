/** "Dán từ Excel" of the opening stock: the rows are read and matched first, and only the matched ones are added. */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { DocDialog } from '#components/document-form';
import { Textarea } from '#components/ui/textarea';
import type { DescribedField } from '#components/document-list';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { COUNT_KEY } from '../voucher-config.js';
import { parsePasted, type PastedRow } from './model.js';

interface Placed {
  readonly itemCode: string | null;
  readonly itemName: string | null;
  readonly stockUom: string | null;
  readonly warehouse: string | null;
}

const MAX = 500;

export function PasteDialog({
  initial,
  warehouse,
  itemField,
  onClose,
  onAdd,
}: {
  readonly initial: string;
  readonly warehouse: string;
  readonly itemField: DescribedField | undefined;
  readonly onClose: () => void;
  readonly onAdd: (rows: readonly LineDraft[]) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const [text, setText] = useState(initial);
  const [read, setRead] = useState<{
    readonly pasted: readonly PastedRow[];
    readonly placed: readonly Placed[];
  }>();
  const [failed, setFailed] = useState(false);
  // What the person chose for a row the server did not match.
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const latest = useRef(0);

  useEffect(() => {
    const serial = ++latest.current;
    // One line with no tab is still a row here: it was typed into this box.
    const pasted = parsePasted(`${text.trimEnd()}\n`, warehouse)
      ?? parsePasted(`${text.trimEnd()}\t`, warehouse);
    const timer = window.setTimeout(() => {
      setFailed(false);
      setChosen({});
      if (!text.trim() || !pasted) {
        setRead(undefined);
        return;
      }
      const rows = pasted.slice(0, MAX);
      void api
        .request<{ data: { rows: readonly Placed[] } }>({
          path: 'stock/reconciliations/resolve',
          method: 'POST',
          json: {
            rows: rows.map((row) => ({
              item: row.item,
              warehouse: row.warehouse || null,
            })),
          },
        })
        .then(({ data }) => {
          if (latest.current === serial)
            setRead({ pasted: rows, placed: data.rows });
        })
        .catch(() => {
          if (latest.current === serial) setFailed(true);
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [api, text, warehouse]);

  const ready = (read?.pasted ?? []).flatMap((source, index): LineDraft[] => {
    const placed = read!.placed[index];
    const itemCode = chosen[index] ?? placed?.itemCode ?? '';
    const place = placed?.warehouse || source.warehouse || warehouse;
    if (!itemCode || !place) return [];
    return [
      {
        key: `pasted-${Date.now()}-${index}`,
        values: {
          itemCode,
          itemName: chosen[index] ? '' : (placed?.itemName ?? ''),
          warehouse: place,
          stockUom: chosen[index] ? '' : (placed?.stockUom ?? ''),
          qty: source.qty === undefined ? '' : String(source.qty),
          valuationRate: source.rate === undefined ? '' : String(source.rate),
        },
      },
    ];
  });
  const number = (value: number | undefined): string =>
    value === undefined ? '' : formatAmount(String(value), i18n.language);

  return (
    <DocDialog
      open
      size='lg'
      onClose={onClose}
      title={t('stockShort.paste.title')}
      dirty={Boolean(text.trim())}
      primary={{
        label: t('stockShort.paste.add', { count: ready.length }),
        disabled: !ready.length,
        onSelect: () => onAdd(ready),
      }}
    >
      <p className='text-13 text-muted-foreground'>
        {t('stockShort.paste.hint')}
      </p>
      <Textarea
        autoFocus
        rows={4}
        value={text}
        aria-label={t('stockShort.paste.title')}
        onChange={(event) => setText(event.target.value)}
        className='mt-2 font-mono text-13'
      />
      {failed ? (
        <p role='alert' className='mt-2 text-13 text-destructive'>
          {t('stockShort.paste.failed')}
        </p>
      ) : null}
      {read?.pasted.length ? (
        <div className='mt-3 max-h-[40vh] overflow-auto rounded-lg border'>
          <table className='w-full text-13 [&_td]:border [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:px-2 [&_th]:py-1.5'>
            <tbody>
              {read.pasted.map((row, index) => {
                const matched = Boolean(read.placed[index]?.itemCode);
                return (
                  <tr key={index}>
                    <td className='break-words'>
                      {read.placed[index]?.itemName ?? row.item}
                    </td>
                    <td className='text-right tabular-nums'>{number(row.qty)}</td>
                    <td className='text-right tabular-nums'>{number(row.rate)}</td>
                    <td className='w-48'>
                      {matched ? (
                        <span className='font-medium text-tone-green-foreground'>
                          {t('stockShort.paste.matched')}
                        </span>
                      ) : itemField ? (
                        <DocControl
                          docType={COUNT_KEY}
                          field={itemField}
                          line='items'
                          id={`paste-item-${index}`}
                          label={t('stockShort.paste.choose')}
                          value={chosen[index] ?? ''}
                          onChange={(next) =>
                            setChosen((held) => ({ ...held, [index]: next }))
                          }
                          head={{}}
                          bare
                          placeholder={t('stockShort.paste.choose')}
                        />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </DocDialog>
  );
}
