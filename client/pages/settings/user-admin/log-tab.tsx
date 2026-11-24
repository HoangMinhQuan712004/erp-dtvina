import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeft } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import {
  useLocation,
  useNavigate,
  useSearchParams,
  type To,
} from 'react-router';

import { TabBody, TabToolbar } from '#components/list-detail';
import { Button } from '#components/ui/button';

import { AuditEventView } from '../audit/event-detail.js';
import { dayBoundary } from '../audit/model.js';
import { HISTORY_KINDS, HISTORY_PARAMS } from '../permissions/data.js';
import { HistoryToolbar } from '../permissions/log-tab.js';
import { PermissionHistory } from '../permissions/trail.js';
import { TRAIL_RETURN } from '../permissions/trail-groups.js';

/** The profile's address key of the audit row whose details Nhật ký shows in place of its list. */
export const LOG_EVENT_PARAM = 'logEvent';

/**
 * The profile's Nhật ký tab (components.md, "A record's change log is its own Nhật ký tab"): every change to the
 * person's access, newest first, filtered by time, Loại and Người làm with the toolbar of a role's Nhật ký, paged by
 * cursor. Rows are not grouped into "N người", since every row is about this one person (`TrailList`, scope `user`).
 * The filters live in the profile's address, so a reload or a shared link keeps them.
 *
 * A line opens the audit's "Chi tiết thao tác" inside the profile, in place of the list with a Back button
 * (`logEvent` in the address), not as the audit drawer: the profile is already a drawer, and a drawer never stacks on
 * a drawer (overlay.md, stacking; components.md, "A record's change log is its own Nhật ký tab"). The reader keeps the
 * person in view and returns to the same filters and scroll. Without the audit's read right (`canAudit`) lines stay
 * plain text.
 */
export function UserLog({
  userId,
  canAudit,
}: {
  readonly userId: string;
  readonly canAudit: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const go = useCallback(
    (next: Record<string, string | undefined>) =>
      setParams(
        (old) => {
          const copy = new URLSearchParams(old);
          for (const [key, value] of Object.entries(next)) {
            if (value) copy.set(key, value);
            else copy.delete(key);
          }
          return copy;
        },
        { replace: true },
      ),
    [setParams],
  );
  const eventTo = useCallback(
    (eventId: string): To => {
      const next = new URLSearchParams(params);
      next.set(LOG_EVENT_PARAM, eventId);
      return { search: `?${next}` };
    },
    [params],
  );
  const eventId = canAudit ? params.get(LOG_EVENT_PARAM) : null;
  if (eventId) {
    const back = () => {
      if ((location.state as typeof TRAIL_RETURN | null)?.trailReturn)
        void navigate(-1);
      else go({ [LOG_EVENT_PARAM]: undefined });
    };
    return (
      <>
        <TabToolbar>
          <Button variant='ghost' className='-ml-2' onClick={back}>
            <ArrowLeft aria-hidden />
            {t('permissionAdmin.trail.backToLog')}
          </Button>
        </TabToolbar>
        <TabBody>
          <section
            aria-label={t('audit.detail.title')}
            className='flex flex-col gap-4'
          >
            <h3 className='text-sm font-medium text-muted-foreground'>
              {t('audit.detail.title')}
            </h3>
            <AuditEventView eventId={eventId} />
          </section>
        </TabBody>
      </>
    );
  }
  const filtered = HISTORY_PARAMS.some((key) => params.get(key));
  return (
    <>
      <HistoryToolbar params={params} safeGo={go} withRole={false} />
      <TabBody>
        <PermissionHistory
          query={{
            userId,
            // The same address keys a role's Nhật ký reads (`log-tab.tsx`), without its Vai trò.
            kind: HISTORY_KINDS.find((kind) => kind === params.get('logKind')),
            actorId: params.get('logActor') || undefined,
            from: dayBoundary(params.get('from') ?? '', false),
            to: dayBoundary(params.get('to') ?? '', true),
          }}
          emptyMessage={
            filtered ? t('permissionAdmin.trail.noMatch') : undefined
          }
          eventTo={canAudit ? eventTo : undefined}
        />
      </TabBody>
    </>
  );
}
