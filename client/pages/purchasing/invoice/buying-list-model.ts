import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/** What `GET purchasing/buyingLists/new` answers. */
interface NewAnswer {
  readonly data: {
    readonly canCreate: boolean;
    readonly reason: string | null;
    readonly message: string | null;
  };
}

/**
 * Whether the person may make a sheet: without the right to see identity numbers the server refuses, and the main button is
 * locked with the reason the API gives (the screen does not guess it). Asked only while a sheet is being made.
 */
export function useBuyingListLock(active: boolean): {
  readonly locked: boolean;
  /** The server's code for the refusal (the screen words it itself). */
  readonly reason: string;
} {
  const api = useApiClient();
  const [answer, setAnswer] = useState<NewAnswer['data']>();
  useEffect(() => {
    if (!active || answer) return;
    let live = true;
    void api
      .request<NewAnswer>({ path: 'purchasing/buyingLists/new' })
      .then((reply) => {
        if (live) setAnswer(reply.data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [active, answer, api]);
  return {
    locked: active && answer?.canCreate === false,
    reason: answer?.reason ?? '',
  };
}

/** What the reminder names (the server's `cashDetail`). */
export interface CashDetail {
  readonly seller: string;
  readonly date: string;
  readonly dayTotal: number;
  readonly thisAmount: number;
  readonly others: readonly {
    readonly id: string;
    readonly number: string;
    readonly amount: number;
  }[];
  readonly costs: number;
}

/**
 * Whether the saved sheet carries the cash reminder, and the people and sums behind it (the server works both out at every
 * save, from what that seller was bought from that day). The invoice record does not carry them, so they are read from the
 * sheet's own endpoint, again after each save. `detail` is empty for a person who may not read money.
 */
export function useCashWarning(
  recordId: string | undefined,
  version: unknown,
  active: boolean,
): { readonly warned: boolean; readonly detail: CashDetail | null } {
  const api = useApiClient();
  const [answer, setAnswer] = useState<{
    warned: boolean;
    detail: CashDetail | null;
  }>({ warned: false, detail: null });
  useEffect(() => {
    if (!active || !recordId) return;
    let live = true;
    void api
      .request<{
        data: { cashWarning?: boolean; cashDetail?: CashDetail | null };
      }>({
        path: `purchasing/buyingLists/${encodeURIComponent(recordId)}`,
      })
      .then((reply) => {
        if (live)
          setAnswer({
            warned: Boolean(reply.data.cashWarning),
            detail: reply.data.cashDetail ?? null,
          });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [active, api, recordId, version]);
  return active && recordId ? answer : { warned: false, detail: null };
}
