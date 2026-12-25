import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight, Loader2, Send } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import { cn } from 'cn';

import { AmountInput } from '#components/amount-input';
import { DatePicker } from '#components/date-picker';
import { useMediaQuery } from '#components/list-detail/layout';
import { FormDialog } from '#components/overlay';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';

import { formatAmount } from '../../catalogs/form-model.js';
import { QUOTATION_KEY, QUOTATION_PATH } from './config.js';
import type { LostWords } from './conversation-data.js';
import { MailAvatar } from './mail-avatar.js';
import { mailClock } from './mail-words.js';
import { refusalText } from './refusal-text.js';

/** What `GET /api/sales/quotations/:id/requote` answers (`server/sales/requote.ts`). */
export interface Requote {
  readonly number: string;
  readonly currency: string;
  readonly base: string;
  readonly total: number;
  readonly validTill: string;
  readonly words: LostWords | null;
  readonly items: readonly {
    readonly name: string;
    readonly qty: number;
    readonly uom: string;
    readonly rate: number;
    readonly amount: number;
  }[];
  readonly draft: {
    readonly values: Record<string, unknown>;
    readonly lines: Record<
      string,
      readonly { readonly values: Record<string, unknown> }[]
    >;
  };
}

/** What "Sửa thêm trên phiếu" carries to the new paper, and what opens its send box. */
export interface RequoteState {
  readonly requote?: {
    readonly rates: readonly number[];
    readonly validTill: string;
  };
  readonly sendQuotation?: boolean;
}

export const REQUOTE_PARAM = 'requote';

const path = (id: string): string =>
  `sales/quotations/${encodeURIComponent(id)}/requote`;

/** "Báo giá lại": new prices and a new last day make a new quotation that replaces this one. */
export default function RequoteDialog({
  recordId,
  onClose,
}: {
  readonly recordId: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const read = useListData<{ data: Requote }>(path(recordId));
  const data = read.data?.data;
  return data ? (
    <RequoteForm recordId={recordId} data={data} onClose={onClose} />
  ) : (
    <FormDialog open onClose={onClose} header={<Head />} footer={null}>
      <div className='flex min-h-40 items-center justify-center'>
        {read.error ? (
          <p role='alert' className='text-center text-muted-foreground'>
            {refusalText(
              read.error,
              t,
              t('sales.screens.quotation.requote.loadFailed'),
            )}
          </p>
        ) : (
          <Loader2 aria-hidden className='size-5 animate-spin' />
        )}
      </div>
    </FormDialog>
  );
}

function Head(): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='px-4 pt-4 pr-14 pb-3 sm:px-[22px] pointer-coarse:pb-1'>
      {/* As tall as the X beside it, so both sit on one line with a mouse and with a finger. */}
      <DialogTitle className='flex h-7 items-center text-[17px] font-semibold tracking-tight max-sm:text-[19px] pointer-coarse:h-11'>
        {t('sales.screens.quotation.requote.menu')}
      </DialogTitle>
    </div>
  );
}

function RequoteForm({
  recordId,
  data,
  onClose,
}: {
  readonly recordId: string;
  readonly data: Requote;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.requote.${key}`, options ?? {});
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const navigate = useNavigate();
  const location = useLocation();
  const phone = useMediaQuery('(max-width: 639px)');
  const [rates, setRates] = useState<readonly (number | string)[]>(() =>
    data.items.map((item) => item.rate),
  );
  const [percent, setPercent] = useState('');
  const [validTill, setValidTill] = useState(data.validTill);
  const [figures, setFigures] = useState<{
    readonly of: string;
    readonly total: number;
    readonly amounts: readonly number[];
  }>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const main = useRef<HTMLButtonElement>(null);
  // The price boxes are found by their line: the number box keeps the ref of its input to itself.
  const focusRate = (at: number): boolean => {
    const box = document.querySelector<HTMLInputElement>(
      `[data-requote-rate='${at}']`,
    );
    box?.focus();
    box?.select();
    return Boolean(box);
  };
  useEffect(() => {
    // After the dialog has taken its own first focus.
    const timer = window.setTimeout(() => focusRate(0), 60);
    return () => window.clearTimeout(timer);
  }, []);

  // The box and the prices always say the same (#238): past 100 nothing is applied, and nothing can be made.
  const percentBad = percent !== '' && !(Number(percent) <= 100);
  const priced = (rate: number | string | undefined): boolean =>
    typeof rate === 'number' && rate > 0;
  const valid = !percentBad && rates.every(priced);
  const changedRates = rates.some((rate, at) => rate !== data.items[at]?.rate);
  const changed = changedRates || validTill !== data.validTill;
  const asked = JSON.stringify({ rates, validTill });
  // The server works the money out by the rules that will save it; the old figures stand until the prices change.
  useEffect(() => {
    if (!valid || !changedRates) return undefined;
    const stop = new AbortController();
    const timer = window.setTimeout(() => {
      void api
        .request<{ data: { total: number; amounts: number[] } }>({
          path: `${path(recordId)}/preview`,
          method: 'POST',
          json: JSON.parse(asked) as object,
          signal: stop.signal,
        })
        .then(({ data: answer }) => setFigures({ of: asked, ...answer }))
        .catch(() => undefined);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [api, recordId, asked, valid, changedRates]);
  const shown = changedRates ? figures : undefined;
  const pending = valid && changedRates && figures?.of !== asked;
  /** What the price box of a line holds: nothing while the percentage cannot be applied. */
  const held = (at: number): number | string =>
    percentBad ? '' : (rates[at] ?? '');

  const money = (value: number): string =>
    formatAmount(String(Math.round(value * 100) / 100), i18n.language);
  const sign =
    data.currency !== data.base
      ? data.currency
      : t('purchasingScreens.currency');
  // With a price that cannot be quoted the server is not asked: each line is what is typed, never the figure before (#239).
  const amountText = (at: number): string => {
    if (valid) return money(shown?.amounts[at] ?? data.items[at]?.amount ?? 0);
    const rate = held(at);
    return typeof rate === 'number' && rate >= 0
      ? money(rate * (data.items[at]?.qty ?? 0))
      : '—';
  };

  const lower = (text: string): void => {
    const typed = text.replace(',', '.').replace(/[^\d.]/gu, '');
    setPercent(typed);
    const off = Number(typed);
    if (!(off <= 100)) return;
    const step = data.currency === 'VND' ? 1 : 100;
    setRates(
      data.items.map(
        (item) => Math.round(item.rate * (1 - off / 100) * step) / step,
      ),
    );
  };
  const typeRate = (at: number, value: number | string): void => {
    setPercent('');
    setRates((old) => old.map((rate, i) => (i === at ? value : rate)));
  };
  const next = (at: number, event: KeyboardEvent): void => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!focusRate(at + 1)) main.current?.focus();
  };

  async function make(): Promise<void> {
    if (!valid || !changed) return;
    const to = path(recordId);
    const json = { rates: rates.map(Number), validTill };
    setBusy(true);
    setFailure(undefined);
    let made: { id: string; number: string; status: string } | undefined;
    try {
      made = await submission.run({ path: to, json }, (key, signal) =>
        api
          .request<{ data: { id: string; number: string; status: string } }>({
            path: to,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((answer) => answer.data),
      );
    } catch (error) {
      settleSubmission(submission, error);
      setFailure(refusalText(error, t, word('failed')));
      setBusy(false);
      return;
    }
    if (!made) {
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    const approved = made.status === 'approved';
    toaster.show({
      type: approved ? 'success' : 'info',
      title: word(approved ? 'done' : 'waiting', { number: made.number }),
    });
    onClose();
    await navigate(
      {
        pathname: `${QUOTATION_PATH}/${encodeURIComponent(made.id)}`,
        search: location.pathname.startsWith(QUOTATION_PATH)
          ? location.search.replace(/([?&])mail=[^&]*&?/u, '$1')
          : '',
      },
      { state: { sendQuotation: approved } satisfies RequoteState },
    );
  }

  const fullPaper = (): void => {
    onClose();
    void navigate(
      {
        pathname: `${QUOTATION_PATH}/new`,
        search: `?${REQUOTE_PARAM}=${encodeURIComponent(recordId)}`,
      },
      {
        state: {
          requote: {
            rates: rates.map((rate, at) =>
              !percentBad && Number(rate) > 0
                ? Number(rate)
                : (data.items[at]?.rate ?? 0),
            ),
            validTill,
          },
        } satisfies RequoteState,
      },
    );
  };

  const box = (at: number): ReactElement => (
    <>
      <AmountInput
        data-requote-rate={at}
        value={held(at)}
        onValue={(value) => typeRate(at, value)}
        onKeyDown={(event) => next(at, event)}
        onFocus={(event) => event.currentTarget.select()}
        aria-label={`${word('newPrice')}, ${data.items[at]?.name ?? ''}`}
        aria-invalid={(!percentBad && !priced(rates[at])) || undefined}
        disabled={busy}
        enterKeyHint='next'
        className='h-10 text-right font-semibold tabular-nums pointer-coarse:h-11'
      />
      {percentBad || priced(rates[at]) ? null : (
        <span className='mt-1 block text-right text-12 whitespace-normal text-destructive'>
          {word('pricePositive')}
        </span>
      )}
    </>
  );

  // Lines have no id of their own here: their place in the paper is what names them.
  const lines = data.items.map((item, at) => ({
    item,
    at,
    key: `${at}-${item.name}`,
  }));

  const totals = (
    <div className='flex items-center justify-between gap-3'>
      <span className='text-muted-foreground'>{word('total')}</span>
      <span
        className={cn(
          'flex items-center gap-2 tabular-nums',
          pending && 'opacity-60',
        )}
      >
        {changedRates ? (
          <>
            <del className='text-muted-foreground'>{money(data.total)}</del>
            <ArrowRight
              aria-hidden
              className='size-4 shrink-0 text-muted-foreground'
            />
          </>
        ) : null}
        <b
          data-slot='requote-total'
          className='text-xl font-semibold tracking-tight'
        >
          {valid ? `${money(shown?.total ?? data.total)} ${sign}` : '—'}
        </b>
      </span>
    </div>
  );

  const send = (
    <Button
      ref={main}
      type='button'
      size='lg'
      className='!h-10 !px-5 max-sm:!h-12 max-sm:w-full pointer-coarse:!h-11 max-sm:pointer-coarse:!h-12'
      disabled={!valid || !changed || busy}
      onClick={() => void make()}
    >
      {busy ? (
        <Loader2 data-icon='inline-start' className='animate-spin' />
      ) : (
        <Send data-icon='inline-start' />
      )}
      {word('make')}
    </Button>
  );
  const edit = (
    <Button
      type='button'
      variant={phone ? 'ghost' : 'outline'}
      size='lg'
      className={cn(
        '!h-10 !px-4 font-semibold !text-primary pointer-coarse:!h-11',
        phone ? 'w-full' : '!border-border',
      )}
      disabled={busy}
      onClick={fullPaper}
    >
      {word('edit')}
    </Button>
  );

  return (
    <FormDialog
      open
      onClose={onClose}
      dirty={changed || percent !== ''}
      busy={busy}
      initialFocus={false}
      className='sm:max-w-[min(800px,calc(100vw-2rem))] max-sm:max-h-[92dvh]'
      bodyClassName='flex flex-col gap-4 pb-4 sm:px-[22px]'
      header={<Head />}
      footer={
        <div data-slot='requote-foot' className='border-t'>
          {phone ? (
            <div className='flex flex-col gap-2 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
              {totals}
              {send}
              {edit}
            </div>
          ) : (
            <div className='flex items-center gap-2 px-[22px] py-3.5'>
              {edit}
              <span className='flex-1' />
              <Button
                type='button'
                variant='ghost'
                size='lg'
                className='!h-10 !px-4 pointer-coarse:!h-11'
                disabled={busy}
                onClick={onClose}
              >
                {word('cancel')}
              </Button>
              {send}
            </div>
          )}
        </div>
      }
    >
      {data.words ? (
        <div
          data-slot='requote-words'
          className='flex shrink-0 items-center gap-3 rounded-xl border border-tone-blue-border bg-tone-blue-surface/50 px-3.5 py-2.5'
        >
          <MailAvatar name={data.words.name} customer />
          <p className='line-clamp-3 min-w-0 flex-1 text-base break-words'>
            {data.words.text}
          </p>
          <span className='shrink-0 text-12 text-muted-foreground tabular-nums'>
            {mailClock(data.words.at)}
          </span>
        </div>
      ) : null}
      {failure ? (
        <p role='alert' className='text-13 text-destructive'>
          {failure}
        </p>
      ) : null}
      <div className='grid shrink-0 grid-cols-2 gap-3 sm:flex sm:gap-5'>
        <label className='grid content-start gap-1.5 text-13 text-muted-foreground sm:w-38'>
          {word('percent')}
          <span className='relative'>
            <Input
              inputMode='decimal'
              value={percent}
              disabled={busy}
              aria-invalid={percentBad || undefined}
              className='h-10 pr-8 text-foreground tabular-nums pointer-coarse:h-11'
              onChange={(event) => lower(event.target.value)}
            />
            <span className='pointer-events-none absolute top-1/2 right-3 -translate-y-1/2'>
              %
            </span>
          </span>
          {percentBad ? (
            <span role='alert' className='text-12 text-destructive'>
              {word('percentRange')}
            </span>
          ) : null}
        </label>
        <div className='grid content-start gap-1.5 text-13 text-muted-foreground sm:w-44'>
          {word('validTill')}
          <DatePicker
            label={word('validTill')}
            value={validTill}
            clearable={false}
            disabled={busy}
            className='w-full text-foreground [&_button]:h-10 pointer-coarse:[&_button]:h-11'
            onChange={setValidTill}
          />
        </div>
      </div>
      {phone ? (
        <ul className='flex flex-col gap-2.5'>
          {lines.map(({ item, at, key }) => (
            <li key={key} className='rounded-xl border px-3.5 py-3'>
              <b className='block font-semibold break-words'>{item.name}</b>
              <span className='block text-13 text-muted-foreground'>
                {word('oldLine', {
                  qty: `${item.qty.toLocaleString(i18n.language)} ${item.uom}`,
                  rate: money(item.rate),
                })}
              </span>
              <div className='mt-2 flex items-center gap-3'>
                <span className='shrink-0 text-13 text-muted-foreground'>
                  {word('newPrice')}
                </span>
                <div className='w-36 min-w-0'>{box(at)}</div>
                <b className='ml-auto font-semibold tabular-nums'>
                  {amountText(at)}
                </b>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        // The head of the table stays while many lines scroll under it.
        <div className='max-h-[min(22rem,40dvh)] shrink-0 overflow-auto rounded-xl border'>
          <table
            data-slot='requote-lines'
            className='w-full border-separate border-spacing-0 text-sm [&_td]:border-t [&_td]:border-l [&_td]:px-4 [&_td]:py-2 [&_td:first-child]:border-l-0 [&_th]:border-l [&_th]:px-4 [&_th]:py-2.5 [&_th:first-child]:border-l-0'
          >
            <thead>
              <tr className='*:sticky *:top-0 *:z-10 *:bg-muted *:text-13 *:font-medium *:whitespace-nowrap *:text-muted-foreground'>
                <th className='text-left'>{word('item')}</th>
                <th className='text-right'>{word('qty')}</th>
                <th className='text-left'>{word('uom')}</th>
                <th className='text-right'>{word('oldPrice')}</th>
                <th className='w-40 text-right'>{word('newPrice')}</th>
                <th className='text-right'>{word('amount')}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map(({ item, at, key }) => (
                <tr key={key}>
                  <td className='font-semibold break-words'>{item.name}</td>
                  <td className='text-right tabular-nums'>
                    {item.qty.toLocaleString(i18n.language)}
                  </td>
                  <td>{item.uom}</td>
                  <td className='text-right text-muted-foreground tabular-nums'>
                    {money(item.rate)}
                  </td>
                  <td className='!px-2'>{box(at)}</td>
                  <td
                    className={cn(
                      'text-right font-semibold tabular-nums',
                      pending && 'opacity-60',
                    )}
                  >
                    {amountText(at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {phone ? null : totals}
    </FormDialog>
  );
}
