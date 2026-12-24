import { useFeatureOff } from '#lib/features';
import { companyToday } from '#lib/company-day';
import { refusalData } from '#lib/refusal-metadata';
import { DimensionsFold } from '../dimensions/dimensions-fold.js';
import { ExtraCell } from '../dimensions/extra-cell.js';
import {
  useDimensionDefaults,
  useDimensions,
} from '../dimensions/use-dimensions.js';
import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CircleAlert,
  CircleHelp,
  ClipboardPaste,
  FilePlus2,
  Loader2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Outlet } from 'react-router';
import { cn } from 'cn';

import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { FrozenDateNote } from '#components/accounting-document/frozen-date';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocField,
  DocLines,
  DocSection,
  useOpenRowControl,
  EDIT_CARD_BELOW_PX,
  numberInputProps,
  type DocDetail,
  type DocLineColumn,
} from '#components/document-form';
import { ConfirmDialog } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { TaskProgress } from '#components/task-progress';
import { TouchSwitch } from '#components/touch-switch';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';

import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { CATALOG_ICONS } from '../../catalogs/config.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { useRoutePaths } from '../home/use-route-paths.js';
import { PasteDialog } from './paste-dialog.js';
import { Results } from './results.js';
import {
  amountOf,
  bodyOf,
  cellOf,
  filledRows,
  missingOf,
  partyCatalog,
  settle,
  sourceOf,
  startOf,
  totalOf,
  type Created,
  type Failed,
  type Head,
  type InvoiceType,
  type Missing,
  type RowResult,
} from './model.js';

/**
 * Công nợ đầu kỳ (docs/design/accounting-ui.md 7.5, accounting-fields/so-va-thanh-toan.md 7.1 and 7.2, ERPNext's Opening Invoice
 * Creation Tool): the debts that stand on the day the books begin, one row each, made into approved invoices that sit on the
 * temporary opening account. It is a document frame like the others: the three cells of the head on one row (what kind, whether a
 * party that is not yet in the lists is made on the way, the cost centre of every row that names none), the rows as the frame's
 * editable lines, the sticky bar with the count, the sum and the one main button. "Tạo N hoá đơn" never goes grey without a
 * word: with no complete row it says "Thêm dòng" and goes to the first cell to fill; with an incomplete row it turns the bar red
 * and says which row lacks what (ERPNext checks every row before it makes any, so nothing is made until they are filled). Fewer
 * than 50 rows answer at once, more run in the background and show their progress; what was made leaves the table and is listed,
 * what failed stays with its reason on its row.
 */

/** Fifty rows or more are made in the background (the server's `OPENING_BACKGROUND_FROM`). */
export const BACKGROUND_FROM = 50;

const todayText = (): string => companyToday();

interface Summary {
  readonly temporaryOpeningAccount: {
    readonly id: string;
    readonly number: string | null;
    readonly name: string;
  } | null;
  readonly sales: { readonly invoices: number; readonly outstanding: number };
  readonly purchase: {
    readonly invoices: number;
    readonly outstanding: number;
  };
  /** Debit minus credit still on the temporary account; it has to be 0 once every opening balance is entered. */
  readonly temporaryBalance: {
    readonly debit: number;
    readonly credit: number;
    readonly balance: number;
  } | null;
}

interface Made {
  readonly mode: 'now' | 'background';
  readonly total: number;
  readonly created?: number;
  readonly failed?: number;
  readonly results?: readonly RowResult[];
  readonly runId?: string;
}

interface Run {
  readonly id: string;
  readonly status: 'queued' | 'running' | 'done';
  readonly total: number;
  readonly done: number;
  readonly failed: number;
  readonly results: readonly RowResult[];
}

const reasonOf = (error: unknown): string | undefined =>
  (error as { reason?: string } | null)?.reason;

let counter = 0;
const fresh = (values: Readonly<Record<string, string>>): LineDraft => {
  counter += 1;
  return { key: `opening-row-${counter}`, values };
};

/** A cell that lacks what the row needs (or that the server refused). */
const INVALID = 'border-destructive ring-destructive/30 ring-2';

/** What one row of a debt carries: nothing of the books. */
const debtsBody = (rows: readonly LineDraft[]) => ({
  invoices: rows.map(({ values: v }) => ({
    party: v.party ?? '',
    outstandingAmount: amountOf(v.outstandingAmount) ?? 0,
    ...(v.postingDate ? { postingDate: v.postingDate } : {}),
    ...(v.dueDate ? { dueDate: v.dueDate } : {}),
    ...(v.invoiceNumber?.trim()
      ? { invoiceNumber: v.invoiceNumber.trim() }
      : {}),
    ...(v.supplierInvoiceDate
      ? { supplierInvoiceDate: v.supplierInvoiceDate }
      : {}),
  })),
});

/** Rows of one request of `POST /<side>/openingDebts`; a longer table is sent in parts the person never sees. */
const DEBT_ROWS = 49;

/** The page and the endpoint of each side's own "Công nợ đầu kỳ". */
const DEBTS: Readonly<
  Record<InvoiceType, { readonly route: string; readonly path: string }>
> = {
  sales: { route: 'salesOpeningDebts', path: 'sales/openingDebts' },
  purchase: {
    route: 'purchasingOpeningDebts',
    path: 'purchasing/openingDebts',
  },
};

export function OpeningInvoicesPage({
  debts,
}: {
  /**
   * The same table as "Công nợ đầu kỳ" of Mua hàng (`purchase`) or Bán hàng (`sales`), open with Kế toán off: the debts of
   * that side only, without accounts, cost centres, dimensions or the summary of the books.
   */
  readonly debts?: InvoiceType;
} = {}): ReactElement {
  const plain = debts !== undefined;
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const controls = useAccountingControls();
  const today = useMemo(() => todayText(), []);
  const [head, setHead] = useState<Head>({
    invoiceType: debts ?? 'sales',
    createMissingParty: false,
    costCenter: '',
    supplierGroup: '',
  });
  const { active: allDimensions } = useDimensions();
  const noForeign = useFeatureOff('foreignCurrency');
  const dimensions = plain ? [] : allDimensions;
  const [rows, setRows] = useState<readonly LineDraft[]>(() => [
    fresh(startOf(todayText())),
  ]);
  const [failed, setFailed] = useState<readonly Failed[]>([]);
  const [created, setCreated] = useState<readonly Created[]>([]);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<{
    readonly id: string;
    readonly total: number;
    readonly done: number;
  }>();
  const [refusal, setRefusal] = useState<string>();
  const [pasting, setPasting] = useState(false);
  const [asking, setAsking] = useState<InvoiceType>();
  // Set by the first press of "Tạo" with a row that lacks something; from then on the red bar and the red cells follow the rows.
  const [attempted, setAttempted] = useState(false);
  // Held outside the page: choosing a line or moving the panel does not draw the page (doc-lines.tsx, `OpenRowControl`).
  const openRow = useOpenRowControl();
  const [column, setColumn] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const sentRef = useRef<readonly LineDraft[]>([]);
  const headRef = useRef(head);
  useEffect(() => {
    headRef.current = head;
  });
  useEffect(() => {
    if (!column || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => setWidth(column.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    return () => observer.disconnect();
  }, [column]);
  const layout: 'table' | 'card' =
    width === 0 || width >= EDIT_CARD_BELOW_PX ? 'table' : 'card';
  // A purchase table has a sixth column; below 68rem of pane it would not fit beside the others, so that date joins the strip.
  const dateColumn = width === 0 || width >= 1088;

  const summary = useListData<{ data: Summary }>(
    'accounting/openingInvoices/summary',
    { active: !plain },
  );
  const routeName = debts ? DEBTS[debts].route : 'accountingOpeningInvoices';
  const paths = useRoutePaths([routeName]);
  const ownPath = paths.get(routeName);

  const typed = filledRows(rows);
  const total = totalOf(typed);
  const money = (value: number) => formatAmount(String(value), i18n.language);
  const purchase = head.invoiceType === 'purchase';
  const locked = busy || run !== undefined;
  const kindKey = purchase ? 'purchaseInvoice' : 'salesInvoice';
  const setExtra = (name: string, value: string): void =>
    setHead((current) => ({
      ...current,
      extra: { ...current.extra, [name]: value },
    }));
  useDimensionDefaults({
    isNew: true,
    values: head.extra ?? {},
    hasCell: () => true,
    set: setExtra,
  });

  // The rows that hold something and lack the party or the figure, by the position they have on the table.
  const incomplete = useMemo(
    () =>
      rows.flatMap((row, index) => {
        if (!filledRows([row]).length) return [];
        const lacks = missingOf(row, head.createMissingParty);
        return lacks.length ? [{ row, position: index + 1, lacks }] : [];
      }),
    [head.createMissingParty, rows],
  );
  const complete = typed.length - incomplete.length;
  const lacksOf = (key: string): readonly Missing[] =>
    attempted
      ? (incomplete.find((item) => item.row.key === key)?.lacks ?? [])
      : [];

  // A row that is still in the table and was refused shows why on its cell until the person changes that row.
  const refused = useMemo(() => {
    const byKey = new Map(failed.map((item) => [item.key, item] as const));
    const problems: Record<string, { cell: string; message: string }> = {};
    rows.forEach((row) => {
      const item = byKey.get(row.key);
      if (!item) return;
      problems[row.key] = {
        cell:
          cellOf(item.field) ??
          (head.createMissingParty ? 'partyName' : 'party'),
        message: t(`docs.errors.${item.reason}`, {
          defaultValue: item.message,
        }),
      };
    });
    return problems;
  }, [failed, head.createMissingParty, rows, t]);

  // The frame numbers a refused row by the place it has in the table now (the rows that were made have left it, so the number
  // the server answered with is not the one the person counts); a row the person deleted is not listed.
  const placedFailures = useMemo(
    () =>
      failed.flatMap((item) => {
        const index = rows.findIndex((row) => row.key === item.key);
        return index < 0 ? [] : [{ ...item, position: index + 1 }];
      }),
    [failed, rows],
  );

  /** Brings a row into view and puts the cursor on its cell that holds the reason, or else on its first empty cell. */
  function goToRow(key: string, cell?: string): void {
    const row = document.querySelector<HTMLElement>(
      `[data-doc-row="${CSS.escape(key)}"]`,
    );
    if (!row) return;
    row.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    const target =
      (cell
        ? row.querySelector<HTMLElement>(
            `[data-opening-cell="${cell}"] input, [data-opening-cell="${cell}"] button`,
          )
        : null) ??
      row.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      row.querySelector<HTMLElement>('input, button');
    target?.focus({ preventScroll: true });
  }

  /** The first cell of an incomplete row that wants filling. */
  const cellToFix = (item: { readonly lacks: readonly Missing[] }): string =>
    item.lacks[0] === 'party'
      ? head.createMissingParty
        ? 'partyName'
        : 'party'
      : 'outstandingAmount';

  const dirty = typed.length > 0;
  usePageLeave(dirty && !busy, busy, () => {
    setRows([]);
  });

  const changeRows = useCallback(
    (next: readonly LineDraft[]) => {
      // A row the person changes is no longer the row the server refused.
      setFailed((current) =>
        current.filter((item) => {
          const before = rows.find((row) => row.key === item.key);
          const after = next.find((row) => row.key === item.key);
          return (
            before !== undefined &&
            after !== undefined &&
            JSON.stringify(before.values) === JSON.stringify(after.values)
          );
        }),
      );
      setRows(next);
    },
    [rows],
  );
  const setCell = (row: LineDraft, name: string, value: string): void =>
    changeRows(
      rows.map((item) =>
        item.key === row.key
          ? { ...item, values: { ...item.values, [name]: value } }
          : item,
      ),
    );

  function chooseType(next: InvoiceType) {
    if (next === head.invoiceType) return;
    if (typed.length > 0) {
      setAsking(next);
      return;
    }
    switchType(next);
  }
  function switchType(next: InvoiceType) {
    setHead({ ...head, invoiceType: next, supplierGroup: '' });
    setRows([fresh(startOf(today))]);
    setFailed([]);
    setRefusal(undefined);
    setAsking(undefined);
    setAttempted(false);
  }

  /** Puts what an answer says onto the table: what was made leaves it, what was refused stays with its reason. */
  const apply = useCallback(
    (results: readonly RowResult[]) => {
      const sent = sentRef.current;
      const settled = settle(sent, results, headRef.current.invoiceType);
      const gone = new Set(
        settled.created.map((item) => sent[item.row - 1]?.key ?? ''),
      );
      const left = rows.filter((row) => !gone.has(row.key));
      setRows(left.length ? left : [fresh(startOf(today))]);
      setFailed(settled.failed);
      setCreated((list) => [...list, ...settled.created]);
      if (settled.created.length)
        announceDataChange({
          scopes: [
            'documents/salesInvoice',
            'documents/purchaseInvoice',
            'accounting/openingInvoices',
          ],
        });
    },
    [rows, today],
  );
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });

  // The background run: read its progress until it is done, then the table settles as it does for a quick answer.
  const runId = run?.id;
  useEffect(() => {
    if (!runId) return;
    let stopped = false;
    const timer = window.setInterval(() => {
      void api
        .request<{ data: Run }>({
          path: `accounting/openingInvoices/runs/${encodeURIComponent(runId)}`,
        })
        .then(({ data }) => {
          if (stopped) return;
          setRun({ id: runId, total: data.total, done: data.done });
          if (data.status !== 'done') return;
          stopped = true;
          window.clearInterval(timer);
          applyRef.current(data.results);
          setRun(undefined);
          setBusy(false);
        })
        .catch(() => {
          // A lost answer is read again on the next tick.
        });
    }, 1500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [api, runId]);

  async function create() {
    if (busy) return;
    // Nothing to make yet: the button leads to the cell to fill, it does not sit grey.
    if (typed.length === 0) {
      const first = rows[0];
      if (!first) setRows([fresh(startOf(today))]);
      else goToRow(first.key, head.createMissingParty ? 'partyName' : 'party');
      return;
    }
    // ERPNext checks every row before it makes one (`get_invoices`): a row that lacks something is shown, nothing is made.
    if (incomplete.length) {
      setAttempted(true);
      const [firstMissing] = incomplete;
      if (firstMissing) goToRow(firstMissing.row.key, cellToFix(firstMissing));
      return;
    }
    const sent = typed;
    sentRef.current = sent;
    if (debts) {
      await createDebts(sent, DEBTS[debts].path);
      return;
    }
    const body = bodyOf(headRef.current, sent);
    const path = 'accounting/openingInvoices';
    setBusy(true);
    setRefusal(undefined);
    setAttempted(false);
    try {
      const answer = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: Made }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!answer) {
        setBusy(false);
        return;
      }
      if (answer.mode === 'background' && answer.runId) {
        setRun({ id: answer.runId, total: answer.total, done: 0 });
        return;
      }
      apply(answer.results ?? []);
      setBusy(false);
    } catch (error) {
      settleSubmission(submission, error);
      const reason = reasonOf(error);
      setRefusal(
        t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t('accountingOpening.createFailed'),
        }),
      );
      setBusy(false);
    }
  }

  /** The debts of one side, in parts of what one request takes; a part that fails leaves its rows on the table. */
  async function createDebts(sent: readonly LineDraft[], path: string) {
    const results: RowResult[] = [];
    setBusy(true);
    setRefusal(undefined);
    setAttempted(false);
    try {
      for (let start = 0; start < sent.length; start += DEBT_ROWS) {
        const body = debtsBody(sent.slice(start, start + DEBT_ROWS));
        const answer = await submission.run({ path, body }, (key, signal) =>
          api
            .request<{ data: { results?: readonly RowResult[] } }>({
              path,
              method: 'POST',
              json: body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data),
        );
        if (!answer) break;
        results.push(
          ...(answer.results ?? []).map((result) => ({
            ...result,
            row: result.row + start,
          })),
        );
      }
    } catch (error) {
      settleSubmission(submission, error);
      setRefusal(
        t(`docs.errors.${reasonOf(error)}`, { ...refusalData(error),
          defaultValue: t('accountingOpening.createFailed'),
        }),
      );
    }
    apply(results);
    setBusy(false);
  }

  const existing =
    (purchase ? summary.data?.data.purchase : summary.data?.data.sales) ??
    undefined;
  const account = summary.data?.data.temporaryOpeningAccount;
  const accountText = account
    ? `${account.number ?? ''} ${account.name}`.trim()
    : '';
  const frozenDay = controls.frozenTillDate
    ? rows
        .map((row) => row.values.postingDate)
        .find(
          (day) => day && day.slice(0, 10) <= (controls.frozenTillDate ?? ''),
        )
    : undefined;

  // ---- The columns ------------------------------------------------------------------------------------------------------
  const partyLabel = t(
    head.createMissingParty
      ? 'accountingOpening.fields.partyName'
      : purchase
        ? 'accountingOpening.fields.supplier'
        : 'accountingOpening.fields.customer',
  );
  const columns = useMemo<readonly DocLineColumn[]>(
    () => [
      {
        key: 'party',
        header: partyLabel,
        role: 'name',
        width: plain ? 'minmax(15rem,3fr)' : 'minmax(11rem,2fr)',
      },
      {
        key: 'invoiceNumber',
        header: t('accountingOpening.fields.invoiceNumber'),
        role: 'text',
        width: 'minmax(7.5rem,1fr)',
      },
      {
        key: 'postingDate',
        // "Hạch toán" is the books' word: the buyer records the day of the debt.
        header: t(
          plain
            ? 'purchasingPay.payables.debtDate'
            : 'accountingOpening.fields.postingDate',
        ),
        role: 'text',
        width: '9.75rem',
        cardHidden: true,
      },
      {
        key: 'dueDate',
        header: t('accountingOpening.fields.dueDate'),
        role: 'text',
        width: '9.75rem',
        cardHidden: true,
      },
      ...(purchase && dateColumn
        ? [
            {
              key: 'supplierInvoiceDate',
              header: t(
                plain
                  ? 'purchasingPay.columns.invoiceDate'
                  : 'accountingOpening.fields.supplierInvoiceDate',
              ),
              role: 'text' as const,
              width: plain ? '10rem' : '12.5rem',
              cardHidden: true,
            },
          ]
        : []),
      {
        key: 'outstandingAmount',
        // With "Ngoại tệ" off there is one currency, and it is not named.
        header: t(
          noForeign
            ? 'accountingOpening.fields.outstandingAmount'
            : 'accountingOpening.fields.outstandingAmountHeading',
        ),
        role: 'amount',
        width: 'minmax(9rem,max-content)',
      },
    ],
    [partyLabel, purchase, plain, noForeign, dateColumn, t],
  );

  const cellId = (row: LineDraft, name: string): string =>
    `opening-${row.key}-${name}`;

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
    shape: 'table' | 'card',
  ): ReactNode => {
    const v = row.values;
    const lacks = lacksOf(row.key);
    const refusedCell = refused[row.key]?.cell;
    const invalid = (name: string, missing?: Missing): boolean =>
      refusedCell === name ||
      (missing !== undefined && lacks.includes(missing));
    const bare = shape === 'table';
    const label = (field: string): string =>
      `${t(`accountingOpening.fields.${field}`)} ${index + 1}`;
    const date = (name: 'postingDate' | 'dueDate' | 'supplierInvoiceDate') => (
      <div data-opening-cell={name} className='w-full min-w-0'>
        <DatePicker
          id={cellId(row, name)}
          label={label(name)}
          value={v[name] ?? ''}
          disabled={locked}
          clearable={name === 'supplierInvoiceDate'}
          placeholder={t('datePicker.placeholder')}
          onChange={(next) => setCell(row, name, next)}
        />
      </div>
    );
    switch (column.key) {
      case 'party':
        return head.createMissingParty ? (
          <div data-opening-cell='partyName' className='w-full min-w-0'>
            <Input
              id={cellId(row, 'partyName')}
              aria-label={label('partyName')}
              autoComplete='off'
              maxLength={140}
              disabled={locked}
              placeholder={t(
                purchase
                  ? 'accountingOpening.row.newSupplier'
                  : 'accountingOpening.row.newCustomer',
              )}
              aria-invalid={invalid('partyName', 'party') || undefined}
              className={cn(
                'pointer-coarse:h-11',
                invalid('partyName', 'party') && INVALID,
              )}
              value={v.partyName ?? ''}
              onChange={(event) =>
                setCell(row, 'partyName', event.target.value)
              }
            />
          </div>
        ) : (
          <div data-opening-cell='party' className='w-full min-w-0'>
            <LinkPicker
              target={partyCatalog(head.invoiceType)}
              id={cellId(row, 'party')}
              label={label(purchase ? 'supplier' : 'customer')}
              noun={t(
                purchase
                  ? 'accountingOpening.head.supplierNoun'
                  : 'accountingOpening.head.customerNoun',
              )}
              source={sourceOf(head.invoiceType, 'party') ?? ''}
              noCreate
              value={v.party || null}
              onChange={(next) => setCell(row, 'party', next ?? '')}
              disabled={locked}
              clearable
              invalid={invalid('party', 'party')}
              icon={CATALOG_ICONS[partyCatalog(head.invoiceType)]}
              tone='green'
              bare={bare}
            />
          </div>
        );
      case 'invoiceNumber':
        return (
          <div data-opening-cell='invoiceNumber' className='w-full min-w-0'>
            <Input
              id={cellId(row, 'invoiceNumber')}
              aria-label={label('invoiceNumber')}
              autoComplete='off'
              maxLength={140}
              disabled={locked}
              aria-invalid={invalid('invoiceNumber') || undefined}
              className={cn(
                'pointer-coarse:h-11',
                invalid('invoiceNumber') && INVALID,
              )}
              value={v.invoiceNumber ?? ''}
              onChange={(event) =>
                setCell(row, 'invoiceNumber', event.target.value)
              }
            />
          </div>
        );
      case 'postingDate':
      case 'dueDate':
      case 'supplierInvoiceDate':
        return date(column.key);
      default:
        return (
          <div data-opening-cell='outstandingAmount' className='w-full min-w-0'>
            <MoneyInput
              id={cellId(row, 'outstandingAmount')}
              label={label('outstandingAmount')}
              value={v.outstandingAmount ?? ''}
              onChange={(next) => setCell(row, 'outstandingAmount', next)}
              invalid={invalid('outstandingAmount', 'amount')}
              readOnly={locked}
              suffixClassName='hidden'
            />
          </div>
        );
    }
  };

  /** The panel of a row: what 7.2 has besides the table's cells (and the dates, when the rows are cards). */
  const details = (row: LineDraft, index: number): DocDetail[] => {
    const v = row.values;
    const refusedCell = refused[row.key]?.cell;
    const wrap = (key: string, node: ReactNode): DocDetail => ({
      key,
      label: t(`accountingOpening.fields.${key}`),
      kind: 'edit',
      node,
    });
    const text = (
      name: 'itemName' | 'qty',
      props: { readonly inputMode?: 'decimal'; readonly max: number },
    ): ReactElement => (
      <DocField
        key={name}
        label={t(`accountingOpening.fields.${name}`)}
        htmlFor={cellId(row, name)}
      >
        <div data-opening-cell={name}>
          <Input
            id={cellId(row, name)}
            autoComplete='off'
            maxLength={props.max}
            disabled={locked}
            aria-invalid={refusedCell === name || undefined}
            {...(name === 'qty' ? numberInputProps('decimal') : {})}
            className={cn(
              'pointer-coarse:h-11',
              name === 'qty' && 'text-right tabular-nums',
              refusedCell === name && INVALID,
            )}
            value={v[name] ?? ''}
            onChange={(event) => setCell(row, name, event.target.value)}
          />
        </div>
      </DocField>
    );
    const dateField = (
      name: 'postingDate' | 'dueDate' | 'supplierInvoiceDate',
    ): ReactElement => (
      <DocField
        key={name}
        label={t(`accountingOpening.fields.${name}`)}
        htmlFor={cellId(row, name)}
      >
        <DatePicker
          id={cellId(row, name)}
          label={`${t(`accountingOpening.fields.${name}`)} ${index + 1}`}
          value={v[name] ?? ''}
          disabled={locked}
          clearable={name === 'supplierInvoiceDate'}
          placeholder={t('datePicker.placeholder')}
          onChange={(next) => setCell(row, name, next)}
        />
      </DocField>
    );
    const accountField = (
      <DocField
        label={t('accountingOpening.fields.temporaryOpeningAccount')}
        htmlFor={cellId(row, 'temporaryOpeningAccount')}
        span={2}
        hint={
          v.temporaryOpeningAccount
            ? undefined
            : account
              ? t('accountingOpening.row.accountDefault', {
                  account: accountText,
                })
              : t('accountingOpening.row.accountNone')
        }
      >
        <div data-opening-cell='temporaryOpeningAccount'>
          <LinkPicker
            target='account'
            id={cellId(row, 'temporaryOpeningAccount')}
            label={`${t('accountingOpening.fields.temporaryOpeningAccount')} ${index + 1}`}
            noun={t('accountingOpening.row.accountNoun')}
            source={sourceOf(head.invoiceType, 'temporaryOpeningAccount') ?? ''}
            query={{ accountType: 'temporary' }}
            noCreate
            value={v.temporaryOpeningAccount || null}
            onChange={(next) =>
              setCell(row, 'temporaryOpeningAccount', next ?? '')
            }
            disabled={locked}
            clearable
            invalid={refusedCell === 'temporaryOpeningAccount'}
            icon={CATALOG_ICONS.account}
            tone='green'
          />
        </div>
      </DocField>
    );
    const costCenterField = (
      <DocField
        label={t('accountingOpening.fields.costCenter')}
        htmlFor={cellId(row, 'costCenter')}
        span={2}
        hint={
          v.costCenter
            ? undefined
            : t('accountingOpening.row.costCenterDefault')
        }
      >
        <div data-opening-cell='costCenter'>
          <LinkPicker
            target='costCenter'
            id={cellId(row, 'costCenter')}
            label={`${t('accountingOpening.fields.costCenter')} ${index + 1}`}
            noun={t('accountingOpening.head.costCenterNoun')}
            source={sourceOf(head.invoiceType, 'costCenter') ?? ''}
            noCreate
            value={v.costCenter || null}
            onChange={(next) => setCell(row, 'costCenter', next ?? '')}
            disabled={locked}
            clearable
            icon={CATALOG_ICONS.costCenter}
            tone='green'
          />
        </div>
      </DocField>
    );
    const extras: DocDetail[] = [
      ...dimensions.map((item) => ({
        name: item.fieldname,
        label: item.label,
      })),
      { name: 'project', label: t('accounting.dimension.fields.project') },
    ].map(({ name, label }) => ({
      key: name,
      label,
      kind: 'edit' as const,
      node: (
        <DocField
          key={name}
          label={label}
          htmlFor={cellId(row, name)}
          span={2}
          hint={
            v[name] || !head.extra?.[name]
              ? undefined
              : t('accounting.dimension.fold.fromHead')
          }
        >
          <div data-opening-cell={name}>
            <ExtraCell
              id={cellId(row, name)}
              name={name}
              label={`${label} ${index + 1}`}
              noun={label}
              voucherType={kindKey}
              value={v[name] ?? ''}
              onChange={(next) => setCell(row, name, next)}
              disabled={locked}
              invalid={refusedCell === name}
            />
          </div>
        </DocField>
      ),
    }));
    return [
      ...(layout === 'card'
        ? [
            wrap('postingDate', dateField('postingDate')),
            wrap('dueDate', dateField('dueDate')),
          ]
        : []),
      ...(purchase && (layout === 'card' || !dateColumn)
        ? [wrap('supplierInvoiceDate', dateField('supplierInvoiceDate'))]
        : []),
      ...(plain
        ? []
        : [
            wrap('temporaryOpeningAccount', accountField),
            wrap('itemName', text('itemName', { max: 140 })),
            wrap('qty', text('qty', { inputMode: 'decimal', max: 20 })),
            wrap('costCenter', costCenterField),
            ...extras,
          ]),
    ];
  };

  // Error text of a row, under it: a refusal of the server, or what the row still lacks once "Tạo" was pressed.
  const rowErrors: Record<string, string> = {};
  for (const row of rows) {
    const refusedRow = refused[row.key];
    const lacks = lacksOf(row.key);
    if (refusedRow) rowErrors[row.key] = refusedRow.message;
    else if (lacks.length)
      rowErrors[row.key] = t('accountingOpening.bar.lacks', {
        what: whatLacks(lacks),
      });
  }
  function whatLacks(lacks: readonly Missing[]): string {
    const party = head.createMissingParty
      ? purchase
        ? 'accountingOpening.bar.supplierName'
        : 'accountingOpening.bar.customerName'
      : purchase
        ? 'accountingOpening.bar.supplier'
        : 'accountingOpening.bar.customer';
    return lacks
      .map((item) =>
        t(item === 'amount' ? 'accountingOpening.bar.amount' : party),
      )
      .join(t('accountingOpening.bar.and'));
  }

  // ---- The head: three cells on one row ----------------------------------------------------------------------------------
  const kinds: readonly {
    readonly value: InvoiceType;
    readonly title: string;
    readonly text: string;
  }[] = [
    {
      value: 'sales',
      title: t('accountingOpening.head.sales'),
      text: t('accountingOpening.head.salesText'),
    },
    {
      value: 'purchase',
      title: t('accountingOpening.head.purchase'),
      text: t('accountingOpening.head.purchaseText'),
    },
  ];
  const top = plain ? null : (
    <div
      data-slot='opening-head'
      className='grid min-w-0 items-end gap-x-6 gap-y-3 @min-[48rem]/doc:grid-cols-[auto_auto_minmax(14rem,22rem)]'
    >
      <div
        role='radiogroup'
        aria-label={t('accountingOpening.head.type')}
        data-slot='opening-type'
        className='inline-flex w-full gap-0.5 rounded-lg bg-muted p-0.5 @min-[48rem]/doc:w-fit'
      >
        {kinds.map((kind) => {
          const on = kind.value === head.invoiceType;
          return (
            <button
              key={kind.value}
              type='button'
              role='radio'
              aria-checked={on}
              disabled={locked}
              data-kind={kind.value}
              onClick={() => chooseType(kind.value)}
              className={cn(
                'grid min-w-0 flex-1 cursor-pointer content-center rounded-md px-3 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-12 disabled:cursor-default',
                on
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground',
              )}
            >
              <span className='text-[13px] font-medium'>{kind.title}</span>
              <span className='hidden text-xs leading-4 font-normal text-muted-foreground @min-[40rem]/doc:block'>
                {kind.text}
              </span>
            </button>
          );
        })}
      </div>
      <div className='flex min-h-9 items-center'>
        <TouchSwitch
          id='opening-missing'
          checked={head.createMissingParty}
          disabled={locked}
          onCheckedChange={(checked) =>
            setHead({ ...head, createMissingParty: checked })
          }
          label={t(
            purchase
              ? 'accountingOpening.head.createMissingSupplier'
              : 'accountingOpening.head.createMissingCustomer',
          )}
        />
      </div>
      <DocField
        label={t('accountingOpening.head.costCenter')}
        htmlFor='opening-cost-center'
      >
        <LinkPicker
          target='costCenter'
          id='opening-cost-center'
          label={t('accountingOpening.head.costCenter')}
          noun={t('accountingOpening.head.costCenterNoun')}
          source={`documents/${kindKey}/options/costCenter`}
          noCreate
          value={head.costCenter || null}
          onChange={(id) => setHead({ ...head, costCenter: id ?? '' })}
          disabled={locked}
          clearable
          icon={CATALOG_ICONS.costCenter}
          tone='green'
        />
        <p className='sr-only'>
          {t('accountingOpening.row.costCenterDefault')}
        </p>
      </DocField>
      {purchase && head.createMissingParty ? (
        <DocField
          label={t('accountingOpening.head.supplierGroup')}
          htmlFor='opening-supplier-group'
          required
          className='@min-[48rem]/doc:col-span-3 @min-[48rem]/doc:max-w-sm'
        >
          <LinkPicker
            target='supplierGroup'
            id='opening-supplier-group'
            label={t('accountingOpening.head.supplierGroup')}
            noun={t('accountingOpening.head.supplierGroupNoun')}
            source='documents/supplier/options/supplierGroup'
            noCreate
            value={head.supplierGroup || null}
            onChange={(id) => setHead({ ...head, supplierGroup: id ?? '' })}
            disabled={locked}
            icon={CATALOG_ICONS.supplierGroup}
            tone='green'
          />
        </DocField>
      ) : null}
    </div>
  );

  // ---- The lines -----------------------------------------------------------------------------------------------------------
  const lines = (
    <DocSection title={t('accountingOpening.table.title')} count={rows.length}>
      <div ref={setColumn} data-slot='opening-table' className='min-w-0'>
        <DocLines<LineDraft & { readonly id: string }>
          mode='edit'
          layout={layout}
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={(row, col, index, shape) =>
            renderCell(row, col, index, shape)
          }
          renderDetails={(row, index) => details(row, index)}
          addLabel={t('accountingOpening.addRow')}
          onAdd={
            locked
              ? undefined
              : () => changeRows([...rows, fresh(startOf(today))])
          }
          onRemove={
            locked
              ? undefined
              : (row) => changeRows(rows.filter((item) => item.key !== row.id))
          }
          rowErrors={rowErrors}
          openControl={openRow}
          rowLabel={(_row, index) =>
            t('accountingOpening.rowLabel', { number: index + 1 })
          }
          // The picked party's name is not held here (the picker reads it); a new party's name or the invoice number names the line.
          rowTitle={(row) =>
            row.values.partyName || row.values.invoiceNumber || ''
          }
        />
      </div>
      {frozenDay ? (
        <p className='text-[13px]' data-slot='opening-frozen'>
          <FrozenDateNote posting={frozenDay} controls={controls} />
        </p>
      ) : null}
    </DocSection>
  );

  const after = (
    <>
      {run ? (
        <TaskProgress
          status={run.done > 0 ? 'running' : 'queued'}
          label={t('accountingOpening.progress.label', { count: run.total })}
          processed={run.done}
          total={run.total}
          continuesInBackground
          message={t('accountingOpening.progress.text')}
        />
      ) : null}
      {refusal ? (
        <Alert variant='destructive' role='alert' data-slot='opening-refusal'>
          <CircleAlert />
          <AlertTitle>{refusal}</AlertTitle>
        </Alert>
      ) : null}
      <Results
        created={created}
        failed={placedFailures}
        ownPath={ownPath}
        onGo={(key) => goToRow(key)}
      />
    </>
  );

  // ---- The bar ----------------------------------------------------------------------------------------------------------
  const redBar = attempted && incomplete.length > 0;
  const first = incomplete[0];
  const barSummary =
    redBar && first ? (
      <button
        type='button'
        data-slot='opening-bar-missing'
        onClick={() => goToRow(first.row.key, cellToFix(first))}
        className='flex min-w-0 items-start gap-1.5 text-left text-sm font-medium text-destructive underline-offset-2 hover:underline pointer-coarse:min-h-11 pointer-coarse:items-center'
      >
        <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
        <span className='min-w-0'>
          {t('accountingOpening.bar.rowLacks', {
            row: first.position,
            what: whatLacks(first.lacks),
          })}
          {incomplete.length > 1
            ? ` ${t('accountingOpening.bar.others', { count: incomplete.length - 1 })}`
            : ''}
        </span>
      </button>
    ) : (
      <div
        role='status'
        aria-live='polite'
        data-slot='opening-summary'
        className='flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-0.5'
      >
        {typed.length > 0 ? (
          <span className='grid min-w-0'>
            <span className='text-xs text-muted-foreground'>
              {t('accountingOpening.bar.complete', { count: complete })}
            </span>
            <span className='text-base leading-6 font-bold whitespace-nowrap tabular-nums'>
              {money(total)}
            </span>
          </span>
        ) : (
          <span className='text-muted-foreground'>
            {t(
              purchase
                ? 'accountingOpening.bar.startPurchase'
                : 'accountingOpening.bar.start',
            )}
          </span>
        )}
        {existing && existing.invoices > 0 ? (
          <span
            data-slot='opening-existing'
            className='hidden min-w-0 text-[13px] text-muted-foreground @min-[48rem]/doc:inline'
          >
            {t(
              purchase
                ? 'accountingOpening.existing.purchase'
                : 'accountingOpening.existing.sales',
              { count: existing.invoices, amount: money(existing.outstanding) },
            )}
          </span>
        ) : null}
      </div>
    );
  const bar = (
    <div
      data-slot='opening-foot'
      className={cn('sticky bottom-0 z-10 px-3 pb-3 @min-[40rem]/doc:px-6')}
    >
      <DocBar
        className={cn(
          'static rounded-xl border px-3 shadow-sm @min-[40rem]/doc:px-4',
          redBar && 'border-destructive bg-destructive/10',
        )}
        summary={barSummary}
        total={undefined}
        primary={
          busy
            ? {
                label: t('accountingOpening.foot.making'),
                onSelect: () => undefined,
                disabled: true,
              }
            : typed.length === 0
              ? {
                  label: t('accountingOpening.addRow'),
                  onSelect: () => void create(),
                }
              : {
                  label:
                    complete > 0
                      ? t('accountingOpening.foot.make', { count: complete })
                      : t('accountingOpening.foot.makeNone'),
                  shortcut: 'Ctrl S',
                  onSelect: () => void create(),
                }
        }
      />
    </div>
  );

  const help = (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='pointer-coarse:size-11'
            data-slot='opening-help'
            aria-label={t('accountingOpening.help.label')}
            title={t('accountingOpening.help.label')}
          />
        }
      >
        <CircleHelp aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align='start'
        data-slot='opening-reading'
        className='max-h-[70dvh] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto text-sm'
      >
        <p className='text-muted-foreground'>
          {t('accountingOpening.description')}
        </p>
        <dl className='mt-3 grid gap-2'>
          {(
            [
              'invoice',
              'sales',
              'purchase',
              'temporary',
              'createMissing',
            ] as const
          ).map((term) => (
            <div key={term}>
              <dt className='font-medium text-foreground'>
                {t(`accountingOpening.help.${term}.term`)}
              </dt>
              <dd className='text-muted-foreground'>
                {t(`accountingOpening.help.${term}.meaning`)}
              </dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );

  return (
    <PageContainer data-slot='opening-page'>
      <PageHeader
        compact
        inlineActions
        title={t(
          plain
            ? 'purchasingPay.payables.openingDebts'
            : 'accountingOpening.title',
        )}
        icon={FilePlus2}
        tone='green'
        help={plain ? undefined : help}
        actions={
          <Button
            type='button'
            variant='secondary'
            disabled={locked}
            onClick={() => setPasting(true)}
            data-action='paste-rows'
            className='pointer-coarse:h-11'
          >
            <ClipboardPaste aria-hidden />
            {t('accountingOpening.paste.open')}
          </Button>
        }
      />
      {summary.data?.data.temporaryBalance &&
      Math.abs(summary.data.data.temporaryBalance.balance) >= 0.5 ? (
        <Alert data-slot='opening-temporary-balance'>
          <CircleAlert />
          <AlertTitle>
            {t('accountingOpening.temporaryBalance.title')}
          </AlertTitle>
          <AlertDescription>
            {t(
              summary.data.data.temporaryBalance.balance > 0
                ? 'accountingOpening.temporaryBalance.debit'
                : 'accountingOpening.temporaryBalance.credit',
              {
                account: accountText,
                amount: money(
                  Math.abs(summary.data.data.temporaryBalance.balance),
                ),
              },
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      {summary.data && !summary.data.data.temporaryOpeningAccount ? (
        <Alert variant='destructive' data-slot='opening-no-account'>
          <CircleAlert />
          <AlertTitle>{t('accountingOpening.noAccount.title')}</AlertTitle>
          <AlertDescription>
            {t('accountingOpening.noAccount.text')}
          </AlertDescription>
        </Alert>
      ) : null}
      <div data-slot='opening-tool' className='min-w-0'>
        {/* The frame's own body reserves a 20rem column for totals from 64rem; this screen has none, so it keeps the frame's
            container (`@container/doc`, which `DocLines`, `DocBar` and the head answer to) and lays its blocks out in one column.
            A line's details are a popup (`DocDetailsHost`), so there is no column for them either. */}
        <div
          data-slot='document-frame'
          className='@container/doc flex min-h-0 flex-col'
        >
          <div className='grid min-w-0 gap-x-8 pb-4'>
            <div className='grid min-w-0 content-start gap-y-[22px]'>
              {top}
              {dimensions.length ? (
                <DimensionsFold
                  dimensions={dimensions}
                  hasProject
                  values={head.extra ?? {}}
                  failed={() => false}
                  cell={(name, extra) => (
                    <DocField
                      key={name}
                      label={
                        extra.label ?? t('accounting.dimension.fields.project')
                      }
                      htmlFor={`opening-${name}`}
                    >
                      <ExtraCell
                        id={`opening-${name}`}
                        name={name}
                        label={
                          extra.label ??
                          t('accounting.dimension.fields.project')
                        }
                        voucherType={kindKey}
                        value={head.extra?.[name] ?? ''}
                        onChange={(next) => setExtra(name, next)}
                        disabled={locked}
                      />
                    </DocField>
                  )}
                />
              ) : null}
              {lines}
              {after}
            </div>
          </div>
          {/* That table already holds an empty row to type into: no second "add a row" under it. */}
          {plain && !busy && typed.length === 0 ? null : bar}
        </div>
        <Outlet />
      </div>

      <PasteDialog
        open={pasting}
        plain={plain}
        head={head}
        today={today}
        onClose={() => setPasting(false)}
        onAdd={(added) => {
          const kept = rows.filter((row) => filledRows([row]).length > 0);
          setRows([...kept, ...added.map((values) => fresh(values))]);
          setPasting(false);
        }}
      />

      <ConfirmDialog
        open={asking !== undefined}
        onClose={() => setAsking(undefined)}
        tone='neutral'
        eyebrow={t('accountingOpening.change.eyebrow')}
        title={t(
          asking === 'purchase'
            ? 'accountingOpening.change.toPurchase'
            : 'accountingOpening.change.toSales',
        )}
        description={t('accountingOpening.change.text', {
          count: typed.length,
        })}
        confirmLabel={t('accountingOpening.change.confirm')}
        cancelLabel={t('accountingOpening.change.keep')}
        onConfirm={() => asking && switchType(asking)}
      />
      {created.length > 0 ? (
        <p className='sr-only' role='status'>
          {t('accountingOpening.results.announce', { count: created.length })}
        </p>
      ) : null}
      {busy && !run ? (
        <p className='sr-only' role='status'>
          <Loader2 aria-hidden className='animate-spin' />
          {t('accountingOpening.foot.making')}
        </p>
      ) : null}
    </PageContainer>
  );
}
