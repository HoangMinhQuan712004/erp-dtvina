import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CheckCircle2,
  CircleAlert,
  ClipboardPaste,
  FilePlus2,
  Info,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Outlet } from 'react-router';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { ConfirmDialog, FormField } from '#components/overlay';
import { TaskProgress } from '#components/task-progress';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { TouchSwitch } from '#components/touch-switch';
import { useListData } from '#hooks/use-list-data';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { LinesEditor } from '../../catalogs/lines-editor.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { CATALOG_ICONS } from '../../catalogs/config.js';
import { useRoutePaths } from '../home/use-route-paths.js';
import { PasteDialog } from './paste-dialog.js';
import { Results } from './results.js';
import {
  ROW_RULES,
  ROWS,
  amountOf,
  bodyOf,
  cellOf,
  filledRows,
  lineDescription,
  parentOf,
  settle,
  spec,
  startOf,
  totalOf,
  type Created,
  type Failed,
  type Head,
  type InvoiceType,
  type RowResult,
} from './model.js';

/**
 * Công nợ đầu kỳ (docs/design/accounting-ui.md 7.5): the debts that stand on the day the books begin, one row each, made into
 * approved invoices that sit on the temporary opening account. The head says what kind (sales or purchase), whether a party that
 * is not yet in the lists is made on the way, and the cost centre of every row that names none. The rows are a table typed in
 * like a sheet, or pasted from one. "Tạo hoá đơn" sends them under one operation key; fewer than 50 answer at once, more run in
 * the background and show their progress. What was made leaves the table and is listed; what failed stays, its reason on its cell.
 */

/** Fifty rows or more are made in the background (the server's `OPENING_BACKGROUND_FROM`). */
export const BACKGROUND_FROM = 50;

const todayText = (): string => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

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

export function OpeningInvoicesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const today = useMemo(() => todayText(), []);
  const [head, setHead] = useState<Head>({
    invoiceType: 'sales',
    createMissingParty: false,
    costCenter: '',
    supplierGroup: '',
  });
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
  const sentRef = useRef<readonly LineDraft[]>([]);
  const headRef = useRef(head);
  useEffect(() => {
    headRef.current = head;
  });

  const summary = useListData<{ data: Summary }>(
    'accounting/openingInvoices/summary',
  );
  const paths = useRoutePaths(['accountingOpeningInvoices']);
  const ownPath = paths.get('accountingOpeningInvoices');

  const typed = filledRows(rows);
  const total = totalOf(typed);
  const money = (value: number) => formatAmount(String(value), i18n.language);
  const purchase = head.invoiceType === 'purchase';
  const locked = busy || run !== undefined;

  // A row that is still in the table and was refused shows why on its cell until the person changes that row.
  const refused = useMemo(() => {
    const byKey = new Map(failed.map((item) => [item.key, item] as const));
    const problems: Record<string, string> = {};
    rows.forEach((row, index) => {
      const item = byKey.get(row.key);
      if (!item) return;
      const cell =
        cellOf(item.field) ?? (head.createMissingParty ? 'partyName' : 'party');
      problems[`lines.${ROWS}.${index}.${cell}`] = t(
        `docs.errors.${item.reason}`,
        { defaultValue: item.message },
      );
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
  /** Brings the refused row into view and puts the cursor on the cell that holds the reason. */
  function goToRow(key: string): void {
    const row = document.querySelector<HTMLElement>(
      `[data-slot="opening-row"][data-line-key="${CSS.escape(key)}"]`,
    );
    if (!row) return;
    row.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    const cell =
      row.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      row.querySelector<HTMLElement>('input, button');
    cell?.focus({ preventScroll: true });
  }

  const dirty = typed.length > 0;
  usePageLeave(dirty && !busy, busy, () => {
    setRows([]);
  });

  const lineDescribed = useMemo(
    () => lineDescription(head.invoiceType),
    [head.invoiceType],
  );
  const lineSpec = useMemo(
    () =>
      spec(head.invoiceType, today, (list, translate) => {
        const filled = filledRows(list);
        if (!filled.length) return undefined;
        return {
          text: translate('accountingOpening.table.footer', {
            count: filled.length,
            total: formatAmount(String(totalOf(filled)), i18n.language),
          }),
          invalid: false,
        };
      }),
    [head.invoiceType, i18n.language, today],
  );
  const hints = useMemo(
    () => ({
      texts: {
        [`${ROWS}.temporaryOpeningAccount`]: summary.data?.data
          .temporaryOpeningAccount
          ? t('accountingOpening.row.accountDefault', {
              account:
                `${summary.data.data.temporaryOpeningAccount.number ?? ''} ${summary.data.data.temporaryOpeningAccount.name}`.trim(),
            })
          : t('accountingOpening.row.accountNone'),
        [`${ROWS}.costCenter`]: t('accountingOpening.row.costCenterDefault'),
      },
    }),
    [summary.data, t],
  );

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

  function chooseType(next: string) {
    if (next !== 'sales' && next !== 'purchase') return;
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
    const sent = filledRows(rows);
    if (!sent.length || busy) return;
    sentRef.current = sent;
    const body = bodyOf(headRef.current, sent);
    const path = 'accounting/openingInvoices';
    setBusy(true);
    setRefusal(undefined);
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
        t(`docs.errors.${reason}`, {
          defaultValue: t('accountingOpening.createFailed'),
        }),
      );
      setBusy(false);
    }
  }

  const count = typed.length;
  const amountMissing = typed.filter(
    (row) => amountOf(row.values.outstandingAmount) === null,
  ).length;
  const sales = summary.data?.data.sales;
  const bought = summary.data?.data.purchase;
  const existing = purchase ? bought : sales;

  return (
    <PageContainer>
      <PageHeader
        title={t('accountingOpening.title')}
        description={t('accountingOpening.description')}
        icon={FilePlus2}
        tone='green'
      />
      <div
        data-slot='opening-tool'
        className='flex min-w-0 flex-col gap-5 pb-24'
      >
        {summary.data && !summary.data.data.temporaryOpeningAccount ? (
          <Alert variant='destructive' data-slot='opening-no-account'>
            <CircleAlert />
            <AlertTitle>{t('accountingOpening.noAccount.title')}</AlertTitle>
            <AlertDescription>
              {t('accountingOpening.noAccount.text')}
            </AlertDescription>
          </Alert>
        ) : existing && existing.invoices > 0 ? (
          <p
            data-slot='opening-existing'
            className='flex items-start gap-2 text-[13px] text-muted-foreground'
          >
            <Info aria-hidden className='mt-0.5 size-4 shrink-0' />
            <span>
              {t(
                purchase
                  ? 'accountingOpening.existing.purchase'
                  : 'accountingOpening.existing.sales',
                {
                  count: existing.invoices,
                  amount: money(existing.outstanding),
                },
              )}
            </span>
          </p>
        ) : null}

        <section
          aria-label={t('accountingOpening.head.title')}
          data-slot='opening-head'
          className='grid min-w-0 gap-4 @container sm:grid-cols-2 lg:grid-cols-4'
        >
          <FormField
            id='opening-type'
            label={t('accountingOpening.head.type')}
            hint={t(
              purchase
                ? 'accountingOpening.head.typeHintPurchase'
                : 'accountingOpening.head.typeHintSales',
            )}
          >
            <ChoiceField
              id='opening-type'
              label={t('accountingOpening.head.type')}
              value={head.invoiceType}
              disabled={locked}
              options={[
                { value: 'sales', label: t('accountingOpening.head.sales') },
                {
                  value: 'purchase',
                  label: t('accountingOpening.head.purchase'),
                },
              ]}
              onChange={chooseType}
            />
          </FormField>
          <FormField
            id='opening-missing'
            label={t('accountingOpening.head.createMissing')}
            hint={t('accountingOpening.head.createMissingHint', {
              party: t(
                purchase
                  ? 'accountingOpening.head.supplierNoun'
                  : 'accountingOpening.head.customerNoun',
              ),
            })}
          >
            <TouchSwitch
              id='opening-missing'
              ariaLabel={t('accountingOpening.head.createMissing')}
              checked={head.createMissingParty}
              disabled={locked}
              onCheckedChange={(checked) =>
                setHead({ ...head, createMissingParty: checked })
              }
              label={t(
                head.createMissingParty
                  ? 'dataTable.filter.yes'
                  : 'dataTable.filter.no',
              )}
            />
          </FormField>
          <FormField
            id='opening-cost-center'
            label={t('accountingOpening.head.costCenter')}
            optional
            hint={t('accountingOpening.head.costCenterHint')}
          >
            <LinkPicker
              target='costCenter'
              id='opening-cost-center'
              label={t('accountingOpening.head.costCenter')}
              noun={t('accountingOpening.head.costCenterNoun')}
              source={`documents/${purchase ? 'purchaseInvoice' : 'salesInvoice'}/options/costCenter`}
              noCreate
              value={head.costCenter || null}
              onChange={(id) => setHead({ ...head, costCenter: id ?? '' })}
              disabled={locked}
              clearable
              icon={CATALOG_ICONS.costCenter}
              tone='green'
            />
          </FormField>
          {purchase && head.createMissingParty ? (
            <FormField
              id='opening-supplier-group'
              label={t('accountingOpening.head.supplierGroup')}
              hint={t('accountingOpening.head.supplierGroupHint')}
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
            </FormField>
          ) : null}
        </section>

        <section
          aria-label={t('accountingOpening.table.title')}
          data-slot='opening-table'
          className='flex min-w-0 flex-col gap-2'
        >
          <div className='flex justify-end'>
            <Button
              type='button'
              variant='outline'
              disabled={locked}
              onClick={() => setPasting(true)}
              data-action='paste-rows'
              className='pointer-coarse:h-11'
            >
              <ClipboardPaste aria-hidden />
              {t('accountingOpening.paste.open')}
            </Button>
          </div>
          <LinesEditor
            key={head.invoiceType}
            spec={lineSpec}
            place={{ module: 'accounting' }}
            catalog={purchase ? 'purchaseInvoice' : 'salesInvoice'}
            line={lineDescribed}
            rows={rows}
            onChange={locked ? undefined : changeRows}
            problems={refused}
            rules={ROW_RULES}
            parent={parentOf(head)}
            hints={hints}
          />
        </section>

        {run ? (
          <TaskProgress
            status={run.done > 0 ? 'running' : 'queued'}
            label={t('accountingOpening.progress.label', {
              count: run.total,
            })}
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
          onGo={goToRow}
        />
        <Outlet />
      </div>

      <div
        data-slot='opening-foot'
        className='sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:mx-0 sm:rounded-lg sm:border'
      >
        <p
          className='min-w-0 text-sm'
          role='status'
          aria-live='polite'
          data-slot='opening-summary'
        >
          {count > 0 ? (
            <>
              <span className='font-medium'>
                {t('accountingOpening.foot.count', { count })}
              </span>
              <span className='text-muted-foreground'>
                {' '}
                {t('accountingOpening.foot.total', { total: money(total) })}
              </span>
              {amountMissing > 0 ? (
                <span className='block text-xs text-(--status-warning)'>
                  {t('accountingOpening.foot.noAmount', {
                    count: amountMissing,
                  })}
                </span>
              ) : null}
            </>
          ) : (
            <span className='text-muted-foreground'>
              {t('accountingOpening.foot.empty')}
            </span>
          )}
        </p>
        <Button
          type='button'
          disabled={count === 0 || busy}
          onClick={() => void create()}
          data-action='create-opening'
          className='min-w-40 pointer-coarse:h-11'
        >
          {busy ? <Spinner aria-hidden /> : <CheckCircle2 aria-hidden />}
          {busy
            ? t('accountingOpening.foot.making')
            : count > 0
              ? t('accountingOpening.foot.make', { count })
              : t('accountingOpening.foot.makeNone')}
        </Button>
      </div>

      <PasteDialog
        open={pasting}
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
        description={t('accountingOpening.change.text', { count })}
        confirmLabel={t('accountingOpening.change.confirm')}
        cancelLabel={t('accountingOpening.change.keep')}
        onConfirm={() => asking && switchType(asking)}
      />
      {created.length > 0 ? (
        <p className='sr-only' role='status'>
          {t('accountingOpening.results.announce', { count: created.length })}
        </p>
      ) : null}
    </PageContainer>
  );
}
