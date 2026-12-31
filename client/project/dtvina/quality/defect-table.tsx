import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';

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

import type { Defect } from '../../../../server/project/dtvina/quality/defects.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { inspectionHref } from './model.js';
import { useDefectWords } from './use-defect-words.js';

/** A defect; the report says for whom the work order is, too. */
type Shown = Defect & {
  readonly customers?: readonly { readonly name: string }[];
};

const LINK =
  'font-medium text-primary tabular-nums hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center';

const inspectionLink = (row: Defect): ReactElement => (
  <Link to={inspectionHref(row.inspectionId)} className={LINK}>
    {row.inspectionNumber}
  </Link>
);
const orderLink = (row: Defect): ReactElement => (
  <Link
    to={`${WORK_ORDER_PATH}/${encodeURIComponent(row.workOrderId)}`}
    className={LINK}
  >
    {row.workOrderNumber}
  </Link>
);
const buyers = (row: Shown): string =>
  (row.customers ?? []).map(({ name }) => name).join(', ');

/** One row for each defect, which opens its inspection; the numbers open the inspection and the work order. */
export function DefectTable({
  rows,
  withCustomers = false,
  sum,
}: {
  readonly rows: readonly Shown[];
  readonly withCustomers?: boolean;
  /** The pieces of these rows, for a row at the foot. */
  readonly sum?: number;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const words = useDefectWords();
  const label = (name: string): string => t(`dtvInspection.fields.${name}`);
  return (
    <>
      {sum === undefined ? null : (
        <p className='text-sm font-medium md:hidden'>
          {t('dtvInspection.report.sum', { count: rows.length })}:{' '}
          {words.qty('broken', sum)}
        </p>
      )}
      <ul className='grid gap-2 md:hidden'>
        {rows.map((row) => (
          <li
            key={row.id}
            className='grid gap-1 rounded-lg border bg-card p-3 text-sm'
          >
            <span className='flex items-baseline justify-between gap-2'>
              <b>{words.kind(row.kind)}</b>
              <b className='text-destructive tabular-nums'>
                {words.qty(row.kind, row.qty)}
              </b>
            </span>
            {row.note ? <span>{row.note}</span> : null}
            <span className='text-muted-foreground'>
              {[
                row.itemName,
                row.operationName,
                withCustomers ? buyers(row) : '',
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
            <span className='flex flex-wrap items-center gap-x-4'>
              {inspectionLink(row)}
              {orderLink(row)}
              <span className='ml-auto text-muted-foreground tabular-nums'>
                {dayText(row.inspectedOn ?? '')}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className='hidden rounded-lg border bg-card md:block'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{label('kind')}</TableHead>
              <TableHead className='text-right'>{label('qty')}</TableHead>
              <TableHead>{label('defectNote')}</TableHead>
              <TableHead>{t('dtvInspection.title')}</TableHead>
              <TableHead>{label('workOrderId')}</TableHead>
              <TableHead>{label('itemId')}</TableHead>
              <TableHead>{label('operationId')}</TableHead>
              {withCustomers ? (
                <TableHead>{label('customer')}</TableHead>
              ) : null}
              <TableHead>{label('inspectedOn')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.id}
                className='cursor-pointer'
                onClick={(event) => {
                  // The two numbers have ways of their own.
                  if (!(event.target as Element).closest('a'))
                    void navigate(inspectionHref(row.inspectionId));
                }}
              >
                <TableCell className='font-medium'>
                  {words.kind(row.kind)}
                </TableCell>
                <TableCell className='text-right text-destructive tabular-nums'>
                  {words.qty(row.kind, row.qty)}
                </TableCell>
                <TableCell className='min-w-48 whitespace-normal'>
                  {row.note}
                </TableCell>
                <TableCell>{inspectionLink(row)}</TableCell>
                <TableCell>{orderLink(row)}</TableCell>
                <TableCell className='min-w-40 whitespace-normal'>
                  {row.itemName}
                </TableCell>
                <TableCell className='whitespace-normal'>
                  {row.operationName}
                </TableCell>
                {withCustomers ? (
                  <TableCell className='min-w-36 whitespace-normal'>
                    {buyers(row)}
                  </TableCell>
                ) : null}
                <TableCell className='tabular-nums'>
                  {dayText(row.inspectedOn ?? '')}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          {sum === undefined ? null : (
            <TableFooter>
              <TableRow>
                <TableCell>
                  {t('dtvInspection.report.sum', { count: rows.length })}
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  {words.qty('broken', sum)}
                </TableCell>
                <TableCell colSpan={withCustomers ? 7 : 6} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </>
  );
}
