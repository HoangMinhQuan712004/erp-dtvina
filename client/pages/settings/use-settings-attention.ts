import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

import { useListData } from '#hooks/use-list-data';
import {
  SYSTEM_STATUS_PATH,
  type SystemStatus,
} from '#hooks/use-system-status';
import type { SettingsEntry } from '#lib/settings-arrangement';

import { findRoute } from './find-route.js';
import { useRolePermission, useUserPermission } from './hooks.js';
import {
  broken,
  buildJobs,
  splitJobs,
  type FrontData,
  type JobKey,
  type JobLinks,
} from './settings-attention.js';

export const FRONT_PATH = 'erp/settingsFront';

/**
 * What the front page of System settings shows: one read for every module's numbers, and the system status only for
 * whoever may open that page. `entries` are the settings pages the viewer may open, by their key.
 */
export function useSettingsFront(
  entries: ReadonlyMap<string, SettingsEntry>,
  routes: readonly AppClientRegisteredRoute[],
) {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  const front = useListData<{ data: FrontData }>(FRONT_PATH);
  const watches = entries.has('systemStatus');
  const system = useListData<{ data: SystemStatus }>(SYSTEM_STATUS_PATH, {
    active: watches,
  });
  const mayAddUsers = useUserPermission('create');
  const mayAddRoles = useRolePermission('create');
  const mayEditUnits = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const links = useMemo<JobLinks>(() => {
    const path = (key: string) => entries.get(key)?.route.path;
    const users = path('settingsUsers');
    const roles = path('settingsPermissions');
    return {
      organization: mayEditUnits ? path('settingsOrganization') : undefined,
      users,
      newUser: users && mayAddUsers ? `${users}/create` : undefined,
      newRole: roles && mayAddRoles ? `${roles}/roles/new` : undefined,
      company: path('accountingCompany'),
      systemStatus: path('systemStatus'),
      channels: entries.has('notificationManagement')
        ? (findRoute(routes, 'notificationChannels')?.path ??
          path('notificationManagement'))
        : undefined,
    };
  }, [entries, routes, mayAddUsers, mayAddRoles, mayEditUnits]);
  const data = front.data?.data;
  const status = watches ? system.data?.data : undefined;
  const jobs = useMemo(
    () => buildJobs({ front: data, status, links }),
    [data, status, links],
  );
  const split = useMemo(
    () => splitJobs(jobs, data?.postponed ?? []),
    [jobs, data?.postponed],
  );
  const statusFailed = watches && system.error !== undefined && !status;
  const frontFailed = front.error !== undefined && !data;
  const incomplete =
    frontFailed ||
    statusFailed ||
    (data !== undefined &&
      [
        data.features,
        data.company,
        data.people,
        data.organization,
        data.roles,
        data.push,
        data.approvals,
        data.numbering,
      ].some(broken));
  const loading =
    (!data && !frontFailed) || (watches && !status && !statusFailed);
  const reload = (): void => {
    front.reload();
    if (watches) system.reload();
  };
  const postpone = async (
    keys: readonly JobKey[],
    postponed: boolean,
  ): Promise<void> => {
    try {
      const answer = await api.request<{ data: { postponed: string[] } }>({
        path: `${FRONT_PATH}/postponed`,
        method: 'PUT',
        json: { keys, postponed },
      });
      if (front.data)
        front.replaceData({
          data: { ...front.data.data, postponed: answer.data.postponed },
        });
    } catch {
      toaster.show({
        type: 'error',
        title: t('settingsFront.jobs.postponeFailed'),
      });
    }
  };
  return {
    data,
    status,
    links,
    ...split,
    loading,
    frontFailed,
    statusFailed,
    incomplete,
    reload,
    postpone,
  };
}

export type SettingsFront = ReturnType<typeof useSettingsFront>;
