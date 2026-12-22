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

// The avatar opens on hover, and a drawer's × sits right over it: when the drawer closes under a still pointer the
// browser sends `pointerenter` with `movementX/Y` 0, and the menu used to open by itself.
function movePointer(target: Element, movement: number): void {
  const move = new MouseEvent('pointermove', { bubbles: true });
  Object.defineProperty(move, 'movementX', { value: movement });
  Object.defineProperty(move, 'movementY', { value: 0 });
  act(() => {
    target.dispatchEvent(move);
  });
}

it('does not open the account menu when the avatar appears under a pointer that did not move', async () => {
  await renderAuthenticatedClient(
    <AppThemeProvider>
      <UserMenu />
    </AppThemeProvider>,
  );
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Open account menu' });
  await user.hover(trigger);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.queryByRole('menu')).toBeNull();
  // A press (the click on ×) also cancels an earlier move: the pointer resting on it has not "moved to" the avatar.
  await user.unhover(trigger);
  movePointer(document.body, 5);
  await user.pointer({ keys: '[MouseLeft]', target: document.body });
  await user.hover(trigger);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.queryByRole('menu')).toBeNull();
});

it('still opens the account menu when the pointer moves onto the avatar, and on a click', async () => {
  await renderAuthenticatedClient(
    <AppThemeProvider>
      <UserMenu />
    </AppThemeProvider>,
  );
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Open account menu' });
  movePointer(trigger, 5);
  await user.hover(trigger);
  expect(await screen.findByRole('menu')).toBeVisible();
  await user.keyboard('{Escape}');
  await user.unhover(trigger);
  await user.click(trigger);
  expect(await screen.findByRole('menu')).toBeVisible();
});

it('offers "Change password" beside the personal settings', async () => {
  await renderAuthenticatedClient(
    <AppThemeProvider>
      <UserMenu />
    </AppThemeProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Open account menu' }));
  const menu = await screen.findByRole('menu');
  expect(
    within(menu).getByRole('menuitem', { name: 'Change password' }),
  ).toBeVisible();
});
