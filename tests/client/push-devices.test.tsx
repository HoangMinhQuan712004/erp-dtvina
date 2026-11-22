import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import webPush from '@nocobase/app-plugin-notification-web-push/client/plugin';

import PushDevicesPage from '../../client/pages/account/push-devices.tsx';
import { renderAuthenticatedClient } from '../helpers/authenticated-client.js';

// The client plugin's own copy, loaded the way the registered plugin loads it in the application.
const webPushPlugin = webPush();

beforeEach(() => {
  // jsdom has no media queries; the device preferences check for an installed (standalone) application.
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
});

describe('browser notifications page', () => {
  it('shows the page heading and the signed-in person’s device preferences from the real Web Push API', async () => {
    const requests: string[] = [];
    await renderAuthenticatedClient(<PushDevicesPage />, {
      namespaces: { [webPushPlugin.packageName]: webPushPlugin.locales! },
      afterResponse(request, response) {
        if (new URL(request.url).pathname.includes('/api/webPush/'))
          requests.push(`${request.method} ${response.status}`);
      },
    });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Browser notifications' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Choose which of your browsers and devices receive push notifications from this application.',
      ),
    ).toBeInTheDocument();
    // The plugin's preferences load the caller's own devices; an authenticated request is answered, not refused.
    await waitFor(() => expect(requests).toContain('GET 200'));
    // No figure tiles over the list: each device's row shows its own state (docs/design/table.md, 2026-11-22).
    expect(document.querySelector('[data-slot="stat-strip"]')).toBeNull();
    expect(document.querySelector('[data-slot="stat-tile"]')).toBeNull();
  });
});
