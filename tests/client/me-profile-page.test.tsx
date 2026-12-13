import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ProfilePage from '../../client/pages/me/profile.js';
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';

const renderAuthenticatedClient = createAuthenticatedClientRenderer();

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});

/** The name the session carries: what the account corner reads. */
function SessionName() {
  const { session } = useAuthentication();
  return <output data-testid='session-name'>{session?.user.name}</output>;
}

describe('Hồ sơ edits itself (ca-nhan-v4, 05-ho-so)', () => {
  it('has no Edit button, shows the save bar only after the first change, and the saved name reaches the session', async () => {
    await renderAuthenticatedClient(
      <>
        <SessionName />
        <ProfilePage />
      </>,
    );
    const input = await screen.findByLabelText('Full name');
    // Editable at once: no "Sửa" gate (owner rule), and no bar while nothing changed.
    expect(input).toBeEnabled();
    expect(screen.queryByRole('button', { name: /^Edit$/ })).toBeNull();
    expect(
      screen.queryByRole('region', { name: 'You changed your profile' }),
    ).toBeNull();
    expect(screen.getByRole('link', { name: /Set in Inbox/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/inbox?delegations=1'),
    );

    const user = userEvent.setup();
    await user.clear(input);
    // An empty name cannot be saved.
    expect(
      await screen.findByText('The full name cannot be empty'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();

    await user.type(input, 'Renamed Admin');
    expect(
      await screen.findByRole('region', { name: 'You changed your profile' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect((await screen.findByText(/Profile saved|Could not save|changed elsewhere/)).textContent).toBe('Profile saved');
    await waitFor(() =>
      expect(screen.getByTestId('session-name')).toHaveTextContent(
        'Renamed Admin',
      ),
    );
    // The bar goes away once saved, and the field keeps the saved name.
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: 'You changed your profile' }),
      ).toBeNull(),
    );
    expect(screen.getByLabelText('Full name')).toHaveValue('Renamed Admin');
  });

  it('"Discard changes" puts the saved name back', async () => {
    await renderAuthenticatedClient(<ProfilePage />);
    const input = await screen.findByLabelText('Full name');
    const saved = (input as HTMLInputElement).value;
    const user = userEvent.setup();
    await user.type(input, ' Extra');
    await user.click(
      await screen.findByRole('button', { name: 'Discard changes' }),
    );
    expect(screen.getByLabelText('Full name')).toHaveValue(saved);
    expect(
      screen.queryByRole('button', { name: 'Discard changes' }),
    ).toBeNull();
  });
});
