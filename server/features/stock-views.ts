import type { Closed } from './closed.js';

/** The stock figures without what Kế toán owns: which account a thing posts to, and the entries a close rewrites. */

/** The panel of an item or a warehouse. */
export function withoutAccounts<T extends { readonly company: object }>(
  panel: T,
): T {
  return {
    ...panel,
    company: {
      ...panel.company,
      itemWiseAccounts: false,
      defaultInventoryAccount: null,
    },
    stockAccount: null,
  };
}

/** The preview of a month's price close. */
export function withoutPeriodEntries<
  T extends {
    readonly entries: readonly unknown[];
    readonly topChanges: readonly object[];
    readonly factors: readonly object[];
  },
>(view: T): T {
  const blank = (rows: readonly object[]) =>
    rows.map((row) => ({ ...row, stockAccountNumber: null }));
  return {
    ...view,
    entries: [],
    topChanges: blank(view.topChanges),
    factors: blank(view.factors),
  };
}

/** The detail book of an item without the stock account and the accounts opposite it. */
export function withoutBookAccounts<
  T extends {
    readonly account: unknown;
    readonly lines: readonly { readonly counterAccounts: string }[];
  },
>(book: T): T {
  return {
    ...book,
    account: null,
    lines: book.lines.map((line) => ({ ...line, counterAccounts: '' })),
  };
}

/** The home of Kho: no account beside a group's value, and no split by group while Nhóm hàng is off. */
export function withoutHomeParts<
  T extends {
    readonly value?:
      | { readonly groups: readonly { readonly accounts: readonly string[] }[] }
      | null
      | undefined;
  },
>(home: T, off: Closed): T {
  if (!home.value) return home;
  return {
    ...home,
    value: {
      ...home.value,
      groups: off.has('itemGroup')
        ? []
        : off.has('accounting')
          ? home.value.groups.map((group) => ({ ...group, accounts: [] }))
          : home.value.groups,
    },
  };
}
