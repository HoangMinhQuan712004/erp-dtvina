import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck, TriangleAlert, Truck } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';
import { useNavigate } from 'react-router';

import { Button } from '#components/ui/button';
import { Switch } from '#components/ui/switch';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { refusalData } from '#lib/refusal-metadata';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, type CatalogDraft } from '../../catalogs/form-model.js';
import { RECEIPT_KEY, RECEIPT_PATH } from '../config.js';
import { numberOf } from '../model.js';
import {
  INVOICE_KEY,
  INVOICE_PATH,
  onTheWay,
  type GoodsLine,
  type InvoiceGoods,
} from './goods-model.js';

const TONES = {
  amber: 'border-tone-amber-border bg-tone-amber-surface',
  violet: 'border-tone-violet-border bg-tone-violet-surface',
} as const;

function Block({
  color,
  icon,
  title,
  text,
  action,
  slot,
}: {
  readonly color: keyof typeof TONES;
  readonly icon: ReactNode;
  readonly title: string;
  readonly text?: ReactNode;
  readonly action?: ReactNode;
  readonly slot: string;
}): ReactElement {
  return (
    <section
      data-slot={slot}
      className={cn('rounded-lg border p-3', TONES[color])}
    >
      <div className='flex flex-wrap items-start gap-x-3 gap-y-2'>
        <span aria-hidden className='mt-0.5 [&>svg]:size-4'>
          {icon}
        </span>
        <div className='min-w-0 flex-1 basis-56'>
          <p className='text-sm font-semibold'>{title}</p>
          {text ? (
            <p className='text-13 text-muted-foreground'>{text}</p>
          ) : null}
        </div>
        {action}
      </div>
    </section>
  );
}

/**
 * The questions and warnings over a purchase invoice (mockups/mua-hang/hoa-don.html): a price above the order's, goods
 * not arrived, the ways of handling what is short, a waiting adjusting invoice, cash above the limit.
 */
export function GoodsNotices({
  goods,
  recordId,
  draft,
  onChange,
  nameOf,
  unitOf,
}: {
  readonly goods: InvoiceGoods;
  readonly recordId: string;
  readonly draft: CatalogDraft;
  /** Present while the invoice is a draft being edited. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly nameOf: (lineId: string) => string;
  readonly unitOf: (lineId: string) => string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const booksOff = useFeatureOff('accounting');
  const [busy, setBusy] = useState(false);
  const maySubmit = useDocumentCan(INVOICE_KEY, 'submit').can;
  const mayCreate = useDocumentCan(INVOICE_KEY, 'create').can;
  const mayReceive = useDocumentCan(RECEIPT_KEY, 'create').can;
  const money = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const words = (key: string, values: Record<string, unknown> = {}): string =>
    t(`purchasingScreens.invoice.${key}`, values);
  const qtyOf = (line: GoodsLine, qty: number): string =>
    `${money(qty)} ${unitOf(line.id)}`.trim();

  async function command(
    name: 'awaitMissing' | 'adjustment' | 'receipt',
  ): Promise<void> {
    const path = `purchasing/invoices/${encodeURIComponent(recordId)}/${name}`;
    setBusy(true);
    try {
      const made = await submission.run({ path, body: {} }, (key, signal) =>
        api
          .request<{ data: { id: string } }>({
            path,
            method: 'POST',
            json: {},
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!made) return;
      announceDataChange({
        scopes: [`documents/${INVOICE_KEY}`, `documents/${RECEIPT_KEY}`],
      });
      if (name === 'receipt')
        await navigate(`${RECEIPT_PATH}/${encodeURIComponent(made.id)}`);
      else if (name === 'adjustment')
        await navigate(`${INVOICE_PATH}/${encodeURIComponent(made.id)}`);
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason ?? '';
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: words('commandFailed'),
        }),
      });
    } finally {
      setBusy(false);
    }
  }

  const draftRows = draft.lines.items ?? [];
  const rowValues = (id: string): Readonly<Record<string, string>> =>
    draftRows.find((row) => row.key === id)?.values ?? {};
  const setRows = (
    ids: ReadonlySet<string>,
    name: string,
    value: (id: string) => string,
  ): void =>
    onChange?.({
      ...draft,
      lines: {
        ...draft.lines,
        items: draftRows.map((row) =>
          ids.has(row.key)
            ? { ...row, values: { ...row.values, [name]: value(row.key) } }
            : row,
        ),
      },
    });

  // ---- A price above the order's.
  const rateOf = (line: GoodsLine): number =>
    numberOf(rowValues(line.id).rate ?? line.rate);
  const dearer = goods.lines.filter(
    (line) => line.orderRate != null && rateOf(line) > line.orderRate,
  );
  const extra = dearer.reduce(
    (sum, line) =>
      sum +
      (rateOf(line) - (line.orderRate ?? 0)) *
        numberOf(rowValues(line.id).qty ?? line.qty),
    0,
  );

  // ---- What is short of what the invoice says.
  const short = goods.lines.filter(
    (line) => line.mode === 'matched' && numberOf(line.missingQty) > 0,
  );
  const handlingOf = (line: GoodsLine): string =>
    rowValues(line.id).missingHandling || line.missingHandling || '';
  const first = short[0] ? handlingOf(short[0]) : '';
  const chosen = short.every((line) => handlingOf(line) === first) ? first : '';

  // While the shortage question is open it already says where the missing goods stand.
  const way = onTheWay(goods).filter(
    (line) => !(onChange && short.length && line.mode === 'matched'),
  );
  const loss = goods.cashLoss;
  const blocks: ReactElement[] = [];

  if (loss && (loss.lostVat > 0 || loss.disallowed > 0))
    blocks.push(
      <Block
        key='cash'
        slot='invoice-cash-warning'
        color='amber'
        icon={<TriangleAlert />}
        title={words('cash.title', {
          supplier: loss.supplier,
          date: dayText(loss.date),
        })}
        text={words(loss.lostVat > 0 ? 'cash.text' : 'cash.textNoVat', {
          vat: money(loss.lostVat),
          cost: money(loss.disallowed),
        })}
        action={
          // Approval refuses the cash until the person says so here, before sending the draft.
          onChange && draft.values.isPaid === 'true' ? (
            <label className='flex min-h-11 items-center gap-2 text-sm font-medium'>
              <Switch
                checked={draft.values.cashConfirmed === 'true'}
                onCheckedChange={(on) =>
                  onChange({
                    ...draft,
                    values: {
                      ...draft.values,
                      cashConfirmed: on ? 'true' : 'false',
                    },
                  })
                }
              />
              {words('cash.confirm')}
            </label>
          ) : undefined
        }
      />,
    );
  if (dearer.length)
    blocks.push(
      <Block
        key='price'
        slot='invoice-price-difference'
        color='amber'
        icon={<TriangleAlert />}
        title={words(dearer.length > 1 ? 'price.titleMore' : 'price.title', {
          name: nameOf(dearer[0].id),
          others: dearer.length - 1,
          amount: money(Math.round(extra)),
        })}
        text={onChange ? words('price.text') : undefined}
        action={
          onChange ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={() =>
                setRows(new Set(dearer.map((line) => line.id)), 'rate', (id) =>
                  String(dearer.find((line) => line.id === id)!.orderRate),
                )
              }
            >
              {words('price.useOrder')}
            </Button>
          ) : undefined
        }
      />,
    );
  if (short.length && onChange)
    blocks.push(
      <fieldset
        key='short'
        data-slot='invoice-shortage'
        className={cn('rounded-lg border p-3', TONES.amber)}
      >
        <legend className='sr-only'>{words('short.legend')}</legend>
        <p className='text-sm font-semibold'>
          {words('short.question', {
            items: short
              .map(
                (line) => `${qtyOf(line, line.missingQty)} ${nameOf(line.id)}`,
              )
              .join(', '),
            // What has not come, before tax, so the buyer sees what the answer is about.
            amount: money(
              short.reduce(
                (sum, line) => sum + rateOf(line) * numberOf(line.missingQty),
                0,
              ),
            ),
          })}
        </p>
        <div className='mt-2 grid gap-2 @min-[40rem]/doc:grid-cols-3'>
          {goods.choices.map((choice) => (
            <label
              key={choice.handling}
              className='flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border bg-card p-2.5 has-checked:border-primary has-checked:ring-1 has-checked:ring-primary'
            >
              <input
                type='radio'
                name={`shortage-${recordId}`}
                className='mt-1 size-4 accent-primary'
                checked={chosen === choice.handling}
                onChange={() =>
                  setRows(
                    new Set(short.map((line) => line.id)),
                    'missingHandling',
                    () => choice.handling,
                  )
                }
              />
              <span className='min-w-0'>
                <span className='block text-sm font-medium'>
                  {words(`short.${choice.handling}.title`)}
                </span>
                <span className='block text-13 text-muted-foreground'>
                  {choice.payable === undefined
                    ? words(`short.${choice.handling}.plain`)
                    : words(
                        `short.${choice.handling}.${booksOff ? 'short' : 'text'}`,
                        {
                          amount: money(choice.payable),
                        },
                      )}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>,
    );
  if (goods.awaitingAdjustment)
    blocks.push(
      <Block
        key='adjust'
        slot='invoice-awaiting-adjustment'
        color='violet'
        icon={<TriangleAlert />}
        title={words('adjust.title')}
        text={words('adjust.text')}
        action={
          <span className='flex flex-wrap gap-2'>
            {maySubmit ? (
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={busy}
                className='pointer-coarse:min-h-11'
                onClick={() => void command('awaitMissing')}
              >
                {words('adjust.await')}
              </Button>
            ) : null}
            {mayCreate ? (
              <Button
                type='button'
                size='sm'
                disabled={busy}
                className='pointer-coarse:min-h-11'
                onClick={() => void command('adjustment')}
              >
                {words('adjust.enter')}
              </Button>
            ) : null}
          </span>
        }
      />,
    );
  if (way.length)
    blocks.push(
      <Block
        key='way'
        slot='invoice-goods-on-way'
        color='violet'
        icon={<Truck />}
        title={words(onChange ? 'way.draftTitle' : 'way.title')}
        text={way
          .map((line) => `${qtyOf(line, line.awaitingQty)} ${nameOf(line.id)}`)
          .join(', ')}
        action={
          !onChange && mayReceive ? (
            <Button
              type='button'
              size='sm'
              disabled={busy}
              className='pointer-coarse:min-h-11'
              onClick={() => void command('receipt')}
            >
              <PackageCheck aria-hidden />
              {words('way.receive')}
            </Button>
          ) : undefined
        }
      />,
    );
  return blocks.length ? <div className='grid gap-3'>{blocks}</div> : null;
}
