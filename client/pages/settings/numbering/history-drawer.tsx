import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useOutletContext } from 'react-router';

import { Loading } from '#components/loading';
import { RouteDrawer } from '#components/route-drawer';

import { useAuditLabels } from '../audit/labels.js';
import type { AuditEvent } from '../audit/model.js';
import { SettingsError } from '../shared.js';
import type { NumberingOutlet } from './index.js';

const LIMIT = 60;

/**
 * "Lịch sử" (`history`): what was changed in the numbering of the type on the page, newest first, read from the audit
 * trail (`GET /api/audit/events?module=numbering`). The trail's rows are named `<type>: <pattern>`, so the type's rows are
 * the ones whose label starts with its key; the order and the manual-number switch are named by the type's key alone.
 */
export default function NumberingHistoryDrawer(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const labels = useAuditLabels();
  const outlet = useOutletContext<NumberingOutlet | undefined>();
  const type = outlet?.state?.type;
  const events = useQuery({
    queryKey: ['numbering-history', type],
    enabled: Boolean(type),
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: AuditEvent[] }>({
          path: 'audit/events',
          query: { module: 'numbering', q: type, pageSize: LIMIT },
          signal,
        })
      ).data.filter(
        (event) =>
          event.objectId === type || event.objectLabel?.startsWith(`${type}:`),
      ),
  });
  const rows = events.data ?? [];
  return (
    <RouteDrawer
      title={t('numbering.admin.history')}
      description={outlet?.title || undefined}
      resizeKey='numbering.history'
    >
      <SettingsError error={events.error} retry={() => void events.refetch()} />
      {events.isPending && type ? <Loading /> : null}
      {events.data && !rows.length ? (
        <p className='text-sm text-muted-foreground'>
          {t('numberingRedo.historyEmpty')}
        </p>
      ) : null}
      {rows.length ? (
        <ol className='flex flex-col divide-y'>
          {rows.map((event) => (
            <li key={event.id} className='flex flex-col gap-0.5 py-3 first:pt-0'>
              <span className='text-sm font-medium'>
                {labels.action(event.action)}
              </span>
              {event.objectLabel && event.objectLabel !== type ? (
                <span className='font-mono text-sm break-all'>
                  {event.objectLabel.replace(`${type}: `, '')}
                </span>
              ) : null}
              <span className='text-xs text-muted-foreground'>
                {labels.actor(event)} {labels.time(event.occurredAt)}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </RouteDrawer>
  );
}
