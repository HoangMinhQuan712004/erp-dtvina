import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { matchesSearch } from '#lib/search-text';

import type { Defect } from '../../../../server/project/dtvina/quality/defects.js';
import { DefectTable } from './defect-table.js';
import { DEFECT_KINDS, INSPECTION } from './model.js';
import { useDefectWords } from './use-defect-words.js';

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
        <DefectTable rows={rows} />
      )}
    </PageContainer>
  );
}
