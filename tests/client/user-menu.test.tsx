import { AppThemeProvider } from '../../client/theme/index.js';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { UserMenu } from '../../client/layouts/components/user-menu.js';
import { renderAuthenticatedClient } from '../helpers/authenticated-client.js';

// jsdom has no media queries; the real account menu includes the theme provider.
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

it("drills into the appearance choices on a phone instead of covering the menu's other rows", async () => {
  vi.stubGlobal('innerWidth', 390);
  await renderAuthenticatedClient(
    <AppThemeProvider>
      <UserMenu />
    </AppThemeProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Open account menu' }));
  const menu = await screen.findByRole('menu');
  expect(
    within(menu).getByRole('menuitem', { name: 'Sign out' }),
  ).toBeVisible();
  await user.click(within(menu).getByRole('menuitem', { name: 'Theme' }));
  // The choices take the menu's place, with a way back; no flyout opens beside it.
  expect(
    await within(menu).findByRole('menuitemradio', { name: 'Dark' }),
  ).toBeVisible();
  expect(within(menu).queryByRole('menuitem', { name: 'Sign out' })).toBeNull();
  expect(screen.getAllByRole('menu')).toHaveLength(1);
  await user.click(within(menu).getByRole('menuitem', { name: 'Theme' }));
  expect(
    await within(menu).findByRole('menuitem', { name: 'Sign out' }),
  ).toBeVisible();
});

it('uses CJK name endings in the avatar while retaining the full account name and picture', async () => {
  const view = await renderAuthenticatedClient(
    <AppThemeProvider>
      <UserMenu />
    </AppThemeProvider>,
  );
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Open account menu' });
  await user.tab();
  for (const [name, expected] of [
    ['周建国', '建国'],
    ['欧阳娜娜', '娜娜'],
    ['李雷', '李雷'],
    ['周 建国', '建国'],
    ['Li Lei', 'LL'],
    ['周', '周'],
  ] as const) {
    await act(async () => {
      const response = await view.identity().client.updateUser({ name });
      expect(response.error).toBeNull();
      await view.identity().refresh();
    });
    expect(trigger).toHaveTextContent(expected);
    await user.keyboard('{Enter}');
    expect(
      within(screen.getByRole('menu')).getByText(name, { exact: true }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
  }
  await act(async () => {
    const response = await view.identity().client.updateUser({ name: '' });
    expect(response.error).toBeNull();
    await view.identity().refresh();
  });
  expect(trigger).toHaveTextContent(view.session.user.email[0]!.toUpperCase());
  await act(async () => {
    const response = await view
      .identity()
      .client.updateUser({ image: 'https://example.test/avatar.png' });
    expect(response.error).toBeNull();
    await view.identity().refresh();
  });
  expect(trigger.querySelector('img')).toHaveAttribute(
    'src',
    'https://example.test/avatar.png',
  );
  expect(trigger).not.toHaveTextContent('周');
});
