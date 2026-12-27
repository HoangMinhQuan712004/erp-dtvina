import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocumentFrame,
  DocView,
  DOC_INVALID_CLASS,
  type DocError,
} from '#components/document-form';
import { FigureRow, PropertyGroup } from '#components/record-frame/groups';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { dayText } from '#lib/day-text';
import { formatAmount, type CatalogDraft } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { numberOf } from '../model.js';
import { useMoney, usePurchaseDefaults } from '../shared-hooks.js';
import {
  chargesFromInvoice,
  ChargesTable,
  InvoiceLinesDialog,
  usePaySources,
} from './charges.js';
import { ReceiptsPicker } from './receipts-picker.js';
import { Reminders } from './reminders.js';
import { isPartial, ResultTable } from './result-table.js';
import {
  DISTRIBUTES,
  sumCharges,
  typedCharges,
  useLandedPreview,
  type DistributeBy,
  type PreviewItem,
} from './model.js';

export interface LandedBar {
  readonly onSave: () => void;
  readonly busy: boolean;
  readonly edited: number;
  readonly onDiscard: () => void;
  readonly pageSaves?: boolean;
  readonly send?: {
    readonly label: ReactNode;
    readonly onSelect: () => void;
    readonly disabled?: boolean;
  };
}

function Strip({
  tone,
  icon,
  children,
  action,
  slot,
}: {
  readonly tone: 'red' | 'amber';
  readonly icon: ReactNode;
  readonly children: ReactNode;
  readonly action?: ReactNode;
  readonly slot: string;
}): ReactElement {
  return (
    <div
      role='alert'
      data-slot={slot}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-13',
        tone === 'red'
          ? 'border-destructive/40 bg-destructive/5'
          : 'border-tone-amber-border bg-tone-amber-surface',
      )}
    >
      <span aria-hidden className='[&>svg]:size-4'>
        {icon}
      </span>
      <div className='min-w-0 flex-1 basis-60'>{children}</div>
      {action}
    </div>
  );
}

/**
 * The draft of a voucher (mock `phan-bo-chi-phi.html`): the same form for a new one and a saved one. Every figure comes from
 * `purchasing/landedCosts/preview`; the screen adds nothing up except what is typed (the sum of the charges).
 */
export function LandedForm({
  draft,
  onChange,
  problems,
  bar,
  idPrefix,
  voucherId,
  onRefused,
  tail,
  supplierName,
}: {
  readonly draft: CatalogDraft;
  /** Absent: the person may not change it. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly bar?: LandedBar;
  readonly idPrefix: string;
  readonly voucherId?: string;
  /** Told when what is typed cannot be confirmed, so "Xác nhận" of a new voucher locks. */
  readonly onRefused?: (refused: boolean) => void;
  /** After the lines, for a saved voucher: why it cannot be cancelled. */
  readonly tail?: ReactNode;
  /** The name of a supplier by id, for a charge taken from an invoice of a saved draft. */
  readonly supplierName?: (id: string) => string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { preview, failed } = useLandedPreview(draft, voucherId, true);
  const sources = usePaySources(onChange !== undefined);
  const noAccounting = useFeatureOff('accounting');
  const { companyCurrency } = usePurchaseDefaults();
  const money = useMoney(companyCurrency, companyCurrency);
  const warehouses = useCatalogRows('warehouse');
  const [picking, setPicking] = useState(false);
  const { values } = draft;
  const receipts = draft.lines.receipts ?? [];
  const charges = draft.lines.charges ?? [];
  const by = (values.distributeBy || 'amount') as DistributeBy;
  const figure = (value: number | string): string =>
    formatAmount(String(value), i18n.language);

  const setValue = (name: string, value: string): void =>
    onChange?.({ ...draft, values: { ...draft.values, [name]: value } });
  const setLines = (key: string, rows: CatalogDraft['lines'][string]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, [key]: rows } });

  const blocking = preview?.problems[0];
  const refused = Boolean(blocking);
  useEffect(() => onRefused?.(refused), [refused, onRefused]);

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const match = /^lines\.charges\.(\d+)\.(.+)$/u.exec(path);
    const row = match ? charges[Number(match[1])] : undefined;
    return {
      field: path,
      label: row
        ? `${t(`purchasingLanded.chargeType.${row.values.chargeType || 'other'}`)}: ${message}`
        : `${t(`purchasingLanded.fields.${path}`, { defaultValue: path })}: ${message}`,
    };
  });

  const supplierNames = [
    ...new Set(receipts.flatMap((row) => row.values.supplierName ?? [])),
  ];
  const firstDay = receipts
    .map((row) => row.values.receiptDate ?? '')
    .filter(Boolean)
    .sort()[0];
  const houses = [
    ...new Set(
      (preview?.items ?? []).flatMap((item) =>
        item.warehouse ? warehouses.name(item.warehouse) : [],
      ),
    ),
  ];
  const facts = receipts.length
    ? [
        {
          key: 'supplier',
          label: t('purchasingScreens.supplier'),
          value: supplierNames.join(', '),
          strong: true,
        },
        ...(firstDay
          ? [
              {
                key: 'day',
                label: t('purchasingLanded.facts.received'),
                value: dayText(firstDay),
                strong: true,
              },
            ]
          : []),
        ...(houses.length
          ? [
              {
                key: 'warehouse',
                label: t('purchasingLanded.facts.warehouse'),
                value: houses.join(', '),
                strong: true,
              },
            ]
          : []),
      ]
    : [];

  const field = (
    name: string,
    node: ReactNode,
    options: { required?: boolean } = {},
  ): ReactElement => (
    <DocField
      name={name}
      label={t(`purchasingLanded.fields.${name}`)}
      required={options.required}
      error={problems[name]}
      htmlFor={`${idPrefix}-${name}`}
    >
      {node}
    </DocField>
  );

  const top = (
    <div className='grid min-w-0 gap-3'>
      {/* A draft being typed keeps the band short (rule 37): the receipt chips already name what is received. */}
      {facts.length && !onChange ? <DocView facts meta={facts} /> : null}
      <div data-slot='landed-fields' className={BAND_FRAME}>
        <div
          className={cn(
            BAND_ROW,
            '@min-[60rem]/band:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.4fr)] @max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=receipts]]:col-span-2',
          )}
        >
          {field(
            'receipts',
            <ReceiptsPicker
              id={`${idPrefix}-receipts`}
              rows={receipts}
              onChange={
                onChange ? (rows) => setLines('receipts', rows) : undefined
              }
              invalid={Boolean(problems.receipts)}
            />,
            { required: true },
          )}
          {field(
            'postingDate',
            <DatePicker
              id={`${idPrefix}-postingDate`}
              label={t('purchasingLanded.fields.postingDate')}
              value={values.postingDate ?? ''}
              onChange={(next) => setValue('postingDate', next)}
              disabled={!onChange}
              clearable={false}
              className={cn(
                'w-full min-w-0',
                problems.postingDate && DOC_INVALID_CLASS,
              )}
            />,
            { required: true },
          )}
          {field(
            'remarks',
            <Input
              id={`${idPrefix}-remarks`}
              value={values.remarks ?? ''}
              onChange={(event) => setValue('remarks', event.target.value)}
              disabled={!onChange}
              maxLength={500}
              className='w-full min-w-0 pointer-coarse:h-11'
            />,
          )}
        </div>
      </div>
    </div>
  );

  // ---- the result: what each line costs after the charges ---------------------------------------------------------------
  const items = preview?.items ?? [];
  const partial = isPartial(items);
  const manual = by === 'manual';
  const manualRows = draft.lines.items ?? [];
  const manualOf = (item: PreviewItem): string =>
    manualRows.find((row) => row.key === item.receiptItemId)?.values
      .manualAmount ?? '';
  const setManual = (item: PreviewItem, value: string): void => {
    const rest = manualRows.filter((row) => row.key !== item.receiptItemId);
    setLines('items', [
      ...rest,
      {
        key: item.receiptItemId,
        values: { receiptItemId: item.receiptItemId, manualAmount: value },
      },
    ]);
  };
  const manualSum = items.reduce(
    (all, item) => all + numberOf(manualOf(item)),
    0,
  );

  const unitsRefused = blocking?.code === 'PURCHASING_LC_UNITS';
  const blockedText = blocking
    ? t(`docs.errors.${blocking.code}`, {
        ...blocking.metadata,
        defaultValue: blocking.message,
      })
    : '';
  const cashCharge = charges.find((row) => row.values.paymentSource === 'cash');
  const cashWho =
    cashCharge?.values.payeeName ||
    cashCharge?.values.supplierName ||
    t('purchasingLanded.charges.someone');

  const result = (
    <section className='grid min-w-0 gap-3' data-slot='landed-result'>
      <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2'>
        <h3 className='text-14 font-semibold'>
          {t('purchasingLanded.result.title')}
        </h3>
        <div className='flex flex-wrap items-center gap-2 text-13'>
          <span className='text-muted-foreground'>
            {t('purchasingLanded.distribute.label')}
          </span>
          <ToggleGroup
            value={[by]}
            variant='outline'
            size='sm'
            spacing={0}
            disabled={!onChange}
            aria-label={t('purchasingLanded.distribute.label')}
            onValueChange={(next) => {
              const chosen = next[0] as DistributeBy | undefined;
              if (chosen) setValue('distributeBy', chosen);
            }}
          >
            {DISTRIBUTES.map((value) => (
              <ToggleGroupItem
                key={value}
                value={value}
                disabled={value === 'qty' && Boolean(preview?.qtyBlocked)}
                className='h-8 min-h-8 px-3 text-[13px] data-pressed:z-10 data-pressed:border-primary data-pressed:bg-primary/10 data-pressed:text-primary pointer-coarse:h-11 pointer-coarse:min-h-11'
              >
                {t(`purchasingLanded.distribute.${value}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      {preview?.qtyBlocked && !blocking ? (
        <p
          data-slot='landed-qty-locked'
          className='text-13 text-muted-foreground'
        >
          {t('purchasingLanded.distribute.qtyLocked', {
            units: preview.qtyBlocked,
          })}
        </p>
      ) : null}
      {blocking ? (
        <Strip
          tone='red'
          slot='landed-refused'
          icon={<CircleAlert className='text-destructive' />}
        >
          <p>{blockedText}</p>
          {unitsRefused && onChange ? (
            <button
              type='button'
              className='mt-1 font-medium text-primary underline-offset-4 hover:underline'
              onClick={() => setValue('distributeBy', 'amount')}
            >
              {t('purchasingLanded.distribute.useAmount')}
            </button>
          ) : null}
        </Strip>
      ) : null}
      {partial ? (
        <Strip
          tone='amber'
          slot='landed-partial'
          icon={<Info className='text-primary' />}
        >
          <p>{t('purchasingLanded.result.partialNote')}</p>
        </Strip>
      ) : null}
      {failed && !preview ? (
        <p className='text-13 text-muted-foreground'>
          {t('purchasingLanded.result.failed')}
        </p>
      ) : null}
      {preview && preview.cashOver > 0 && onChange ? (
        <Strip
          tone='amber'
          slot='landed-cash-warning'
          icon={<TriangleAlert className='text-tone-amber-foreground' />}
          action={
            <label className='flex min-h-11 items-center gap-2 text-sm font-medium'>
              <Switch
                checked={values.cashConfirmed === 'true'}
                onCheckedChange={(on) =>
                  setValue('cashConfirmed', on ? 'true' : '')
                }
              />
              {t('purchasingScreens.invoice.cash.confirm')}
            </label>
          }
        >
          <p className='font-semibold'>
            {t('purchasingScreens.invoice.cash.title', {
              supplier: cashWho,
              date: values.postingDate ? dayText(values.postingDate) : '',
            })}
          </p>
          <p className='text-muted-foreground'>
            {t('purchasingScreens.invoice.cash.textNoVat', {
              cost: formatAmount(String(preview.cashOver), i18n.language),
            })}
          </p>
        </Strip>
      ) : null}
      {preview?.reminders.length ? (
        <Reminders list={preview.reminders} />
      ) : null}
      {items.length ? (
        <ResultTable
          items={items}
          manual={
            manual && onChange
              ? { value: manualOf, onChange: setManual }
              : undefined
          }
        />
      ) : (
        <p className='text-13 text-muted-foreground'>
          {receipts.length
            ? t('purchasingLanded.result.waitCharges')
            : t('purchasingLanded.result.waitReceipt')}
        </p>
      )}
      {manual && items.length && preview ? (
        <p
          className={cn(
            'text-13 tabular-nums',
            Math.abs(manualSum - sumCharges(draft)) > 0.5
              ? 'text-destructive'
              : 'text-muted-foreground',
          )}
        >
          {t('purchasingLanded.distribute.manualSum', {
            typed: figure(manualSum),
            total: figure(sumCharges(draft)),
          })}
        </p>
      ) : null}
    </section>
  );

  const taken = new Set(
    charges.map((row) => row.values.purchaseInvoiceItem ?? ''),
  );
  const lines = (
    <div className='grid min-w-0 gap-5'>
      <section className='grid min-w-0 gap-3' data-slot='landed-charges'>
        <h3 className='text-14 font-semibold'>
          {t('purchasingLanded.charges.title')}
        </h3>
        <ChargesTable
          rows={charges}
          onChange={onChange ? (rows) => setLines('charges', rows) : undefined}
          problems={problems}
          sources={sources}
          idPrefix={idPrefix}
          tableId='purchasing.landedCharges'
          fromInvoice={() => setPicking(true)}
          supplierName={supplierName}
        />
      </section>
      {onChange ? (
        <InvoiceLinesDialog
          open={picking}
          voucher={voucherId}
          taken={taken}
          onClose={() => setPicking(false)}
          onTake={(chosen) => {
            setLines('charges', chargesFromInvoice(charges, chosen));
            setPicking(false);
          }}
        />
      ) : null}
      {result}
      {tail}
    </div>
  );

  const goods = preview?.totals;
  const totals = (
    <>
      {goods ? (
        <PropertyGroup
          title={t(
            partial
              ? 'purchasingLanded.side.splitTitle'
              : 'purchasingLanded.side.lotTitle',
          )}
        >
          {partial ? (
            <>
              <FigureRow
                label={t('purchasingLanded.side.inStock')}
                value={figure(goods.toStock ?? 0)}
              />
              <FigureRow
                label={t('purchasingLanded.side.issued')}
                value={figure(goods.toIssued ?? 0)}
              />
              <FigureRow
                big
                label={t('purchasingLanded.side.totalCharges')}
                value={money(preview.totalCharges)}
              />
            </>
          ) : (
            <>
              <FigureRow
                label={t('purchasingLanded.side.goods')}
                value={figure(goods.goodsBefore)}
              />
              <FigureRow
                label={t('purchasingLanded.side.extra')}
                value={figure(preview.totalCharges)}
              />
              <FigureRow
                big
                label={t('purchasingLanded.side.after')}
                value={money(goods.goodsAfter)}
              />
            </>
          )}
        </PropertyGroup>
      ) : null}
      {!noAccounting && preview?.journal?.length ? (
        <PropertyGroup title={t('purchasingLanded.side.journal')}>
          {preview.journal.map((entry, index) => (
            <FigureRow
              key={`${entry.accountNumber}-${index}`}
              label={`${entry.debit ? t('purchasingLanded.side.debit') : t('purchasingLanded.side.credit')} ${entry.accountNumber}`}
              value={figure(entry.debit || entry.credit)}
            />
          ))}
        </PropertyGroup>
      ) : null}
    </>
  );

  return (
    <DocumentFrame
      summary={supplierNames}
      strip={<DocErrorStrip errors={errors} />}
      top={top}
      lines={lines}
      totals={goods || preview?.journal?.length ? totals : undefined}
      totalsWide
      placement='page'
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send}
            busy={bar.busy}
            summary={t('purchasingLanded.count', {
              count: typedCharges(draft).length,
            })}
            primary={{
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
              variant: 'outline',
            }}
          />
        ) : undefined
      }
    />
  );
}
