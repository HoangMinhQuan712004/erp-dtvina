/**
 * DT Vina is always light (`client/project/dtvina/light-only.ts`), in the browser as it is installed: `underTest` is off while the
 * modules load, because the core's tests keep the three colour modes.
 */
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => {
  const value = process.env.VITEST;
  delete process.env.VITEST;
  return value;
});

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '../../client/components/ui/dropdown-menu.js';
import viVN from '../../client/locales/vi-VN.js';
import AppearancePage from '../../client/pages/me/appearance.js';
import {
  AppThemeProvider,
  ThemeSettings,
  useTheme,
} from '../../client/theme/index.js';
import { initializeTheme } from '../../client/theme/theme-preferences.js';
import { themePresets } from '../../client/theme/theme-presets.js';
import packageMetadata from '../../package.json' with { type: 'json' };

process.env.VITEST = held;

const SAVED = 'nocobase:main:theme:color-scheme';

/** What the server writes into the page. */
const serve = (app: Record<string, unknown>): void => {
  document.getElementById('nocobase-runtime-config')?.remove();
  const element = document.createElement('script');
  element.id = 'nocobase-runtime-config';
  element.type = 'application/json';
  element.textContent = JSON.stringify({
    version: 1,
    config: { app: { basePath: '/main', ...app } },
  });
  document.head.append(element);
};

const expectLight = (): void => {
  expect(document.documentElement).toHaveClass('light');
  expect(document.documentElement).not.toHaveClass('dark');
  expect(document.documentElement.style.colorScheme).toBe('light');
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('class');
  document.documentElement.removeAttribute('style');
  serve({});
  // A device set to dark.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-color-scheme: dark)',
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});

function Mode(): ReactElement {
  return <output>{useTheme().resolvedTheme}</output>;
}

it.each([null, 'dark', 'system'])(
  'is light from the first paint on, with %s kept in the browser and a dark device',
  (saved) => {
    if (saved) localStorage.setItem(SAVED, saved);
    initializeTheme(
      '/main/',
      themePresets.map(({ id }) => id),
    );
    // Before React draws anything.
    expectLight();
    render(
      <AppThemeProvider>
        <Mode />
      </AppThemeProvider>,
    );
    expectLight();
    expect(screen.getByRole('status')).toHaveTextContent('light');
    // A tab of the version before writes its choice.
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: SAVED, newValue: 'dark' }),
      );
    });
    expectLight();
  },
);

it('is light though the configuration of the server says dark', () => {
  serve({ defaultColorScheme: 'dark' });
  initializeTheme(
    '/main/',
    themePresets.map(({ id }) => id),
  );
  expectLight();
});

it('offers the themes and no colour mode in the account menu', async () => {
  render(
    <AppThemeProvider>
      <DropdownMenu>
        <DropdownMenuTrigger>Account</DropdownMenuTrigger>
        <DropdownMenuContent>
          <ThemeSettings inline />
        </DropdownMenuContent>
      </DropdownMenu>
    </AppThemeProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Account' }));
  expect(await screen.findAllByRole('menuitemradio')).toHaveLength(
    themePresets.length,
  );
  for (const name of ['Light', 'Dark', 'System'])
    expect(screen.queryByRole('menuitemradio', { name })).toBeNull();
  expect(screen.queryByText('Color mode')).toBeNull();
});

it('offers the themes and no colour mode in the personal settings', async () => {
  await renderWithApp(
    <AppThemeProvider>
      <AppearancePage />
    </AppThemeProvider>,
    {
      locale: 'vi-VN',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: { ...viVN } },
      fetch: answerApi(() => ({ data: [] })),
    },
  );
  const themes = await screen.findByRole('group', {
    name: new RegExp(viVN.personal.me.appearance.rows, 'u'),
  });
  expect(within(themes).getAllByRole('radio')).toHaveLength(
    themePresets.length,
  );
  expect(screen.queryByText(viVN.personal.me.appearance.background)).toBeNull();
  for (const word of [viVN.appearance.light, viVN.appearance.dark])
    expect(screen.queryByText(word)).toBeNull();
});
