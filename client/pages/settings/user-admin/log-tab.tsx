import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { TabBody } from '#components/list-detail';

import { dayBoundary } from '../audit/model.js';
import { HISTORY_KINDS, HISTORY_PARAMS } from '../permissions/data.js';
import { HistoryToolbar } from '../permissions/log-tab.js';
import { PermissionHistory } from '../permissions/trail.js';

/**
 * The profile's Nhật ký tab (components.md, "A record's change log is its own Nhật ký tab"): every change to the
 * person's access, newest first, filtered by time, Loại and Người làm with the toolbar of a role's Nhật ký, paged by
 * cursor. Rows are not grouped into "N người", since every row is about this one person (`TrailList`, scope `user`).
 * The filters live in the profile's address, so a reload or a shared link keeps them.
 */
export function UserLog({ userId }: { readonly userId: string }): ReactElement {
  const { t } = useTranslation();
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
        />
      </TabBody>
    </>
  );
}
