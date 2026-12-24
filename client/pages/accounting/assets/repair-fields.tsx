import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { useOptionNames } from '#components/accounting-report/filters';
import {
  DocField,
  DocGrid,
  DocLines,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow, ReadRow } from '#components/record-frame/groups';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useLatest } from '#hooks/use-latest';

import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame, type FrameField } from '../doc-screen/screen-frame.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { NumberCell } from '../invoices/number-cell.js';
import {
  completeRepair,
  downtimeOf,
  REPAIR_INVOICES,
  REPAIR_KEY,
  repairRules,
} from './adjust-model.js';
import { useFeatureOff } from '#lib/features';

import { AdjustAssetCell, NumberLink } from './adjust-parts.js';
import { DateTimeCell, companyNow } from './movement-fields.js';
import { PersonCell } from './people.js';
import { RecordPicker } from './record-picker.js';
import { StockLines } from './stock-lines.js';

/** One expense account a purchase invoice offers a repair, with what the other repairs left of it. */
interface Offer {
  readonly expenseAccount: string;
  readonly available: number;
}

type Row = LineDraft & { readonly id: string };

const INVOICE_ACCOUNTS = `documents/${REPAIR_KEY}/options/${REPAIR_INVOICES}.expenseAccount`;

/**
 * The form of an asset repair in the order of asset_repair.json: the card, the status of the repair, when it failed and (once it is
 * completed) when it was finished; what went wrong and what was done; the purchase invoices that paid for it (each row names the
 * expense account and takes what the invoice booked to it that no other repair took, asset_repair.js `get_unallocated_repair_cost`);
 * then, for a saved repair, whether to add its cost to the card (and by how many months it lengthens the card's life).
 * Only a completed repair can be approved.
 */
export function RepairFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const booksOff = useFeatureOff('accounting');
  const stockOff = useFeatureOff('assetStock');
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
    people,
  } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: REPAIR_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const own = (
    name: string,
    node: ReactNode,
    text: string | undefined,
  ): FrameField => ({
    name,
    node,
    text: text ?? '',
  });
  const saved = Boolean(recordId);
  const rows = draft.lines[REPAIR_INVOICES] ?? [];
  const latest = useLatest(draft);

  // The state of the card (asset_repair.js `refresh`: a fully depreciated card cannot take the cost) and the accounts of each invoice.
  const asset = values.asset ?? '';
  const [cardStatus, setCardStatus] = useState('');
  // The card's number for the head (the repair holds its id, and the server names no `asset` ref).
  const [cardNumber, setCardNumber] = useState('');
  useEffect(() => {
    if (!asset) return;
    let live = true;
    void api
      .request<{ data: { assetStatus?: string; number?: string } }>({
        path: `documents/asset/records/${encodeURIComponent(asset)}`,
      })
      .then(
        ({ data }) => {
          if (live) {
            setCardStatus(data.assetStatus ?? '');
            setCardNumber(data.number ?? '');
          }
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [api, asset]);
  const [offers, setOffers] = useState<
    Readonly<Record<string, readonly Offer[]>>
  >({});
  const invoices = [
    ...new Set(
      rows.map((row) => row.values.purchaseInvoice ?? '').filter(Boolean),
    ),
  ];
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const invoice of invoices) {
      if (asked.current.has(invoice)) continue;
      asked.current.add(invoice);
      void api
        .request<{ data: { accounts: Offer[] } }>({
          path: 'accounting/assetRepairs/purchaseInvoiceAccounts',
          query: {
            purchaseInvoice: invoice,
            ...(recordId ? { exclude: recordId } : {}),
          },
        })
        .then(
          ({ data }) =>
            setOffers((held) => ({ ...held, [invoice]: data.accounts })),
          () => asked.current.delete(invoice),
        );
    }
  }, [api, invoices.join(','), recordId]); // eslint-disable-line react-hooks/exhaustive-deps -- `invoices` is rebuilt every render; its text is the dependency
  const accountIds = [
    ...new Set(
      Object.values(offers).flatMap((list) =>
        list.map((item) => item.expenseAccount),
      ),
    ),
  ];
  const accountNames = useOptionNames(INVOICE_ACCOUNTS, accountIds);
  const accountName = (id: string): string => {
    const found = accountNames.get(id) as
      { name?: string; number?: string } | undefined;
    return found ? [found.number, found.name].filter(Boolean).join(' ') : '';
  };

  const apply = (patch: Readonly<Record<string, string>>): void => {
    const current = latest();
    onChange?.({ ...current, values: { ...current.values, ...patch } });
  };
  // Who repaired it (TS0): a person, shown by name, never by id.
  const repairer = (
    <DocField
      name='repairedBy'
      label={cells.label('repairedBy')}
      view={!editing}
      htmlFor={`${idPrefix}-repairedBy`}
      error={problems.repairedBy}
    >
      <PersonCell
        source='documents/assetRepair/options/repairedBy'
        id={`${idPrefix}-repairedBy`}
        label={cells.label('repairedBy')}
        value={values.repairedBy ?? ''}
        names={people}
        onChange={editing ? (next) => apply({ repairedBy: next }) : undefined}
      />
    </DocField>
  );
  const setRows = (next: readonly LineDraft[]): void => {
    const current = latest();
    onChange?.({
      ...current,
      lines: { ...current.lines, [REPAIR_INVOICES]: next },
    });
  };
  const update = (key: string, patch: Readonly<Record<string, string>>): void =>
    setRows(
      (latest().lines[REPAIR_INVOICES] ?? []).map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...patch } } : row,
      ),
    );

  const cost = rows.reduce(
    (sum, row) => sum + Number(row.values.repairCost || 0),
    0,
  );
  const rules = repairRules(
    values,
    { saved, fullyDepreciated: cardStatus === 'fullyDepreciated' },
    cost,
  );
  const downtime = downtimeOf(values);

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : t('accounting.assetRepair.lines.invoices')}: ${message}`,
    }),
  );
  const rowErrors = useMemo(() => {
    const found: Record<string, string> = {};
    rows.forEach((row, index) => {
      const prefix = `lines.${REPAIR_INVOICES}.${index}.`;
      const first = Object.entries(problems).find(([path]) =>
        path.startsWith(prefix),
      );
      if (first) found[row.key] = first[1];
    });
    return found;
  }, [rows, problems]);

  const columns: readonly DocLineColumn[] = [
    {
      key: 'purchaseInvoice',
      header: t('accounting.assetRepair.fields.purchaseInvoice'),
      role: 'name',
      width: 'minmax(9rem,1fr)',
    },
    {
      key: 'expenseAccount',
      header: t('accounting.assetRepair.fields.expenseAccount'),
      role: 'text',
      width: 'minmax(11rem,1.4fr)',
    },
    {
      key: 'repairCost',
      header: t('accounting.assetRepair.fields.invoiceRepairCost'),
      role: 'amount',
      width: '13rem',
    },
  ];

  const money = (value: number | string): string =>
    formatAmount(String(value), i18n.language);

  const cell = (
    row: Row,
    column: DocLineColumn,
    index: number,
  ): ReactElement | null => {
    const value = row.values[column.key] ?? '';
    const invalid = Boolean(
      problems[`lines.${REPAIR_INVOICES}.${index}.${column.key}`],
    );
    const id = `${idPrefix}-${REPAIR_INVOICES}-${index}-${column.key}`;
    const invoice = row.values.purchaseInvoice ?? '';
    const list = offers[invoice] ?? [];
    if (column.key === 'purchaseInvoice')
      return editing ? (
        <RecordPicker
          id={id}
          type='purchaseInvoice'
          label={column.header}
          placeholder={t('accounting.assetRepairScreen.pickInvoice')}
          searchLabel={t('accounting.assetRepairScreen.searchInvoice')}
          emptyText={t('accounting.assetRepairScreen.noInvoice')}
          value={value}
          invalid={invalid}
          onPick={(next) => {
            // asset_repair.js `purchase_invoice`: a new invoice clears the account and the cost.
            if (next !== value)
              update(row.key, {
                purchaseInvoice: next,
                expenseAccount: '',
                repairCost: '',
              });
          }}
        />
      ) : value ? (
        <NumberLink
          type='purchaseInvoice'
          id={value}
          to={`/purchasing/purchase-invoices/${encodeURIComponent(value)}`}
          fallback={t('accounting.assetRepair.fields.purchaseInvoice')}
        />
      ) : null;
    if (column.key === 'expenseAccount') {
      return (
        <div className='grid min-w-0 gap-1'>
          {editing ? (
            <ChoiceField
              search
              id={id}
              label={column.header}
              value={value}
              disabled={!invoice}
              invalid={invalid}
              options={list.map((item) => ({
                value: item.expenseAccount,
                label: accountName(item.expenseAccount) || item.expenseAccount,
              }))}
              onChange={(next) => {
                // asset_repair.js `expense_account`: the cost is what the invoice booked to the account and no other repair took.
                const found = list.find((item) => item.expenseAccount === next);
                update(row.key, {
                  expenseAccount: next,
                  repairCost:
                    found && found.available > 0
                      ? String(found.available)
                      : '0',
                });
              }}
            />
          ) : (
            <span className='break-words'>{accountName(value)}</span>
          )}
        </div>
      );
    }
    return editing ? (
      <NumberCell
        id={id}
        value={value}
        onChange={(next) => update(row.key, { repairCost: next })}
        unit='money'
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

  const invoiceTable =
    rows.length || editing ? (
      <DocLines<Row>
        mode={editing ? 'edit' : 'view'}
        rows={rows.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        addLabel={t('accounting.assetRepairScreen.addInvoice')}
        onAdd={
          editing
            ? () =>
                setRows([
                  ...rows,
                  { key: `new-${Date.now()}-${rows.length}`, values: {} },
                ])
            : undefined
        }
        onRemove={
          editing
            ? (row) => setRows(rows.filter((item) => item.key !== row.id))
            : undefined
        }
        rowErrors={rowErrors}
        rowLabel={(_row, index) =>
          t('accounting.assetRepairScreen.row', { index: index + 1 })
        }
        renderCell={(row, column, index) => cell(row, column, index)}
      />
    ) : null;

  const dateCell = (
    name: 'failureDate' | 'completionDate',
    required: boolean,
  ) => (
    <DocField
      name={name}
      label={cells.label(name)}
      required={editing && required}
      view={!editing}
      htmlFor={`${idPrefix}-${name}`}
      span={2}
      error={problems[name]}
    >
      <DateTimeCell
        id={`${idPrefix}-${name}`}
        label={cells.label(name)}
        value={values[name] ?? ''}
        invalid={Boolean(problems[name])}
        onChange={editing ? (next) => apply({ [name]: next }) : undefined}
      />
    </DocField>
  );
  // The material taken from stock counts in the cost (the ledger's value once saved, the estimate the server wrote when it saved).
  const stockCost = (draft.lines.stockItems ?? []).reduce(
    (sum, row) => sum + Number(row.values.totalValue || 0),
    0,
  );
  const totalText = `${money(saved && !editing && (typeof record?.totalRepairCost === 'string' || typeof record?.totalRepairCost === 'number') ? String(record.totalRepairCost) : cost + stockCost)} ${COMPANY_CURRENCY}`;
  const picked = (name: string) => {
    const option = cells
      .field(name)
      ?.options?.find((item) => item.value === values[name]);
    return option ? t(option.title) : '';
  };

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.assetAdjustScreen.save')}
      bar={bar}
      // Rule 37: the card, the state of the repair (the kind choice), when it failed and, once completed, when it was finished.
      band={[
        {
          name: 'asset',
          label: cells.label('asset'),
          text: refs?.asset?.[asset]?.name || cardNumber || asset,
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
                scope='repairable'
                editing={editing && !saved}
                invalid={Boolean(problems.asset)}
                onPick={(picked) => picked && apply({ asset: picked.id })}
              />
            </DocField>
          ),
        },
        {
          name: 'repairStatus',
          label: cells.label('repairStatus'),
          text: picked('repairStatus'),
          node: (
            <DocField
              name='repairStatus'
              label={cells.label('repairStatus')}
              required={editing}
              view={!editing}
              htmlFor={`${idPrefix}-repairStatus`}
              error={problems.repairStatus}
            >
              {cells.control('repairStatus', {
                id: `${idPrefix}-repairStatus`,
                after: (next) => {
                  // asset_repair.js `repair_status`: completing a repair with no completion date takes "now".
                  if (next === 'completed')
                    apply(completeRepair(latest().values, companyNow()));
                },
              })}
            </DocField>
          ),
        },
        {
          name: 'failureDate',
          label: cells.label('failureDate'),
          text: values.failureDate,
          node: dateCell('failureDate', true),
        },
        ...(rules.completionShown
          ? [
              {
                name: 'completionDate',
                label: cells.label('completionDate'),
                text: values.completionDate,
                node: dateCell('completionDate', rules.completionRequired),
              },
            ]
          : []),
      ]}
      groups={[
        {
          key: 'money',
          title: t('doc.screenGroups.money'),
          summary: true,
          filled: Boolean(cost || stockCost || record?.totalRepairCost),
          node:
            cost || stockCost || record?.totalRepairCost ? (
              <FigureRow
                big
                name='total'
                label={t('accounting.assetRepair.fields.totalRepairCost')}
                value={totalText}
              />
            ) : null,
        },
        {
          key: 'time',
          title: t('accounting.assetRepairScreen.time'),
          filled: Boolean(downtime),
          node: downtime ? (
            <ReadRow name='downtime' label={cells.label('downtime')}>
              {t('accounting.assetRepairScreen.hours', {
                hours: money(downtime),
              })}
            </ReadRow>
          ) : null,
        },
        // TS0: who repaired it, and with Kế toán off the cost typed by hand (kept for tracking; no entry, no invoice).
        {
          key: 'repairer',
          title: t('assetsOwn.repair.group'),
          fields: [
            own('repairedBy', repairer, values.repairedBy),
            ...(booksOff && editing
              ? [{ name: 'repairCost', options: { unit: 'money' as const } }]
              : []),
          ],
        },
        ...(rules.capitalizeShown && !booksOff
          ? [
              {
                key: 'capitalize',
                title: t('accounting.assetRepairScreen.capitalize'),
                fields: [
                  {
                    name: 'capitalizeRepairCost',
                    switch: true as const,
                    options: { readOnly: rules.capitalizeLocked },
                  },
                  ...(rules.lifeShown
                    ? [
                        {
                          name: 'increaseInAssetLife',
                          options: { unit: 'rate' as const },
                        },
                      ]
                    : []),
                ],
              },
            ]
          : []),
        ...(booksOff
          ? []
          : [
              {
                key: 'dimensions',
                title: t('accounting.assetAdjust.dimensions'),
                fields: ['costCenter', 'project'],
              },
            ]),
      ]}
      lines={
        <div className='grid min-w-0 gap-4' data-slot='repair-lines'>
          {booksOff ? null : invoiceTable}
          {stockOff ? null : (
            <StockLines
              kind='repair'
              description={description}
              draft={draft}
              onChange={onChange}
              problems={problems}
              refs={refs}
              idPrefix={idPrefix}
              editing={editing}
              invoiceCost={cost}
            />
          )}
          <section className='grid gap-2'>
            <h3 className='text-sm font-semibold'>
              {t('accounting.assetRepairScreen.what')}
            </h3>
            <DocGrid>
              {cells.head('description', { span: 4, rows: 2 })}
              {cells.head('actionsPerformed', { span: 4, rows: 2 })}
            </DocGrid>
          </section>
        </div>
      }
    />
  );
}
