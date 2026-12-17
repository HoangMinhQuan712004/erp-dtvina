import { useTranslation } from '@nocobase/i18n/client';
import { Plus, X } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { AmountInput } from '#components/amount-input';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useListData } from '#hooks/use-list-data';

import { useCatalogRows } from '../stock/catalog-rows.js';
import { isRefusal, useStockWrite } from '../stock/data.js';

/**
 * The common table of conversions on a unit's record ("1 tấn = 1.000 kg"): each row is its own write, so a change shows its
 * "Lưu" beside the box, and a new row is added from the last line.
 */

interface Conversion {
  readonly id: string;
  readonly fromUom: string;
  readonly fromName: string;
  readonly toUom: string;
  readonly toName: string;
  readonly factor: number;
}

export function UomConversions({
  recordId,
  editable,
}: {
  readonly recordId: string;
  readonly editable: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const read = useListData<{ data: readonly Conversion[] }>(
    `documents/uom/conversions?uom=${encodeURIComponent(recordId)}`,
  );
  const uoms = useCatalogRows('uom');
  const write = useStockWrite();
  const [drafts, setDrafts] = useState<
    Readonly<Record<string, number | string>>
  >({});
  const [other, setOther] = useState('');
  const [factor, setFactor] = useState<number | string>('');
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const rows = read.data?.data ?? [];
  const number = new Intl.NumberFormat(
    i18n.language.startsWith('vi') ? 'vi-VN' : i18n.language,
    { maximumFractionDigits: 9 },
  );
  const choices = uoms.rows
    .filter(
      (row) =>
        row.id !== recordId &&
        !rows.some((one) => one.fromUom === row.id || one.toUom === row.id),
    )
    .map((row) => ({ value: row.id, label: uoms.name(row.id) }));
  const own = uoms.name(recordId);

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
      read.reload();
      return true;
    } catch (error) {
      const detail = isRefusal(error)
        ? (
            error.payload as {
              error?: { reason?: string; metadata?: Record<string, unknown> };
            }
          )?.error
        : undefined;
      setProblem(
        t(
          detail?.reason
            ? `docs.errors.${detail.reason}`
            : 'catalogs.uomConversions.failed',
          {
            ...detail?.metadata,
            defaultValue: t('catalogs.uomConversions.failed'),
          },
        ),
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = (row: Conversion) => {
    const next = Number(drafts[row.id]);
    if (!(next > 0)) {
      setProblem(t('docs.errors.ITEM_UOM_FACTOR'));
      return;
    }
    void run(() =>
      write('PATCH', `documents/uom/conversions/${row.id}`, { factor: next }),
    ).then((done) => {
      if (done) setDrafts(({ [row.id]: _gone, ...rest }) => rest);
    });
  };
  const add = () => {
    void run(() =>
      write('POST', 'documents/uom/conversions', {
        fromUom: recordId,
        toUom: other,
        factor: Number(factor),
      }),
    ).then((done) => {
      if (!done) return;
      setOther('');
      setFactor('');
    });
  };

  return (
    <section data-slot='uom-conversions' className='flex flex-col gap-2'>
      <h2 className='text-sm font-semibold'>
        {t('catalogs.uomConversions.title')}
      </h2>
      {rows.length === 0 && !editable ? (
        <p className='text-sm text-muted-foreground'>
          {t('catalogs.uomConversions.empty')}
        </p>
      ) : (
        <ul className='divide-y rounded-lg border'>
          {rows.map((row) => (
            <li
              key={row.id}
              className='flex min-h-12 flex-wrap items-center gap-2 px-3 py-1.5'
            >
              <span className='tabular-nums'>{`1 ${row.fromName} =`}</span>
              {editable ? (
                <>
                  <form
                    className='flex items-center gap-2'
                    onSubmit={(event) => {
                      event.preventDefault();
                      save(row);
                    }}
                  >
                    <AmountInput
                      aria-label={t('catalogs.uomConversions.factorOf', {
                        from: row.fromName,
                        to: row.toName,
                      })}
                      className='w-40 text-right tabular-nums'
                      value={drafts[row.id] ?? row.factor}
                      onValue={(value) =>
                        setDrafts((held) => ({ ...held, [row.id]: value }))
                      }
                    />
                    <span>{row.toName}</span>
                    {drafts[row.id] !== undefined &&
                    Number(drafts[row.id]) !== row.factor ? (
                      <Button type='submit' size='sm' disabled={busy}>
                        {t('recordPage.save')}
                      </Button>
                    ) : null}
                  </form>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    className='ml-auto'
                    disabled={busy}
                    aria-label={t('catalogs.uomConversions.remove', {
                      from: row.fromName,
                      to: row.toName,
                    })}
                    onClick={() =>
                      void run(() =>
                        write('DELETE', `documents/uom/conversions/${row.id}`),
                      )
                    }
                  >
                    <X />
                  </Button>
                </>
              ) : (
                <span className='tabular-nums'>{`${number.format(row.factor)} ${row.toName}`}</span>
              )}
            </li>
          ))}
          {editable ? (
            <li className='px-3 py-2'>
              <form
                className='flex flex-wrap items-center gap-2'
                onSubmit={(event) => {
                  event.preventDefault();
                  add();
                }}
              >
                <span>{`1 ${own} =`}</span>
                <AmountInput
                  aria-label={t('catalogs.uomConversions.newFactor')}
                  className='w-40 text-right tabular-nums'
                  value={factor}
                  onValue={setFactor}
                />
                <Select
                  value={other}
                  onValueChange={(next) => setOther(String(next))}
                  items={choices}
                >
                  <SelectTrigger
                    aria-label={t('catalogs.uomConversions.otherUnit')}
                    className='w-40'
                  >
                    <SelectValue
                      placeholder={t('catalogs.uomConversions.otherUnit')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {choices.map((choice) => (
                      <SelectItem key={choice.value} value={choice.value}>
                        {choice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type='submit'
                  variant='outline'
                  disabled={busy || !other || !(Number(factor) > 0)}
                >
                  <Plus />
                  {t('catalogs.uomConversions.add')}
                </Button>
              </form>
            </li>
          ) : null}
        </ul>
      )}
      {problem ? (
        <p role='alert' className='text-sm text-destructive'>
          {problem}
        </p>
      ) : null}
    </section>
  );
}
