import type { DatabaseConnection } from '@nocobase/db';

import type { NumberingService } from '../numbering/service.js';

/**
 * The numbers of lots and serial numbers the system makes (a receipt that names none) come from the document numbering page, types `batch`
 * (LO) and `serialNo` (SR), like every other number or code (.agents/rules/numbering.md, "One numbering for the whole application"). The
 * stock code runs below the document layer and has no container, so the provider hands the service over once at boot.
 */
let service: NumberingService | undefined;

export function useLotNumbering(next: NumberingService | undefined): void {
  service = next;
}

export type LotNumberType = 'batch' | 'serialNo';

/**
 * Inside the posting's transaction: the next number of the pattern in force, taken past `taken` (a name the item already holds, typed by
 * hand). Null when no numbering is wired or the type has no pattern that applies.
 */
export async function issueLotNumber(
  tx: DatabaseConnection,
  type: LotNumberType,
  itemCode: string,
  taken: (name: string) => Promise<boolean>,
): Promise<string | null> {
  if (!service) return null;
  // The item goes in as the record's value, so a pattern an administrator limits to one item applies.
  const plan = await service.plan(type, { itemCode }, tx);
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const { number } = await service.issueReserved(tx, plan);
    if (!(await taken(number))) return number;
  }
  return null;
}

/** The number the next lot or serial gets, read only (the counter is not raised); null when the pattern needs a unit or none applies. */
export async function peekLotNumber(type: LotNumberType): Promise<string | null> {
  if (!service) return null;
  try {
    const plan = await service.plan(type, {});
    return (await service.nextNumbers(plan.series.id, { count: 1 }))[0] ?? null;
  } catch {
    return null;
  }
}

/** The pattern in force, for the link "Đổi mẫu số ở Đánh số chứng từ". */
export async function lotPatternId(type: LotNumberType): Promise<string | null> {
  if (!service) return null;
  try {
    return (await service.plan(type, {})).series.id;
  } catch {
    return null;
  }
}
