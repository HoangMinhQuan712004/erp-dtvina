import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, ListChecks, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { TouchSwitch } from '#components/touch-switch';

import { formatAmount } from '../../catalogs/form-model.js';
import { plain, type Outstanding } from './calc.js';
import { useOutstandingLoader, type OutstandingFilter } from './outstanding.js';

/** Today minus some days, as the day the person's own calendar shows. */
function dayText(offset: number): string {
  const day = new Date();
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
}

/**
 * "Lấy chứng từ còn nợ" (docs/design/accounting-ui.md 6): the invoices a party still owes or is owed, filtered by the day
 * they were posted, the day they fall due and the amount, ticked one by one, and put into the payment's allocation table.
 */
export function OutstandingDialog({
  open,
  partyType,
  party,
  partyName,
  paymentType,
  hasAmount,
  onClose,
  onTake,
}: {
  readonly open: boolean;
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string;
  readonly paymentType: string;
  /** The payment already has an amount: the spread keeps to it. */
  readonly hasAmount: boolean;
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

  async function search(next: OutstandingFilter): Promise<void> {
    const turn = (askedRef.current += 1);
    setFound(undefined);
    setFailed(false);
    try {
      const documents = await load({ partyType, party, filter: next });
      if (turn !== askedRef.current) return;
      setFound(documents);
      setChosen(new Set());
    } catch {
      if (turn !== askedRef.current) return;
      setFailed(true);
      setFound([]);
    }
  }

  // The dialog is mounted when it opens, so it starts from the default range and reads at once.
  useEffect(() => {
    if (!open || !party) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading on open is the job of this effect; `search` only starts the read
    void search({ from: dayText(-30), to: dayText(0) });
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- reads once per party; `search` is remade each render
  }, [open, party]);

  const picked = (found ?? []).filter((item) => chosen.has(item.id));
  const owed = picked.reduce((sum, item) => sum + item.outstanding, 0);
  const all = Boolean(found?.length) && picked.length === found?.length;
  const toggle = (id: string) =>
    setChosen((held) => {
      const next = new Set(held);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const set = (name: keyof OutstandingFilter) => (value: string) =>
    setFilter((held) => ({ ...held, [name]: value }));
  const money = (value: number) => formatAmount(plain(value), i18n.language);

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      size='lg'
      header={
        <OverlayHeader
          lead={<TileLead icon={ListChecks} tone='green' />}
          eyebrow={t('accountingPayment.outstanding.eyebrow')}
          title={t('accountingPayment.outstanding.title', { party: partyName })}
          description={t(
            `accountingPayment.outstanding.text.${partyType === 'supplier' ? 'supplier' : 'customer'}`,
          )}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('accountingPayment.outstanding.pickedNone')}
          changed={
            picked.length
              ? [
                  t('accountingPayment.outstanding.picked', {
                    count: picked.length,
                    amount: money(owed),
                  }),
                ]
              : undefined
          }
          primary={{
            label: t('accountingPayment.outstanding.take', {
              count: picked.length,
            }),
            disabled: picked.length === 0,
            onClick: () => onTake({ documents: picked, spread }),
          }}
        />
      }
    >
      <FormSection>
        <div
          data-slot='outstanding-filter'
          className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'
        >
          {(
            [
              ['from', 'postingFrom'],
              ['to', 'postingTo'],
              ['dueFrom', 'dueFrom'],
              ['dueTo', 'dueTo'],
            ] as const
          ).map(([name, label]) => (
            <div key={name} className='flex min-w-0 flex-col gap-1.5'>
              <label
                htmlFor={`outstanding-${name}`}
                className='text-[13px] font-medium'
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
          {(
            [
              ['above', 'above'],
              ['below', 'below'],
            ] as const
          ).map(([name, label]) => (
            <div key={name} className='flex min-w-0 flex-col gap-1.5'>
              <label
                htmlFor={`outstanding-${name}`}
                className='text-[13px] font-medium'
              >
                {t(`accountingPayment.outstanding.${label}`)}
              </label>
              <Input
                id={`outstanding-${name}`}
                inputMode='decimal'
                autoComplete='off'
                className='text-right tabular-nums pointer-coarse:h-11'
                value={filter[name] ?? ''}
                onChange={(event) => set(name)(event.target.value)}
              />
            </div>
          ))}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            onClick={() => void search(filter)}
          >
            <Search aria-hidden />
            {t('accountingPayment.outstanding.search')}
          </Button>
          <p className='text-[13px] text-muted-foreground'>
            {t('accountingPayment.outstanding.rangeHint')}
          </p>
        </div>

        <div
          data-slot='outstanding-list'
          className='flex min-w-0 flex-col gap-1'
        >
          {found === undefined ? (
            <div className='flex flex-col gap-2'>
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
            <>
              <label className='flex min-h-11 cursor-pointer items-center gap-3 border-b px-2 text-[13px] font-medium'>
                <Checkbox
                  checked={all}
                  onCheckedChange={(next) =>
                    setChosen(
                      next ? new Set(found.map((item) => item.id)) : new Set(),
                    )
                  }
                  aria-label={t('accountingPayment.outstanding.all')}
                />
                <span className='min-w-0 flex-1'>
                  {t('accountingPayment.outstanding.all')}
                </span>
                <span className='hidden w-28 text-right sm:block'>
                  {t('accountingPayment.columns.due')}
                </span>
                <span className='w-32 text-right'>
                  {t('accountingPayment.columns.outstanding')}
                </span>
              </label>
              {found.map((item) => (
                <label
                  key={item.id}
                  data-slot='outstanding-row'
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-hover',
                    chosen.has(item.id) && 'bg-accent/50',
                  )}
                >
                  <Checkbox
                    checked={chosen.has(item.id)}
                    onCheckedChange={() => toggle(item.id)}
                    aria-label={item.number}
                  />
                  <span className='flex min-w-0 flex-1 flex-col'>
                    <span className='font-medium tabular-nums'>
                      {item.number}
                    </span>
                    <span className='text-xs text-muted-foreground sm:hidden'>
                      {t('accountingPayment.outstanding.dueOn', {
                        date: dateOf(item.dueDate, i18n.language),
                      })}
                    </span>
                    {item.outstanding < 0 ? (
                      <span className='text-xs text-muted-foreground'>
                        {t('accountingPayment.outstanding.returnNote')}
                      </span>
                    ) : null}
                  </span>
                  <span className='hidden w-28 text-right tabular-nums sm:block'>
                    {dateOf(item.dueDate, i18n.language)}
                  </span>
                  <span
                    className={cn(
                      'w-32 text-right tabular-nums',
                      item.outstanding < 0 && 'text-destructive',
                    )}
                  >
                    {money(item.outstanding)}
                  </span>
                </label>
              ))}
            </>
          )}
        </div>

        <div className='flex flex-col gap-1'>
          <div className='flex min-h-11 items-center gap-3'>
            <TouchSwitch
              id='outstanding-spread'
              ariaLabel={t('accountingPayment.outstanding.spread')}
              checked={spread}
              onCheckedChange={setSpread}
              label={t('accountingPayment.outstanding.spread')}
            />
          </div>
          <p className='text-[13px] text-muted-foreground'>
            {t(
              hasAmount
                ? 'accountingPayment.outstanding.spreadHint'
                : 'accountingPayment.outstanding.spreadNoAmount',
              { kind: t(`accountingPayment.kinds.${paymentType}`) },
            )}
          </p>
        </div>
      </FormSection>
    </FormDialog>
  );
}
