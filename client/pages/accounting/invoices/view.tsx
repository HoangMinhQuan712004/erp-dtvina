import { moneyInWords } from '@erp2/accounting-calc';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import {
  allowCellDetails,
  AllowUpdateBar,
} from '#components/accounting-document/allow-on-submit';
import { useAllowOnSubmit } from '#components/accounting-document/allow-on-submit-context';
import { allowMeta } from '#components/accounting-document/allow-on-submit-meta';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocFold,
  DocLines,
  DocMeta,
  DocSection,
  DocTotals,
  DocView,
  DocumentFrame,
  type DocDetail,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { amountOf } from './calc.js';
import { useListData } from '#hooks/use-list-data';
import { today } from './draft.js';
import { AssetLink } from '../assets/asset-link.js';
import { readText } from './doc-fields.js';
import { checkConfigOf, type InvoiceKind } from './kinds.js';
import {
  PURCHASE_PLACES,
  SALES_PLACES,
  ROW_PLACES,
  type Cell,
} from './places.js';
import { cellUnit, itemDiffShown, plainDiffShown } from './row-rules.js';
import { chargeLines } from './charges-text.js';
import {
  DimensionsRead,
} from '../dimensions/dimensions-read.js';
import { lineDimensionDetails } from '../dimensions/line-dimension-details.js';
import { DimensionValueName } from '../dimensions/dimension-value-name.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { invoiceTotals, shownValue } from './totals.js';

/**
 * An approved or cancelled invoice read on the document frame (docs/design/accounting-ui.md "Làm lại 2"): the meta of a paper
 * invoice, the item table with a click on a row for the rest of its cells, the totals card with what is still owed, and the
 * groups of what is used less, each drawn only when it holds something. Every field `places.ts` puts in a group is drawn
 * here once, when it has a value; nothing is written twice ("mỗi thông tin một lần").
 */

const FLAGS = new Set([
  'isReturn',
  'isDebitNote',
  'setPostingTime',
  'updateOutstandingForSelf',
]);

export function InvoiceView({
  kind,
  description,
  draft,
  record,
  refs,
  status,
  strip,
  bar,
}: {
  readonly kind: InvoiceKind;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly record: Readonly<Record<string, unknown>>;
  readonly refs?: CatalogRefs;
  readonly status: string;
  readonly strip?: ReactNode;
  readonly bar?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const values = draft.values;
  const places = kind.key === 'sales' ? SALES_PLACES : PURCHASE_PLACES;
  const itemPlaces =
    kind.key === 'sales' ? ROW_PLACES.salesItems : ROW_PLACES.purchaseItems;
  const taxPlaces =
    kind.key === 'sales' ? ROW_PLACES.salesTaxes : ROW_PLACES.purchaseTaxes;
  const allow = useAllowOnSubmit();
  const { active: dimensions } = useDimensions();
  const cancelled = status === 'cancelled';
  const approved = status === 'approved';
  const moneyFormat = useMemo(
    () => new Intl.NumberFormat(language, { maximumFractionDigits: 6 }),
    [language],
  );
  const money = (value: number): string => moneyFormat.format(value);
  // B17: an amount of a foreign currency invoice carries its code; the company's amount stands under the total.
  const foreignCode =
    values.currency && values.currency !== COMPANY_CURRENCY
      ? values.currency
      : undefined;
  const inCurrency = (text: string): string =>
    foreignCode ? `${text} ${foreignCode}` : text;
  const field = (name: string) =>
    description.fields.find((item) => item.name === name);
  const lineField = (table: string, name: string) =>
    description.lines
      .find((item) => item.key === table)
      ?.fields.find((item) => item.name === name);
  /** "Cách tính thuế và phí": one sentence per line of the server's list, never the raw string. */
  const chargesSentences = (raw: string): ReactNode => {
    const lines = chargeLines(raw, language);
    return lines.length ? (
      <span className='grid gap-0.5'>
        {lines.map((line) => (
          <span key={`${line.item}/${line.tax}`}>
            {t('accountingInvoice.doc.chargesLine', { ...line })}
          </span>
        ))}
      </span>
    ) : (
      ''
    );
  };
  const text = (name: string): string => {
    const found = field(name);
    return readText(found, values[name] ?? '', undefined, language, t, refs);
  };
  const rules = checkConfigOf(kind);
  void rules;

  const links = useCatalogLinks(kind.module);
  const against = values.returnAgainst ?? '';
  const original = useListData<{ data: { number?: string } }>(
    `documents/${kind.type}/records/${encodeURIComponent(against)}`,
    { active: Boolean(against) },
  );
  const againstPath = against
    ? links.recordPath(kind.type, against)
    : undefined;

  const itemRows = draft.lines.items ?? [];
  const taxRows = draft.lines.taxes ?? [];
  const wise = draft.lines.itemWiseTaxDetails ?? [];
  const scheduleRows = draft.lines.paymentSchedule ?? [];
  const advanceRows = draft.lines.advances ?? [];

  const overdue =
    approved &&
    Number(record.outstandingAmount ?? 0) > 0 &&
    Boolean(values.dueDate) &&
    values.dueDate < today();

  // The metas of every group: the fields the places name, each when it has a value, none that another cell already says.
  const metaOf = (
    names: readonly Cell[],
    skip: ReadonlySet<string> = new Set(),
  ): DocMetaItem[] =>
    names.flatMap(([name, surface]) => {
      // An editable field of an approved invoice stands in the head meta, as an input (Frappe's `allow_on_submit`).
      if (allow?.spec.head.some((item) => item.key === name)) return [];
      if (surface === 's' || skip.has(name) || FLAGS.has(name)) return [];
      const found = field(name);
      if (!found) return [];
      const value =
        found.type === 'boolean'
          ? values[name] === 'true'
            ? t('accountingInvoice.doc.yes')
            : ''
          : name === 'otherChargesCalculation'
            ? chargesSentences(values[name] ?? '')
            : text(name);
      return value
        ? [
            {
              key: name,
              label: t(found.title),
              value,
              span: name === 'otherChargesCalculation' ? 4 : undefined,
            },
          ]
        : [];
    });
  const taken = new Set([
    kind.party,
    kind.partyName,
    'taxId',
    'addressDisplay',
    'postingDate',
    'postingTime',
    'dueDate',
    'returnAgainst',
    'status',
    'billNo',
    'billDate',
    // The rate is told once, as "1 USD = 25.000 VND", by the cell above.
    'conversionRate',
  ]);
  const partyName = text(kind.partyName) || text(kind.party) || '';
  const headMeta: DocMetaItem[] = [
    {
      key: 'party',
      label: t(field(kind.party)?.title ?? 'accountingInvoice.columns.party'),
      value: partyName,
      strong: true,
      span: 2,
      sub:
        [
          values.taxId
            ? t('accountingInvoice.partyTaxId', { taxId: values.taxId })
            : '',
          values.addressDisplay ?? '',
        ]
          .filter(Boolean)
          .join('. ') || undefined,
    },
    ...(kind.key === 'purchase'
      ? ([
          {
            key: 'billNo',
            label: t(field('billNo')?.title ?? ''),
            value: text('billNo'),
          },
          {
            key: 'billDate',
            label: t(field('billDate')?.title ?? ''),
            value: text('billDate'),
          },
        ] satisfies DocMetaItem[])
      : []),
    ...(foreignCode && amountOf(values.conversionRate)
      ? ([
          {
            key: 'conversionRate',
            label: t(field('conversionRate')?.title ?? ''),
            value: `1 ${foreignCode} = ${money(amountOf(values.conversionRate))} ${COMPANY_CURRENCY}`,
          },
        ] satisfies DocMetaItem[])
      : []),
    {
      key: 'postingDate',
      label: t(field('postingDate')?.title ?? ''),
      value: [
        text('postingDate'),
        values.setPostingTime === 'true' ? values.postingTime : '',
      ]
        .filter(Boolean)
        .join(' '),
    },
    {
      key: 'dueDate',
      label: t(field('dueDate')?.title ?? ''),
      value: text('dueDate'),
      tone: overdue ? 'danger' : undefined,
    },
    {
      key: 'returnAgainst',
      label: t(field('returnAgainst')?.title ?? ''),
      value: against ? (
        againstPath && original.data?.data.number ? (
          <Link
            to={againstPath}
            // Under a finger the hit area grows to 44px without moving the text.
            className='relative underline underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-4'
          >
            {original.data.data.number}
          </Link>
        ) : (
          (original.data?.data.number ?? '')
        )
      ) : (
        ''
      ),
    },
    ...metaOf(places.head ?? [], taken),
    ...metaOf(places.paid ?? [], taken),
  ];
  const headItems = allowMeta(headMeta, allow);

  // ---- The item table: seven things a person compares; the rest opens under the row.
  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('accountingInvoice.doc.columns.item'),
      role: 'name',
    },
    {
      key: 'qty',
      header: t('accountingInvoice.doc.columns.qty'),
      role: 'quantity',
      width: '6rem',
    },
    {
      key: 'rate',
      header: t('accountingInvoice.doc.columns.rate'),
      role: 'rate',
      width: '8rem',
    },
    {
      key: 'percent',
      header: t('accountingInvoice.doc.columns.percent'),
      role: 'percent',
      width: '5rem',
    },
    {
      key: 'amount',
      header: t('accountingInvoice.doc.columns.amount'),
      role: 'amount',
    },
  ];
  const cellText = (
    table: 'items' | 'taxes' | 'paymentSchedule' | 'advances',
    row: LineDraft,
    name: string,
  ): string =>
    readText(
      lineField(table, name),
      row.values[name] ?? '',
      cellUnit(table, name, row.values),
      language,
      t,
      refs,
    );
  /** The heading of an editable column: the table's own, the cost centre's where the table does not name it. */
  const columnLabel =
    (table: 'items' | 'taxes') =>
    (column: string): string =>
      t(
        lineField(table, column)?.title ??
          'accountingInvoice.doc.afterApproval.costCenter',
      );
  const stripNames = [
    ...(itemPlaces.strip ?? []),
    ...(itemPlaces.stripDiff ?? []),
  ];
  const readCells = (
    table: 'items' | 'taxes' | 'paymentSchedule',
    row: LineDraft,
    cells: readonly Cell[],
    diff: (name: string, values: Readonly<Record<string, string>>) => boolean,
  ): DocDetail[] => {
    const items = cells.flatMap(([name, surface]): DocMetaItem[] => {
      if (surface === 's') return [];
      const found = lineField(table, name);
      // B20-3: a sold card is named by its number and opens its page (never the id the row holds).
      if (
        table === 'items' &&
        (name === 'asset' || name === 'wipCompositeAsset') &&
        row.values[name]
      )
        return [
          {
            key: name,
            label: t(found?.title ?? 'accounting.assetScreen.title'),
            value: <AssetLink id={row.values[name] ?? ''} />,
          },
        ];
      const value = cellText(table, row, name);
      if (!found || !value || value === 'false') return [];
      if ((surface === 'd' || surface === 'r') && !diff(name, row.values))
        return [];
      return [{ key: name, label: t(found.title), value }];
    });
    return items.map(
      (item): DocDetail => ({
        key: item.key,
        label: typeof item.label === 'string' ? item.label : '',
        kind: 'info',
        value: item.value,
      }),
    );
  };

  /** What an approved invoice's after-approval cells read as text for a person who may not change it. */
  const readAllowed =
    (table: 'items' | 'taxes', row: LineDraft) =>
    (column: string): ReactNode => {
      const cell = allow?.spec.lines[table]?.find((item) => item.key === column);
      if (cell?.kind !== 'extra') return cellText(table, row, column);
      return column === 'project'
        ? (refs?.project?.[row.values.project ?? '']?.name ??
            row.values.project ??
            '')
        : (
            <DimensionValueName
              fieldname={column}
              voucherType={kind.type}
              value={row.values[column] ?? ''}
            />
          );
    };

  const linesSection = (
    <DocSection
      title={t('accountingInvoice.doc.items.title')}
      count={itemRows.length}
    >
      <DocLines<LineDraft & { readonly id: string }>
        mode='view'
        rows={itemRows.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        rowLabel={(_row, index) =>
          t('accountingInvoice.doc.items.row', { row: index + 1 })
        }
        rowTitle={(row) =>
          cellText('items', row, 'itemName') ||
          cellText('items', row, 'itemCode')
        }
        renderCell={(row, column) => {
          if (column.key === 'item')
            return (
              <span className='min-w-0 break-words'>
                {cellText('items', row, 'itemName') ||
                  cellText('items', row, 'itemCode')}
              </span>
            );
          if (column.key === 'qty')
            return [
              cellText('items', row, 'qty'),
              cellText('items', row, 'uom'),
            ]
              .filter(Boolean)
              .join(' ');
          if (column.key === 'rate') return cellText('items', row, 'rate');
          if (column.key === 'percent')
            return cellText('items', row, 'discountPercentage');
          return cellText('items', row, 'amount');
        }}
        renderDetails={(row) => [
          ...readCells(
            'items',
            row,
            stripNames.filter(
              ([name]) =>
                ![
                  'itemCode',
                  'itemName',
                  'qty',
                  'uom',
                  'rate',
                  'discountPercentage',
                  'amount',
                ].includes(name),
            ),
            (name, rowValues) => itemDiffShown(name, rowValues),
          ),
          ...allowCellDetails(
            allow,
            'items',
            { id: row.id, values: row.values },
            columnLabel('items'),
            readAllowed('items', row),
          ),
          // An approved invoice edits them in the panel's after-approval group (allow_on_submit); the reading stands in
          // for any other state.
          ...(allow?.spec.lines.items?.some((cell) => cell.kind === 'extra')
            ? []
            : lineDimensionDetails(
                row.values,
                kind.type,
                refs?.project?.[row.values.project ?? '']?.name,
                dimensions,
                t,
              )),
        ]}
        onDiscardRow={(row) => allow?.discardRow('items', row.id)}
        detailsLocked={Boolean(allow) && !allow?.canUpdate}
      />
    </DocSection>
  );

  const view = invoiceTotals(kind, values, taxRows, { approved, view: true });
  const printed = view.total;
  const totalsCard = (
    <DocTotals
      label={t(`accountingInvoice.doc.totalHead.${view.head}`)}
      total={inCurrency(money(printed))}
      lines={[
        ...(foreignCode &&
        (amountOf(values.baseRoundedTotal) || amountOf(values.baseGrandTotal))
          ? [
              {
                key: 'baseTotal',
                label: t('accounting.invoiceFx.baseTotal'),
                value: `${money(amountOf(values.baseRoundedTotal) || amountOf(values.baseGrandTotal))} ${COMPANY_CURRENCY}`,
              },
            ]
          : []),
        ...view.lines.map((line) => ({
          key: line.key,
          label: line.text
            ? line.label
            : t(`accountingInvoice.totals.${line.label}`),
          value: inCurrency(money(shownValue(line))),
          tone: line.tone,
        })),
      ]}
      progress={view.progress}
      progressLabel={
        view.progress === undefined
          ? undefined
          : t('accountingInvoice.doc.progressPaid', {
              percent: Math.round(view.progress * 100),
            })
      }
      outstanding={
        view.outstanding === undefined
          ? undefined
          : {
              label: t('accountingInvoice.totals.outstanding'),
              value: inCurrency(money(view.outstanding)),
            }
      }
      words={moneyInWords(Math.abs(printed), values.currency || 'VND')}
    />
  );

  // ---- The groups after the lines: each drawn only when it holds something.
  const taxColumns: DocLineColumn[] = [
    {
      key: 'description',
      header: t('accountingInvoice.doc.columns.account'),
      role: 'name',
    },
    {
      key: 'rate',
      header: t('accountingInvoice.columns.taxRate'),
      role: 'percent',
      width: '5.5rem',
    },
    {
      key: 'taxAmount',
      header: t('accountingInvoice.doc.columns.taxAmount'),
      role: 'amount',
      width: 'minmax(8rem,10rem)',
    },
    {
      key: 'netAmount',
      header: t('accountingInvoice.doc.columns.netAmount'),
      role: 'amount',
      width: 'minmax(8rem,10rem)',
    },
  ];
  const taxFold = taxRows.length ? (
    <DocFold key='taxes' view title={t('accountingInvoice.taxesTitle')}>
      <div className='grid gap-3'>
        <DocMeta items={metaOf(places.taxes ?? [])} />
        <DocLines<LineDraft & { readonly id: string }>
          mode='view'
          rows={taxRows.map((row) => ({ ...row, id: row.key }))}
          columns={taxColumns}
          rowTitle={(row) =>
            row.values.description || cellText('taxes', row, 'accountHead')
          }
          renderCell={(row, column) =>
            column.key === 'description'
              ? row.values.description || cellText('taxes', row, 'accountHead')
              : cellText('taxes', row, column.key)
          }
          renderDetails={(row) => [
            ...allowCellDetails(
              allow,
              'taxes',
              { id: row.id, values: row.values },
              columnLabel('taxes'),
              readAllowed('taxes', row),
            ),
            // A purchase tax that goes to the cost, not to [25]: said only when it departs from the default (on).
            ...(row.values.vatDeductible === 'false'
              ? [
                  {
                    key: 'vatDeductible',
                    label: t('accountingInvoice.doc.columns.vatDeductible'),
                    kind: 'info' as const,
                    value: t('accountingInvoice.doc.notDeductible'),
                  },
                ]
              : []),
            ...readCells(
              'taxes',
              row,
              [...(taxPlaces.strip ?? []), ...(taxPlaces.stripDiff ?? [])].filter(
                ([name]) =>
                  ![
                    'description',
                    'rate',
                    'taxAmount',
                    'netAmount',
                    'accountHead',
                  ].includes(name),
              ),
              (name, rowValues) => plainDiffShown(name, rowValues),
            ),
          ]}
          onDiscardRow={(row) => allow?.discardRow('taxes', row.id)}
          detailsLocked={Boolean(allow) && !allow?.canUpdate}
        />
        {wise.length ? (
          <DocLines<LineDraft & { readonly id: string }>
            mode='view'
            rows={wise.map((row) => ({ ...row, id: row.key }))}
            columns={[
              {
                key: 'itemRow',
                header: t('accountingInvoice.doc.columns.itemRow'),
                role: 'text',
                width: '5.5rem',
              },
              {
                key: 'taxRow',
                header: t('accountingInvoice.doc.columns.taxRow'),
                role: 'text',
                width: '5.5rem',
              },
              {
                key: 'rate',
                header: t('accountingInvoice.columns.taxRate'),
                role: 'percent',
                width: '5.5rem',
              },
              // The two figures share what is left, so the header strip runs to the table's edge like every other table.
              {
                key: 'taxableAmount',
                header: t('accountingInvoice.doc.columns.taxable'),
                role: 'amount',
                width: 'minmax(8rem,1fr)',
              },
              {
                key: 'amount',
                header: t('accountingInvoice.columns.taxAmount'),
                role: 'amount',
                width: 'minmax(8rem,1fr)',
              },
            ]}
            renderCell={(row, column) =>
              ['taxableAmount', 'amount'].includes(column.key)
                ? money(amountOf(row.values[column.key]))
                : column.key === 'rate'
                  ? `${row.values.rate ?? ''}%`
                  : (row.values[column.key] ?? '')
            }
          />
        ) : null}
      </div>
    </DocFold>
  ) : null;

  const termsMeta = metaOf(places.terms ?? []);
  // One term is the template's name and the due date the head already says; a table of one row only repeats them. From two
  // terms the table says what each one is due and for how much. A column no row fills is left out.
  const scheduleShown = scheduleRows.length > 1;
  const scheduleColumns = (
    [
      {
        key: 'paymentTerm',
        header: t('accountingInvoice.doc.columns.term'),
        role: 'name',
      },
      {
        key: 'dueDate',
        header: t('accountingInvoice.columns.dueDate'),
        role: 'text',
        width: '8rem',
      },
      {
        key: 'invoicePortion',
        header: t('accountingInvoice.columns.portion'),
        role: 'percent',
        width: '6rem',
      },
      {
        key: 'paymentAmount',
        header: t('accountingInvoice.doc.columns.scheduleAmount'),
        role: 'amount',
      },
      {
        key: 'outstanding',
        header: t('accountingInvoice.doc.columns.left'),
        role: 'amount',
      },
    ] satisfies DocLineColumn[]
  ).filter(
    (column) =>
      column.key !== 'paymentTerm' ||
      scheduleRows.some((row) =>
        cellText('paymentSchedule', row, 'paymentTerm'),
      ),
  );
  const termsFold =
    scheduleShown || advanceRows.length || termsMeta.length ? (
      <DocFold key='terms' view title={t('accountingInvoice.doc.terms.title')}>
        <div className='grid gap-3'>
          <DocMeta items={termsMeta} />
          {scheduleShown ? (
            <DocLines<LineDraft & { readonly id: string }>
              mode='view'
              rows={scheduleRows.map((row) => ({ ...row, id: row.key }))}
              columns={scheduleColumns}
              renderCell={(row, column) =>
                cellText('paymentSchedule', row, column.key)
              }
              renderDetails={(row) =>
                readCells(
                  'paymentSchedule',
                  row,
                  ROW_PLACES.schedule.strip ?? [],
                  (name, rowValues) => plainDiffShown(name, rowValues),
                )
              }
            />
          ) : null}
          {advanceRows.length ? (
            <DocLines<LineDraft & { readonly id: string }>
              mode='view'
              rows={advanceRows.map((row) => ({ ...row, id: row.key }))}
              columns={[
                {
                  key: 'remarks',
                  header: t('accountingInvoice.columns.advanceVoucher'),
                  role: 'name',
                },
                {
                  key: 'advanceAmount',
                  header: t('accountingInvoice.doc.columns.advanceAmount'),
                  role: 'amount',
                },
                {
                  key: 'allocatedAmount',
                  header: t('accountingInvoice.doc.columns.allocated'),
                  role: 'amount',
                },
              ]}
              renderCell={(row, column) =>
                column.key === 'remarks'
                  ? (row.values.remarks ?? '')
                  : cellText('advances', row, column.key)
              }
            />
          ) : null}
        </div>
      </DocFold>
    ) : null;

  const groupFold = (
    key: string,
    title: string,
    group: readonly Cell[] | undefined,
  ): ReactNode => {
    const items = metaOf(group ?? [], taken);
    return items.length ? (
      <DocFold key={key} view title={title}>
        <DocMeta items={items} />
      </DocFold>
    ) : null;
  };

  return (
    <DocumentFrame
      totalsWide
      strip={strip}
      top={
        <DocView
          cancelled={
            cancelled ? t('accountingInvoice.doc.cancelled') : undefined
          }
          meta={headItems}
        />
      }
      lines={linesSection}
      totals={totalsCard}
      after={
        <>
          {taxFold}
          {termsFold}
          {groupFold(
            'writeOff',
            t('accountingInvoice.writeOffTitle'),
            places.writeOff,
          )}
          {groupFold(
            'accounting',
            t('accountingInvoice.accountingTitle'),
            places.accounting,
          )}
          {allow?.spec.head.some((cell) => cell.kind === 'extra') ? null : (
            <DimensionsRead
              values={draft.values}
              voucherType={kind.type}
              projectName={refs?.project?.[draft.values.project ?? '']?.name}
            />
          )}
          {groupFold('hold', t('accountingInvoice.hold.eyebrow'), places.hold)}
          {groupFold('more', t('accountingInvoice.moreTitle'), places.more)}
          {groupFold('print', t('accountingInvoice.printTitle'), places.print)}
        </>
      }
      bar={bar ?? <AllowUpdateBar />}
    />
  );
}
