import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CheckCheck, SquarePen } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import {
  FormDialog,
  FormField,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import type { RecordPageBundle } from '#components/record-page/model';
import { TimeInput } from '#components/time-input';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { announceDataChange } from '#hooks/use-data-changes';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { refusalData } from '#lib/refusal-metadata';

import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { useCatalogRows } from '../../../pages/stock/catalog-rows.js';
import { useWorkNext } from '../order/use-order-next.js';
import { NotIssued } from '../work-order/shop.js';
import {
  bodyOf,
  lastEndOf,
  namesOf,
  operationsOf,
  sheetOf,
  wholeSheet,
  type SheetRow,
  type Typed,
  type TypedRows,
} from './model.js';

/** When anybody of these names was last written as working, on any order; asked once typing pauses. */
function useLastEnd(orderId: string, names: readonly string[]): number {
  const wanted = JSON.stringify(names);
  const [asked, setAsked] = useState('[]');
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(wanted), 300);
    return () => window.clearTimeout(timer);
  }, [wanted]);
  const { data } = useListData<{ data: Readonly<Record<string, string>> }>(
    buildListPath(`dtv/workOrders/${encodeURIComponent(orderId)}/lastEnds`, {
      names: asked,
    }),
    { active: asked !== '[]' },
  );
  return Math.max(
    0,
    ...Object.values(data?.data ?? {}).map((at) => Date.parse(at)),
  );
}

/** "Ghi sản lượng": what was made at each operation, by whom and when. One write, all of it or nothing. */
export default function OutputDialog({
  bundle,
  onClose,
}: {
  readonly bundle: RecordPageBundle;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const uoms = useCatalogRows('uom');
  const { record } = bundle;
  // The minute the sheet was opened: the times it proposes stand still while it is filled in.
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [now] = useState(() => Date.now());
  const [typed, setTyped] = useState<TypedRows>({});
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{
    readonly id: string;
    readonly text: string;
  }>();
  const operations = useMemo(() => operationsOf(record), [record]);
  const lastEnd = Math.max(
    useMemo(() => lastEndOf(record), [record]),
    useLastEnd(textOf(record.id), namesOf(operations, typed)),
  );
  const next = useWorkNext(textOf(record.id), record.status);
  const enough = new Map(
    (next?.issued?.goods ?? []).map((good) => [
      good.productId ?? '',
      good.enough,
    ]),
  );
  const rows = sheetOf(operations, typed, now, lastEnd, enough);
  const written = rows.filter(({ qty }) => qty > 0);
  const wrong = rows.filter(({ problem }) => problem).length;

  const nameOf = (catalog: 'operation' | 'workstation', id: string): string =>
    textOf(bundle.refs?.catalogs?.[catalog]?.[id]?.name);
  const operationName = (rowId: string): string =>
    nameOf(
      'operation',
      operations.find(({ id }) => id === rowId)?.operationId ?? '',
    );
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language);
  const problemOf = ({ id, problem }: SheetRow): string | undefined => {
    if (!problem) return refused?.id === id ? refused.text : undefined;
    if (!('left' in problem)) return t(`dtvOutput.wrong.${problem.key}`);
    return t(`dtvOutput.wrong.${problem.key}`, {
      left: figure(problem.left),
      ...(problem.key === 'before'
        ? { before: operationName(problem.before) }
        : {}),
    });
  };
  const set = (id: string, next: Typed): void => {
    setRefused(undefined);
    setTyped((held) => ({ ...held, [id]: { ...held[id], ...next } }));
  };

  async function write(sheet: readonly SheetRow[]): Promise<void> {
    const sent = sheet.filter(({ qty }) => qty > 0);
    const path = `dtv/workOrders/${encodeURIComponent(textOf(record.id))}/output`;
    const body = bodyOf(sheet);
    setBusy(true);
    setRefused(undefined);
    try {
      const done = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!done) return;
      announceDataChange({
        scopes: ['documents/workOrder', 'documents/jobCard'],
      });
      toaster.show({ type: 'success', title: t('dtvOutput.saved') });
      onClose();
    } catch (error) {
      settleSubmission(submission, error);
      const { reason, field, payload } = error as {
        reason?: string;
        field?: string;
        payload?: {
          error?: { fieldViolations?: readonly { field?: string }[] };
        };
      };
      const at = /^rows\.(\d+)\./u.exec(
        field ?? payload?.error?.fieldViolations?.[0]?.field ?? '',
      )?.[1];
      const failed = t('dtvOutput.failed');
      setRefused({
        id: at === undefined ? '' : (sent[Number(at)]?.id ?? ''),
        text: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : reason
            ? t(`dtvOutput.refusals.${reason}`, {
                ...refusalData(error),
                defaultValue: t(`docs.errors.${reason}`, {
                  ...refusalData(error),
                  defaultValue: failed,
                }),
              })
            : failed,
      });
    } finally {
      setBusy(false);
    }
  }

  // Its times are worked out again for all of the quantities, so it is another sheet than the one on screen.
  const whole = sheetOf(operations, wholeSheet(typed), now, lastEnd, enough);

  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={busy}
      dirty={Object.keys(typed).length > 0}
      header={
        <OverlayHeader
          lead={<TileLead icon={SquarePen} tone='amber' />}
          title={t('dtvOutput.title')}
          meta={
            <span className='text-13 text-muted-foreground'>
              {textOf(record.number)}
            </span>
          }
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('dtvOutput.count', { value: written.length })}
          errorCount={wrong}
          extra={
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11'
              disabled={
                busy ||
                !whole.some(({ qty }) => qty > 0) ||
                whole.some(({ problem }) => problem)
              }
              onClick={() => void write(whole)}
            >
              <CheckCheck data-icon='inline-start' />
              {t('dtvOutput.whole')}
            </Button>
          }
          primary={{
            label: t('dtvOutput.title'),
            disabled: !written.length || wrong > 0,
            busy,
            onClick: () => void write(rows),
          }}
        />
      }
    >
      <div className='grid gap-3'>
        {next ? <NotIssued next={next} orderId={textOf(record.id)} /> : null}
        {refused && !refused.id ? (
          <Alert variant='destructive'>
            <AlertTitle>{refused.text}</AlertTitle>
          </Alert>
        ) : null}
        {rows.map((row, index) => (
          <OperationCard
            key={row.id}
            row={row}
            title={`${index + 1}. ${nameOf('operation', row.operationId)}`}
            note={[row.product, nameOf('workstation', row.workstationId)]
              .filter(Boolean)
              .join(', ')}
            progress={t('dtvOutput.progress', {
              done: figure(row.done),
              total: figure(row.total),
              uom: uoms.name(row.uomId).toLocaleLowerCase(),
            })}
            problem={problemOf(row)}
            busy={busy}
            onChange={(next) => set(row.id, next)}
          />
        ))}
      </div>
    </FormDialog>
  );
}

function OperationCard({
  row,
  title,
  note,
  progress,
  problem,
  busy,
  onChange,
}: {
  readonly row: SheetRow;
  readonly title: string;
  readonly note: string;
  readonly progress: string;
  readonly problem: string | undefined;
  readonly busy: boolean;
  readonly onChange: (next: Typed) => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = `dtv-output-${row.id}`;
  const moment = (name: 'from' | 'to'): ReactElement => {
    const [day, time] = row[name].split('T');
    const label = t(`dtvOutput.${name}`);
    return (
      <FormField id={`${id}-${name}`} label={label}>
        <div className='flex gap-2'>
          <DatePicker
            id={`${id}-${name}`}
            className='min-w-0 flex-1'
            label={label}
            value={day}
            clearable={false}
            disabled={busy}
            onChange={(next) => onChange({ [name]: `${next}T${time}` })}
          />
          <span className='w-20 shrink-0'>
            <TimeInput
              className='w-full'
              label={t('dtvOutput.timeOf', { name: label })}
              value={time}
              disabled={busy}
              onChange={(next) => onChange({ [name]: `${day}T${next}` })}
            />
          </span>
        </div>
      </FormField>
    );
  };
  return (
    <section
      aria-label={title}
      className={cn(
        'grid gap-3 rounded-xl border bg-card p-3',
        problem && 'border-destructive',
      )}
    >
      <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
        <div className='min-w-0'>
          <b className='block text-sm break-words'>{title}</b>
          <span className='text-13 text-muted-foreground'>{note}</span>
        </div>
        <span className='text-13 text-muted-foreground tabular-nums'>
          {row.left > 0 ? progress : t('dtvOutput.done', { progress })}
        </span>
      </div>
      {row.left > 0 ? (
        <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
          <FormField id={`${id}-qty`} label={t('dtvOutput.qty')}>
            <NumberCell
              id={`${id}-qty`}
              value={String(row.qty)}
              unit='number'
              label={t('dtvOutput.qty')}
              invalid={Boolean(problem)}
              readOnly={busy}
              className='h-11 w-full text-base font-semibold'
              onChange={(qty) => onChange({ qty })}
            />
          </FormField>
          <FormField id={`${id}-who`} label={t('dtvOutput.who')}>
            <Input
              id={`${id}-who`}
              className='h-11'
              maxLength={140}
              value={row.who}
              disabled={busy}
              onChange={(event) => onChange({ who: event.target.value })}
            />
          </FormField>
          {moment('from')}
          {moment('to')}
        </div>
      ) : null}
      {problem ? (
        <p role='alert' className='text-13 text-destructive'>
          {problem}
        </p>
      ) : null}
    </section>
  );
}
