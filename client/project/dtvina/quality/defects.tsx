import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { ChoiceCombobox } from '#components/choice-combobox';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Input } from '#components/ui/input';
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
import { matchesSearch } from '#lib/search-text';

import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import {
  DEFECT_KINDS,
  INSPECTION,
  inspectionHref,
  type DefectKind,
} from './model.js';
import { useDefectWords } from './use-defect-words.js';

/** `GET /api/dtv/inspections/defects`. */
interface Defect {
  readonly id: string;
  readonly inspectionId: string;
  readonly inspectionNumber: string;
  readonly inspectedOn: string | null;
  readonly workOrderId: string;
  readonly workOrderNumber: string;
  readonly itemName: string;
  readonly operationName: string;
  readonly kind: DefectKind;
  readonly qty: number;
  readonly note: string;
}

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

/** Lỗi sản xuất: one row for each defect of a confirmed inspection, with the way to the inspection and to the work order. */
export default function DefectsPage(): ReactElement {
  const { t } = useTranslation();
  const words = useDefectWords();
  const [kind, setKind] = useState('');
  const [typed, setTyped] = useState('');
  const read = useListData<{ data: readonly Defect[] }>(
    'dtv/inspections/defects',
    { scopes: [`documents/${INSPECTION}`] },
  );
  const all = read.data?.data;
  const rows = all?.filter(
    (row) =>
      (!kind || row.kind === kind) &&
      (!typed.trim() ||
        matchesSearch(
          [
            row.inspectionNumber,
            row.workOrderNumber,
            row.itemName,
            row.operationName,
            row.note,
          ].join(' '),
          typed,
        )),
  );
  const label = (name: string): string => t(`dtvInspection.fields.${name}`);
  return (
    <PageContainer>
      <PageHeader
        title={t('dtvInspection.defectList.title')}
        icon={TriangleAlert}
        tone='amber'
      />
      <div className='flex flex-wrap gap-2'>
        <Input
          type='search'
          aria-label={t('dtvInspection.defectList.search')}
          placeholder={t('dtvInspection.defectList.search')}
          className='w-full sm:w-80'
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <ChoiceCombobox
          label={label('kind')}
          value={kind}
          options={DEFECT_KINDS.map((value) => ({
            value,
            label: words.kind(value),
          }))}
          placeholder={t('dtvInspection.defectList.anyKind')}
          clearable
          className='w-full sm:w-56'
          onChange={setKind}
        />
      </div>
      {read.error && !all ? (
        <p role='alert' className='py-6 text-sm text-destructive'>
          {t('dtvInspection.defectList.failed')}
        </p>
      ) : !rows ? (
        <Skeleton className='h-40 w-full' />
      ) : !rows.length ? (
        <EmptyState
          icon={TriangleAlert}
          tone='amber'
          title={t(
            `dtvInspection.defectList.${all?.length ? 'noMatch' : 'empty'}`,
          )}
        />
      ) : (
        <>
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
                  {[row.itemName, row.operationName].filter(Boolean).join(', ')}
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
                  <TableHead>{label('inspectedOn')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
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
                    <TableCell className='tabular-nums'>
                      {dayText(row.inspectedOn ?? '')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </PageContainer>
  );
}
