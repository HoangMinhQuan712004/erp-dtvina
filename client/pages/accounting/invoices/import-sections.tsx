import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import {
  DocLines,
  DocSection,
  DocSwitchField,
  useOpenRowControl,
  type DocDetail,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow, PropertyGroup } from '#components/record-frame/groups';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { IMPORT_VAT_RATES } from '@erp2/accounting-calc';

import {
  formatAmount,
  isBlankLine,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { COMPANY_CURRENCY } from '../../../hooks/use-currencies.js';
import { amountOf } from './calc.js';
import type { FieldKit } from './doc-fields.js';
import { hasImportData, importTotals, withoutImport } from './import-form.js';

/**
 * What an invoice of imported goods shows beside an ordinary one (docs/design/nhap-khau.md 3): the customs declaration, the
 * import taxes of each item row, and what is paid to the State. The form passes its field kit and types; an approved invoice
 * passes none and reads.
 */

type Row = LineDraft & { readonly id: string };

const NOT_SUBJECT = 'none';

const rowName = (row: LineDraft): string =>
  row.values.itemName || row.values.itemCode || '';

/** "Hàng nhập khẩu" in the head band. Turning it off asks first when it would throw away what was entered. */
export function ImportSwitch({
  kit,
  draft,
  onChange,
}: {
  readonly kit: FieldKit;
  readonly draft: () => CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const field = kit.field('isImport');
  if (!field) return null;
  const turnOff = (): void => onChange(withoutImport(draft()));
  return (
    <>
      <DocSwitchField
        name='isImport'
        label={t(field.title)}
        checked={kit.values.isImport === 'true'}
        // A return of imported goods is one because its invoice was.
        disabled={kit.values.isReturn === 'true'}
        onCheckedChange={(next) => {
          if (next) kit.set('isImport', 'true');
          else if (hasImportData(draft())) setAsking(true);
          else turnOff();
        }}
      />
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('accountingInvoice.import.offTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('accountingInvoice.import.offBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className='pointer-coarse:h-11'>
              {t('accountingInvoice.import.offKeep')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              className='pointer-coarse:h-11'
              onClick={() => {
                setAsking(false);
                turnOff();
              }}
            >
              {t('accountingInvoice.import.offConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** The customs declaration, typed on a draft. */
export function CustomsSection({
  kit,
}: {
  readonly kit: FieldKit;
}): ReactElement {
  const { t } = useTranslation();
  const currency = kit.values.currency;
  const cells: ReactNode[] = [
    kit.head('customsDeclarationNo'),
    kit.head('customsDeclarationDate'),
    kit.head('customsExchangeRate', {
      sub: t('accounting.invoiceFx.rateSub', {
        from: currency,
        to: COMPANY_CURRENCY,
      }),
    }),
    kit.head('importVatPaidDate'),
    kit.head('importTaxReceiptNo'),
  ];
  return (
    <DocSection
      title={t('accountingInvoice.import.customsTitle')}
      className='mt-2'
    >
      <div
        data-slot='customs-fields'
        className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] items-start gap-3'
      >
        {cells.map((cell) =>
          cell ? (
            <div key={(cell as ReactElement).key} className='min-w-0'>
              {cell}
            </div>
          ) : null,
        )}
      </div>
    </DocSection>
  );
}

/** The VAT rate of an imported row: "Không chịu thuế" is no rate at all, which is not 0 %. */
function VatRateSelect({
  value,
  label,
  onChange,
}: {
  readonly value: string;
  readonly label: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const rates = IMPORT_VAT_RATES.map(String);
  if (value && !rates.includes(value)) rates.push(value);
  const items = [
    { value: NOT_SUBJECT, label: t('accountingInvoice.import.notSubject') },
    ...rates.map((rate) => ({
      value: rate,
      label: `${formatAmount(rate, i18n.language)}%`,
    })),
  ];
  const shown = value
    ? `${formatAmount(value, i18n.language)}%`
    : t('accountingInvoice.import.notSubject');
  return (
    <Select
      items={items}
      value={value || NOT_SUBJECT}
      onValueChange={(next) =>
        onChange(!next || next === NOT_SUBJECT ? '' : String(next))
      }
    >
      <SelectTrigger
        aria-label={label}
        className={cn(
          'w-full min-w-0 gap-1 px-2 pointer-coarse:h-11!',
          // "Không chịu thuế" is two lines in the narrow column.
          !value &&
            'px-1.5 text-left text-xs leading-tight whitespace-normal *:data-[slot=select-value]:line-clamp-2',
        )}
      >
        <SelectValue>{shown}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className='min-w-40'>
        {items.map((item) => (
          <SelectItem
            key={item.value}
            value={item.value}
            className='pointer-coarse:min-h-11'
          >
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The import taxes, one row per item row, in the company's currency. */
export function ImportTaxSection({
  draft,
  kit,
  layout,
  problems,
  cellDeps,
}: {
  readonly draft: CatalogDraft;
  /** Left out, the table reads. */
  readonly kit?: FieldKit;
  readonly layout?: 'table' | 'card';
  readonly problems?: Readonly<Record<string, string>>;
  /** What a cell reads besides its row (`DocLines` `cellDeps`). */
  readonly cellDeps?: readonly unknown[];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const open = useOpenRowControl();
  const all = draft.lines.items ?? [];
  const rows: Row[] = all
    .filter((row) => !isBlankLine(row))
    .map((row) => ({ ...row, id: row.key }));
  // The place of a row among the item rows: what its errors and its fields are named by.
  const placeOf = new Map(all.map((row, index) => [row.key, index]));
  const totals = importTotals(draft);
  const money = (value: string | number | undefined): string =>
    value === undefined || value === ''
      ? ''
      : formatAmount(String(value), language);
  const percent = (value: string | undefined): string =>
    value ? `${formatAmount(value, language)}%` : '';
  // The usual widths fit the left column of a 1440 screen (about 46rem); a money column grows with its longest figure, so
  // billions are never cut. The duty rate's header takes two lines.
  const moneyWidth = (field: string, total: number, base: number): string => {
    const length = Math.max(
      money(total).length,
      ...rows.map((row) => money(row.values[field]).length),
    );
    // About 0.53rem a digit, plus the padding of the cell (and of the box, while typing).
    const needed = Math.ceil((length * 0.53 + (kit ? 1.9 : 1.2)) * 4) / 4;
    return `${Math.max(base, needed)}rem`;
  };
  const exempt = rows.some((row) => !row.values.importVatRate);
  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('accountingInvoice.doc.columns.item'),
      role: 'name',
      width: 'minmax(5.5rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'customsValue',
      header: t('accountingInvoice.import.columns.customsValue'),
      role: 'amount',
      width: moneyWidth('customsValue', totals.customsValue, kit ? 7.75 : 7.25),
    },
    {
      key: 'importDutyRate',
      header: t('accountingInvoice.import.columns.dutyRate'),
      hint: t('accounting.invoice.fields.importDutyRate'),
      role: 'percent',
      width: kit ? '5.25rem' : '5rem',
      wrapHeader: true,
    },
    {
      key: 'importDutyAmount',
      header: t('accountingInvoice.import.columns.dutyAmount'),
      role: 'amount',
      width: moneyWidth('importDutyAmount', totals.duty, kit ? 7.5 : 6.75),
    },
    {
      key: 'importVatRate',
      header: t('accountingInvoice.import.columns.vatRate'),
      hint: t('accounting.invoice.fields.importVatRate'),
      role: kit ? 'text' : 'percent',
      // "Không chịu thuế" needs more room than a rate.
      width: exempt ? (kit ? '7rem' : '6rem') : kit ? '5.5rem' : '4.5rem',
    },
    {
      key: 'importVatAmount',
      header: t('accountingInvoice.import.columns.vatAmount'),
      role: 'amount',
      width: moneyWidth('importVatAmount', totals.vat, kit ? 7.5 : 6.75),
    },
  ];
  /** The full name of a cell, for the control: "Thuế suất nhập khẩu 2". */
  const fullName: Readonly<Record<string, string>> = {
    importDutyRate: t('accounting.invoice.fields.importDutyRate'),
    importVatRate: t('accounting.invoice.fields.importVatRate'),
  };
  const otherTaxes = (row: Row): string =>
    [
      amountOf(row.values.exciseAmount)
        ? t('accountingInvoice.import.exciseShort', {
            amount: money(row.values.exciseAmount),
          })
        : '',
      amountOf(row.values.environmentTaxAmount)
        ? t('accountingInvoice.import.environmentShort', {
            amount: money(row.values.environmentTaxAmount),
          })
        : '',
      row.values.importVatDeductible === 'false'
        ? t('accountingInvoice.import.notDeductible')
        : '',
    ]
      .filter(Boolean)
      .join(', ');
  const details = (row: Row): DocDetail[] => {
    const index = placeOf.get(row.key) ?? 0;
    if (kit) {
      const group = t('accountingInvoice.import.panelGroup');
      return [
        'exciseRate',
        'exciseAmount',
        'environmentTaxAmount',
        'importVatDeductible',
      ].flatMap(
        (name) => kit.detail('items', row, name, index, { group }) ?? [],
      );
    }
    const said = (key: string, label: string, value: string): DocDetail[] =>
      value ? [{ key, label, kind: 'info', value }] : [];
    return [
      ...said(
        'exciseAmount',
        t('accountingInvoice.import.excise'),
        amountOf(row.values.exciseAmount) ? money(row.values.exciseAmount) : '',
      ),
      ...said(
        'environmentTaxAmount',
        t('accountingInvoice.import.environment'),
        amountOf(row.values.environmentTaxAmount)
          ? money(row.values.environmentTaxAmount)
          : '',
      ),
      ...said(
        'importVatDeductible',
        t('accountingInvoice.import.vat'),
        row.values.importVatDeductible === 'false'
          ? t('accountingInvoice.import.notDeductibleValue')
          : '',
      ),
    ];
  };
  return (
    <DocSection title={t('accountingInvoice.import.taxTitle')} className='mt-2'>
      {rows.length ? (
        <div data-slot='import-taxes' className='min-w-0'>
          <DocLines<Row>
            tableId='accounting-invoice-import'
            mode={kit ? 'edit' : 'view'}
            layout={layout}
            rows={rows}
            columns={columns}
            openControl={open}
            rowLabel={(row) =>
              t('accountingInvoice.import.rowName', {
                row: (placeOf.get(row.key) ?? 0) + 1,
              })
            }
            rowTitle={rowName}
            rowErrors={Object.fromEntries(
              rows.flatMap((row) => {
                const prefix = `lines.items.${placeOf.get(row.key)}.`;
                const found = Object.entries(problems ?? {}).find(
                  ([key]) =>
                    key.startsWith(prefix) &&
                    /\.(customsValue|import|excise|environment)/u.test(key),
                );
                return found ? [[row.id, found[1]]] : [];
              }),
            )}
            renderCell={(row, column) => {
              const index = placeOf.get(row.key) ?? 0;
              if (column.key === 'item') {
                const other = kit ? otherTaxes(row) : '';
                return (
                  <span
                    className={cn(
                      'min-w-0 break-words',
                      kit && 'block py-1.5 text-sm leading-5',
                    )}
                  >
                    {rowName(row)}
                    {other ? (
                      <span
                        data-slot='import-row-other'
                        className='block text-[12px] leading-4 text-muted-foreground'
                      >
                        {other}
                      </span>
                    ) : null}
                  </span>
                );
              }
              if (!kit) {
                if (column.key === 'importVatRate')
                  return (
                    percent(row.values.importVatRate) || (
                      <span className='text-xs leading-tight whitespace-normal'>
                        {t('accountingInvoice.import.notSubject')}
                      </span>
                    )
                  );
                if (column.key === 'importDutyRate')
                  return percent(row.values.importDutyRate);
                return money(row.values[column.key]);
              }
              if (column.key === 'importVatRate')
                return (
                  <VatRateSelect
                    label={`${fullName.importVatRate} ${index + 1}`}
                    value={row.values.importVatRate ?? ''}
                    onChange={(next) =>
                      kit.setCell('items', row.key, 'importVatRate', next)
                    }
                  />
                );
              return kit.cell('items', row, column.key, index, {
                label: fullName[column.key] ?? column.header,
              });
            }}
            renderDetails={details}
            footer={(column) => {
              if (column.key === 'item')
                return t('accountingInvoice.import.sum');
              if (column.key === 'customsValue')
                return money(totals.customsValue);
              if (column.key === 'importDutyAmount') return money(totals.duty);
              if (column.key === 'importVatAmount') return money(totals.vat);
              return null;
            }}
            cellDeps={cellDeps}
            rowDep={(row) => {
              const prefix = `lines.items.${placeOf.get(row.key)}.`;
              return `${placeOf.get(row.key)}${Object.keys(problems ?? {})
                .filter((key) => key.startsWith(prefix))
                .join()}`;
            }}
          />
        </div>
      ) : (
        <p className='text-[13px] text-muted-foreground'>
          {t('accountingInvoice.import.taxEmpty')}
        </p>
      )}
    </DocSection>
  );
}

/** "Nộp Nhà nước": the import taxes, which the supplier is not owed. Zero taxes are not drawn. */
export function StateTaxGroup({
  draft,
  children,
}: {
  readonly draft: CatalogDraft;
  /** The payment cells of an approved invoice. */
  readonly children?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const totals = importTotals(draft);
  const money = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const unpaid = !draft.values.importVatPaidDate && totals.vat > 0;
  return (
    <div data-slot='state-taxes'>
      <PropertyGroup title={t('accountingInvoice.import.stateTitle')}>
        {totals.duty ? (
          <FigureRow
            name='importDuty'
            label={t('accountingInvoice.import.duty')}
            value={money(totals.duty)}
          />
        ) : null}
        {totals.excise ? (
          <FigureRow
            name='importExcise'
            label={t('accountingInvoice.import.excise')}
            value={money(totals.excise)}
          />
        ) : null}
        {totals.environment ? (
          <FigureRow
            name='importEnvironment'
            label={t('accountingInvoice.import.environment')}
            value={money(totals.environment)}
          />
        ) : null}
        <FigureRow
          name='importVat'
          label={t('accountingInvoice.import.vat')}
          value={money(totals.vat)}
        />
        <FigureRow
          big
          name='importPayable'
          label={t('accountingInvoice.import.statePayable')}
          value={money(totals.payable)}
        />
        {children}
        {unpaid ? (
          <p
            data-slot='import-unpaid'
            className='text-[12px] leading-5 font-medium text-tone-amber-foreground'
          >
            {t('accountingInvoice.import.unpaid')}
          </p>
        ) : null}
      </PropertyGroup>
    </div>
  );
}
