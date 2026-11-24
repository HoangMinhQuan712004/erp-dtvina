import type { ReactElement } from 'react';

import { ProfileDrawer } from './profile.js';

/**
 * `settings/permissions/users/:userId`: a person's profile drawer over Vai trò (Người nhận, a history line), with the
 * role and tab underneath kept. Without `userTab` it opens at Quyền, as this address always has.
 */
export default function ProfileOverRoles(): ReactElement {
  return <ProfileDrawer inList={false} defaultTab='access' />;
}
