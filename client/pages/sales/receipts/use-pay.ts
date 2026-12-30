import { useApiClient } from '@nocobase/app-client';
import { useEffect, useRef, useState } from 'react';

import { useListData } from '#hooks/use-list-data';

import { useSettled } from '../../purchasing/shared-hooks.js';
import {
  allocationsOf,
  amountOfRows,
  creditsTotal,
  plainNumber,
  toNumber,
  type PayForm,
  type PayOpen,
  type PayPreview,
  type PaySource,
  withoutSettled,
} from './model.js';
import { followAmount } from '../../../project/dtvina/cash/follow-amount.js';

export type Choice = 'overdue' | 'week' | 'all' | '';

/** What the form of a payment starts as before a customer is chosen. */
export function emptyForm(date: string): PayForm {
  return {
    customer: '',
    source: '',
    date,
    amount: '',
    currency: '',
    exchangeRate: '',
    invoices: {},
    orders: {},
    credits: {},
    referenceNo: '',
    referenceDate: '',
    payerName: '',
    mode: 'invoices',
  };
}

export interface PayData {
  readonly open: PayOpen | undefined;
  /** `open` was read for this view: a remembered answer may still count what a voucher made since has paid. */
  readonly fresh: boolean;
  /** Where the money can land: known before a customer is chosen. */
  readonly sources: readonly PaySource[];
  readonly preview: PayPreview | undefined;
  readonly failed: unknown;
  /** Rows of the form that no longer stand and were taken out: their ids. */
  readonly gone: readonly string[];
  /** The currency of the debts being paid. */
  readonly currency: string;
  /** The currency the money leaves in. */
  readonly sourceCurrency: string;
  readonly foreign: boolean;
  /** Which of "Quá hạn", "Đến hết tuần này", "Tất cả" the ticks came from; '' after a hand edit. */
  readonly choice: Choice;
  readonly choose: (choice: Choice) => void;
  readonly tick: (
    kind: 'invoices' | 'orders' | 'credits',
    id: string,
    amount: string | undefined,
  ) => void;
  readonly typeAmount: (amount: string) => void;
}

/**
 * The server's side of the payment form: what there is to pay, and what the ticks on screen would settle. Nothing owed or
 * lost is worked out here.
 */
export function usePayData(
  form: PayForm,
  onChange: (form: PayForm) => void,
  options: {
    readonly companyCurrency: string;
    readonly active: boolean;
    /** The invoices a typed amount goes to first; left out, those on the form (a draft's own). */
    readonly pinned?: readonly string[];
    /** Takes what the screen fills by itself (the day's rate), which is no edit of the person. */
    readonly onFill?: (form: PayForm) => void;
  },
): PayData {
  const { companyCurrency, active, onFill } = options;
  const api = useApiClient();
  const read = useListData<{ data: PayOpen }>(
    `sales/collect/open?customer=${encodeURIComponent(form.customer)}`,
    // Remembered, so the voucher just made opens with its sources and debts in hand.
    { active: active && Boolean(form.customer), remember: true },
  );
  const open = form.customer ? read.data?.data : undefined;
  const before = useListData<{ data: { sources: readonly PaySource[] } }>(
    'sales/collect/sources',
    { active: active && !form.customer, remember: true },
  );
  const sources = open?.sources ?? before.data?.data.sources ?? [];
  const currency = form.currency || open?.currencies[0] || companyCurrency;
  const sourceCurrency =
    sources.find((source) => source.id === form.source)?.currency ??
    companyCurrency;
  const latest = useRef(form);
  useEffect(() => {
    latest.current = form;
  });
  const [choice, setChoice] = useState<Choice>('week');
  // Only against figures just read: a remembered answer may not know a voucher made since.
  const settled =
    active && open && !read.loading && !read.error
      ? withoutSettled(form, open)
      : null;
  const [gone, setGone] = useState<readonly string[]>([]);
  const settledKey = settled?.gone.join(',') ?? '';
  // Kept while rendering: once the rows are out of the form there is nothing left to say which they were.
  if (settled && settledKey !== gone.join(',')) setGone(settled.gone);
  useEffect(() => {
    if (!settled) return;
    (onFill ?? onChange)(settled.form);
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- once per set of rows gone; the callbacks are new on every render
  }, [settledKey]);
  // The first bank account, else the cash; money paid back starts in the cash. A source chosen stays.
  const fallback =
    form.mode === 'refund'
      ? 'cash'
      : (sources.find((one) => one.id !== 'cash')?.id ?? sources[0]?.id);
  const needSource = active && !form.source && !open && sources.length > 0;
  useEffect(() => {
    if (!needSource || !fallback) return;
    (onFill ?? onChange)({ ...latest.current, source: fallback });
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- once per empty box; the callbacks are new on every render
  }, [needSource, fallback]);
  // A debt in another currency than the money: the day's rate fills the box until the person types one.
  const needRate = Boolean(open) && currency !== sourceCurrency;
  const rateMissing = needRate && !form.exchangeRate;
  useEffect(() => {
    if (!active || !rateMissing) return;
    const request = new AbortController();
    void api
      .request<{ data: { rate: number } }>({
        path: `purchasing/exchangeRate?${new URLSearchParams({
          from: currency,
          to: sourceCurrency,
          ...(latest.current.date ? { date: latest.current.date } : {}),
        }).toString()}`,
        signal: request.signal,
      })
      .then((answer) => {
        if (!answer.data.rate || latest.current.exchangeRate) return;
        const next = {
          ...latest.current,
          exchangeRate: String(answer.data.rate),
        };
        // The screen's own filling, not an edit of the person.
        (onFill ?? onChange)({ ...next, amount: amountOfRows(next) });
      })
      .catch(() => undefined);
    return () => request.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- asked once per pair of currencies; `onChange` is new on every render
  }, [api, active, rateMissing, currency, sourceCurrency]);

  const body = useSettled(
    JSON.stringify(
      active && form.customer && open
        ? {
            customer: form.customer,
            currency,
            allocations: allocationsOf(form),
            ...(form.source ? { source: form.source } : {}),
            ...(form.date ? { date: form.date } : {}),
          }
        : null,
    ),
  );
  const [preview, setPreview] = useState<{
    body: string;
    data?: PayPreview;
    error?: unknown;
  }>({ body: 'null' });
  useEffect(() => {
    if (body === 'null') return;
    const request = new AbortController();
    void api
      .request<{ data: PayPreview }>({
        path: 'sales/collect/preview',
        method: 'POST',
        json: JSON.parse(body) as unknown,
        signal: request.signal,
      })
      .then((answer) => setPreview({ body, data: answer.data }))
      .catch((error: unknown) => {
        if (!request.signal.aborted) setPreview({ body, error });
      });
    return () => request.abort();
  }, [api, body]);

  // The invoices the person is paying: the one the payment was opened from and those ticked by hand, or a draft's own.
  const chosenRef = useRef<string[] | null>(null);
  const chosenNow = (): string[] =>
    (chosenRef.current ??= [
      ...(options.pinned ?? Object.keys(latest.current.invoices)),
    ]);
  const asked = useRef(0);
  /** Lets the server spread a choice or an amount over the invoices, and ticks what it answers. */
  const spread = (
    ask: Record<string, unknown>,
    apply: (result: PayPreview, held: PayForm) => PayForm,
  ): void => {
    const turn = (asked.current += 1);
    void api
      .request<{ data: PayPreview }>({
        path: 'sales/collect/preview',
        method: 'POST',
        json: { customer: latest.current.customer, currency, ...ask },
      })
      .then((answer) => {
        if (turn === asked.current)
          onChange(apply(answer.data, latest.current));
      })
      .catch((error: unknown) => setPreview({ body, error }));
  };
  const invoicesOf = (result: PayPreview): Record<string, string> =>
    Object.fromEntries(
      result.allocations
        .filter((one) => one.type !== 'salesOrder')
        .map((one) => [one.id, plainNumber(one.amount)]),
    );

  return {
    open,
    fresh: Boolean(open) && !read.loading,
    sources,
    preview: body === 'null' ? undefined : preview.data,
    failed: read.error ?? preview.error,
    gone: form.customer ? gone : [],
    currency,
    sourceCurrency,
    foreign: currency !== companyCurrency,
    choice,
    choose: (next) => {
      setChoice(next);
      if (!next) return;
      chosenRef.current = [];
      spread({ select: next }, (result, held) => {
        const filled = {
          ...held,
          invoices: invoicesOf(result),
        };
        return { ...filled, amount: amountOfRows(filled) };
      });
    },
    tick: (kind, id, amount) => {
      asked.current += 1;
      setChoice('');
      if (kind === 'invoices') {
        const others = chosenNow().filter((one) => one !== id);
        chosenRef.current = amount === undefined ? others : [...others, id];
      }
      const rows = { ...latest.current[kind] };
      if (amount === undefined) delete rows[id];
      else rows[id] = amount;
      const next = { ...latest.current, [kind]: rows };
      onChange({ ...next, amount: amountOfRows(next) });
    },
    typeAmount: (amount) => {
      asked.current += 1;
      setChoice('');
      const held = latest.current;
      const next = { ...held, amount };
      onChange(next);
      latest.current = next;
      // Project edition: dtvina, the one order ticked takes the amount.
      if (followAmount(next, held.mode, onChange)) return;
      // Money ahead for orders is typed per order; an amount spreads over invoices only.
      if (held.mode !== 'invoices' || toNumber(amount) <= 0) return;
      const rate = held.exchangeRate ? toNumber(held.exchangeRate) : 0;
      const owed =
        (rate > 0 ? toNumber(amount) / rate : toNumber(amount)) +
        creditsTotal(held);
      // A typed amount never unticks them; one it does not reach stays ticked with nothing on it.
      const first = chosenNow().filter((id) => id in held.invoices);
      spread(
        { amount: Math.round(owed * 100) / 100, first },
        (result, now) => ({
          ...now,
          invoices: {
            ...Object.fromEntries(first.map((id) => [id, '0'])),
            ...invoicesOf(result),
          },
        }),
      );
    },
  };
}
