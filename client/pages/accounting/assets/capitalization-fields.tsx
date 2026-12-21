import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { useOptionNames } from '#components/accounting-report/filters';
import {
  DocField,
  DocGrid,
  DocLines,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow } from '#components/record-frame/groups';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useLatest } from '#hooks/use-latest';
import { useFeatureOff } from '#lib/features';

import { CATALOG_ICONS } from '../../catalogs/config.js';
import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { catalogModule } from '../../catalogs/modules.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { NumberCell } from '../invoices/number-cell.js';
import {
  CAPITALIZATION_ASSETS,
  CAPITALIZATION_KEY,
  CAPITALIZATION_SERVICES,
  capitalizationTotals,
  plainNumber,
  serviceAmount,
} from './adjust-model.js';
import { AdjustAssetCell, useNamed } from './adjust-parts.js';
import { StockLines } from './stock-lines.js';

/** What `GET /api/accounting/assetCapitalizations/consumedAsset` answers: what a card is worth now and the account of its cost. */
interface Consumed {
  readonly assetName: string | null;
  readonly itemCode: string | null;
  readonly assetValue: number;
  readonly assetGrossValue: number;
  readonly fixedAssetAccount: string | null;
  readonly isComponent: boolean;
}

const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

type Row = LineDraft & { readonly id: string };

const ACCOUNT_SOURCE = `documents/${CAPITALIZATION_KEY}/options/${CAPITALIZATION_ASSETS}.fixedAssetAccount`;

/**
 * The form of an asset capitalisation in the order of asset_capitalization.json: the composite card that takes the cost and the day; the
 * cards that are consumed (each row asks `consumedAsset` for the card's cost, its value left and its account, asset_capitalization.js
 * `get_consumed_asset_details`); the services (quantity times rate); the total. An approved capitalisation moves the value of every card
 * and service to the composite card; cancelling it gives the cards back.
 */
export function CapitalizationFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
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
    record,
  } = props;
  const editing = Boolean(onChange);
  const stockOff = useFeatureOff('assetStock');
  const cells = useScreenCells({
    typeKey: CAPITALIZATION_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const saved = Boolean(recordId);
  const assets = draft.lines[CAPITALIZATION_ASSETS] ?? [];
  const services = draft.lines[CAPITALIZATION_SERVICES] ?? [];
  const latest = useLatest(draft);
  const [unread, setUnread] = useState<ReadonlySet<string>>(new Set());

  const target = values.targetAsset ?? '';
  const setLines = (key: string, next: readonly LineDraft[]): void => {
    const current = latest();
    onChange?.({ ...current, lines: { ...current.lines, [key]: next } });
  };
  const apply = (patch: Readonly<Record<string, string>>): void => {
    const current = latest();
    onChange?.({ ...current, values: { ...current.values, ...patch } });
  };
  const update = (
    key: string,
    rowKey: string,
    patch: Readonly<Record<string, string>>,
  ): void =>
    setLines(
      key,
      (latest().lines[key] ?? []).map((row) =>
        row.key === rowKey
          ? { ...row, values: { ...row.values, ...patch } }
          : row,
      ),
    );

  /** `get_consumed_asset_details`: the row takes the card's name, cost, value left and account (the book is the head's). */
  const readRow = async (rowKey: string, asset: string): Promise<void> => {
    try {
      const book = latest().values.financeBook ?? '';
      const { data } = await api.request<{ data: Consumed }>({
        path: 'accounting/assetCapitalizations/consumedAsset',
        query: { asset, ...(book ? { financeBook: book } : {}) },
      });
      setUnread((held) => {
        const next = new Set(held);
        next.delete(rowKey);
        return next;
      });
      update(CAPITALIZATION_ASSETS, rowKey, {
        assetName: data.assetName ?? '',
        itemCode: data.itemCode ?? '',
        assetValue: String(data.assetValue),
        assetGrossValue: String(data.assetGrossValue),
        currentAssetValue: String(data.assetValue),
        fixedAssetAccount: data.fixedAssetAccount ?? '',
      });
    } catch {
      setUnread((held) => new Set(held).add(rowKey));
    }
  };

  const accountIds = [
    ...new Set(
      assets.map((row) => row.values.fixedAssetAccount ?? '').filter(Boolean),
    ),
  ];
  const accountNames = useOptionNames(ACCOUNT_SOURCE, accountIds);
  const accountName = (id: string): string => {
    const found = accountNames.get(id) as
      { name?: string; number?: string } | undefined;
    return found ? [found.number, found.name].filter(Boolean).join(' ') : '';
  };
  const targetAccount = useNamed(
    `documents/${CAPITALIZATION_KEY}/options/targetFixedAssetAccount`,
    values.targetFixedAssetAccount ?? '',
  );

  const money = (value: number | string): string =>
    formatAmount(String(value), i18n.language);
  const totals = capitalizationTotals(assets, services);

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : lineLabel(path, t)}: ${message}`,
    }),
  );
  const rowErrorsOf = (
    key: string,
    rows: readonly LineDraft[],
  ): Record<string, string> => {
    const found: Record<string, string> = {};
    rows.forEach((row, index) => {
      const prefix = `lines.${key}.${index}.`;
      const first = Object.entries(problems).find(([path]) =>
        path.startsWith(prefix),
      );
      if (first) found[row.key] = first[1];
    });
    return found;
  };
  const assetErrors = useMemo(
    () => rowErrorsOf(CAPITALIZATION_ASSETS, assets),
    [assets, problems], // eslint-disable-line react-hooks/exhaustive-deps -- `rowErrorsOf` only reads these two
  );
  const serviceErrors = useMemo(
    () => rowErrorsOf(CAPITALIZATION_SERVICES, services),
    [services, problems], // eslint-disable-line react-hooks/exhaustive-deps -- `rowErrorsOf` only reads these two
  );

  const assetColumns: readonly DocLineColumn[] = [
    {
      key: 'asset',
      header: t('accounting.assetCapitalization.fields.asset'),
      role: 'name',
      width: 'minmax(10rem,1.3fr)',
    },
    {
      key: 'fixedAssetAccount',
      header: t('accounting.assetCapitalization.fields.fixedAssetAccount'),
      role: 'text',
      width: 'minmax(8rem,1fr)',
    },
    {
      key: 'assetGrossValue',
      header: t('accounting.assetCapitalization.fields.assetGrossValue'),
      role: 'amount',
      width: '8.5rem',
    },
    {
      key: 'assetValue',
      header: t('accounting.assetCapitalization.fields.assetValue'),
      role: 'amount',
      width: '8.5rem',
    },
  ];
  const serviceColumns: readonly DocLineColumn[] = [
    {
      key: 'itemCode',
      header: t('accounting.assetCapitalization.fields.serviceItemCode'),
      role: 'name',
      width: 'minmax(9rem,1.2fr)',
    },
    {
      key: 'expenseAccount',
      header: t('accounting.assetCapitalization.fields.expenseAccount'),
      role: 'text',
      width: 'minmax(9rem,1.2fr)',
    },
    {
      key: 'qty',
      header: t('accounting.assetCapitalization.fields.qty'),
      role: 'quantity',
      width: '5rem',
    },
    {
      key: 'rate',
      header: t('accounting.assetCapitalization.fields.rate'),
      role: 'rate',
      width: '8rem',
    },
    {
      key: 'amount',
      header: t('accounting.assetCapitalization.fields.amount'),
      role: 'amount',
      width: '8.5rem',
    },
  ];

  const assetCell = (
    row: Row,
    column: DocLineColumn,
    index: number,
  ): ReactElement | null => {
    const value = row.values[column.key] ?? '';
    const invalid = Boolean(
      problems[`lines.${CAPITALIZATION_ASSETS}.${index}.${column.key}`],
    );
    const id = `${idPrefix}-${CAPITALIZATION_ASSETS}-${index}-${column.key}`;
    if (column.key === 'asset')
      return (
        <div className='grid min-w-0 gap-1'>
          <AdjustAssetCell
            id={id}
            label={column.header}
            value={value}
            scope='consumable'
            editing={editing}
            invalid={invalid}
            exclude={[
              target,
              ...assets
                .filter((item) => item.key !== row.key)
                .map((item) => item.values.asset ?? ''),
            ]}
            onPick={(picked) => {
              if (!picked) return;
              update(CAPITALIZATION_ASSETS, row.key, { asset: picked.id });
              void readRow(row.key, picked.id);
            }}
          />
          {unread.has(row.key) ? (
            <span className='text-xs text-destructive'>
              {t('accounting.assetCapitalizationScreen.valueFailed')}
            </span>
          ) : null}
        </div>
      );
    if (column.key === 'fixedAssetAccount')
      return value ? (
        <span className='break-words'>{accountName(value)}</span>
      ) : null;
    return value ? (
      <span className='whitespace-nowrap tabular-nums'>{money(value)}</span>
    ) : null;
  };

  const serviceCell = (
    row: Row,
    column: DocLineColumn,
    index: number,
  ): ReactElement | null => {
    const value = row.values[column.key] ?? '';
    const invalid = Boolean(
      problems[`lines.${CAPITALIZATION_SERVICES}.${index}.${column.key}`],
    );
    const id = `${idPrefix}-${CAPITALIZATION_SERVICES}-${index}-${column.key}`;
    if (column.key === 'itemCode' || column.key === 'expenseAccount') {
      const catalog = column.key === 'itemCode' ? 'item' : 'account';
      return (
        <LinkPicker
          target={catalog}
          id={id}
          label={column.header}
          noun={t(`catalogs.types.${catalog}`).toLocaleLowerCase()}
          source={`documents/${CAPITALIZATION_KEY}/options/${CAPITALIZATION_SERVICES}.${column.key}`}
          noCreate
          bare
          value={value || null}
          selected={value ? refs?.[catalog]?.[value] : undefined}
          disabled={!editing}
          onChange={(next) =>
            update(CAPITALIZATION_SERVICES, row.key, {
              [column.key]: next ?? '',
            })
          }
          icon={CATALOG_ICONS[catalog]}
          tone={catalogModule('accounting').tone}
          clearable={false}
          invalid={invalid}
        />
      );
    }
    if (column.key === 'amount')
      return (
        <span className='whitespace-nowrap tabular-nums'>
          {money(plainNumber(serviceAmount(row.values)))}
        </span>
      );
    return editing ? (
      <NumberCell
        id={id}
        value={value}
        onChange={(next) =>
          update(CAPITALIZATION_SERVICES, row.key, { [column.key]: next })
        }
        unit={column.key === 'qty' ? 'number' : 'money'}
        label={column.header}
        invalid={invalid}
        className='pointer-coarse:h-11'
      />
    ) : (
      <span className='whitespace-nowrap tabular-nums'>
        {money(value || 0)}
      </span>
    );
  };

  const table = (
    key: string,
    rows: readonly LineDraft[],
    columns: readonly DocLineColumn[],
    rowErrors: Record<string, string>,
    cell: (
      row: Row,
      column: DocLineColumn,
      index: number,
    ) => ReactElement | null,
    addLabel: string,
    rowLabel: string,
    fresh: Record<string, string>,
  ): ReactElement => (
    <DocLines<Row>
      mode={editing ? 'edit' : 'view'}
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      addLabel={addLabel}
      onAdd={
        editing
          ? () =>
              setLines(key, [
                ...rows,
                {
                  key: `new-${Date.now()}-${rows.length}`,
                  values: { ...fresh },
                },
              ])
          : undefined
      }
      onRemove={
        editing
          ? (row) =>
              setLines(
                key,
                rows.filter((item) => item.key !== row.id),
              )
          : undefined
      }
      rowErrors={rowErrors}
      rowLabel={(_row, index) => t(rowLabel, { index: index + 1 })}
      renderCell={(row, column, index) => cell(row, column, index)}
    />
  );

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.assetAdjustScreen.save')}
      bar={bar}
      // Rule 37: the composite card and the day are the required two, in one row.
      band={[
        {
          name: 'targetAsset',
          label: cells.label('targetAsset'),
          text: refs?.asset?.[target]?.name || target,
          node: (
            <DocField
              name='targetAsset'
              label={cells.label('targetAsset')}
              required={editing}
              view={!editing}
              htmlFor={`${idPrefix}-targetAsset`}
              span={2}
              error={problems.targetAsset}
            >
              <AdjustAssetCell
                id={`${idPrefix}-targetAsset`}
                label={cells.label('targetAsset')}
                value={target}
                scope='compositeDraft'
                editing={editing && !saved}
                invalid={Boolean(problems.targetAsset)}
                onPick={(picked) => picked && apply({ targetAsset: picked.id })}
              />
            </DocField>
          ),
        },
        { name: 'postingDate', options: { required: true } },
      ]}
      groups={[
        {
          key: 'money',
          title: t('doc.screenGroups.money'),
          summary: true,
          filled: Boolean(totals.total || record?.totalValue),
          node:
            totals.total || record?.totalValue ? (
              <>
                <FigureRow
                  big
                  name='total'
                  label={t('accounting.assetCapitalization.fields.totalValue')}
                  value={`${money(plainNumber(totals.total))} ${COMPANY_CURRENCY}`}
                />
                {totals.assets ? (
                  <FigureRow
                    name='assets'
                    label={t(
                      'accounting.assetCapitalization.fields.assetItemsTotal',
                    )}
                    value={`${money(plainNumber(totals.assets))} ${COMPANY_CURRENCY}`}
                  />
                ) : null}
                {record?.stockItemsTotal ? (
                  <FigureRow
                    name='stock'
                    label={t('accounting.assetCapitalization.fields.stockItemsTotal')}
                    value={`${money(textOf(record.stockItemsTotal))} ${COMPANY_CURRENCY}`}
                  />
                ) : null}
                {totals.services ? (
                  <FigureRow
                    name='services'
                    label={t(
                      'accounting.assetCapitalization.fields.serviceItemsTotal',
                    )}
                    value={`${money(plainNumber(totals.services))} ${COMPANY_CURRENCY}`}
                  />
                ) : null}
              </>
            ) : null,
        },
        {
          key: 'accounting',
          title: t('doc.screenGroups.accounting'),
          filled: Boolean(targetAccount),
          fields: ['costCenter', 'project'],
        },
        ...(targetAccount
          ? [
              {
                key: 'targetAccount',
                title: cells.label('targetFixedAssetAccount'),
                filled: true,
                node: <p className='text-sm break-words'>{targetAccount}</p>,
              },
            ]
          : []),
      ]}
      lines={
        <div className='grid min-w-0 gap-4' data-slot='capitalization-lines'>
          {assets.length || editing ? (
            <section className='grid gap-2'>
              <h3 className='text-sm font-semibold'>
                {t('accounting.assetCapitalization.lines.assetItems')}
              </h3>
              {table(
                CAPITALIZATION_ASSETS,
                assets,
                assetColumns,
                assetErrors,
                assetCell,
                t('accounting.assetCapitalizationScreen.addAsset'),
                'accounting.assetCapitalizationScreen.assetRow',
                {},
              )}
              <DocGrid>
                {cells.head('financeBook', {
                  span: 2,
                  after: () => {
                    // `finance_book`: every row asks again, the value left is the one of that book.
                    for (const row of latest().lines[CAPITALIZATION_ASSETS] ??
                      [])
                      if (row.values.asset)
                        void readRow(row.key, row.values.asset);
                  },
                })}
              </DocGrid>
            </section>
          ) : null}
          {stockOff ? null : (
            <StockLines
              kind='capitalization'
              description={description}
              draft={draft}
              onChange={onChange}
              problems={problems}
              refs={refs}
              idPrefix={idPrefix}
              editing={editing}
            />
          )}
          {services.length || editing ? (
            <section className='grid gap-2'>
              <h3 className='text-sm font-semibold'>
                {t('accounting.assetCapitalization.lines.serviceItems')}
              </h3>
              {table(
                CAPITALIZATION_SERVICES,
                services,
                serviceColumns,
                serviceErrors,
                serviceCell,
                t('accounting.assetCapitalizationScreen.addService'),
                'accounting.assetCapitalizationScreen.serviceRow',
                { qty: '1' },
              )}
            </section>
          ) : null}
        </div>
      }
    />
  );
}

/** The name of the table a problem's path points into, for a message that has no cell of the head. */
function lineLabel(path: string, t: (key: string) => string): string {
  if (path.startsWith(`lines.${CAPITALIZATION_SERVICES}`))
    return t('accounting.assetCapitalization.lines.serviceItems');
  if (path.startsWith('lines.stockItems'))
    return t('accounting.assetStockLines.capitalizationTitle');
  if (path.startsWith(`lines.${CAPITALIZATION_ASSETS}`))
    return t('accounting.assetCapitalization.lines.assetItems');
  return path;
}
