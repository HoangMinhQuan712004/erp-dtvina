/**
 * A receipt from outside refused because a line has no price (`server/stock/entry.ts`), typed by someone who sees no
 * price: the server names the price box, which that person does not have, so the sentence goes on the item of the line.
 */
export interface NoCost {
  readonly item: string;
  /** The line, from 0. */
  readonly at: number;
}

export function noCostOf(error: unknown): NoCost | undefined {
  const found = error as {
    reason?: string;
    payload?: {
      error?: {
        metadata?: { item?: unknown; location?: { row?: unknown } };
      };
    };
  } | null;
  if (found?.reason !== 'ACCOUNTING_STOCK_RECEIPT_PRICE') return undefined;
  const metadata = found.payload?.error?.metadata;
  return {
    item: typeof metadata?.item === 'string' ? metadata.item : '',
    at: Math.max(Number(metadata?.location?.row ?? 1) - 1, 0),
  };
}

export const noCostErrors = (
  found: NoCost,
  sentence: string,
): Record<string, string> => ({
  [`lines.items.${found.at}.itemCode`]: sentence,
});
