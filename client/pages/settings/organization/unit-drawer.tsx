import type { ReactElement } from 'react';
import {
  Navigate,
  useOutlet,
  useOutletContext,
  useParams,
  useSearchParams,
} from 'react-router';

import { upgradeParams } from './model.js';
import type { OrganizationOutlet } from './unit-form.js';

/**
 * `units/:unitId`, kept for old links and stored page grants (organization-ui.md, session T-C1): the table and its
 * unit drawer are gone, so the address opens the page at that unit (`?u=`), with its tab, replacing the old entry in
 * history. `units/:unitId/edit`, the edit dialog's address before the drawer, still opens the dialog over the page.
 */
export default function UnitDrawer(): ReactElement {
  const outlet = useOutletContext<OrganizationOutlet | undefined>();
  const child = useOutlet(outlet);
  const { unitId = '' } = useParams();
  const [params] = useSearchParams();
  if (child) return child;
  const next = new URLSearchParams({ u: unitId });
  for (const [key, value] of upgradeParams(params) ?? params)
    if (key !== 'u') next.append(key, value);
  return (
    <Navigate replace to={{ pathname: '..', search: `?${next.toString()}` }} />
  );
}
