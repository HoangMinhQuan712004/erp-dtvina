import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocFold,
  DocGrid,
  DocSection,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import { useLatest } from '#hooks/use-latest';

import { useScreenCells } from '../doc-screen/cells.js';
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
  const { description, draft, onChange, problems, idPrefix, bar, refs, recordId } = props;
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
        differenceAmount: differenceOf(now, latest().values.newAssetValue ?? ''),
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

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => ({
    field: path,
    label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
  }));

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          <DocGrid>
            <DocField
              name='asset'
              label={cells.label('asset')}
              required={editing}
              view={!editing}
              htmlFor={`${idPrefix}-asset`}
              span={2}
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
            {categoryName ? (
              <DocField
                name='assetCategory'
                label={cells.label('assetCategory')}
                view
                htmlFor={`${idPrefix}-assetCategory`}
                span={2}
              >
                <p id={`${idPrefix}-assetCategory`} className='min-h-8 text-sm leading-8 break-words'>
                  {categoryName}
                </p>
              </DocField>
            ) : null}
            {cells.head('date', { span: 2, required: true })}
            {cells.head('financeBook', {
              span: 2,
              readOnly: saved,
              after: (book) => {
                if (asset) void read(asset, book);
              },
            })}
          </DocGrid>
          <DocSection title={t('accounting.assetAdjust.valueDetails')}>
            <DocGrid>
              {cells.head('currentAssetValue', {
                span: 2,
                unit: 'money',
                readOnly: true,
                keepEmpty: Boolean(asset),
                error: failed ? t('accounting.assetAdjust.valueFailed') : undefined,
              })}
              {cells.head('newAssetValue', {
                span: 2,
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
              })}
              {values.newAssetValue
                ? cells.head('differenceAmount', {
                    span: 2,
                    unit: 'money',
                    readOnly: true,
                  })
                : null}
              {cells.head('differenceAccount', {
                span: 2,
                required: true,
              })}
            </DocGrid>
          </DocSection>
          <DocFold
            title={t('accounting.assetAdjust.dimensions')}
            summary={undefined}
            defaultOpen={Boolean(values.costCenter) || Boolean(problems.costCenter)}
            view={!editing}
            empty={!values.costCenter}
          >
            <DocGrid>{cells.head('costCenter', { span: 2 })}</DocGrid>
          </DocFold>
        </div>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accounting.assetAdjustScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.assetAdjustScreen.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}
