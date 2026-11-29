import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement } from 'react';

import { DocFold, DocMeta, type DocMetaItem } from '#components/document-form';

import { DimensionValueName } from './dimension-value-name.js';
import { useDimensions } from './use-dimensions.js';

/**
 * The dimensions and the project of a voucher that is read (approved, cancelled): one group with a line for each that holds a
 * value, by the dimension's own name. A value is a record's id; its name comes from the dimension's list, in one request per
 * dimension. Nothing is drawn when the voucher has none.
 */
export function DimensionsRead({
  values,
  voucherType,
  projectName,
}: {
  readonly values: Readonly<Record<string, string>>;
  readonly voucherType: string;
  /** The project's name when the page already knows it (`refs`). */
  readonly projectName?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const { active } = useDimensions();
  const [names, setNames] = useState<Readonly<Record<string, string>>>({});
  const wanted = active.filter((item) => values[`dimension${item.slot}`]);
  const key = wanted
    .map((item) => `${item.slot}:${values[`dimension${item.slot}`]}`)
    .join('|');
  useEffect(() => {
    let live = true;
    void Promise.all(
      wanted.map(async (item) => {
        const id = values[`dimension${item.slot}`] ?? '';
        try {
          const response = await api.request<{
            data: { id: string; code: string; name: string }[];
          }>({
            path: `accounting/dimensions/${item.slot}/options`,
            query: { forType: voucherType, ids: id },
          });
          const found = response.data.find((option) => option.id === id);
          return [item.slot, found ? found.name : id] as const;
        } catch {
          return [item.slot, id] as const;
        }
      }),
    ).then((pairs) => {
      if (live)
        setNames(
          Object.fromEntries(
            pairs.map(([slot, name]) => [`dimension${slot}`, name]),
          ),
        );
    });
    return () => {
      live = false;
    };
    // `key` stands for the values that are read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, key, voucherType]);
  const items: DocMetaItem[] = [
    ...wanted.map((item) => ({
      key: `dimension${item.slot}`,
      label: item.label,
      value: names[`dimension${item.slot}`] ?? '',
    })),
    ...(values.project
      ? [
          {
            key: 'project',
            label: t('accounting.dimension.fields.project'),
            value: projectName ?? values.project,
          },
        ]
      : []),
  ];
  if (!items.length) return null;
  return (
    <DocFold view title={t('accounting.dimension.fold.title')}>
      <DocMeta items={items} />
    </DocFold>
  );
}

/**
 * The dimensions and the project of one line of a read voucher, for the line's expansion: one entry for each that holds a value
 * (a cell left empty means "same as the head" and says nothing here). Reuses the saved value's name lookup of the form.
 */
export function LineDimensionsRead({
  values,
  voucherType,
  projectName,
}: {
  readonly values: Readonly<Record<string, string>>;
  readonly voucherType: string;
  readonly projectName?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const { active } = useDimensions();
  const items: DocMetaItem[] = [
    ...active
      .filter((item) => values[`dimension${item.slot}`])
      .map((item) => ({
        key: `dimension${item.slot}`,
        label: item.label,
        value: (
          <DimensionValueName
            slot={item.slot}
            voucherType={voucherType}
            value={values[`dimension${item.slot}`] ?? ''}
          />
        ),
      })),
    ...(values.project
      ? [
          {
            key: 'project',
            label: t('accounting.dimension.fields.project'),
            value: projectName ?? values.project,
          },
        ]
      : []),
  ];
  return items.length ? <DocMeta items={items} className='col-span-full' /> : null;
}
