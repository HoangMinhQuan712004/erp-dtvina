import { useTranslation } from '@nocobase/i18n/client';
import { useLayoutEffect, type ReactElement } from 'react';
import {
  Outlet,
  useOutletContext,
  useParams,
  useSearchParams,
} from 'react-router';

import { Loading } from '#components/loading';
import { RouteDrawer } from '#components/route-drawer';

import { SettingsError } from '../shared.js';
import { DETAIL_TABS, type DetailTab } from './model.js';
import { UnitDetail } from './unit-detail.js';
import type { OrganizationOutlet } from './unit-form.js';

/**
 * `units/:unitId`: a unit opened from the table of the Organization page, in the right-hand drawer over the table
 * (docs/design/drawer.md, "Mở bản ghi bằng ngăn ở các module"). It shows the unit as the tree's side pane does; "Edit"
 * stacks the edit dialog on it (`units/:unitId/edit`), and closing that returns here.
 */
export default function UnitDrawer(): ReactElement {
  const { t } = useTranslation();
  const outlet = useOutletContext<OrganizationOutlet>();
  const { unitId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const drawer = outlet.drawer;
  const tree = outlet.tree;
  const unit = tree?.byId.get(unitId);
  const setOpen = drawer?.setOpen;
  // The page renders the unit actions' confirmations here while this is open, so they stack on the drawer.
  useLayoutEffect(() => {
    setOpen?.(unitId);
    return () => setOpen?.(undefined);
  }, [setOpen, unitId]);
  const tab: DetailTab =
    DETAIL_TABS.find((item) => item === params.get('tab')) ?? 'overview';

  return (
    <RouteDrawer title={unit?.title ?? t('org.detail.label')}>
      {!tree ? (
        <Loading />
      ) : !unit || !drawer ? (
        <SettingsError error={{ status: 404 }} />
      ) : (
        <UnitDetail
          unit={unit}
          tree={tree}
          tab={tab}
          onTab={(next) =>
            setParams(
              (old) => {
                const copy = new URLSearchParams(old);
                if (next === 'overview') copy.delete('tab');
                else copy.set('tab', next);
                return copy;
              },
              { replace: true },
            )
          }
          onSelect={drawer.open}
          canUpdate={drawer.canUpdate}
          canAssignRoles={drawer.canAssignRoles}
          actions={drawer.actions}
          reload={outlet.reload}
        />
      )}
      {drawer ? drawer.actions.dialog : null}
      <Outlet context={outlet} />
    </RouteDrawer>
  );
}
