/** The records of a group, on the screen the group opens on in a project of short forms (mau-that/xem-nhom). */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import { ItemThumb } from '#components/item-photo';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';

import { ViewLines } from '../stock/view-parts.js';
import { textOf, type LineDraft } from './form-model.js';
import { useCatalogLinks } from './links.js';
import { STATE_TONES, stateOf } from './list-model.js';
import type { CatalogPlace } from './modules.js';
import {
  GROUP_MEMBERS,
  useGroupMembers,
  type MemberGroup,
} from './group-members.js';

export function GroupMembers({
  place,
  type,
  id,
}: {
  readonly place: CatalogPlace;
  readonly type: MemberGroup;
  readonly id: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const member = GROUP_MEMBERS[type];
  const links = useCatalogLinks(place.module);
  const { found, failed } = useGroupMembers(type, id, true);
  const items = found?.items ?? [];
  const stocked = member === 'item';
  const onHand = useListData<{ data: Readonly<Record<string, number>> }>(
    `stock/on-hand?${new URLSearchParams({ ids: items.map((record) => textOf(record.id)).join(',') })}`,
    { active: stocked && items.length > 0, scopes: ['documents/stockEntry'] },
  );
  const rows: LineDraft[] = items.map((record) => ({
    key: textOf(record.id),
    values: {
      name: textOf(record.name),
      code: textOf(record.code),
      image: textOf(record.imageFileId),
      phone: textOf(record.phone),
      uom: found?.refs?.catalogs?.uom?.[textOf(record.uom)]?.name ?? '',
      state: stateOf(record),
    },
  }));
  // The name takes the width that is left (mock xem-nhom).
  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });
  const quantity = (row: LineDraft): string => {
    const held = onHand.data?.data;
    return held
      ? new Intl.NumberFormat(i18n.language, {
          maximumFractionDigits: 3,
        }).format(held[row.key] ?? 0)
      : '';
  };
  const hrefOf = (row: LineDraft): string =>
    `${links.listPath(member) ?? `/${place.module}`}/${encodeURIComponent(row.key)}`;

  if (failed)
    return (
      <p role='alert' className='text-sm text-destructive'>
        {t('groupView.failed')}
      </p>
    );
  return (
    <div data-slot='view-main' className='flex flex-col gap-2'>
      {found && rows.length === 0 ? (
        <p className='py-6 text-center text-muted-foreground'>
          {t(`groupView.empty.${member}`)}
        </p>
      ) : (
        <ViewLines
          tableId={`view.group.${member}`}
          rows={rows}
          columns={[
            column('name', t(`groupView.${member}`), 'name'),
            column('code', t('groupView.code'), 'text', '120px'),
            ...(stocked
              ? [
                  column('held', t('groupView.stock'), 'quantity', '96px'),
                  column('uom', t('groupView.unit'), 'text', '72px'),
                ]
              : [column('phone', t('groupView.phone'), 'text', '150px')]),
            column('state', t('groupView.state'), 'text', '132px'),
          ]}
          shortCardColumns={stocked ? ['held', 'state'] : ['phone', 'state']}
          nameOf={(row) => row.values.name ?? ''}
          cell={(row, key) => {
            if (key === 'name')
              return (
                <span className='flex items-center gap-3'>
                  {stocked ? (
                    <ItemThumb itemId={row.key} fileId={row.values.image} />
                  ) : null}
                  <Link to={hrefOf(row)} className='font-semibold'>
                    {row.values.name}
                  </Link>
                </span>
              );
            if (key === 'held') return quantity(row);
            if (key === 'state') {
              const state = row.values.state as keyof typeof STATE_TONES;
              return (
                <span className='flex'>
                  <StatusBadge tone={STATE_TONES[state]} size='sm'>
                    {state === 'active'
                      ? t('stockUi.item.inUse')
                      : t(`catalogs.state.${state}`)}
                  </StatusBadge>
                </span>
              );
            }
            return row.values[key];
          }}
        />
      )}
      {found?.total !== undefined && found.total > rows.length ? (
        <p className='text-sm text-muted-foreground'>
          {t('groupView.more', { shown: rows.length, total: found.total })}
        </p>
      ) : null}
    </div>
  );
}
