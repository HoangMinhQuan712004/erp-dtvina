import { dateText } from '../records.js';
import { rowsOf, str, sumOf, type AccountNode } from '../reports/shared.js';
import { addMonthsText } from './periods.js';
import type { RunEnv } from './sources.js';

/**
 * Kỳ hạn của các chỉ tiêu "ngắn hạn / dài hạn" (docs/design/accounting-fields/cach-lay-so.md mục 5), tính tại ngày báo cáo, trung tính giữa hai thông tư.
 *
 * Ba nguồn dữ liệu, chọn theo tài khoản:
 * - tài khoản có sổ thanh toán theo đối tượng (131, 331 và mọi tài khoản công ty đặt loại Phải thu / Phải trả): từng dòng sổ mang ngày đến hạn
 *   của chứng từ (hoá đơn theo từng kỳ trả) hoặc ngày dự kiến giao nhận của phiếu ứng trước (`partySplit`);
 * - tài khoản khác: lịch đến hạn (ngày, số tiền) khai trên tài khoản chi tiết (`scheduleSplit`), hoặc kỳ hạn gốc (`originalTermMonths`);
 * - dự phòng: kế thừa kỳ hạn của tài sản được dự phòng (`provisionFor`).
 * Cờ theo bản chất (`restrictedUse`, `liabilityClass`) không đổi theo thời gian.
 */
export interface AccountTerm {
  readonly id: string;
  readonly originalMonths: number | null;
  readonly restrictedUse: boolean;
  readonly liabilityClass: boolean;
  readonly provisionFor: string | null;
  /** `interest`, `investing` or `financing`: the line of the cash flow statement the payments of this account belong to. */
  readonly cashFlowRole: 'interest' | 'investing' | 'financing' | null;
  readonly schedule: readonly { due: string; amount: number }[];
}

const EMPTY: AccountTerm = {
  id: '',
  originalMonths: null,
  restrictedUse: false,
  liabilityClass: false,
  provisionFor: null,
  cashFlowRole: null,
  schedule: [],
};

/** The term data of every account that has any, read once per run. */
export function loadTerms(
  env: RunEnv,
): Promise<ReadonlyMap<string, AccountTerm>> {
  return env.once('accountTerms', async () => {
    env.statements += 2;
    const base = await rowsOf(
      env.ctx
        .knex('accounts')
        .select(
          'id',
          'original_term_months',
          'restricted_use',
          'liability_class',
          'provision_for',
          'cash_flow_role',
        )
        .where(function () {
          this.whereNotNull('original_term_months')
            .orWhere('restricted_use', true)
            .orWhere('liability_class', true)
            .orWhereNotNull('provision_for')
            .orWhereNotNull('cash_flow_role');
        }),
    );
    const schedules = await rowsOf(
      env.ctx
        .knex('account_term_schedules')
        .select('document_id', 'due_date', 'amount')
        .orderBy('due_date'),
    );
    const byAccount = new Map<string, { due: string; amount: number }[]>();
    for (const row of schedules) {
      const due = dateText(row.due_date);
      if (!due) continue;
      const list = byAccount.get(str(row.document_id)) ?? [];
      list.push({ due, amount: sumOf(row.amount) });
      byAccount.set(str(row.document_id), list);
    }
    const out = new Map<string, AccountTerm>();
    const ids = new Set<string>([
      ...base.map((row) => str(row.id)),
      ...byAccount.keys(),
    ]);
    const rows = new Map(base.map((row) => [str(row.id), row]));
    for (const id of ids) {
      const row = rows.get(id);
      const months = row?.original_term_months;
      out.set(id, {
        id,
        originalMonths:
          months === null || months === undefined ? null : Number(months),
        restrictedUse:
          (!!row && Number(row.restricted_use) === 1) ||
          row?.restricted_use === true,
        liabilityClass:
          (!!row && Number(row.liability_class) === 1) ||
          row?.liability_class === true,
        provisionFor: row?.provision_for ? str(row.provision_for) : null,
        cashFlowRole:
          row?.cash_flow_role === 'interest' ||
          row?.cash_flow_role === 'investing' ||
          row?.cash_flow_role === 'financing'
            ? row.cash_flow_role
            : null,
        schedule: byAccount.get(id) ?? [],
      });
    }
    return out;
  });
}

export const termOf = (
  terms: ReadonlyMap<string, AccountTerm>,
  id: string,
): AccountTerm => terms.get(id) ?? { ...EMPTY, id };

/** "Chu kỳ kinh doanh thông thường" (tháng) của Cài đặt kế toán; mặc định 12. */
export function cycleMonths(env: RunEnv): Promise<number> {
  return env.once('normalOperatingCycle', async () => {
    env.statements += 1;
    const row = await env.ctx
      .knex('account_settings')
      .first<Record<string, unknown> | undefined>(
        'normal_operating_cycle_months',
      );
    const months = Number(row?.normal_operating_cycle_months ?? 0);
    return Number.isFinite(months) && months >= 12 ? months : 12;
  });
}

/** The day after which a term is long: a year after the report date, or the normal operating cycle when the guidance says so and it is longer. */
export async function limitOf(
  env: RunEnv,
  asAt: string,
  cycle: boolean,
): Promise<string> {
  return addMonthsText(asAt, cycle ? await cycleMonths(env) : 12);
}

export interface Shares {
  readonly short: number;
  readonly long: number;
  /** What the data does not place: it stays on the line of the category of the account. */
  readonly rest: number;
}

/** A schedule against a balance: the part due within the limit, the part after it, and what no row of the schedule covers. */
export function scheduleSplit(
  schedule: readonly { due: string; amount: number }[],
  balance: number,
  limit: string,
): Shares {
  let near = 0;
  let far = 0;
  for (const row of schedule)
    if (row.due <= limit) near += row.amount;
    else far += row.amount;
  const short = Math.min(balance, near);
  const long = Math.min(balance - short, far);
  return { short, long, rest: Math.max(balance - short - long, 0) };
}

/** `pick` of a share by the line asked for. */
export const shareOf = (shares: Shares, part: 'short' | 'long'): number =>
  part === 'short' ? shares.short : shares.long;

export const numberStarts = (
  account: Pick<AccountNode, 'number'>,
  prefixes: readonly string[],
): boolean =>
  !!account.number && prefixes.some((n) => account.number!.startsWith(n));
