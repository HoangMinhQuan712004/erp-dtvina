import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';

import {
  QUEUE_ROOT,
  QUEUE_TONE,
  failureText,
  lastLine,
  queueDetailPath,
  type QueueRow,
  type QueueStatus,
} from '#components/submission-queue/model';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';

import { SettingsModulePage } from '../settings-module-page.js';

const PAGE = 50;
const ALL = '__all__';
const STATUSES: readonly QueueStatus[] = ['queued', 'finished', 'failed'];

interface Page {
  readonly data: readonly QueueRow[];
  readonly hasMore: boolean;
  readonly canUnlock: boolean;
  readonly types: readonly { type: string; title: string }[];
}

type State =
  | { readonly phase: 'loading' }
  | { readonly phase: 'failed' }
  | {
      readonly phase: 'ready';
      readonly rows: readonly QueueRow[];
      readonly hasMore: boolean;
      readonly types: Page['types'];
    };

const stamp = (value: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`;
};

/**
 * Hàng đợi duyệt phiếu, a page no menu lists (opened from a notice, a waiting document or Ctrl+K) (Frappe's Submission Queue list, `core/doctype/submission_queue`): the background
 * submits and cancels, newest first, filtered by document type, number (a prefix) and state. The banner of a document links here
 * with `refType` and `refId` ("All submissions"). A request opens in a drawer over the list. A person sees their own; the
 * manager of the accounting settings sees every one.
 */
export default function SubmissionQueuePage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [search, setSearch] = useSearchParams();
  const refType = search.get('refType') ?? '';
  const refId = search.get('refId') ?? '';
  const refLabel = search.get('refLabel') ?? '';
  const status = search.get('status') ?? '';
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [typed, setTyped] = useState(refLabel);
  const [more, setMore] = useState(0);

  // The number is typed freely; the list asks once the typing pauses.
  useEffect(() => {
    if (typed === refLabel) return undefined;
    const timer = window.setTimeout(() => {
      setSearch(
        (current) => {
          const next = new URLSearchParams(current);
          if (typed) next.set('refLabel', typed);
          else next.delete('refLabel');
          return next;
        },
        { replace: true },
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [typed, refLabel, setSearch]);

  useEffect(() => {
    let live = true;
    const query = new URLSearchParams({ limit: String(PAGE) });
    if (refType) query.set('refType', refType);
    if (refId) query.set('refId', refId);
    if (refLabel) query.set('refLabel', refLabel);
    if (status) query.set('status', status);
    // "Show more" reads the next page and keeps the rows already shown.
    query.set('offset', String(more * PAGE));
    void api
      .request<Page>({ path: `${QUEUE_ROOT}?${query}` })
      .then((answer) => {
        if (!live) return;
        setState((old) => ({
          phase: 'ready',
          rows:
            more > 0 && old.phase === 'ready'
              ? [...old.rows, ...answer.data]
              : answer.data,
          hasMore: answer.hasMore,
          types: answer.types,
        }));
      })
      .catch(() => {
        if (live) setState({ phase: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [api, refType, refId, refLabel, status, more]);

  function change(name: string, value: string): void {
    setMore(0);
    setSearch(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  }

  const filtered = Boolean(refType || refId || refLabel || status);
  const rows = state.phase === 'ready' ? state.rows : [];
  const types = state.phase === 'ready' ? state.types : [];
  const typeTitle = (key: string): string => {
    const found = types.find((item) => item.type === key);
    return found ? t(found.title) : key;
  };
  return (
    <SettingsModulePage
      layout='form'
      ownPage
      title={t('moduleMap.entries.submissionQueue')}
      description={t('accounting.submissionQueue.intro')}
    >
      <div className='flex flex-col gap-4' data-slot='submission-queue-page'>
        <div
          className='flex flex-wrap items-end gap-3'
          data-slot='submission-queue-filters'
        >
          <label className='flex min-w-40 flex-col gap-1 text-sm'>
            <span className='text-muted-foreground'>
              {t('accounting.submissionQueue.filterType')}
            </span>
            <Select
              value={refType || ALL}
              onValueChange={(value) =>
                change('refType', value === ALL ? '' : String(value))
              }
            >
              <SelectTrigger
                className='w-full pointer-coarse:min-h-11'
                data-slot='submission-queue-type'
              >
                <SelectValue>
                  {(value: string | null) =>
                    value === ALL || value === null
                      ? t('accounting.submissionQueue.anyType')
                      : typeTitle(value)
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {t('accounting.submissionQueue.anyType')}
                </SelectItem>
                {types.map((item) => (
                  <SelectItem key={item.type} value={item.type}>
                    {t(item.title)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className='flex min-w-44 flex-col gap-1 text-sm'>
            <span className='text-muted-foreground'>
              {t('accounting.submissionQueue.filterNumber')}
            </span>
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={t('accounting.submissionQueue.numberPlaceholder')}
              className='pointer-coarse:min-h-11'
              data-slot='submission-queue-number'
            />
          </label>
          <label className='flex min-w-40 flex-col gap-1 text-sm'>
            <span className='text-muted-foreground'>
              {t('accounting.submissionQueue.filterStatus')}
            </span>
            <Select
              value={status || ALL}
              onValueChange={(value) =>
                change('status', value === ALL ? '' : String(value))
              }
            >
              <SelectTrigger
                className='w-full pointer-coarse:min-h-11'
                data-slot='submission-queue-status'
              >
                <SelectValue>
                  {(value: string | null) =>
                    value === ALL || value === null
                      ? t('accounting.submissionQueue.anyStatus')
                      : t(`accounting.submissionQueue.status.${value}`)
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {t('accounting.submissionQueue.anyStatus')}
                </SelectItem>
                {STATUSES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {t(`accounting.submissionQueue.status.${item}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          {filtered ? (
            <Button
              type='button'
              variant='ghost'
              className='pointer-coarse:min-h-11'
              data-slot='submission-queue-clear'
              onClick={() => {
                setTyped('');
                setMore(0);
                setSearch({}, { replace: true });
              }}
            >
              {t('accounting.submissionQueue.clear')}
            </Button>
          ) : null}
        </div>
        {state.phase === 'loading' ? (
          <Skeleton className='h-32 w-full' />
        ) : null}
        {state.phase === 'failed' ? (
          <p className='text-sm text-destructive'>
            {t('accounting.submissionQueue.loadFailed')}
          </p>
        ) : null}
        {state.phase === 'ready' && !rows.length ? (
          <p className='rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground'>
            {filtered
              ? t('accounting.submissionQueue.emptyFiltered')
              : t('accounting.submissionQueue.empty')}
          </p>
        ) : null}
        <ul
          className='flex flex-col gap-2'
          data-slot='submission-queue-list'
        >
          {rows.map((row) => (
            <li key={row.id} data-slot='submission-queue-row'>
              <Link
                to={{
                  pathname: queueDetailPath(row.id),
                  search: search.toString(),
                }}
                className='flex flex-col gap-1 rounded-lg border p-3 hover:bg-accent/50 pointer-coarse:min-h-11'
              >
                <div className='flex flex-wrap items-center gap-2'>
                  <StatusBadge tone={QUEUE_TONE[row.status]} size='sm'>
                    {t(`accounting.submissionQueue.status.${row.status}`)}
                  </StatusBadge>
                  <span className='truncate font-medium'>
                    {row.refLabel ?? row.refId}
                  </span>
                  <span className='text-sm text-muted-foreground'>
                    {typeTitle(row.refType)}
                  </span>
                  {row.locked ? (
                    <Lock
                      aria-label={t('accounting.submissionQueue.lockedNow')}
                      className='size-3.5 text-muted-foreground'
                    />
                  ) : null}
                </div>
                <p className='text-sm text-muted-foreground'>
                  {t(`accounting.submissionQueue.actions.${row.action}`)}
                  {' - '}
                  {stamp(row.createdAt)}
                </p>
                {row.status === 'failed' && row.exception ? (
                  <p className='break-words text-sm text-destructive'>
                    {lastLine(failureText(row.exception, t))}
                  </p>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
        {state.phase === 'ready' && state.hasMore ? (
          <Button
            type='button'
            variant='secondary'
            className='self-start pointer-coarse:min-h-11'
            data-slot='submission-queue-more'
            onClick={() => setMore((value) => value + 1)}
          >
            {t('accounting.submissionQueue.more')}
          </Button>
        ) : null}
      </div>
      <Outlet />
    </SettingsModulePage>
  );
}
