import { AppThemeProvider } from '../../client/theme/index.js';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserMenu } from '../../client/layouts/components/user-menu.tsx';
import { renderAuthenticatedClient } from '../helpers/authenticated-client.js';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import {
  currentDevice,
  rememberDevice,
} from '@nocobase/app-plugin-notification-web-push/client';
import { useEffect, type ReactElement } from 'react';
import { useHref } from 'react-router';

// jsdom has no media queries; the real account menu includes the theme provider and the phone check (useIsMobile),
// which listens with the standard addEventListener API.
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

async function openAccountMenu(): Promise<void> {
  act(() => screen.getByRole('button', { name: 'Open account menu' }).focus());
  await userEvent.keyboard('{Enter}');
}
async function signOutFromMenu() {
  await openAccountMenu();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
}

/** Marks this browser as subscribed to Web Push under a device id the server does not know. */
function RememberedPushDevice({
  onBase,
}: {
  readonly onBase: (base: string, userId: string) => void;
}): ReactElement | null {
  const base = useHref('/');
  const userId = useAuthentication().session?.user.id;
  useEffect(() => {
    if (!userId) return;
    rememberDevice(base, userId, crypto.randomUUID());
    onBase(base, userId);
  }, [base, userId, onBase]);
  return null;
}

describe('account menu sign out', () => {
  it('ends the server session and refreshes the displayed identity', async () => {
    const view = await renderAuthenticatedClient(
      <AppThemeProvider>
        <UserMenu />
      </AppThemeProvider>,
    );
    await signOutFromMenu();
    await waitFor(() => expect(view.identity().session).toBeNull());
    expect(
      await (await view.session.fetch('/auth/get-session')).json(),
    ).toBeNull();
    expect(view.toasts()).toHaveLength(0);
    await openAccountMenu();
    expect(screen.queryByText(view.session.user.email)).not.toBeInTheDocument();
  });
  it('reports a rejected origin without pretending the session ended', async () => {
    const view = await renderAuthenticatedClient(
      <AppThemeProvider>
        <UserMenu />
      </AppThemeProvider>,
      {
        beforeRequest(request) {
          // Exercise the real origin guard and error resolver, not a fabricated authentication result.
          if (request.url.endsWith('/sign-out'))
            request.headers.set('origin', 'https://untrusted.example');
        },
      },
    );
    await signOutFromMenu();
    await waitFor(() => expect(view.toasts()).toHaveLength(1));
    expect(view.toasts()[0]).toMatchObject({
      type: 'error',
      title: expect.stringContaining('This origin is not trusted.'),
    });
    expect(view.identity().session?.user.id).toBe(view.session.user.id);
    expect(
      await (await view.session.fetch('/auth/get-session')).json(),
    ).toMatchObject({ user: { id: view.session.user.id } });
    await openAccountMenu();
    expect(
      await screen.findByRole('menuitem', { name: 'Sign out' }),
    ).not.toHaveAttribute('aria-disabled', 'true');
  });
  it('reports a network failure and successfully retries sign-out', async () => {
    let offline = true;
    const view = await renderAuthenticatedClient(
      <AppThemeProvider>
        <UserMenu />
      </AppThemeProvider>,
      {
        beforeRequest(request) {
          // Network loss cannot be produced by the in-process server.
          if (offline && request.url.endsWith('/sign-out'))
            throw new TypeError('Failed to fetch');
        },
      },
    );
    await signOutFromMenu();
    await waitFor(() => expect(view.toasts()).toHaveLength(1));
    expect(view.toasts()[0]).toMatchObject({
      type: 'error',
      title: 'Could not reach the server. Check your connection and try again.',
    });
    expect(view.identity().session?.user.id).toBe(view.session.user.id);
    expect(
      await (await view.session.fetch('/auth/get-session')).json(),
    ).toMatchObject({ user: { id: view.session.user.id } });
    offline = false;
    await signOutFromMenu();
    await waitFor(() => expect(view.identity().session).toBeNull());
    expect(
      await (await view.session.fetch('/auth/get-session')).json(),
    ).toBeNull();
    expect(view.toasts()).toHaveLength(1);
  });
  it('removes this browser from Web Push first and stops sign-out when that fails', async () => {
    let pushOffline = true;
    let remembered: { base: string; userId: string } | undefined;
    const view = await renderAuthenticatedClient(
      <AppThemeProvider>
        <RememberedPushDevice
          onBase={(base, userId) => (remembered = { base, userId })}
        />
        <UserMenu />
      </AppThemeProvider>,
      {
        beforeRequest(request) {
          if (pushOffline && request.url.includes('/webPush/subscriptions/'))
            throw new TypeError('Failed to fetch');
        },
      },
    );
    await waitFor(() => expect(remembered).toBeDefined());
    await signOutFromMenu();
    await waitFor(() => expect(view.toasts()).toHaveLength(1));
    expect(view.toasts()[0]).toMatchObject({
      type: 'error',
      title:
        'Unable to remove this browser from push notifications. Please try again.',
    });
    expect(view.identity().session?.user.id).toBe(view.session.user.id);

    // The device was already removed on the server (404): forget it and finish signing out.
    pushOffline = false;
    await signOutFromMenu();
    await waitFor(() => expect(view.identity().session).toBeNull());
    expect(currentDevice(remembered!.base, remembered!.userId)).toBeNull();
    expect(view.toasts()).toHaveLength(1);
  });
});
