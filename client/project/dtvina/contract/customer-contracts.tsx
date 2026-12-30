import { useTranslation } from '@nocobase/i18n/client';
import { Handshake, Plus } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocumentRecord } from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { textOf } from '../../../pages/catalogs/form-model.js';
import { useViewText } from '../../../pages/stock/view-parts.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { CONTRACT_KEY, CONTRACT_PATH } from './model.js';
import { ContractStatus } from './status.js';

/** The contracts of one customer, newest first, for a tab of the customer. The value is there only for who may see the price. */
export function CustomerContracts({
  customerId,
}: {
  readonly customerId: string;
}): ReactElement {
  const { t } = useTranslation();
  const { money } = useViewText();
  const create = useDocumentCan(CONTRACT_KEY, 'create').can;
  const filter = JSON.stringify([
    { field: 'customerId', op: 'eq', value: customerId },
  ]);
  const read = useListData<{ data: { items: readonly DocumentRecord[] } }>(
    `documents/${CONTRACT_KEY}/records?filter=${encodeURIComponent(filter)}&limit=100&sort=-signDate`,
    { scopes: [`documents/${CONTRACT_KEY}`] },
  );
  const rows = read.data?.data.items;
  const add = create ? (
    <Button
      nativeButton={false}
      size='sm'
      className='pointer-coarse:min-h-11'
      render={
        <Link
          to={`${CONTRACT_PATH}/new?customer=${encodeURIComponent(customerId)}`}
        />
      }
    >
      <Plus aria-hidden />
      {t('dtvContract.new')}
    </Button>
  ) : undefined;
  if (read.error && !rows)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('dtvContract.listFailed')}
      </p>
    );
  if (!rows) return <Skeleton className='h-40 w-full' />;
  if (!rows.length)
    return (
      <EmptyState
        icon={Handshake}
        tone='orange'
        title={t('dtvContract.empty')}
        action={add}
      />
    );
  const priced = rows.some((row) => row.totalAmount !== undefined);
  return (
    <div data-slot='customer-contracts' className='flex flex-col gap-3'>
      {add ? <div className='flex justify-end'>{add}</div> : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('documents.columns.number')}</TableHead>
            <TableHead>{t('dtvContract.fields.title')}</TableHead>
            <TableHead>{t('dtvContract.fields.signDate')}</TableHead>
            <TableHead>{t('dtvContract.fields.endDate')}</TableHead>
            {priced ? (
              <TableHead className='text-right'>
                {t('dtvContract.fields.totalAmount')}
              </TableHead>
            ) : null}
            <TableHead>{t('documents.columns.status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <Link
                  to={`${CONTRACT_PATH}/${encodeURIComponent(row.id)}`}
                  className='font-medium text-primary tabular-nums hover:underline'
                >
                  {textOf(row.number)}
                </Link>
              </TableCell>
              <TableCell className='whitespace-normal'>
                {textOf(row.title)}
              </TableCell>
              <TableCell className='tabular-nums'>
                {dayText(textOf(row.signDate))}
              </TableCell>
              <TableCell className='tabular-nums'>
                {dayText(textOf(row.endDate))}
              </TableCell>
              {priced ? (
                <TableCell className='text-right tabular-nums'>
                  {money(row.totalAmount)}
                </TableCell>
              ) : null}
              <TableCell>
                <ContractStatus status={textOf(row.status)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
