import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useDataChange } from '#hooks/use-data-changes';
import { recall, remember } from '#lib/remembered-answers';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { textOf } from '../catalogs/form-model.js';
import { useCatalogLinks } from '../catalogs/links.js';
import { CARD } from '../catalogs/module-home.js';
import { momentText } from '#lib/day-text';

const RECENT = 6;
const ROW =
  'flex min-h-12 min-w-0 items-center gap-3 rounded-lg px-2 py-1 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

interface Change {
  readonly type: string;
  readonly record: Readonly<Record<string, unknown>> & { readonly id: string };
}

/** The documents changed last across the types the viewer may open: each type is asked, the newest few are kept. */
function useRecentVouchers(types: readonly string[]) {
  const api = useApiClient();
  const wanted = types.join(',');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    readonly wanted: string;
    readonly items?: readonly Change[];
  }>();
  const kept = recall<readonly Change[]>(api, `recent:${wanted}`);
  const scopes = useMemo(
    () => (wanted ? wanted.split(',').map((type) => `documents/${type}`) : []),
    [wanted],
  );
  useDataChange(scopes, () => setAttempt((count) => count + 1));
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    void Promise.allSettled(
      wanted.split(',').map(async (type) => {
        const { data } = await api.request<{
          data: { items: Change['record'][] };
        }>({
          path: `documents/${type}/records`,
          query: { sort: '-updatedAt', limit: String(RECENT) },
          signal: controller.signal,
        });
        return data.items.map((record) => ({ type, record }));
      }),
    ).then((answers) => {
      if (controller.signal.aborted) return;
      // A type the viewer may not read is left out; any other failure fails the block.
      const broken = answers.some(
        (answer) =>
          answer.status === 'rejected' &&
          (answer.reason as { status?: number } | undefined)?.status !== 403,
      );
      const items = broken
        ? undefined
        : answers
            .flatMap((answer) =>
              answer.status === 'fulfilled' ? answer.value : [],
            )
            .sort((a, b) =>
              textOf(b.record.updatedAt).localeCompare(
                textOf(a.record.updatedAt),
              ),
            )
            .slice(0, RECENT);
      remember(api, `recent:${wanted}`, items);
      setResult({ wanted, items });
    });
    return () => controller.abort();
  }, [api, wanted, attempt]);
  const current = result?.wanted === wanted ? result : undefined;
  return {
    // Until this visit's answer arrives, the one of the last visit.
    items: current ? current.items : kept,
    failed: current !== undefined && current.items === undefined,
    retry: () => {
      setResult(undefined);
      setAttempt((count) => count + 1);
    },
  };
}

/** "Mới cập nhật" of an overview whose records are documents (Kế toán, Tài sản). */
export function RecentDocuments({
  types,
  tone,
  icons,
}: {
  readonly types: readonly string[];
  readonly tone: Tone;
  readonly icons: Readonly<Record<string, LucideIcon>>;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const links = useCatalogLinks('accounting');
  const recent = useRecentVouchers(types);
  return (
    <section
      aria-label={t('accountingReports.home.recent')}
      data-slot='catalog-home-recent'
      data-home-recent
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('accountingReports.home.recent')}
      </h2>
      {recent.failed ? (
        <div
          role='alert'
          className='flex flex-wrap items-center gap-2 px-2 text-sm text-muted-foreground'
        >
          {t('accountingReports.home.failed')}
          <Button
            variant='link'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={recent.retry}
          >
            {t('accountingReports.states.retry')}
          </Button>
        </div>
      ) : !recent.items ? (
        <div className='flex flex-col gap-2 px-2' aria-busy='true'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-full' />
        </div>
      ) : recent.items.length === 0 ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {t('accountingReports.home.noChanges')}
        </p>
      ) : (
        <ul className='flex flex-col'>
          {recent.items.map(({ type, record }) => {
            const path = links.recordPath(type, record.id);
            const at = textOf(record.updatedAt);
            const status = record.status;
            const isInvoice =
              type === 'salesInvoice' || type === 'purchaseInvoice';
            const body = (
              <>
                <IconTile
                  icon={icons[type] ?? BookOpenText}
                  tone={tone}
                  size={24}
                />
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span
                    className='truncate font-medium'
                    title={textOf(record.number)}
                  >
                    {textOf(record.number) || record.id}
                  </span>
                  <time
                    dateTime={at}
                    title={momentText(at)}
                    className='text-xs text-muted-foreground'
                  >
                    {relativeTime(at, i18n.language)}
                  </time>
                </span>
                {isInvoice ? (
                  <InvoiceStatusBadge record={record} size='sm' />
                ) : DOCUMENT_STATUSES.includes(status as DocumentStatus) ? (
                  <StatusBadge status={status as DocumentStatus} size='sm'>
                    {t(`docs.statuses.${status as DocumentStatus}`)}
                  </StatusBadge>
                ) : null}
              </>
            );
            return (
              <li key={`${type}-${record.id}`}>
                {path ? (
                  <Link to={path} className={ROW}>
                    {body}
                  </Link>
                ) : (
                  <div className={cn(ROW, 'hover:bg-transparent')}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
