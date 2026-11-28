import { useApiClient } from '@nocobase/app-client';
import { moneyInWords } from '@erp2/accounting-calc';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, CircleAlert, Info } from 'lucide-react';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import { CatalogFields } from '../../catalogs/fields.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { LinesEditor } from '../../catalogs/lines-editor.js';
import type { CatalogConfig } from '../../catalogs/config.js';
import { amountOf, plain } from './calc.js';
import { useInvoiceEngine, useInvoiceSettings } from './engine.js';
import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { frozenNotes } from '#components/accounting-document/frozen-notes';
import {
  ADVANCE_BLOCK,
  ADVANCE_RULES,
  ADVANCES_SPEC,
  DISCOUNT_BLOCK,
  ITEM_WISE_RULES,
  ITEM_WISE_SPEC,
  PURCHASE_ACCOUNTING,
  PURCHASE_HEAD,
  PURCHASE_MORE,
  PURCHASE_PAID,
  PURCHASE_WRITE_OFF,
  SALES_ACCOUNTING,
  SALES_HEAD,
  SALES_MORE,
  SCHEDULE_RULES,
  SCHEDULE_SPEC,
  TAX_BLOCK,
  TERMS_BLOCK,
  hasSchedule,
  itemRules,
  itemsSpec,
  taxRules,
  taxesSpec,
  type InvoiceKind,
} from './kinds.js';

/**
 * The invoice's form (docs/design/accounting-ui.md 5): the head, the item rows, the discount, the taxes, the totals, the
 * payment (schedule, advances, hold) and two folded groups. It is the catalog form over one draft, as the journal entry's is,
 * with the engine (`engine.ts`) between the person and the draft: every change works the figures out again.
 */

const MODULE = { module: 'accounting' } as const;

const placeOf = (kind: InvoiceKind, config: CatalogConfig) => ({
  module: kind.module,
  key: config.key,
  name: kind.routeName,
  path: kind.path,
});

function useMoney(): (value: number) => string {
  const { i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 6,
  });
  return (value) => format.format(value);
}

/** A group's heading, with what the group is for in one line. */
function Group({
  title,
  hint,
  children,
  slot,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly children: ReactNode;
  readonly slot: string;
}): ReactElement {
  return (
    <section
      data-slot={slot}
      className='flex min-w-0 flex-col gap-3 border-t pt-5'
    >
      <div className='flex flex-col gap-0.5'>
        <h3 className='text-[13px] font-semibold'>{title}</h3>
        {hint ? (
          <p className='text-[13px] text-muted-foreground'>{hint}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** A group folded away until the person opens it or one of its fields holds something. */
function Fold({
  title,
  hint,
  open,
  children,
  slot,
}: {
  readonly title: string;
  readonly hint?: string;
  /** Opened by the content (a field holds a value or a problem). */
  readonly open: boolean;
  readonly children: ReactNode;
  readonly slot: string;
}): ReactElement {
  const [chosen, setChosen] = useState<boolean>();
  const shown = chosen ?? open;
  return (
    <section
      data-slot={slot}
      className='flex min-w-0 flex-col gap-3 border-t pt-5'
    >
      <button
        type='button'
        aria-expanded={shown}
        onClick={() => setChosen(!shown)}
        className='flex min-h-9 cursor-pointer items-center gap-2 self-start text-[13px] font-semibold pointer-coarse:min-h-11'
      >
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform', !shown && '-rotate-90')}
        />
        {title}
      </button>
      {shown ? (
        <>
          {hint ? (
            <p className='-mt-1.5 text-[13px] text-muted-foreground'>{hint}</p>
          ) : null}
          {children}
        </>
      ) : null}
    </section>
  );
}

/** The totals under the item rows: what the figures are, always on screen (accounting-ui.md 5, "Tổng"). */
export function InvoiceTotals({
  kind,
  values,
  approved = false,
}: {
  readonly kind: InvoiceKind;
  readonly values: Readonly<Record<string, string>>;
  /** The invoice is approved: what has been settled and what is still owed always show, even when nothing was paid yet. */
  readonly approved?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const money = useMoney();
  const n = (name: string) => amountOf(values[name]);
  const rows: {
    readonly key: string;
    readonly label: string;
    readonly value: number;
    readonly strong?: boolean;
    readonly show: boolean;
  }[] = [
    { key: 'total', label: 'total', value: n('total'), show: true },
    {
      key: 'discount',
      label: 'discount',
      value: -n('discountAmount'),
      show: n('discountAmount') !== 0,
    },
    {
      key: 'netTotal',
      label: 'netTotal',
      value: n('netTotal'),
      show: n('netTotal') !== n('total'),
    },
    {
      key: 'taxes',
      label: kind.key === 'purchase' ? 'taxesNet' : 'taxes',
      value:
        kind.key === 'purchase'
          ? n('taxesAndChargesAdded') - n('taxesAndChargesDeducted')
          : n('totalTaxesAndCharges'),
      show:
        n('totalTaxesAndCharges') !== 0 ||
        n('taxesAndChargesAdded') !== 0 ||
        n('taxesAndChargesDeducted') !== 0,
    },
    {
      key: 'rounding',
      label: 'rounding',
      value: n('roundingAdjustment'),
      show: n('roundingAdjustment') !== 0,
    },
    {
      key: 'grandTotal',
      label: 'grandTotal',
      value: n('roundedTotal') || n('grandTotal'),
      strong: true,
      show: true,
    },
    {
      key: 'advance',
      label: 'advance',
      value: -n('totalAdvance'),
      show: n('totalAdvance') !== 0,
    },
    {
      key: 'writeOff',
      label: 'writeOff',
      value: -n('writeOffAmount'),
      show: n('writeOffAmount') !== 0,
    },
    {
      key: 'paid',
      label: 'paid',
      value: -(values.isPaid === 'true' ? n('paidAmount') : 0),
      show: values.isPaid === 'true' && n('paidAmount') !== 0,
    },
    {
      // What was settled by payments after approval (advances and the write-off have their own rows above).
      key: 'settled',
      label: 'settled',
      value: -(
        (n('roundedTotal') || n('grandTotal')) -
        n('totalAdvance') -
        n('writeOffAmount') -
        n('outstandingAmount')
      ),
      show:
        approved &&
        (n('roundedTotal') || n('grandTotal')) -
          n('totalAdvance') -
          n('writeOffAmount') -
          n('outstandingAmount') >
          0.0001,
    },
    {
      key: 'outstanding',
      label: 'outstanding',
      value: n('outstandingAmount'),
      strong: true,
      show:
        approved ||
        n('totalAdvance') !== 0 ||
        n('writeOffAmount') !== 0 ||
        (values.isPaid === 'true' && n('paidAmount') !== 0),
    },
  ];
  return (
    <dl
      data-slot='invoice-totals'
      className='ml-auto grid w-full max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm'
    >
      {rows
        .filter((row) => row.show)
        .map((row) => (
          <div key={row.key} className='contents'>
            <dt
              className={cn(
                'text-muted-foreground',
                row.strong && 'font-semibold text-foreground',
              )}
            >
              {t(`accountingInvoice.totals.${row.label}`)}
            </dt>
            <dd
              data-total={row.key}
              className={cn(
                'text-right tabular-nums',
                row.strong && 'font-semibold',
              )}
            >
              {money(row.value)}
            </dd>
          </div>
        ))}
    </dl>
  );
}

/**
 * "Lỗi 1 / 3": when the server or the form found several problems, one button walks from one to the next (the cell is
 * focused and scrolled to), so a long invoice is not searched by eye.
 */
function ErrorStepper({ count }: { readonly count: number }): ReactElement | null {
  const { t } = useTranslation();
  const [at, setAt] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  if (count < 2) return null;
  const go = () => {
    const form = rootRef.current?.closest('[data-slot="invoice-fields"]');
    const cells = Array.from(
      form?.querySelectorAll<HTMLElement>('[aria-invalid="true"]') ?? [],
    );
    if (!cells.length) return;
    const next = (at + 1) % cells.length;
    setAt(next);
    cells[next]?.focus();
    cells[next]?.scrollIntoView?.({ block: 'center' });
  };
  return (
    <div
      ref={rootRef}
      data-slot='error-stepper'
      className='flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm'
    >
      <CircleAlert aria-hidden className='size-4 shrink-0 text-destructive' />
      <span className='text-destructive'>
        {t('accountingInvoice.errors.many', { count })}
      </span>
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={go}
        className='ml-auto pointer-coarse:min-h-11'
      >
        {t('accountingInvoice.errors.next')}
      </Button>
    </div>
  );
}

/** "Trả hàng cho hoá đơn HDB-…": the invoice a return or a debit note is against, as a link (it is never typed in). */
function AgainstLine({
  kind,
  values,
}: {
  readonly kind: InvoiceKind;
  readonly values: Readonly<Record<string, string>>;
}): ReactElement | null {
  const { t } = useTranslation();
  const links = useCatalogLinks(kind.module);
  const id = values.returnAgainst ?? '';
  const original = useListData<{ data: { number?: string } }>(
    `documents/${kind.type}/records/${encodeURIComponent(id)}`,
    { active: Boolean(id) },
  );
  if (!id) return null;
  const number = original.data?.data.number ?? '';
  const path = links.recordPath(kind.type, id);
  return (
    <p
      data-slot='against-line'
      className='flex flex-wrap gap-x-1.5 rounded-lg border bg-muted/40 px-3 py-2 text-sm'
    >
      <span className='text-muted-foreground'>
        {t(
          values.isDebitNote === 'true'
            ? 'accountingInvoice.debitAgainst'
            : 'accountingInvoice.returnAgainst',
        )}
      </span>
      {path && number ? (
        <Link to={path} className='font-medium underline underline-offset-4'>
          {number}
        </Link>
      ) : (
        <span className='font-medium'>{number}</span>
      )}
    </p>
  );
}

export interface InvoiceFieldsProps {
  readonly kind: InvoiceKind;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the invoice reads only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems?: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly autoFocus?: string;
  /** The saved invoice; empty for a new one (the advances come from the saved one). */
  readonly recordId?: string;
  /** The server's saved record, for the figures only it works out (in words, the party's address). */
  readonly saved?: Readonly<Record<string, unknown>>;
}

const subset = (
  problems: Readonly<Record<string, string>>,
  prefix: string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(problems).filter(([path]) => path.startsWith(prefix)),
  );

/** The advances a payment can give this invoice. */
interface Advance {
  readonly referenceType: 'paymentEntry' | 'journalEntry';
  readonly referenceRow: string | null;
  readonly id: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly remarks: string | null;
  readonly unallocatedAmount: number;
}

export function InvoiceFields({
  kind,
  description,
  draft,
  onChange,
  problems = {},
  refs,
  idPrefix,
  autoFocus,
  recordId,
  saved,
}: InvoiceFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const { settings, company } = useInvoiceSettings();
  const engine = useInvoiceEngine({ kind, draft, onChange, settings, company });
  const edit = onChange ? engine.change : undefined;
  const [advanceBusy, setAdvanceBusy] = useState(false);
  const [advanceNote, setAdvanceNote] = useState<string>();
  const values = draft.values;
  const baseHead = kind.key === 'sales' ? SALES_HEAD : PURCHASE_HEAD;
  // "Cho sửa ngày giờ hạch toán" is a draft's switch (hoa-don.md 1.1, `depends_on: eval:doc.docstatus==0`): the reading view has none.
  const head: CatalogConfig = onChange
    ? baseHead
    : { ...baseHead, depends: { ...baseHead.depends, setPostingTime: { oneOf: [] } } };
  const accounting =
    kind.key === 'sales' ? SALES_ACCOUNTING : PURCHASE_ACCOUNTING;
  const more = kind.key === 'sales' ? SALES_MORE : PURCHASE_MORE;
  const itemLine = description.lines.find((line) => line.key === 'items');
  const taxLine = description.lines.find((line) => line.key === 'taxes');
  const scheduleLine = description.lines.find(
    (line) => line.key === 'paymentSchedule',
  );
  const advanceLine = description.lines.find((line) => line.key === 'advances');
  const wiseLine = description.lines.find(
    (line) => line.key === 'itemWiseTaxDetails',
  );
  const scheduled = hasSchedule(kind, values);
  const controls = useAccountingControls();
  const parent = {
    ...values,
    discountsAndMargin: settings.enableDiscountsAndMargin ? 'true' : '',
    discountAccounting: settings.enableDiscountAccounting ? 'true' : '',
  };

  /** The discount group opens when a discount is set; its "tính trên" has a default and does not count. */
  const discountSet =
    amountOf(values.additionalDiscountPercentage) !== 0 ||
    amountOf(values.discountAmount) !== 0 ||
    values.isCashOrNonTradeDiscount === 'true' ||
    values.disableRoundedTotal === 'true';
  const filledAny = (config: CatalogConfig) =>
    config.form
      .flatMap((group) => group.rows.flat())
      .some((name) => Boolean(values[name]) && values[name] !== 'false');
  const failedAny = (config: CatalogConfig) =>
    config.form
      .flatMap((group) => group.rows.flat())
      .some((name) => Boolean(problems[name]));

  const itemRows = draft.lines.items ?? [];
  const wise = draft.lines.itemWiseTaxDetails ?? [];

  /** "Lấy tiền ứng trước": the advances of the party that still have something to give, up to what is owed. */
  async function takeAdvances(): Promise<void> {
    if (!recordId || !onChange) return;
    setAdvanceBusy(true);
    setAdvanceNote(undefined);
    try {
      const { data } = await api.request<{ data: Advance[] }>({
        path: `accounting/invoices/${kind.type}/${encodeURIComponent(recordId)}/advances`,
      });
      const taken = new Set(
        (draft.lines.advances ?? []).map(
          (row) => `${row.values.referenceType}:${row.values.referenceName}`,
        ),
      );
      let owed =
        amountOf(values.roundedTotal) ||
        amountOf(values.grandTotal) - amountOf(values.totalAdvance);
      const rows: LineDraft[] = [];
      for (const advance of data) {
        if (taken.has(`${advance.referenceType}:${advance.id}`)) continue;
        if (owed <= 0) break;
        const take = Math.min(advance.unallocatedAmount, owed);
        owed -= take;
        rows.push({
          key: `advance-${advance.id}`,
          values: {
            referenceType: advance.referenceType,
            referenceName: advance.id,
            referenceRow: advance.referenceRow ?? '',
            remarks: advance.number ?? advance.remarks ?? '',
            advanceAmount: plain(advance.unallocatedAmount),
            allocatedAmount: plain(take),
          },
        });
      }
      if (!rows.length) {
        setAdvanceNote(data.length ? 'allTaken' : 'none');
        return;
      }
      engine.commit({
        ...draft,
        lines: {
          ...draft.lines,
          advances: [...(draft.lines.advances ?? []), ...rows],
        },
      });
    } catch {
      setAdvanceNote('failed');
    } finally {
      setAdvanceBusy(false);
    }
  }

  // "Bằng chữ" follows the total as it is typed: the function the server stores `inWords` with, over the figure the form shows.
  const printedTotal = amountOf(values.roundedTotal) || amountOf(values.grandTotal);
  const inWords =
    printedTotal !== 0 || itemRows.length
      ? moneyInWords(Math.abs(printedTotal), values.currency || 'VND')
      : '';

  const refusalText = engine.refusal
    ? t(`accountingInvoice.calcRefusal.${engine.refusal.code}`, {
        defaultValue: t('accountingInvoice.calcRefusal.default'),
        row: engine.refusal.row === null ? '' : engine.refusal.row + 1,
      })
    : undefined;

  const readOnlyShown = (
    [
      'addressDisplay',
      'contactDisplay',
      'contactMobile',
      'contactEmail',
      'companyAddressDisplay',
      'billingAddressDisplay',
      'companyTaxId',
    ] as const
  ).filter((name) => saved && saved[name]);

  return (
    <div data-slot='invoice-fields' className='flex min-w-0 flex-col gap-5'>
      <ErrorStepper count={Object.keys(problems).length} />
      {refusalText ? (
        <Alert variant='destructive' data-slot='calc-refusal'>
          <CircleAlert />
          <AlertTitle>{refusalText}</AlertTitle>
        </Alert>
      ) : null}
      <CatalogFields
        place={placeOf(kind, head)}
        config={head}
        description={description}
        draft={draft}
        onChange={edit}
        problems={problems}
        refs={refs}
        mode='edit'
        idPrefix={`${idPrefix}-head`}
        autoFocus={autoFocus}
        notes={frozenNotes(values.postingDate, controls)}
      />
      <AgainstLine kind={kind} values={values} />
      {values[kind.partyName] ? (
        <p
          data-slot='party-summary'
          className='-mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted-foreground'
        >
          <span>{values[kind.partyName]}</span>
          {values.taxId ? (
            <span>
              {t('accountingInvoice.partyTaxId', { taxId: values.taxId })}
            </span>
          ) : null}
        </p>
      ) : null}
      {kind.key === 'purchase' ? (
        <CatalogFields
          place={placeOf(kind, PURCHASE_PAID)}
          config={PURCHASE_PAID}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          refs={refs}
          mode='edit'
          idPrefix={`${idPrefix}-paid`}
          // Only while the invoice is paid at once.
        />
      ) : null}

      <Group
        slot='invoice-items'
        title={t('accountingInvoice.itemsTitle')}
        hint={onChange ? t(`accountingInvoice.${kind.key}.itemsHint`) : undefined}
      >
        {itemLine ? (
          <LinesEditor
            spec={itemsSpec(kind, wise, i18n.language)}
            place={MODULE}
            catalog={kind.type}
            line={itemLine}
            rows={itemRows}
            onChange={
              edit
                ? (next) =>
                    edit({
                      ...draft,
                      lines: { ...draft.lines, items: next },
                    })
                : undefined
            }
            problems={subset(problems, 'lines.items.')}
            refs={refs}
            rules={itemRules(kind)}
            parent={parent}
          />
        ) : null}
      </Group>

      <Fold
        slot='invoice-discount'
        title={t('accountingInvoice.discountTitle')}
        hint={t('accountingInvoice.discountHint')}
        open={discountSet || failedAny(DISCOUNT_BLOCK)}
      >
        <CatalogFields
          place={placeOf(kind, DISCOUNT_BLOCK)}
          config={DISCOUNT_BLOCK}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          refs={refs}
          mode='edit'
          idPrefix={`${idPrefix}-discount`}
        />
      </Fold>

      <Group
        slot='invoice-taxes'
        title={t('accountingInvoice.taxesTitle')}
        hint={onChange ? t('accountingInvoice.taxesHint') : undefined}
      >
        <CatalogFields
          place={placeOf(kind, TAX_BLOCK[kind.key])}
          config={TAX_BLOCK[kind.key]}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          refs={refs}
          mode='edit'
          idPrefix={`${idPrefix}-tax`}
        />
        {taxLine ? (
          <LinesEditor
            spec={taxesSpec(kind)}
            place={MODULE}
            catalog={kind.type}
            line={taxLine}
            rows={draft.lines.taxes ?? []}
            onChange={
              edit
                ? (next) =>
                    edit({ ...draft, lines: { ...draft.lines, taxes: next } })
                : undefined
            }
            problems={subset(problems, 'lines.taxes.')}
            refs={refs}
            rules={taxRules(kind)}
            parent={parent}
          />
        ) : null}
        {wiseLine && wise.length ? (
          <Fold
            slot='invoice-item-wise'
            title={t('accountingInvoice.itemWiseTitle')}
            hint={t('accountingInvoice.itemWiseHint')}
            open={false}
          >
            <LinesEditor
              spec={ITEM_WISE_SPEC}
              place={MODULE}
              catalog={kind.type}
              line={wiseLine}
              rows={wise}
              problems={{}}
              refs={refs}
              rules={ITEM_WISE_RULES}
              parent={parent}
            />
          </Fold>
        ) : null}
      </Group>

      <div className='flex flex-col gap-1.5'>
        <InvoiceTotals
          kind={kind}
          values={values}
          approved={saved?.status === 'approved' && !onChange}
        />
        {inWords ? (
          <p
            data-slot='in-words'
            className='ml-auto max-w-sm text-right text-[13px] text-muted-foreground'
          >
            {inWords}
          </p>
        ) : null}
      </div>

      {kind.key === 'purchase' ? (
        <Fold
          slot='invoice-write-off'
          title={t('accountingInvoice.writeOffTitle')}
          hint={t('accountingInvoice.writeOffHint')}
          open={
            filledAny(PURCHASE_WRITE_OFF) || failedAny(PURCHASE_WRITE_OFF)
          }
        >
          <CatalogFields
            place={placeOf(kind, PURCHASE_WRITE_OFF)}
            config={PURCHASE_WRITE_OFF}
            description={description}
            draft={draft}
            onChange={edit}
            problems={problems}
            refs={refs}
            mode='edit'
            idPrefix={`${idPrefix}-writeoff`}
          />
        </Fold>
      ) : null}

      <Group
        slot='invoice-payment'
        title={t('accountingInvoice.paymentTitle')}
        hint={onChange ? t(`accountingInvoice.${kind.key}.paymentHint`) : undefined}
      >
        {scheduled ? (
          <>
            <CatalogFields
              place={placeOf(kind, TERMS_BLOCK[kind.key])}
              config={TERMS_BLOCK[kind.key]}
              description={description}
              draft={draft}
              onChange={edit}
              problems={problems}
              refs={refs}
              mode='edit'
              idPrefix={`${idPrefix}-terms`}
            />
            {engine.notice ? (
              <p
                role='status'
                className='flex items-center gap-1.5 text-[13px] text-muted-foreground'
              >
                <Info aria-hidden className='size-3.5 shrink-0' />
                {t(`accountingInvoice.notice.${engine.notice}`)}
              </p>
            ) : null}
            {scheduleLine ? (
              <LinesEditor
                spec={SCHEDULE_SPEC}
                place={MODULE}
                catalog={kind.type}
                line={scheduleLine}
                rows={draft.lines.paymentSchedule ?? []}
                onChange={
                  edit
                    ? (next) =>
                        edit({
                          ...draft,
                          lines: { ...draft.lines, paymentSchedule: next },
                        })
                    : undefined
                }
                problems={subset(problems, 'lines.paymentSchedule.')}
                refs={refs}
                rules={SCHEDULE_RULES}
                parent={parent}
              />
            ) : null}
          </>
        ) : (
          <p className='text-[13px] text-muted-foreground'>
            {t(
              values.isReturn === 'true'
                ? 'accountingInvoice.noScheduleReturn'
                : 'accountingInvoice.noSchedulePaid',
            )}
          </p>
        )}
      </Group>

      <Group
        slot='invoice-advances'
        title={t('accountingInvoice.advancesTitle')}
        hint={onChange ? t(`accountingInvoice.${kind.key}.advancesHint`) : undefined}
      >
        <CatalogFields
          place={placeOf(kind, ADVANCE_BLOCK[kind.key])}
          config={ADVANCE_BLOCK[kind.key]}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          refs={refs}
          mode='edit'
          idPrefix={`${idPrefix}-advance`}
        />
        {advanceLine ? (
          <LinesEditor
            spec={ADVANCES_SPEC}
            place={MODULE}
            catalog={kind.type}
            line={advanceLine}
            rows={draft.lines.advances ?? []}
            onChange={
              edit
                ? (next) =>
                    edit({
                      ...draft,
                      lines: { ...draft.lines, advances: next },
                    })
                : undefined
            }
            problems={subset(problems, 'lines.advances.')}
            refs={refs}
            rules={ADVANCE_RULES}
            parent={parent}
          />
        ) : null}
        {onChange ? (
          <div className='flex flex-col items-start gap-1'>
            <Button
              type='button'
              variant='outline'
              disabled={!recordId || advanceBusy}
              onClick={() => void takeAdvances()}
              className='pointer-coarse:min-h-11'
            >
              {t('accountingInvoice.takeAdvances')}
            </Button>
            <p className='text-[13px] text-muted-foreground'>
              {recordId
                ? advanceNote
                  ? t(`accountingInvoice.advanceNote.${advanceNote}`)
                  : t('accountingInvoice.takeAdvancesHint')
                : t('accountingInvoice.takeAdvancesSaveFirst')}
            </p>
          </div>
        ) : null}
      </Group>

      <Fold
        slot='invoice-accounting'
        title={t('accountingInvoice.accountingTitle')}
        hint={t('accountingInvoice.accountingHint')}
        open={failedAny(accounting)}
      >
        <CatalogFields
          place={placeOf(kind, accounting)}
          config={accounting}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          refs={refs}
          mode='edit'
          idPrefix={`${idPrefix}-accounting`}
        />
      </Fold>

      <Fold
        slot='invoice-more'
        title={t('accountingInvoice.moreTitle')}
        hint={t('accountingInvoice.moreHint')}
        open={failedAny(more)}
      >
        <CatalogFields
          place={placeOf(kind, more)}
          config={more}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          refs={refs}
          mode='edit'
          idPrefix={`${idPrefix}-more`}
        />
        {readOnlyShown.length ? (
          <dl className='grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2'>
            {readOnlyShown.map((name) => (
              <div key={name} className='flex min-w-0 flex-col'>
                <dt className='text-[13px] text-muted-foreground'>
                  {t(`accountingInvoice.shown.${name}`)}
                </dt>
                <dd className='break-words whitespace-pre-line'>
                  {String(saved?.[name])}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </Fold>
    </div>
  );
}
