import type { ReactElement } from 'react';

import { ProfileDrawer } from './profile.js';

/**
 * `settings/organization/users/:userId`: a person's profile drawer over Tổ chức (a unit's Thành viên, a person's sheet),
 * with the unit and tab underneath kept.
 */
export default function ProfileOverOrg(): ReactElement {
  return <ProfileDrawer inList={false} />;
}
