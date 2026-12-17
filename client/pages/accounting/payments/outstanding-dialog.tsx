import { companyDate } from '#lib/company-day';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { DocDialog, numberInputProps } from '#components/document-form';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { TouchSwitch } from '#components/touch-switch';

import { formatAmount } from '../../catalogs/form-model.js';
import { plain, type Outstanding } from './calc.js';
import { FILTER_DELAY_MS, preselected } from './allocation.js';
import {
  invoiceTypeOf,
  useOutstandingLoader,
  type OutstandingFilter,
} from './outstanding.js';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { DocControl } from './doc-control.js';
import type { DescribedField } from '#components/document-list';

/** The cost centre filter is the head's own picker; ERPNext's dialog asks it as a dimension filter. */
const COST_CENTER_FIELD: DescribedField = {
  name: 'costCenter',
  type: 'catalog',
  catalog: 'costCenter',
  title: 'accountingPayment.outstanding.costCenter',
  common: false,
  filterable: false,
  searchable: false,
};

/** Today plus some days, in the company's calendar. */
function dayText(offset: number): string {
  const day = companyDate();
  day.setDate(day.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

const dateOf = (value: string | null, language: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
  if (!match) return '';
  return new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
};

export interface TakenDocuments {
  readonly documents: readonly Outstanding[];
  /** Spread the amount over them, the oldest due first. */
  readonly spread: boolean;
  /** The cost centre the person filtered by: ERPNext puts it on the payment too. */
  readonly costCenter?: string;
}

/**
 * "Lấy chứng từ còn nợ" (docs/design/accounting-ui.md, "Làm lại 2", luồng 4): a `lg` document dialog that filters itself. The
 * list opens with the last 30 days already applied and reads again 300 ms after a filter is typed, with no "Lọc" button; the
 * documents are ticked in the table, "Tự chia" spreads the amount typed over them, oldest due first; Enter takes them.
 */
export function OutstandingDialog({
  open,
  partyType,
  party,
  partyName,
  paymentType,
  amount,
  onClose,
  onTake,
}: {
  readonly open: boolean;
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string;
  readonly paymentType: string;
  /** What the payment already says it moves (0 when nothing is typed): the spread keeps to it. */
  readonly amount: number;
  readonly onClose: () => void;
  readonly onTake: (taken: TakenDocuments) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const load = useOutstandingLoader();
  const [filter, setFilter] = useState<OutstandingFilter>(() => ({
    from: dayText(-30),
    to: dayText(0),
  }));
  const [found, setFound] = useState<readonly Outstanding[]>();
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const [spread, setSpread] = useState(true);
  const askedRef = useRef(0);
  const spreadRef = useRef(spread);
  useEffect(() => {
    spreadRef.current = spread;
  });

  // Every change of the filter (and the first opening) reads once, a moment after the last change.
  useEffect(() => {
    if (!open || !party) return;
    const turn = (askedRef.current += 1);
    const timer = setTimeout(
      () => {
        void load({ partyType, party, filter }).then(
          (documents) => {
            if (turn !== askedRef.current) return;
            setFound(documents);
            setFailed(false);
            // One payment pays one currency.
            setChosen(
              preselected(
                documents.filter(
                  (item) => item.currency === documents[0]?.currency,
                ),
                amount,
                spreadRef.current,
              ),
            );
          },
          () => {
            if (turn !== askedRef.current) return;
            setFailed(true);
            setFound([]);
          },
        );
      },
      found === undefined ? 0 : FILTER_DELAY_MS,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- reads when the filter or the party changes; the amount only picks what is ticked on arrival
  }, [open, party, partyType, filter]);

  const picked = (found ?? []).filter((item) => chosen.has(item.id));
  const owed = picked.reduce((sum, item) => sum + item.outstanding, 0);
  // The first one ticked decides the currency; the others of the list in another currency wait.
  const currency = picked[0]?.currency ?? found?.[0]?.currency;
  const offered = (found ?? []).filter((item) => item.currency === currency);
  const all = Boolean(offered.length) && picked.length === offered.length;
  const toggle = (id: string) =>
    setChosen((held) => {
      const next = new Set(held);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const set = (name: keyof OutstandingFilter) => (value: string) =>
    setFilter((held) => ({ ...held, [name]: value }));
  const money = (value: number, code?: string) =>
    code && code !== COMPANY_CURRENCY
      ? `${formatAmount(plain(value), i18n.language)} ${code}`
      : formatAmount(plain(value), i18n.language);
  const take = (): void => {
    if (picked.length)
      onTake({ documents: picked, spread, costCenter: filter.costCenter });
  };

  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='lg'
      kind={t('accountingPayment.outstanding.eyebrow')}
      title={t('accountingPayment.outstanding.title', { party: partyName })}
      note={
        picked.length
          ? t('accountingPayment.outstanding.picked', {
              count: picked.length,
              amount: money(owed, picked[0]?.currency),
            })
          : t('accountingPayment.outstanding.pickedNone')
      }
      primary={{
        label: t('accountingPayment.outstanding.take', {
          count: picked.length,
        }),
        disabled: picked.length === 0,
        onSelect: take,
      }}
    >
      <div className='grid gap-4'>
        <div
          data-slot='outstanding-filter'
          className='grid grid-cols-2 gap-x-4 gap-y-3'
        >
          {(
            [
              ['from', 'postingFrom'],
              ['to', 'postingTo'],
              ['dueFrom', 'dueFrom'],
              ['dueTo', 'dueTo'],
            ] as const
          ).map(([name, label]) => (
            <div key={name} className='grid min-w-0 content-start gap-1.5'>
              <label
                htmlFor={`outstanding-${name}`}
                className='text-[13px] font-medium text-secondary-foreground'
              >
                {t(`accountingPayment.outstanding.${label}`)}
              </label>
              <DatePicker
                id={`outstanding-${name}`}
                value={filter[name] ?? ''}
                onChange={set(name)}
                label={t(`accountingPayment.outstanding.${label}`)}
              />
            </div>
          ))}
          {(['above', 'below'] as const).map((name) => (
            <div key={name} className='grid min-w-0 content-start gap-1.5'>
              <label
                htmlFor={`outstanding-${name}`}
                className='text-[13px] font-medium text-secondary-foreground'
              >
                {t(`accountingPayment.outstanding.${name}`)}
              </label>
              <Input
                id={`outstanding-${name}`}
                {...numberInputProps('numeric')}
                autoComplete='off'
                className='text-right tabular-nums pointer-coarse:h-11'
                value={filter[name] ?? ''}
                onChange={(event) => set(name)(event.target.value)}
              />
            </div>
          ))}
          <div className='col-span-2 grid min-w-0 content-start gap-1.5'>
            <label
              htmlFor='outstanding-costCenter'
              className='text-[13px] font-medium text-secondary-foreground'
            >
              {t('accountingPayment.outstanding.costCenter')}
            </label>
            <DocControl
              field={COST_CENTER_FIELD}
              id='outstanding-costCenter'
              label={t('accountingPayment.outstanding.costCenter')}
              value={filter.costCenter ?? ''}
              onChange={set('costCenter')}
              head={{}}
              docType={invoiceTypeOf(partyType)}
            />
          </div>
        </div>

        <div data-slot='outstanding-list' className='min-w-0'>
          {found === undefined ? (
            <div className='grid gap-2'>
              <Skeleton className='h-11 w-full' />
              <Skeleton className='h-11 w-full' />
            </div>
          ) : failed ? (
            <p
              role='alert'
              className='flex items-center gap-2 text-sm text-destructive'
            >
              <CircleAlert aria-hidden className='size-4' />
              {t('accountingPayment.outstanding.failed')}
            </p>
          ) : found.length === 0 ? (
            <p
              data-slot='outstanding-empty'
              className='rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground'
            >
              {t('accountingPayment.outstanding.empty', { party: partyName })}
            </p>
          ) : (
            <div className='@container overflow-hidden rounded-xl border'>
              <div className='flex min-h-9 items-center gap-3 bg-muted px-3 text-xs font-medium text-muted-foreground'>
                <Checkbox
                  checked={all}
                  onCheckedChange={(next) =>
                    setChosen(
                      next
                        ? new Set(offered.map((item) => item.id))
                        : new Set(),
                    )
                  }
                  aria-label={t('accountingPayment.outstanding.all')}
                />
                <span className='min-w-0 flex-1'>
                  {t('accountingPayment.columns.document')}
                </span>
                <span className='hidden w-24 text-left @min-[34rem]:block'>
                  {t('accountingPayment.columns.due')}
                </span>
                <span className='hidden w-28 text-right @min-[34rem]:block'>
                  {t('accountingPayment.columns.total')}
                </span>
                <span className='min-w-28 text-right'>
                  {t('accountingPayment.columns.outstanding')}
                </span>
              </div>
              <div className='max-h-72 overflow-y-auto'>
                {found.map((item) => (
                  <label
                    key={item.id}
                    data-slot='outstanding-row'
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center gap-3 border-t px-3 py-1.5 text-sm hover:bg-hover',
                      chosen.has(item.id) && 'bg-accent/50',
                    )}
                  >
                    <Checkbox
                      checked={chosen.has(item.id)}
                      onCheckedChange={() => toggle(item.id)}
                      disabled={picked.length > 0 && item.currency !== currency}
                      aria-label={item.number}
                    />
                    <span className='grid min-w-0 flex-1'>
                      <span className='font-semibold tabular-nums'>
                        {item.number}
                      </span>
                      <span className='text-xs text-muted-foreground @min-[34rem]:hidden'>
                        {t('accountingPayment.outstanding.dueOn', {
                          date: dateOf(item.dueDate, i18n.language),
                        })}
                      </span>
                      {item.isReturn || item.outstanding < 0 ? (
                        <span className='text-xs text-muted-foreground'>
                          {t('accountingPayment.outstanding.returnNote')}
                        </span>
                      ) : null}
                    </span>
                    <span className='hidden w-24 tabular-nums @min-[34rem]:block'>
                      {dateOf(item.dueDate, i18n.language)}
                    </span>
                    <span className='hidden w-28 text-right tabular-nums @min-[34rem]:block'>
                      {money(item.total, item.currency)}
                    </span>
                    <span
                      className={cn(
                        'min-w-28 text-right font-semibold whitespace-nowrap tabular-nums',
                        item.outstanding < 0 && 'text-destructive',
                      )}
                    >
                      {money(item.outstanding, item.currency)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className='grid gap-1'>
          <div className='flex min-h-11 items-center gap-3'>
            <TouchSwitch
              id='outstanding-spread'
              ariaLabel={t('accountingPayment.outstanding.spread')}
              checked={spread}
              onCheckedChange={setSpread}
              label={t('accountingPayment.outstanding.spread')}
            />
          </div>
          <p className='text-[12.5px] text-muted-foreground'>
            {t(
              amount > 0
                ? 'accountingPayment.outstanding.spreadHint'
                : 'accountingPayment.outstanding.spreadNoAmount',
              {
                kind: t(`accountingPayment.kinds.${paymentType}`),
                amount: money(amount),
              },
            )}
          </p>
        </div>
      </div>
    </DocDialog>
  );
}
