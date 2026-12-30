import { useApiClient } from '@nocobase/app-client';
import { useEffect, useRef, useState } from 'react';

import { useListData } from '#hooks/use-list-data';

import { useSettled } from '../shared-hooks.js';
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
} from './model.js';
import { followAmount } from '../../../project/dtvina/cash/follow-amount.js';

export type Choice = 'overdue' | 'week' | 'all' | '';

/** What the form of a payment starts as before a supplier is chosen. */
export function emptyForm(date: string): PayForm {
  return {
    supplier: '',
    source: '',
    date,
    amount: '',
    currency: '',
    exchangeRate: '',
    discount: '',
    invoices: {},
    orders: {},
    credits: {},
    referenceNo: '',
    referenceDate: '',
    payeeName: '',
    mode: 'invoices',
  };
}

export interface PayData {
  readonly open: PayOpen | undefined;
  /** `open` was read for this view, not remembered from before. */
  readonly fresh: boolean;
  readonly preview: PayPreview | undefined;
  readonly failed: unknown;
  /** Cash and the company's bank accounts; read before a supplier is chosen. */
  readonly sources: readonly PaySource[];
  /** The currency of the debts being paid. */
  readonly currency: string;
  /** The currency the money leaves in. */
  readonly sourceCurrency: string;
  readonly foreign: boolean;
  /** Which of "Quá hạn", "Đến hết tuần này", "Tất cả" the ticks came from; '' after a hand edit. */
  readonly choice: Choice;
  readonly choose: (choice: Choice) => void;
  readonly tick: (
    kind: 'invoices' | 'orders',
    id: string,
    amount: string | undefined,
  ) => void;
  /** `side` is the table on screen: money typed there spreads over invoices, never over orders paid ahead. */
  readonly typeAmount: (amount: string, side?: PayForm['mode']) => void;
  readonly typeDiscount: (discount: string) => void;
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
    /** A saved draft shows what it holds: an empty source stays empty, so that opening it changes nothing. */
    readonly keepSource?: boolean;
    /** Takes what the screen fills by itself (the day's rate), which is no edit of the person. */
    readonly onFill?: (form: PayForm) => void;
  },
): PayData {
  const { companyCurrency, active, keepSource, onFill } = options;
  const api = useApiClient();
  const read = useListData<{ data: PayOpen }>(
    `purchasing/pay/open?supplier=${encodeURIComponent(form.supplier)}`,
    // Remembered, so the voucher just made opens with its sources and debts in hand.
    { active: active && Boolean(form.supplier), remember: true },
  );
  const open = form.supplier ? read.data?.data : undefined;
  const currency = form.currency || open?.currencies[0] || companyCurrency;
  const listed = useListData<{ data: readonly PaySource[] }>(
    'purchasing/pay/sources',
    { active, remember: true },
  ).data?.data;
  const sources = open?.sources ?? listed ?? [];
  const sourceCurrency =
    sources.find((source) => source.id === form.source)?.currency ??
    companyCurrency;
  const latest = useRef(form);
  useEffect(() => {
    latest.current = form;
  });
  const [choice, setChoice] = useState<Choice>('week');
  // The source is chosen already when the screen opens: the company's first bank account, else cash.
  const wanted =
    active && !keepSource && !form.source && listed?.length
      ? (listed.find((one) => one.id !== 'cash')?.id ?? 'cash')
      : '';
  useEffect(() => {
    if (!wanted || latest.current.source) return;
    (onFill ?? onChange)({ ...latest.current, source: wanted });
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- filled once; `onChange` is new on every render
  }, [wanted]);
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
      active && form.supplier && open
        ? {
            supplier: form.supplier,
            currency,
            allocations: allocationsOf(form, open.invoices),
            ...(form.source ? { source: form.source } : {}),
            ...(form.date ? { date: form.date } : {}),
            ...(toNumber(form.discount) > 0
              ? { discount: toNumber(form.discount) }
              : {}),
            ...(creditsTotal(form) > 0 ? { offset: creditsTotal(form) } : {}),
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
        path: 'purchasing/pay/preview',
        method: 'POST',
        json: JSON.parse(body) as object,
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
        path: 'purchasing/pay/preview',
        method: 'POST',
        json: { supplier: latest.current.supplier, currency, ...ask },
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
        .filter((one) => one.type !== 'purchaseOrder')
        .map((one) => [one.id, plainNumber(one.amount)]),
    );

  return {
    open,
    fresh: Boolean(open) && !read.loading,
    preview: body === 'null' ? undefined : preview.data,
    failed: read.error ?? preview.error,
    sources,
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
          discount: '',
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
    typeAmount: (amount, side) => {
      asked.current += 1;
      setChoice('');
      const held = latest.current;
      const next = { ...held, amount };
      onChange(next);
      latest.current = next;
      // Project edition: dtvina, the one order ticked takes the amount.
      if (followAmount(next, side ?? held.mode, onChange)) return;
      // Money ahead for orders is typed per order; an amount spreads over invoices only.
      if ((side ?? held.mode) === 'orders' || toNumber(amount) <= 0) return;
      const rate = held.exchangeRate ? toNumber(held.exchangeRate) : 0;
      const ahead = Object.values(held.orders).reduce(
        (sum, value) => sum + toNumber(value),
        0,
      );
      const owed =
        (rate > 0 ? toNumber(amount) / rate : toNumber(amount)) +
        toNumber(held.discount) +
        creditsTotal(held) -
        ahead;
      // All of it goes to the orders ticked on the other side.
      if (owed <= 0) {
        onChange({
          ...next,
          invoices: Object.fromEntries(
            chosenNow()
              .filter((id) => id in held.invoices)
              .map((id) => [id, '0']),
          ),
        });
        return;
      }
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
    typeDiscount: (discount) => {
      asked.current += 1;
      const next = { ...latest.current, discount };
      onChange({ ...next, amount: amountOfRows(next) });
    },
  };
}
