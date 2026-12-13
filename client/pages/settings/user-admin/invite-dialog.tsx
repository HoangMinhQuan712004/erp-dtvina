import { FormDialog } from '#components/overlay';
import type { ReactElement } from 'react';

import { InviteLink } from './invite-parts.js';
import { useInvitePane } from './invite-pane.js';

export { InviteLink };

/**
 * "Mời" on the invitation list: addresses, the starting roles when the viewer may assign roles, and the email's
 * language; then one line per address with the link to copy. Sending is the Users plugin's
 * `POST /api/users/invitations`; the server rechecks `invite` (and `assign-role` for roles).
 */
export function InviteDialog({
  open,
  onClose,
  pendingEmails,
  profileHref,
  listHref,
}: {
  readonly open: boolean;
  /** `changed` when at least one invitation was created. */
  readonly onClose: (changed: boolean) => void;
  /** Addresses that already have an open invitation: sending again adds a second one. */
  readonly pendingEmails?: ReadonlySet<string>;
  readonly profileHref?: (userId: string) => string;
  /** Where the full list is, when the dialog opens from another page. */
  readonly listHref?: string;
}): ReactElement {
  const pane = useInvitePane({ onClose, pendingEmails, profileHref, listHref });
  return (
    <FormDialog
      open={open}
      onClose={pane.close}
      size='md'
      busy={pane.busy}
      dirty={pane.dirty}
      header={pane.header}
      footer={pane.footer}
    >
      {pane.body}
    </FormDialog>
  );
}
