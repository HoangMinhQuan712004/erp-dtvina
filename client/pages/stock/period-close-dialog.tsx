import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { useState, type ReactElement } from 'react';

import { useFeatureOff } from '#lib/features';

import { FormDialog, OverlayFooter, OverlayHeader } from '#components/overlay';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { dayText } from '#lib/day-text';

import {
  isRefusal,
  monthText,
  numberText,
  signedText,
  useStockWrite,
  type PeriodPreview,
} from './data.js';

/**
 * "Chốt tháng 11" (docs/design/kho-ui.md, mục 7; mock thiet-lap.html ?s=chot): what the close does before it does it, all from the
 * server's preview. The entries it rewrites grouped by the counter account of the issue, the averages that change most and the factor
 * table of the book-rate items. Closing queues the job and the page shows its progress.
 */
export interface PeriodCloseDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly preview: PeriodPreview | undefined;
  /** Stock vouchers still in draft with a date in the month. */
  readonly drafts: number;
  readonly onDone: () => void;
}

const delta = (value: number, language: string): ReactElement => (
  <span
    className={
      value > 0
        ? 'text-destructive'
        : value < 0
          ? 'text-(--status-success)'
          : undefined
    }
  >
    {signedText(value, language)}
  </span>
);

export function PeriodCloseDialog({
  open,
  onClose,
  preview,
  drafts,
  onDone,
}: PeriodCloseDialogProps): ReactElement {
  const { t, i18n } = useTranslation();
  const write = useStockWrite();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  // Kế toán off: the dialog keeps the averages and says nothing of the entries it rewrites underneath.
  const noAccounting = useFeatureOff('accounting');
  const language = i18n.language;
  const num = (value: number): string => numberText(value, language);
  const itemLine = (row: {
    itemCode: string;
    itemNumber: string | null;
    stockAccountNumber: string | null;
  }): string =>
    row.stockAccountNumber && !noAccounting
      ? t('stockUi.period.dialog.itemLine', {
          code: row.itemNumber ?? row.itemCode,
          account: row.stockAccountNumber,
        })
      : (row.itemNumber ?? row.itemCode);
  const month = preview ? monthText(preview.period) : '';
  const short = preview ? month.split('/')[0].replace(/^0/u, '') : '';
  const blocked = (preview?.blockers.length ?? 0) > 0;
  const submit = async (): Promise<void> => {
    if (!preview) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await write(
        'POST',
        `stock/valuation/periods/${preview.period}/close`,
        {},
        ['stock/valuation'],
      );
      onDone();
      onClose();
    } catch (error) {
      setProblem(
        isRefusal(error) &&
          error.reason &&
          t(`accounting.errors.${error.reason}`, { defaultValue: '' })
          ? t(`accounting.errors.${error.reason}`)
          : t('stockUi.period.closeFailed'),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      size='lg'
      busy={busy}
      header={
        <OverlayHeader
          eyebrow={t('stockUi.period.title')}
          title={t('stockUi.period.dialog.title', { month })}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('stockUi.period.close', { month: short }),
            onClick: () => void submit(),
            disabled: !preview || blocked || preview.itemCount === 0,
            busy,
          }}
          cleanText={<span aria-hidden />}
          cancelLabel={t('actions.cancel')}
          onCancel={onClose}
        />
      }
    >
      {preview ? (
        <div className='flex flex-col gap-5'>
          <dl className='grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2'>
            <div className='flex justify-between gap-4'>
              <dt className='text-muted-foreground'>
                {t('stockUi.period.dialog.items')}
              </dt>
              <dd className='tabular-nums'>{num(preview.itemCount)}</dd>
            </div>
            <div className='flex justify-between gap-4'>
              <dt className='text-muted-foreground'>
                {t('stockUi.period.dialog.provisional')}
              </dt>
              <dd className='tabular-nums'>{num(preview.provisionalValue)}</dd>
            </div>
            <div className='flex justify-between gap-4'>
              <dt className='text-muted-foreground'>
                {t('stockUi.period.dialog.rows')}
              </dt>
              <dd className='tabular-nums'>{num(preview.rowCount)}</dd>
            </div>
            <div className='flex justify-between gap-4 text-base font-semibold'>
              <dt>{t('stockUi.period.dialog.final')}</dt>
              <dd className='tabular-nums'>{num(preview.finalValue)}</dd>
            </div>
          </dl>

          {preview.blockers.length > 0 ? (
            <ul className='flex flex-col gap-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive'>
              {preview.blockers.map((blocker) => (
                <li key={blocker.reason}>{blocker.message}</li>
              ))}
            </ul>
          ) : null}

          {noAccounting ? null : (
            <section className='flex flex-col gap-2'>
              <h3 className='text-sm font-semibold'>
                {t('stockUi.period.dialog.entries', {
                  day: dayText(preview.endDate),
                })}
              </h3>
              <div className='hidden rounded-lg border sm:block'>
                <Table data-column-lines>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('stockUi.period.dialog.debit')}</TableHead>
                      <TableHead>{t('stockUi.period.dialog.credit')}</TableHead>
                      <TableHead className='text-right'>
                        {t('stockUi.period.dialog.amount')}
                      </TableHead>
                      <TableHead>{t('stockUi.period.dialog.from')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.entries.map((entry) => (
                      <TableRow
                        key={`${entry.counterAccount}-${entry.stockAccount}`}
                      >
                        <TableCell>
                          {[entry.counterNumber, entry.counterName]
                            .filter(Boolean)
                            .join(' ')}
                        </TableCell>
                        <TableCell>{entry.stockNumber}</TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {num(entry.amount)}
                        </TableCell>
                        <TableCell className='text-muted-foreground'>
                          {t('stockUi.period.dialog.rowsFrom', {
                            count: entry.rows,
                          })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className='font-medium'>
                        {t('stockUi.period.dialog.total')}
                      </TableCell>
                      <TableCell />
                      <TableCell className='text-right font-medium tabular-nums'>
                        {num(
                          preview.entries.reduce(
                            (sum, entry) => sum + entry.amount,
                            0,
                          ),
                        )}
                      </TableCell>
                      <TableCell className='font-medium'>
                        {t('stockUi.period.dialog.rowsFrom', {
                          count: preview.rowCount,
                        })}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <ul className='flex flex-col gap-2 sm:hidden'>
                {preview.entries.map((entry) => (
                  <li
                    key={`${entry.counterAccount}-${entry.stockAccount}`}
                    className='rounded-lg border p-3 text-sm'
                  >
                    <div className='flex justify-between gap-3 font-medium'>
                      <span>
                        {t('stockUi.period.dialog.pair', {
                          debit: entry.counterNumber ?? '',
                          credit: entry.stockNumber ?? '',
                        })}
                      </span>
                      <span className='tabular-nums'>{num(entry.amount)}</span>
                    </div>
                    <p className='text-xs text-muted-foreground'>
                      {t('stockUi.period.dialog.rowsFrom', {
                        count: entry.rows,
                      })}
                    </p>
                  </li>
                ))}
              </ul>
              <p className='text-xs text-muted-foreground'>
                {t('stockUi.period.dialog.keeps')}
              </p>
            </section>
          )}

          {preview.topChanges.length > 0 ? (
            <section className='flex flex-col gap-2'>
              <h3 className='flex items-baseline gap-2 text-sm font-semibold'>
                {t('stockUi.period.dialog.top')}
                <span className='text-xs font-normal text-muted-foreground'>
                  {t('stockUi.period.dialog.topOf', {
                    shown: preview.topChanges.length,
                    total: preview.itemCount,
                  })}
                </span>
              </h3>
              <div className='hidden rounded-lg border sm:block'>
                <Table data-column-lines>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('stockUi.period.dialog.item')}</TableHead>
                      <TableHead className='text-right'>
                        {t('stockUi.period.dialog.provisionalRate')}
                      </TableHead>
                      <TableHead className='text-right'>
                        {t('stockUi.period.dialog.finalRate')}
                      </TableHead>
                      <TableHead className='text-right'>
                        {t('stockUi.period.dialog.change')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.topChanges.map((row) => (
                      <TableRow key={`${row.itemCode}-${row.method}`}>
                        <TableCell className='whitespace-normal'>
                          <div className='font-medium'>
                            {row.itemName ?? row.itemCode}
                          </div>
                          <div className='text-xs text-muted-foreground'>
                            {itemLine(row)}
                          </div>
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {numberText(row.provisionalRate, language, 2)}
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {numberText(row.finalRate, language, 2)}
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {delta(row.delta, language)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className='flex flex-col gap-2 sm:hidden'>
                {preview.topChanges.map((row) => (
                  <li
                    key={`${row.itemCode}-${row.method}`}
                    className='rounded-lg border p-3 text-sm'
                  >
                    <div className='flex justify-between gap-3 font-medium'>
                      <span>{row.itemName ?? row.itemCode}</span>
                      <span className='tabular-nums'>
                        {delta(row.delta, language)}
                      </span>
                    </div>
                    <p className='text-xs text-muted-foreground'>
                      {t('stockUi.period.dialog.rateMove', {
                        from: numberText(row.provisionalRate, language, 2),
                        to: numberText(row.finalRate, language, 2),
                      })}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {preview.factors.length > 0 ? (
            <section className='flex flex-col gap-2'>
              <h3 className='flex items-baseline gap-2 text-sm font-semibold'>
                {t('stockUi.period.dialog.factors')}
                <span className='text-xs font-normal text-muted-foreground'>
                  {t('stockUi.period.dialog.factorItems', {
                    count: preview.factors.length,
                  })}
                </span>
              </h3>
              <div className='hidden rounded-lg border sm:block'>
                <Table data-column-lines>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('stockUi.period.dialog.item')}</TableHead>
                      <TableHead className='text-right'>
                        {t('stockUi.period.dialog.bookValue')}
                      </TableHead>
                      <TableHead className='text-right'>
                        {t('stockUi.period.dialog.actualValue')}
                      </TableHead>
                      <TableHead className='text-right'>
                        {t('stockUi.period.dialog.factor')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.factors.map((row) => (
                      <TableRow key={`${row.itemCode}-${row.method}`}>
                        <TableCell className='whitespace-normal'>
                          <div className='font-medium'>
                            {row.itemName ?? row.itemCode}
                          </div>
                          <div className='text-xs text-muted-foreground'>
                            {itemLine(row)}
                          </div>
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {num(row.bookValue)}
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {num(row.actualValue)}
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {numberText(row.factor, language, 4)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className='flex flex-col gap-2 sm:hidden'>
                {preview.factors.map((row) => (
                  <li
                    key={`${row.itemCode}-${row.method}`}
                    className='rounded-lg border p-3 text-sm'
                  >
                    <div className='flex justify-between gap-3 font-medium'>
                      <span>{row.itemName ?? row.itemCode}</span>
                      <span className='tabular-nums'>
                        {numberText(row.factor, language, 4)}
                      </span>
                    </div>
                    <p className='text-xs text-muted-foreground'>
                      {t('stockUi.period.dialog.factorMove', {
                        book: num(row.bookValue),
                        actual: num(row.actualValue),
                      })}
                    </p>
                  </li>
                ))}
              </ul>
              <p className='text-xs text-muted-foreground'>
                {t('stockUi.period.dialog.factorHint')}
              </p>
            </section>
          ) : null}

          {preview.itemErrors.length > 0 ? (
            <ul className='flex flex-col gap-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive'>
              {preview.itemErrors.map((error) => (
                <li
                  key={`${error.itemCode}-${error.reason}`}
                >{`${error.itemCode}: ${error.message}`}</li>
              ))}
            </ul>
          ) : null}

          <div className='flex gap-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) p-3 text-sm'>
            <TriangleAlert
              className='mt-0.5 size-4 shrink-0 text-(--status-warning)'
              aria-hidden
            />
            <p>
              <strong className='font-semibold'>
                {t('stockUi.period.dialog.locks', { month: short })}
              </strong>
              {drafts > 0 ? (
                <>
                  {' '}
                  {t('stockUi.period.dialog.drafts', {
                    count: drafts,
                    month: short,
                  })}{' '}
                  <Link
                    className='font-medium underline'
                    to={`/stock/entries?status=draft`}
                  >
                    {t('stockUi.period.dialog.viewDrafts', { count: drafts })}
                  </Link>
                </>
              ) : null}
            </p>
          </div>
          {problem ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  );
}
