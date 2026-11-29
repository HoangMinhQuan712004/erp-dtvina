/* eslint-disable react-refresh/only-export-components -- the hooks and the strips that use them are one piece */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';

import { formatAmount } from '../../pages/catalogs/form-model.js';
import { useDimensions } from '../../pages/accounting/dimensions/use-dimensions.js';
import { useRoutePaths } from '../../pages/accounting/home/use-route-paths.js';

/**
 * What the server says of a budget a voucher goes over (B18): the `data` of a posting warning and the `metadata` of the refusal
 * `ACCOUNTING_BUDGET_EXCEEDED` are the same record. The sentences are built here from it, in the person's language; the server's own
 * English sentence is never shown.
 */
export interface BudgetExcess {
  readonly kind?: string;
  readonly budget?: string;
  readonly budgetNumber?: string;
  readonly account?: string;
  readonly accountLabel?: string;
  readonly against?: string;
  readonly value?: string;
  readonly valueLabel?: string;
  readonly budgetAmount?: number;
  readonly exceededBy?: number;
  readonly action?: string | null;
}

/** The record of a refusal or a warning as the screen reads it, whatever is missing from it left out. */
export function excessOf(data: unknown): BudgetExcess | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const found = data as Record<string, unknown>;
  if (typeof found.budget !== 'string' && typeof found.budgetNumber !== 'string')
    return undefined;
  return found;
}

const known = new Map<string, string>();

/** The number of a budget from its id: `undefined` while it is read, `''` when it cannot be (never the id). */
export function useBudgetNumber(id: string | undefined): string | undefined {
  const api = useApiClient();
  const [fetched, setFetched] = useState<Readonly<Record<string, string>>>({});
  useEffect(() => {
    let live = true;
    if (!id || known.has(id)) return undefined;
    void api
      .request<{ data: { number?: string } }>({
        path: `documents/budget/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        const found = typeof data.number === 'string' ? data.number : '';
        known.set(id, found);
        if (live) setFetched((was) => ({ ...was, [id]: found }));
      })
      .catch(() => live && setFetched((was) => ({ ...was, [id]: '' })));
    return () => {
      live = false;
    };
  }, [api, id]);
  return id ? (known.get(id) ?? fetched[id]) : '';
}

/** The address of a budget's drawer, or `undefined` when the person may not open budgets. */
export function useBudgetAddress(): (id: string) => string | undefined {
  const list = useRoutePaths(['accountingBudgets']).get('accountingBudgets');
  return useCallback(
    (id: string) => (list ? `${list}/${encodeURIComponent(id)}` : undefined),
    [list],
  );
}

/** The link that opens a budget by its number. The number is the server's; the id stays in the address. */
export function BudgetLink({
  id,
  number,
  label,
  className,
}: {
  readonly id: string;
  /** The number the page knows; left out, it is read. */
  readonly number?: string;
  /** What the link says, from the number. Left out, the number alone. */
  readonly label?: (number: string) => string;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const address = useBudgetAddress();
  const read = useBudgetNumber(number ? undefined : id);
  const shown = number || read;
  const to = address(id);
  if (!to) return null;
  if (shown === undefined)
    return (
      <span
        data-slot='budget-link-pending'
        aria-hidden
        className='inline-block h-4 w-24 animate-pulse rounded bg-muted align-middle'
      />
    );
  const text = shown || t('accounting.budget.title');
  return (
    <Link
      to={to}
      data-slot='budget-link'
      className={
        className ??
        'inline-flex items-center font-medium break-words text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11'
      }
    >
      {label ? label(text) : text}
    </Link>
  );
}

/** The sentence of one excess ("Ngân sách NS-… của tài khoản … theo bộ phận … là …"), from the server's record. */
export function useBudgetSentence(): (data: BudgetExcess) => string {
  const { t, i18n } = useTranslation();
  const { active } = useDimensions();
  return useCallback(
    (data: BudgetExcess): string => {
      const money = (value: number | undefined) =>
        formatAmount(String(value ?? 0), i18n.language);
      const slot = /^dimension([1-5])$/u.exec(data.against ?? '');
      const against = slot
        ? (active
            .find((item) => item.slot === Number(slot[1]))
            ?.label.toLocaleLowerCase() ?? t('accounting.budgetNotice.against.dimension'))
        : t(
            data.against === 'project'
              ? 'accounting.budgetNotice.against.project'
              : 'accounting.budgetNotice.against.costCenter',
          );
      const kind = ['annual', 'monthly', 'cumulativeAnnual', 'cumulativeMonthly'].includes(
        data.kind ?? '',
      )
        ? (data.kind as string)
        : 'annual';
      return t(`accounting.budgetNotice.sentence.${kind}`, {
        number: data.budgetNumber ?? '',
        account: data.accountLabel ?? '',
        against,
        value: data.valueLabel ?? '',
        limit: money(data.budgetAmount),
        excess: money(data.exceededBy),
      });
    },
    [t, i18n.language, active],
  );
}

/** One excess as a line: its sentence and the link that opens its budget. */
export function BudgetExcessLine({
  data,
  note,
}: {
  readonly data: BudgetExcess;
  readonly note?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const sentence = useBudgetSentence();
  return (
    <span data-slot='budget-excess' className='flex flex-col gap-1'>
      <span className='break-words'>{sentence(data)}</span>
      {note && data.action === 'stop' ? (
        <span className='text-muted-foreground'>
          {t('accounting.budgetNotice.exceptionRole')}
        </span>
      ) : null}
      {data.budget ? (
        <BudgetLink
          id={data.budget}
          number={data.budgetNumber}
          label={(number) => t('accounting.budgetNotice.openBudget', { number })}
        />
      ) : null}
    </span>
  );
}

/** The warnings the posting of a voucher kept (`GET accounting/postingWarnings`): the budgets it went over and let through. */
export function usePostingBudgetWarnings(
  voucherType: string,
  voucherId: string,
  enabled: boolean,
  version?: unknown,
): readonly BudgetExcess[] {
  const api = useApiClient();
  const [list, setList] = useState<readonly BudgetExcess[]>([]);
  useEffect(() => {
    let live = true;
    if (!enabled) return undefined;
    void api
      .request<{
        data: { kind: string; data: Record<string, unknown> | null }[];
      }>({
        path: 'accounting/postingWarnings',
        query: { voucherType, voucherId },
      })
      .then(({ data }) => {
        if (!live) return;
        setList(
          data.flatMap((row) => {
            const found = row.kind === 'budget' ? excessOf(row.data) : undefined;
            return found ? [found] : [];
          }),
        );
      })
      // The strip is advice: a voucher whose warnings cannot be read is shown without it.
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [api, voucherType, voucherId, enabled, version]);
  return enabled ? list : [];
}

/** The dải (strip) of an approved voucher that went over a budget: it did not block, and says which budget, by how much. */
export function BudgetWarningStrip({
  voucherType,
  voucherId,
  approved,
  version,
}: {
  readonly voucherType: string;
  readonly voucherId: string;
  readonly approved: boolean;
  /** Changes when the record is read again (an approval, a cancel). */
  readonly version?: unknown;
}): ReactElement | null {
  const { t } = useTranslation();
  const warnings = usePostingBudgetWarnings(voucherType, voucherId, approved, version);
  if (!warnings.length) return null;
  return (
    <Alert data-slot='budget-warning-strip' role='status'>
      <TriangleAlert />
      <AlertTitle>
        {warnings.length === 1
          ? t('accounting.budgetNotice.warningTitle')
          : t('accounting.budgetNotice.warningTitleMany', { count: warnings.length })}
      </AlertTitle>
      <AlertDescription>
        <ul className='mt-1 flex flex-col gap-2'>
          {warnings.map((item, index) => (
            <li key={`${item.budget ?? ''}-${item.kind ?? ''}-${index}`}>
              <BudgetExcessLine data={item} note />
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** What approving would let through (`preview` → `warnings`), as lines for the question before posting. */
export function useBudgetPreviewWarnings(): (
  voucherType: string,
  voucherId: string,
) => Promise<readonly ReactNode[]> {
  const api = useApiClient();
  return useCallback(
    async (voucherType, voucherId) => {
      try {
        const { data } = await api.request<{
          data: { warnings?: { kind: string; data: Record<string, unknown> }[] };
        }>({
          path: `accounting/ledger/preview/${encodeURIComponent(voucherType)}/${encodeURIComponent(voucherId)}`,
        });
        return (data.warnings ?? []).flatMap((row, index) => {
          const found = row.kind === 'budget' ? excessOf(row.data) : undefined;
          return found ? [<BudgetExcessLine key={index} data={found} note />] : [];
        });
      } catch {
        // The cautions are only advice: the question is asked without them.
        return [];
      }
    },
    [api],
  );
}

// ---- The refusal of an approval, kept where the voucher's drawer can draw it.

type Block = { readonly key: string; readonly data: BudgetExcess };
let blocks: readonly Block[] = [];
const listeners = new Set<() => void>();
const emit = (): void => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The refusal `ACCOUNTING_BUDGET_EXCEEDED` of a step on a voucher: its drawer shows it until the voucher changes. */
export function reportBudgetBlock(
  voucherType: string,
  voucherId: string,
  metadata: unknown,
): boolean {
  const data = excessOf(metadata);
  if (!data) return false;
  blocks = [
    ...blocks.filter((item) => item.key !== `${voucherType}:${voucherId}`),
    { key: `${voucherType}:${voucherId}`, data },
  ];
  emit();
  return true;
}

export function clearBudgetBlock(voucherType: string, voucherId: string): void {
  if (!blocks.some((item) => item.key === `${voucherType}:${voucherId}`)) return;
  blocks = blocks.filter((item) => item.key !== `${voucherType}:${voucherId}`);
  emit();
}

/** The strip of an approval the budget refused: the sentence from the server's record, and the link to the budget. */
export function BudgetBlockStrip({
  voucherType,
  voucherId,
}: {
  readonly voucherType: string;
  readonly voucherId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const all = useSyncExternalStore(subscribe, () => blocks);
  const found = useMemo(
    () => all.find((item) => item.key === `${voucherType}:${voucherId}`),
    [all, voucherType, voucherId],
  );
  if (!found) return null;
  return (
    <Alert variant='destructive' data-slot='budget-block-strip' role='alert'>
      <CircleAlert />
      <AlertTitle>{t('accounting.budgetNotice.blockedTitle')}</AlertTitle>
      <AlertDescription>
        <BudgetExcessLine data={found.data} />
      </AlertDescription>
    </Alert>
  );
}

/** The two strips a voucher can carry for a budget: the refusal of its approval, and what an approved one let through. */
export function BudgetNotices({
  voucherType,
  voucherId,
  approved,
  version,
  bare,
}: {
  readonly voucherType: string;
  readonly voucherId: string;
  readonly approved: boolean;
  readonly version?: unknown;
  /** The strips go into a grid the screen already has (the invoice's), not into a box of their own. */
  readonly bare?: boolean;
}): ReactElement {
  const strips = (
    <>
      <BudgetBlockStrip voucherType={voucherType} voucherId={voucherId} />
      <BudgetWarningStrip
        voucherType={voucherType}
        voucherId={voucherId}
        approved={approved}
        version={version}
      />
    </>
  );
  return bare ? (
    strips
  ) : (
    <div className='mb-4 grid gap-3 empty:hidden' data-slot='budget-notices'>
      {strips}
    </div>
  );
}
