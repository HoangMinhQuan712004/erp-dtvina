/** The view of an asset location in a project of short forms (mau-that/xem-vi-tri): what stands there, below it too. */
import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortFacts } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';

import { branchOf } from '../../catalogs/group-dialog/model.js';
import { useGroups } from '../../catalogs/group-dialog/use-groups.js';
import { textOf, type LineDraft } from '../../catalogs/form-model.js';
import { ViewLines } from '../../stock/view-parts.js';

interface Listed {
  readonly items: readonly Record<string, unknown>[];
  readonly refs?: {
    readonly users?: Readonly<Record<string, string>>;
    readonly units?: Readonly<Record<string, string>>;
  };
}

/** The most one list answers; past it the asset list filtered by the place has the rest. */
const MOST = 100;

export function LocationAssets({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const groups = useGroups('location', 0);
  const places = groups.nodes ? [...branchOf(groups.nodes, id)] : [];
  const filter = JSON.stringify([
    { field: 'location', op: 'in', value: places },
  ]);
  const read = useListData<{ data: Listed }>(
    `documents/asset/records?${new URLSearchParams({ filter, limit: String(MOST) })}`,
    { active: places.length > 0, scopes: ['documents/asset'] },
  );
  const found = read.data?.data;
  const rows: LineDraft[] = (found?.items ?? []).map((record) => ({
    key: textOf(record.id),
    values: {
      name: textOf(record.assetName),
      serial: textOf(record.serialNumber),
      image: textOf(record.image),
      number: textOf(record.number),
      holder: found?.refs?.users?.[textOf(record.custodian)] ?? '',
      unit: found?.refs?.units?.[textOf(record.department)] ?? '',
    },
  }));
  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
  ): DocLineColumn => ({ key, header, role });

  return (
    <div data-slot='view-main' className='flex flex-col gap-2'>
      {read.error ? (
        <p role='alert' className='text-sm text-destructive'>
          {t('stockShort.view.assetsFailed')}
        </p>
      ) : (
        <ViewLines
          tableId='view.location.assets'
          rows={rows}
          columns={[
            column('name', t('stockShort.view.asset'), 'name'),
            column('number', t('stockShort.view.assetCode'), 'text'),
            column('holder', t('stockShort.move.holder'), 'text'),
            column('unit', t('stockShort.view.unit'), 'text'),
          ]}
          nameOf={(row) => row.values.name ?? ''}
          cell={(row, key) => {
            if (key === 'name')
              return (
                <span className='flex items-center gap-3'>
                  <span className='flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground'>
                    {row.values.image ? (
                      <img
                        src={row.values.image}
                        alt=''
                        className='size-full object-cover'
                      />
                    ) : (
                      <Factory aria-hidden className='size-5' />
                    )}
                  </span>
                  <span className='flex min-w-0 flex-col'>
                    <b>{row.values.name}</b>
                    <span className='text-12 text-muted-foreground'>
                      {row.values.serial}
                    </span>
                    {/* A phone's card draws the name only: the code and the holder stand under it. */}
                    <span className='text-12 text-muted-foreground sm:hidden'>
                      {[row.values.number, row.values.holder]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </span>
                </span>
              );
            if (key === 'number')
              return (
                <Link
                  to={`/fixed-assets/assets/${encodeURIComponent(row.key)}`}
                  className='font-semibold text-primary'
                >
                  {row.values.number}
                </Link>
              );
            if (key === 'holder')
              return (
                row.values.holder || (
                  <span className='text-muted-foreground'>
                    {t('stockShort.view.nobody')}
                  </span>
                )
              );
            return row.values[key];
          }}
        />
      )}
    </div>
  );
}

export function LocationViewLeft({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const record = page.bundle.record;
  const groups = useGroups('location', 0);
  const parent = groups.nodes?.find(
    (node) => node.id === textOf(record.parentLocation),
  );
  return (
    <ShortFacts>
      <ViewFact label={t('stockShort.view.placeName')}>
        {textOf(record.name)}
      </ViewFact>
      <ViewFact
        label={t('groupForm.location.parent')}
        empty={t('stockShort.view.none')}
      >
        {parent?.name}
      </ViewFact>
    </ShortFacts>
  );
}
