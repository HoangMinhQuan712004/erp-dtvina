import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { DocField, type DocError } from '#components/document-form';
import { ReadRow } from '#components/record-frame/groups';
import { useLatest } from '#hooks/use-latest';

import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { AdjustAssetCell, useNamed } from './adjust-parts.js';
import { differenceOf, VALUE_ADJUSTMENT_KEY } from './adjust-model.js';

/** What `GET /api/accounting/assets/:id/valueAdjustmentDefaults` answers. */
interface Defaults {
  readonly currentAssetValue: number;
  readonly costCenter: string | null;
  readonly assetCategory: string | null;
  readonly financeBooks: readonly (string | null)[];
}

/**
 * The form of an asset value adjustment in the order of asset_value_adjustment.json: the card and its category, the date and the finance
 * book; then the value details: the value now (asked from the server for the card and the book, `set_current_asset_value`), the new
 * value the person types, the difference worked out from both and the account that takes it. An approved adjustment changes the card's
 * value and its schedule; cancelling it puts them back.
 */
export function ValueAdjustmentFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    refs,
    recordId,
  } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: VALUE_ADJUSTMENT_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const saved = Boolean(recordId);
  // The newest draft, for the answers that come late (a late answer must not undo what was typed meanwhile).
  const latest = useLatest(draft);
  const [failed, setFailed] = useState(false);

  const apply = (patch: Readonly<Record<string, string>>): void => {
    const current = latest();
    onChange?.({ ...current, values: { ...current.values, ...patch } });
  };

  /** asset_value_adjustment.js `set_current_asset_value`: the value of the card (in the book named) now; the difference follows it. */
  const read = async (asset: string, book: string): Promise<void> => {
    try {
      const { data } = await api.request<{ data: Defaults }>({
        path: `accounting/assets/${encodeURIComponent(asset)}/valueAdjustmentDefaults`,
        query: book ? { financeBook: book } : {},
      });
      setFailed(false);
      const now = String(data.currentAssetValue);
      apply({
        currentAssetValue: now,
        assetCategory: data.assetCategory ?? '',
        differenceAmount: differenceOf(
          now,
          latest().values.newAssetValue ?? '',
        ),
        ...(latest().values.costCenter || !data.costCenter
          ? {}
          : { costCenter: data.costCenter }),
      });
    } catch {
      setFailed(true);
    }
  };

  const asset = values.asset ?? '';

  const categoryName = useNamed(
    `documents/${VALUE_ADJUSTMENT_KEY}/options/assetCategory`,
    values.assetCategory ?? '',
  );

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
    }),
  );

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.assetAdjustScreen.save')}
      bar={bar}
      // Rule 37: four required fields, one row: the card, the day, the new value and the account that takes the difference.
      band={[
        {
          name: 'asset',
          label: cells.label('asset'),
          text: refs?.asset?.[asset]?.name || asset,
          node: (
            <DocField
              name='asset'
              label={cells.label('asset')}
              required={editing}
              view={!editing}
              htmlFor={`${idPrefix}-asset`}
              error={problems.asset}
            >
              <AdjustAssetCell
                id={`${idPrefix}-asset`}
                label={cells.label('asset')}
                value={asset}
                scope='adjustable'
                editing={editing && !saved}
                invalid={Boolean(problems.asset)}
                onPick={(picked) => {
                  if (!picked) return;
                  apply({ asset: picked.id, financeBook: '' });
                  void read(picked.id, '');
                }}
              />
            </DocField>
          ),
        },
        { name: 'date', options: { required: true } },
        {
          name: 'newAssetValue',
          options: {
            unit: 'money',
            required: true,
            after: (next) =>
              // `latest` is refreshed after the render, so the value just typed is written again with the difference.
              apply({
                newAssetValue: next,
                differenceAmount: differenceOf(
                  latest().values.currentAssetValue ?? '',
                  next,
                ),
              }),
          },
        },
        { name: 'differenceAccount', options: { required: true } },
      ]}
      groups={[
        {
          key: 'money',
          title: t('accounting.assetAdjust.valueDetails'),
          summary: true,
          fields: [
            {
              name: 'currentAssetValue',
              options: {
                unit: 'money',
                readOnly: true,
                keepEmpty: Boolean(asset),
                error: failed
                  ? t('accounting.assetAdjust.valueFailed')
                  : undefined,
              },
            },
            ...(values.newAssetValue
              ? [
                  {
                    name: 'differenceAmount',
                    options: { unit: 'money' as const, readOnly: true },
                  },
                ]
              : []),
          ],
        },
        {
          key: 'accounting',
          title: t('accountingDocument.screenGroups.accounting'),
          fields: [
            ...(categoryName
              ? [
                  {
                    name: 'assetCategory',
                    text: categoryName,
                    node: (
                      <ReadRow
                        name='assetCategory'
                        label={cells.label('assetCategory')}
                      >
                        {categoryName}
                      </ReadRow>
                    ),
                  },
                ]
              : []),
            {
              name: 'financeBook',
              options: {
                readOnly: saved,
                after: (book) => {
                  if (asset) void read(asset, book);
                },
              },
            },
            'costCenter',
          ],
        },
      ]}
    />
  );
}
