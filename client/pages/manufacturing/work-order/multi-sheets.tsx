/**
 * "Ghi sản lượng" of one operation for every item still to do there, and "Nhập thành phẩm" of every item done but not yet in the
 * warehouse (mock `tc-3`). One write, one transaction.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { X } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { ItemThumb } from '#components/item-photo';
import { FormDialog, OverlayFooter, OverlayHeader } from '#components/overlay';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import type { FlowStep } from '../flow/model.js';
import {
  mergedSteps,
  oneUnit,
  rowsOf,
  stillToMake,
  toReceive,
  type Row,
} from './multi-model.js';

interface Refusal {
  /** The index, in the rows sent, of the one refused. */
  readonly at: number;
  readonly text: string;
}

function useWrite(path: string, onDone: () => void) {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refusal>();
  const write = async (body: Record<string, unknown>): Promise<void> => {
    setBusy(true);
    setRefused(undefined);
    try {
      const done = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!done) return;
      announceDataChange({
        scopes: [
          'documents/workOrder',
          'documents/jobCard',
          'documents/manufactureEntry',
        ],
      });
      onDone();
    } catch (error) {
      settleSubmission(submission, error);
      const { reason, field, metadata } = error as {
        reason?: string;
        field?: string;
        metadata?: Record<string, unknown>;
      };
      const failed = t('manufacturingScreens.multi.failed');
      const text = reason
        ? t(`accounting.errors.${reason}`, {
            ...metadata,
            defaultValue: t(`docs.errors.${reason}`, {
              ...metadata,
              defaultValue: failed,
            }),
          })
        : failed;
      const at = /^rows\.(\d+)\./u.exec(field ?? '')?.[1];
      if (at === undefined) toaster.show({ type: 'error', title: text });
      else setRefused({ at: Number(at), text });
    } finally {
      setBusy(false);
    }
  };
  return { busy, refused, write, clear: () => setRefused(undefined) };
}

/** One item of a sheet: its picture and name, what is left, and the fields under them. */
function Card({
  product,
  note,
  error,
  aside,
  children,
}: {
  readonly product: Row;
  readonly note: string;
  readonly error?: string;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const items = useCatalogRows('item');
  const itemId = textOf(product.itemId);
  const picture = items.byId.get(itemId)?.imageFileId;
  return (
    <section
      data-slot='multi-sheet-item'
      className={cn(
        'grid gap-3 rounded-xl border bg-card p-3 focus-within:border-primary',
        error && 'border-destructive',
      )}
    >
      <div className='flex items-center gap-3'>
        <ItemThumb
          itemId={itemId}
          fileId={typeof picture === 'string' ? picture : null}
          size={44}
        />
        <div className='min-w-0 flex-1'>
          <b className='block text-sm break-words'>
            {textOf(product.itemName)}
          </b>
          <span className='text-13 text-muted-foreground'>{note}</span>
        </div>
        {aside}
      </div>
      {children}
      {error ? <p className='text-13 text-destructive'>{error}</p> : null}
    </section>
  );
}

function useWords() {
  const { t, i18n } = useTranslation();
  const uoms = useCatalogRows('uom');
  return {
    words: (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingScreens.multi.${key}`, options),
    figure: (value: number): string =>
      formatAmount(String(Math.round(value * 1000) / 1000), i18n.language),
    unit: (id: unknown): string => uoms.name(textOf(id)).toLocaleLowerCase(),
  };
}

const FIELD = 'h-11 w-full text-right text-base font-semibold';

export function OutputSheet({
  record,
  step,
  title,
  onClose,
}: {
  readonly record: Row;
  readonly step: FlowStep;
  /** "Ép khay, Máy ép nhựa 250 tấn". */
  readonly title: string;
  readonly onClose: () => void;
}): ReactElement {
  const { words, figure, unit } = useWords();
  const { rowOf, progress } = mergedSteps(record);
  // The one being worked comes first: the cursor starts on it.
  const rows = rowsOf(record, 'products')
    .filter((product) => stillToMake(product, rowOf(step, product)) > 0)
    .sort(
      (a, b) =>
        Number(numberOf(rowOf(step, b)?.completedQty) > 0) -
        Number(numberOf(rowOf(step, a)?.completedQty) > 0),
    );
  const [typed, setTyped] = useState<
    Readonly<Record<string, { good: string; lost: string }>>
  >({});
  const { busy, refused, write, clear } = useWrite(
    `manufacturing/workOrders/${encodeURIComponent(textOf(record.id))}/report`,
    onClose,
  );
  const valueOf = (product: Row) =>
    typed[textOf(product.id)] ?? { good: '', lost: '' };
  const written = rows.filter(
    (product) =>
      numberOf(valueOf(product).good) + numberOf(valueOf(product).lost) > 0,
  );
  // What was typed over what the operation before has handed on (or over what is left to make).
  const over = (product: Row): string | undefined => {
    const { good, lost } = valueOf(product);
    const at = progress(step, product);
    const may = step.previous.length
      ? at.available
      : stillToMake(product, rowOf(step, product));
    return numberOf(good) + numberOf(lost) > may + 1e-9
      ? words(step.previous.length ? 'overBefore' : 'overLeft', {
          qty: figure(may),
          uom: unit(product.uomId),
        })
      : undefined;
  };
  const total = written.reduce(
    (sum, product) => sum + numberOf(valueOf(product).good),
    0,
  );
  const uom = oneUnit(written);
  const set = (product: Row, name: 'good' | 'lost', value: string): void => {
    clear();
    setTyped((before) => ({
      ...before,
      [textOf(product.id)]: {
        ...(before[textOf(product.id)] ?? { good: '', lost: '' }),
        [name]: value,
      },
    }));
  };
  const blocked = rows.some((product) => over(product));

  return (
    <FormDialog
      open
      onClose={onClose}
      size='sm'
      dirty={written.length > 0}
      busy={busy}
      header={
        <OverlayHeader
          title={words('report')}
          meta={<span className='text-13 text-muted-foreground'>{title}</span>}
        />
      }
      footer={
        <OverlayFooter
          cleanText={words('blankSkips')}
          primary={{
            label:
              total > 0 && uom
                ? words('reportQty', { qty: figure(total), uom: unit(uom) })
                : words('report'),
            disabled: !written.length || blocked,
            busy,
            onClick: () =>
              void write({
                sequence: numberOf(step.values.sequence),
                rows: written.map((product) => ({
                  productId: textOf(product.id),
                  good: numberOf(valueOf(product).good),
                  lost: numberOf(valueOf(product).lost),
                })),
              }),
          }}
        />
      }
    >
      <div className='grid gap-3'>
        {rows.map((product, index) => (
          <Card
            key={textOf(product.id)}
            product={product}
            note={words('leftToDo', {
              qty: figure(stillToMake(product, rowOf(step, product))),
              uom: unit(product.uomId),
            })}
            error={
              over(product) ??
              (refused &&
              written[refused.at] &&
              written[refused.at].id === product.id
                ? refused.text
                : undefined)
            }
          >
            <div className='grid grid-cols-2 gap-3'>
              {(['good', 'lost'] as const).map((name) => (
                <label key={name} className='grid gap-1'>
                  <span className='text-13 text-muted-foreground'>
                    {words(name)}
                  </span>
                  <NumberCell
                    id={
                      index === 0 && name === 'good'
                        ? 'multi-output-first'
                        : undefined
                    }
                    value={valueOf(product)[name]}
                    onChange={(value) => set(product, name, value)}
                    unit='number'
                    placeholder='0'
                    label={`${words(name)} ${textOf(product.itemName)}`}
                    className={FIELD}
                  />
                </label>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </FormDialog>
  );
}

export function ReceiveSheet({
  record,
  onClose,
}: {
  readonly record: Row;
  readonly onClose: () => void;
}): ReactElement {
  const { words, figure, unit } = useWords();
  const [rows, setRows] = useState(() =>
    rowsOf(record, 'products').filter(
      (product) => toReceive(record, product) > 0,
    ),
  );
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const { busy, refused, write, clear } = useWrite(
    `manufacturing/workOrders/${encodeURIComponent(textOf(record.id))}/receive`,
    onClose,
  );
  const valueOf = (product: Row): string =>
    typed[textOf(product.id)] ?? String(toReceive(record, product));
  const written = rows.filter((product) => numberOf(valueOf(product)) > 0);
  const total = written.reduce(
    (sum, product) => sum + numberOf(valueOf(product)),
    0,
  );
  const uom = oneUnit(written);

  return (
    <FormDialog
      open
      onClose={onClose}
      size='sm'
      dirty={Object.keys(typed).length > 0}
      busy={busy}
      header={<OverlayHeader title={words('receive')} />}
      footer={
        <OverlayFooter
          cleanText={words('itemCount', { count: written.length })}
          primary={{
            label: uom
              ? words('receiveQty', { qty: figure(total), uom: unit(uom) })
              : words('receive'),
            disabled: !written.length,
            busy,
            onClick: () =>
              void write({
                rows: written.map((product) => ({
                  productId: textOf(product.id),
                  qty: numberOf(valueOf(product)),
                })),
              }),
          }}
        />
      }
    >
      <div className='grid gap-3'>
        {rows.length ? null : (
          <p className='text-sm text-muted-foreground'>
            {words('nothingToReceive')}
          </p>
        )}
        {rows.map((product) => (
          <Card
            key={textOf(product.id)}
            product={product}
            note={words('doneNotReceived', {
              qty: figure(toReceive(record, product)),
              uom: unit(product.uomId),
            })}
            error={
              refused && written[refused.at]?.id === product.id
                ? refused.text
                : undefined
            }
            aside={
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                className='pointer-coarse:size-11'
                aria-label={words('leaveOut', {
                  name: textOf(product.itemName),
                })}
                onClick={() => {
                  clear();
                  setRows(rows.filter((other) => other !== product));
                }}
              >
                <X />
              </Button>
            }
          >
            <NumberCell
              value={valueOf(product)}
              onChange={(value) => {
                clear();
                setTyped((before) => ({
                  ...before,
                  [textOf(product.id)]: value,
                }));
              }}
              unit='number'
              placeholder='0'
              label={`${words('receiveLabel')} ${textOf(product.itemName)}`}
              className={FIELD}
            />
          </Card>
        ))}
      </div>
    </FormDialog>
  );
}
