import { ApiClientError } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useMemo } from 'react';

import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import type { SettingsGroup } from '#lib/settings-arrangement';

import { findRoute } from './find-route.js';
import {
  attentionItems,
  splitLead,
  type StuckAnswer,
} from './settings-attention.js';

type Answer<T> = { readonly data: T };

/** A refused read is not a fault: that module is simply not for this viewer. */
const failed = (error: unknown): boolean =>
  error !== undefined &&
  !(error instanceof ApiClientError && [401, 403, 404].includes(error.status));

/**
 * Asks the server for what each module the viewer may open has to say, once per visit, and turns the answers into the
 * block and the row sentences of the settings page. A module not on the page is not asked; a refused answer shows
 * nothing for it; any other failure is reported once (`failed`) so the page can say it does not know.
 */
export function useSettingsAttention(
  groups: readonly SettingsGroup[],
  routes: readonly AppClientRegisteredRoute[],
) {
  const entries = useMemo(
    () =>
      new Map(
        groups.flatMap((group) =>
          group.entries.map((entry) => [entry.key, entry] as const),
        ),
      ),
    [groups],
  );
  const has = (key: string): boolean => entries.has(key);
  const stuck = useListData<Answer<StuckAnswer>>('erp/settingsFigures/stuck', {
    active: has('settingsOrganization'),
  });
  const people = useListData<Answer<{ total: number; withoutUnit: number }>>(
    'erp/users/summary',
    { active: has('settingsUsers') },
  );
  const invitations = useListData<Answer<readonly { status: string }[]>>(
    'erp/users/invitations',
    { active: has('settingsUsers') },
  );
  const push = useListData<
    Answer<{ withoutDevice: number; configured: boolean }>
  >('erp/settingsFigures/pushCoverage', {
    active: has('notificationManagement'),
  });
  const units = useListData<Answer<readonly unknown[]>>('org/units', {
    active: has('settingsOrganization'),
  });
  const roles = useListData<Answer<readonly { editable?: boolean }[]>>(
    'erp/permissions/roles',
    { active: has('settingsPermissions') },
  );
  const company = useListData<
    Answer<{ companyName?: unknown; taxId?: unknown; address?: unknown }>
  >('accounting/company', { active: has('accountingCompany') });
  // A read of a module that is not on the page is switched off (`active`), and a switched-off read is always "loading".
  const reads = [
    [has('settingsOrganization'), stuck],
    [has('settingsUsers'), people],
    [has('settingsUsers'), invitations],
    [has('notificationManagement'), push],
    [has('settingsOrganization'), units],
    [has('settingsPermissions'), roles],
    [has('accountingCompany'), company],
  ] as const;
  const loading = reads.some(
    ([on, read]) => on && !read.error && read.data === undefined,
  );
  const unknown = reads.some(([on, read]) => on && failed(read.error));
  const noBooks = useFeatureOff('accounting');
  const to = useMemo(
    () => ({
      organization: entries.get('settingsOrganization')?.route.path,
      users: entries.get('settingsUsers')?.route.path,
      permissions: entries.get('settingsPermissions')?.route.path,
      company: entries.get('accountingCompany')?.route.path,
      channels:
        findRoute(routes, 'notificationChannels')?.path ??
        entries.get('notificationManagement')?.route.path,
    }),
    [entries, routes],
  );
  const split = useMemo(
    () =>
      splitLead(
        attentionItems({
          stuck: stuck.data?.data,
          push: push.data?.data,
          users: people.data?.data,
          expiredInvitations: invitations.data?.data.filter(
            (row) => row.status === 'expired',
          ).length,
          company: company.data?.data,
          noBooks,
          units: units.data?.data.length,
          roles: roles.data?.data.filter((role) => role.editable).length,
          to,
        }),
      ),
    [
      stuck.data,
      people.data,
      invitations.data,
      push.data,
      company.data,
      noBooks,
      units.data,
      roles.data,
      to,
    ],
  );
  const reload = (): void => {
    for (const [on, read] of reads) if (on && failed(read.error)) read.reload();
  };
  return { ...split, loading, unknown, reload };
}
