import { useApiClient } from '@nocobase/app-client';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { useTranslation } from '@nocobase/i18n/client';
import { CheckCheck, FilePlus2, Mail, ReceiptText } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocGrid,
  DocLines,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow } from '#components/record-frame/groups';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { fetchRate } from '#hooks/use-exchange-rate';
import { useLatest } from '#hooks/use-latest';
import { dayText } from '#lib/day-text';

import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { useRunJob } from '../doc-screen/use-run.js';
import { LetterDialog } from '../letters/send-dialog.js';
import {
  DUNNING_KEY,
  DUNNING_LINES,
  letterTextOf,
  recalculateDunning,
} from './model.js';
import { completeRows } from './rows.js';
import { OverdueDialog, type OverdueInvoice } from './overdue-dialog.js';
import { RecordRefLink } from '#components/record-ref-link';
import { useInvoiceNumbers } from './use-invoice-numbers.js';

/**
 * The form of a dunning in the order of dunning.json: the customer and the date, the type with the fee, the rate and the
 * accounts it fills, the letter text, the table of overdue payments (no row is typed: they come from "Lấy khoản quá hạn"
 * or from the invoice's own button, as `cannot_add_rows` says), and the totals card. An approved notice shows what it is
 * for: "Tạo phiếu thu" (the Create menu's Payment), "Giải quyết" (Resolve), "Gửi thư".
 */
export function DunningFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    record,
    recordId,
    onReload,
    refs,
  } = props;
  const editing = Boolean(onChange);
  // The type's update right, not the record's: an approved record is no longer editable, but the notice can still be sent and marked.
  const canUpdate = useDocumentCan(DUNNING_KEY, 'update').can;
  const rows = draft.lines[DUNNING_LINES] ?? [];

  const change = onChange
    ? (next: typeof draft): void => onChange(recalculateDunning(next))
    : undefined;
  const cells = useScreenCells({
    typeKey: DUNNING_KEY,
    description,
    draft,
    onChange: change,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  // The last draft: an answer from the server arrives after the person kept typing, so it is applied to what is there now.
  const latest = useLatest(draft);

  // ---- What choosing a type fills: the fee, the rate, the accounts and the letter text of the language.
  async function fillFromType(typeId: string, language: string): Promise<void> {
    if (!typeId) return;
    try {
      const { data } = await api.request<{ data: Record<string, unknown> }>({
        path: `documents/dunningType/records/${encodeURIComponent(typeId)}`,
      });
      const lines = (
        (
          data.lines as
            Record<string, readonly Record<string, unknown>[]> | undefined
        )?.dunningLetterText ?? []
      ).map((row, index): LineDraft => ({
        key: `type-${index}`,
        values: Object.fromEntries(
          Object.entries(row).map(([name, value]) => [
            name,
            textOf(value, value === true ? 'true' : ''),
          ]),
        ),
      }));
      const letter = letterTextOf(lines, language);
      const patch: Record<string, string> = {
        dunningFee: textOf(data.dunningFee),
        rateOfInterest: textOf(data.rateOfInterest),
        incomeAccount: textOf(data.incomeAccount),
        costCenter: textOf(data.costCenter),
        ...(letter ?? {}),
      };
      const base = latest();
      change?.({ ...base, values: { ...base.values, ...patch } });
    } catch {
      // The type could not be read: the cells keep what they hold; the person types them.
    }
  }

  // B17 (`dunning.js`, `currency`): a notice in another currency than the company's takes the selling rate of its day; the person may
  // type over it. The company's currency has rate 1 and shows no cell.
  const [rateMissing, setRateMissing] = useState(false);
  async function fillRate(code: string, date: string): Promise<void> {
    // The change that called this is written on the next render; read the draft after it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const base = latest();
    if (!code || code === COMPANY_CURRENCY) {
      setRateMissing(false);
      change?.({ ...base, values: { ...base.values, conversionRate: '1' } });
      return;
    }
    const rate = await fetchRate(api, {
      from: code,
      to: COMPANY_CURRENCY,
      date,
      forType: DUNNING_KEY,
      side: 'forSelling',
    });
    const now = latest();
    if (now.values.currency !== code) return;
    setRateMissing(rate === 0);
    change?.({
      ...now,
      values: { ...now.values, conversionRate: rate ? String(rate) : '' },
    });
  }
  const foreign = Boolean(
    values.currency && values.currency !== COMPANY_CURRENCY,
  );

  const status = textOf(record?.dunningStatus ?? values.dunningStatus, 'draft');
  const documentStatus = textOf(record?.status, 'draft');
  const approved = documentStatus === 'approved';
  const saved = Boolean(recordId);

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${
        cells.field(path)
          ? cells.label(path)
          : t('accounting.dunningScreen.lines.overduePayments')
      }: ${message}`,
    }),
  );

  // ---- The table.
  const taken = new Set(rows.map((row) => row.values.salesInvoice ?? ''));
  const numbers = useInvoiceNumbers('salesInvoice', [...taken]);
  const [fetching, setFetching] = useState(false);
  const [mailing, setMailing] = useState(false);

  async function takeInvoices(
    invoices: readonly OverdueInvoice[],
  ): Promise<void> {
    if (!change) return;
    const added: LineDraft[] = [];
    let typeValues: Record<string, string> | undefined;
    // The notice takes the customer of the first invoice when none was chosen (`get_mapped_doc` copies it from the source).
    let first: OverdueInvoice | undefined;
    for (const invoice of invoices) {
      try {
        const made = await api.request<{
          data: {
            values: Record<string, unknown>;
            lines: Record<string, readonly Record<string, unknown>[]>;
          };
        }>({
          path: `accounting/dunnings/fromInvoice?salesInvoice=${encodeURIComponent(invoice.id)}`,
        });
        const completed = await completeRows(
          api,
          made.data.lines[DUNNING_LINES] ?? [],
        );
        if (!first && completed.length) first = invoice;
        added.push(
          ...completed.map((row, index) => ({
            key: `fetched-${invoice.id}-${index}`,
            values: Object.fromEntries(
              Object.entries(row).map(([name, value]) => [name, textOf(value)]),
            ),
          })),
        );
        // The first invoice fills what the default type decides, as the mapper of ERPNext does for a new notice.
        if (!typeValues && made.data.values.dunningType)
          typeValues = {
            dunningType: textOf(made.data.values.dunningType),
            dunningFee: textOf(made.data.values.dunningFee),
            rateOfInterest: textOf(made.data.values.rateOfInterest),
            incomeAccount: textOf(made.data.values.incomeAccount),
            costCenter: textOf(made.data.values.costCenter),
          };
      } catch {
        // An invoice that has nothing overdue any more is left out.
      }
    }
    const base = latest();
    const present = new Set(
      (base.lines[DUNNING_LINES] ?? []).map(
        (row) => `${row.values.salesInvoice}|${row.values.paymentSchedule}`,
      ),
    );
    const withCustomer =
      base.values.customer || !first
        ? base.values
        : {
            ...base.values,
            customer: first.customer,
            customerName: first.customerName,
          };
    change({
      values: withCustomer.dunningType
        ? withCustomer
        : { ...withCustomer, ...(typeValues ?? {}) },
      lines: {
        ...base.lines,
        [DUNNING_LINES]: [
          ...(base.lines[DUNNING_LINES] ?? []),
          ...added.filter(
            (row) =>
              !present.has(
                `${row.values.salesInvoice}|${row.values.paymentSchedule}`,
              ),
          ),
        ],
      },
    });
  }

  const columns: DocLineColumn[] = [
    {
      key: 'salesInvoice',
      header: t('accounting.dunningScreen.col.invoice'),
      role: 'name',
    },
    // `dunning_level` of the overdue payment (overdue_payment.json, in_list_view): how many times this schedule row was asked for.
    {
      key: 'dunningLevel',
      header: t('accounting.dunningScreen.col.level'),
      role: 'percent',
      width: '6rem',
    },
    {
      key: 'dueDate',
      header: t('accounting.dunningScreen.col.due'),
      role: 'text',
      width: '8rem',
    },
    {
      key: 'overdueDays',
      header: t('accounting.dunningScreen.col.days'),
      role: 'percent',
      width: '8rem',
    },
    {
      key: 'outstanding',
      header: t('accounting.dunningScreen.col.owed'),
      role: 'amount',
    },
    {
      key: 'interest',
      header: t('accounting.dunningScreen.col.interest'),
      role: 'amount',
      width: '7rem',
    },
  ];
  const money = (value: string | undefined): string =>
    formatAmount(value ?? '0', i18n.language);
  const rowErrors = Object.fromEntries(
    rows.flatMap((row, index) => {
      const message = Object.entries(problems).find(([path]) =>
        path.startsWith(`lines.${DUNNING_LINES}.${index}.`),
      )?.[1];
      return message ? [[row.key, message]] : [];
    }),
  );
  const table = (
    <DocLines<LineDraft & { readonly id: string }>
      mode={editing ? 'edit' : 'view'}
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      onRemove={
        change
          ? (row) =>
              change({
                ...draft,
                lines: {
                  ...draft.lines,
                  [DUNNING_LINES]: rows.filter((item) => item.key !== row.key),
                },
              })
          : undefined
      }
      rowLabel={(row) => numbers[row.values.salesInvoice ?? ''] ?? ''}
      rowErrors={rowErrors}
      renderCell={(row, column) => {
        const value = row.values;
        switch (column.key) {
          case 'salesInvoice': {
            const id = value.salesInvoice ?? '';
            return (
              <RecordRefLink
                to={`/sales/sales-invoices/${encodeURIComponent(id)}`}
                number={numbers[id]}
                fallback={t(
                  'accounting.paymentRequest.options.referenceDoctype.salesInvoice',
                )}
                className='min-w-0'
              />
            );
          }
          case 'dueDate':
            return (
              <span className='tabular-nums'>
                {dayText(value.dueDate ?? '')}
              </span>
            );
          case 'overdueDays':
          case 'dunningLevel':
            return (
              <span className='tabular-nums'>{value[column.key] ?? ''}</span>
            );
          default:
            return (
              <span className='tabular-nums'>{money(value[column.key])}</span>
            );
        }
      }}
    />
  );

  // ---- The state and the buttons of an approved notice.
  const canPayRight = useDocumentCan('paymentEntry', 'create').can;
  const canPay = useMoneySide('collect') && canPayRight;
  const { run: resolve, busy: resolving } = useRunJob({
    path: `accounting/dunnings/${encodeURIComponent(recordId ?? '')}/resolve`,
    scope: `documents/${DUNNING_KEY}`,
    onDone: () => onReload?.(),
    failedKey: 'accounting.dunningScreen.resolveFailed',
  });
  const superseded = textOf(record?.supersededBy);
  const strip =
    saved && record ? (
      <div
        data-slot='dunning-state'
        data-status={status}
        className='flex flex-wrap items-center gap-2'
      >
        {superseded ? (
          <span className='text-sm text-muted-foreground'>
            {t('accounting.dunningScreen.supersededBy')}
          </span>
        ) : null}
        <span className='flex-1' />
        {approved && status !== 'resolved' && canPay ? (
          <Button
            size='sm'
            className='pointer-coarse:min-h-11'
            data-action='dunning-payment'
            render={
              <Link
                to={`/accounting/payment-entries/new?fromDunning=${encodeURIComponent(recordId ?? '')}`}
              />
            }
            nativeButton={false}
          >
            <ReceiptText aria-hidden data-icon='inline-start' />
            {t('accounting.dunningScreen.createPayment')}
          </Button>
        ) : null}
        {approved && status === 'unresolved' && canUpdate ? (
          <Button
            size='sm'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={resolving}
            onClick={() => void resolve()}
            data-action='dunning-resolve'
          >
            {resolving ? (
              <Spinner data-icon='inline-start' />
            ) : (
              <CheckCheck aria-hidden data-icon='inline-start' />
            )}
            {t('accounting.dunningScreen.resolve')}
          </Button>
        ) : null}
        {approved && canUpdate ? (
          <Button
            size='sm'
            variant='outline'
            className='pointer-coarse:min-h-11'
            onClick={() => setMailing(true)}
            data-action='dunning-mail'
          >
            <Mail aria-hidden data-icon='inline-start' />
            {t('accounting.dunningScreen.sendLetter')}
          </Button>
        ) : null}
        {recordId ? (
          <LetterDialog
            open={mailing}
            onClose={() => setMailing(false)}
            id={recordId}
            number={textOf(record.number)}
          />
        ) : null}
      </div>
    ) : null;

  const letterFilled = Boolean(values.bodyText || values.closingText);
  const group = (key: 'money' | 'accounting' | 'other'): string =>
    t(`doc.screenGroups.${key}`);

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.dunningScreen.save')}
      bar={bar}
      strip={strip}
      // Rule 37: the required customer and date, with the type (the kind choice), in one row above the tabs.
      band={[
        {
          name: 'customer',
          options: {
            span: 2,
            readOnly: saved,
            after: (value, option) =>
              change?.({
                ...draft,
                values: {
                  ...draft.values,
                  customer: value,
                  customerName: option?.name ?? '',
                },
                // The rows belonged to another customer's invoices.
                lines: { ...draft.lines, [DUNNING_LINES]: [] },
              }),
          },
        },
        {
          name: 'postingDate',
          options: {
            after: (value) => {
              if (foreign) void fillRate(values.currency ?? '', value);
            },
          },
        },
        {
          name: 'dunningType',
          options: {
            after: (value) => void fillFromType(value, values.language ?? ''),
          },
        },
      ]}
      groups={[
        {
          key: 'money',
          title: group('money'),
          summary: true,
          filled: Boolean(rows.length || approved || editing),
          node: (
            <>
              {rows.length || approved ? (
                <>
                  <FigureRow
                    big
                    name='grand-total'
                    label={t('accounting.dunningScreen.totals.grand')}
                    value={`${money(values.grandTotal)} ₫`}
                  />
                  <FigureRow
                    name='outstanding'
                    label={t('accounting.dunningScreen.totals.outstanding')}
                    value={money(values.totalOutstanding)}
                  />
                  <FigureRow
                    name='interest'
                    label={t('accounting.dunningScreen.totals.interest')}
                    value={money(values.totalInterest)}
                  />
                  {editing ? null : (
                    <FigureRow
                      name='fee'
                      label={t('accounting.dunningScreen.totals.fee')}
                      value={money(values.dunningFee)}
                    />
                  )}
                </>
              ) : null}
              {editing ? cells.head('dunningFee', { unit: 'money' }) : null}
              {cells.head('rateOfInterest', { unit: 'percent' })}
              {cells.head('currency', {
                unit: 'currency',
                readOnly: saved,
                after: (value) =>
                  void fillRate(value, values.postingDate ?? ''),
              })}
              {foreign
                ? cells.head('conversionRate', {
                    unit: 'rate',
                    readOnly: saved,
                    sub: t('accounting.invoiceFx.rateSub', {
                      from: values.currency,
                      to: COMPANY_CURRENCY,
                    }),
                    error: rateMissing
                      ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
                      : undefined,
                  })
                : null}
            </>
          ),
        },
        {
          key: 'accounting',
          title: group('accounting'),
          fields: ['incomeAccount', 'costCenter'],
        },
        {
          key: 'other',
          title: group('other'),
          fields: [
            {
              name: 'language',
              options: {
                after: (value) =>
                  void fillFromType(values.dunningType ?? '', value),
              },
            },
          ],
        },
      ]}
      lines={
        <div className='grid min-w-0 gap-4' data-slot='dunning-lines'>
          {editing ? (
            <div className='flex justify-end'>
              <Button
                size='sm'
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={() => setFetching(true)}
                data-action='fetch-overdue'
              >
                <FilePlus2 aria-hidden data-icon='inline-start' />
                {t('accounting.dunningScreen.fetch')}
              </Button>
            </div>
          ) : null}
          {rows.length ? (
            table
          ) : (
            <p
              data-slot='dunning-no-rows'
              className='rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground'
            >
              {editing
                ? t('accounting.dunningScreen.noRows')
                : t('accounting.dunningScreen.noRowsView')}
            </p>
          )}
          {/* Rule 24: the letter is a titled section under the table, never a fold. A read view draws it only when it has text. */}
          {editing || letterFilled ? (
            <section className='grid gap-2' data-slot='dunning-letter'>
              <h3 className='text-sm font-semibold'>
                {t('accounting.dunningScreen.letter')}
              </h3>
              <DocGrid>
                {cells.head('bodyText', { span: 4, rows: 4 })}
                {cells.head('closingText', { span: 4, rows: 3 })}
              </DocGrid>
            </section>
          ) : null}
          <OverdueDialog
            open={fetching}
            customer={values.customer ?? ''}
            customerName={values.customerName ?? ''}
            taken={taken}
            onClose={() => setFetching(false)}
            onTake={takeInvoices}
          />
        </div>
      }
    />
  );
}
