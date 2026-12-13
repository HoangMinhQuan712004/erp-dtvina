import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { AddPersonDialog } from '../../client/pages/settings/user-admin/add-person-dialog.js';
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';

const renderAuthenticatedClient = createAuthenticatedClientRenderer();

describe('"Thêm người" (cai-dat-5-man-v2, 03-them-nguoi)', () => {
  it('is ONE dialog: the invitation form first, the create form after the second card, no second dialog', async () => {
    await renderAuthenticatedClient(
      <AddPersonDialog
        ways={['invite', 'create']}
        onClose={() => undefined}
        onCreated={() => undefined}
      />,
    );
    expect(await screen.findByText('Add people')).toBeVisible();
    const invite = screen.getByRole('radio', {
      name: /Send an invitation by email/,
    });
    const create = screen.getByRole('radio', {
      name: /Create the account now/,
    });
    expect(invite).toBeChecked();
    // The invitation form is in the dialog: its address field and send button.
    expect(await screen.findByRole('textbox', { name: /Email/ })).toBeVisible();
    expect(
      screen.queryByLabelText(/^Password/, { selector: 'input' }),
    ).toBeNull();

    const user = userEvent.setup();
    await user.click(create);
    expect(create).toBeChecked();
    // The create form replaced the invitation form inside the same dialog.
    expect(
      await screen.findByRole('button', { name: 'Create account' }),
    ).toBeVisible();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(
      within(screen.getByRole('dialog')).getByText('Add people'),
    ).toBeVisible();
  });

  it('with one way allowed shows no cards and opens straight on that form', async () => {
    await renderAuthenticatedClient(
      <AddPersonDialog
        ways={['create']}
        onClose={() => undefined}
        onCreated={() => undefined}
      />,
    );
    expect(
      await screen.findByRole('button', { name: 'Create account' }),
    ).toBeVisible();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});
