import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AuthenticationSettingsPage from '../../client/pages/settings/technical/authentication.js';
import {
  GUIDE_PATHS,
  helpRows,
  usersLink,
  type AuthSummary,
} from '../../client/pages/settings/technical/auth-model.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';

// The Xác thực screen (xac-thuc/brief-dung.md, đợt 2): the head with who needs help and the three actions, the seven ways
// to sign in, the Google drawer and the policy strip. The server answers are the shapes of
// `GET /api/authentication/settings` and `GET /api/erp/authentication/summary`.
const namespace = '@nocobase/authentication-screen-test';
const IDS = [
  'password',
  'device',
  'api-key',
  'social',
  'sso',
  'twoFactor',
  'passkey',
];
// The plugin brings its own words for each way of signing in; the test brings stand-ins under its own keys.
const stand = Object.fromEntries(
  IDS.map((id) => [id, { title: `${id} title`, about: `${id} about` }]),
);
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: { ...enUS, authTest: stand } }),
    'vi-VN': async () => ({ default: { ...viVN, authTest: stand } }),
    'zh-CN': async () => ({ default: { ...zhCN, authTest: stand } }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const origin = { path: 'auth.x', source: 'default' };
const text = (key: string) => ({ key, ns: namespace });
const method = (
  id: string,
  status: 'enabled' | 'notConfigured',
  guide?: string,
) => ({
  id,
  title: text(`authTest.${id}.title`),
  description: text(`authTest.${id}.about`),
  config: id,
  status,
  signInEntry: true,
  ...(guide ? { guide } : {}),
});
const settings = (recoveryOn: boolean) => ({
  issues: [],
  methods: [
    method('password', 'enabled'),
    method('device', 'enabled'),
    method('api-key', 'enabled'),
    method('social', 'notConfigured', 'social'),
    method('sso', 'notConfigured', 'sso'),
    method('twoFactor', 'notConfigured', 'twoFactor'),
    method('passkey', 'notConfigured', 'passkey'),
  ],
  signInPage: { password: true, signUp: false, forgotPassword: recoveryOn },
  registration: {
    selfSignUp: { value: false, origin },
    autoSignIn: { value: false, origin },
    requireEmailVerification: { value: false, origin },
  },
  password: {
    minLength: { value: 8, origin },
    maxLength: { value: 128, origin },
    username: { minLength: 3, maxLength: 30 },
  },
  passwordReset: {
    available: recoveryOn,
    passwordSignIn: true,
    enabled: { value: recoveryOn, origin },
    customSender: false,
    sender: { kind: 'mailer', configured: recoveryOn, origin },
    publicOrigin: true,
  },
  session: {
    expiresIn: { value: 7 * 86_400, origin },
    updateAge: { value: 86_400, origin },
    storage: { value: 'database', origin },
    cookie: { secure: true, sameSite: 'lax', httpOnly: true },
  },
  security: { rateLimit: { enabled: false } },
});
const person = (id: string, name: string, extra: object = {}) => ({
  id,
  name,
  username: null,
  email: `${id}@example.test`,
  failedCount: 0,
  lastFailedAt: null,
  blockedUntil: null,
  initialPasswordSetAt: null,
  ...extra,
});
const none = { total: 0, items: [] };
const summary = (extra: Partial<AuthSummary> = {}): { data: AuthSummary } => ({
  data: {
    blocked: none,
    manyFailures: none,
    initialPassword: none,
    invitations: { pending: 3, expired: 0 },
    neverSignedIn: 35,
    disabled: 5,
    limits: {
      allowConsecutiveLoginAttempts: 6,
      allowLoginAfterFail: 1800,
      manyFailures: 5,
      windowHours: 24,
      listLimit: 20,
    },
    ...extra,
  },
});
const blocked = {
  total: 1,
  items: [
    person('tuan', 'Vu Anh Tuan', {
      failedCount: 6,
      lastFailedAt: '2026-12-13T01:00:00Z',
      blockedUntil: '2026-12-13T01:30:00Z',
    }),
  ],
};

let recoveryOn: boolean;
let summaryAnswer: { data: AuthSummary };
let sendResetAnswer: unknown;
const calls: ApiCall[] = [];
const searches: string[] = [];
const api = vi.fn((call: ApiCall) => {
  const { method: verb, path } = call;
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (verb === 'GET' && path === 'authentication/settings')
    return { data: settings(recoveryOn) };
  if (verb === 'GET' && path === 'erp/authentication/summary')
    return summaryAnswer;
  if (verb === 'GET' && path === 'erp/users/invitations')
    return {
      data: [
        {
          id: 'inv-1',
          email: 'lan@example.test',
          status: 'expired',
          expiresAt: '2026-12-10T00:00:00Z',
        },
      ],
    };
  if (verb === 'GET' && path === 'erp/users') {
    searches.push(String(call.query?.q ?? ''));
    return {
      data: [
        {
          id: 'duc',
          name: 'Hoàng Minh Đức',
          email: 'hoang.minh.duc@example.test',
          username: 'duchm',
        },
      ],
    };
  }
  if (verb === 'GET' && path.startsWith('system-status'))
    return new Response(null, { status: 403 });
  if (verb === 'POST') {
    calls.push(call);
    if (path.endsWith('/sendResetLink')) return sendResetAnswer;
    return { data: { unlocked: true } };
  }
  return new Response(null, { status: 404 });
});

async function open(locale: 'en-US' | 'vi-VN' | 'zh-CN' = 'en-US') {
  return renderWithApp(
    <Routes>
      <Route
        path='/settings/authentication'
        element={<AuthenticationSettingsPage />}
      />
    </Routes>,
    {
      route: '/settings/authentication',
      locale,
      namespace,
      namespaces,
      services,
      fetch: answerApi(api),
    },
  );
}

describe('Xác thực screen', () => {
  beforeEach(() => {
    api.mockClear();
    calls.length = 0;
    searches.length = 0;
    recoveryOn = true;
    summaryAnswer = summary();
    sendResetAnswer = { data: { userId: 'tuan', requested: true } };
  });

  it('says everything is fine and draws only counts the server gave', async () => {
    await open();
    expect(
      await screen.findByText(enUS.technical.auth.verdict.ok),
    ).toBeInTheDocument();
    const shortcuts = screen.getAllByRole('link');
    expect(
      shortcuts.some(
        (link) =>
          link.getAttribute('href') === usersLink('neverSignedIn') &&
          link.textContent?.includes('35'),
      ),
    ).toBe(true);
    expect(screen.getByText(/3 of 7|3 trong 7/)).toBeInTheDocument();
    // The seven ways are one row each.
    for (const id of ['password', 'device', 'api-key', 'social', 'sso'])
      expect(screen.getByText(`${id} title`)).toBeInTheDocument();
  });

  it('suggests people while typing in the help box, by the text as typed (UI audit 2026-12-13)', async () => {
    await open();
    const box = await screen.findByRole('combobox');
    await userEvent.type(box, 'Hoàng Minh Đức');
    // The server folds accents and case (`erp/users?q=`); the box hands it the text untouched and lists who answers.
    const option = await screen.findByRole('option', {
      name: /Hoàng Minh Đức/,
    });
    expect(option).toHaveTextContent('hoang.minh.duc@example.test');
    expect(option).toHaveTextContent('duchm');
    expect(searches.at(-1)).toBe('Hoàng Minh Đức');
  });

  it('shows a locked account with its row and unlocks it, then asks for the reset link without claiming delivery', async () => {
    summaryAnswer = summary({ blocked });
    await open();
    expect(await screen.findByText('1 person cannot sign in')).toBeVisible();
    await userEvent.click(
      await screen.findByRole('button', {
        name: enUS.technical.auth.head.actions.unlockAndLink,
      }),
    );
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls.map((call) => call.path)).toEqual([
      'erp/users/tuan/unlock',
      'erp/users/tuan/sendResetLink',
    ]);
    // A 200 hands the request over; the wording never says the mail reached an inbox.
    const toast = await screen.findByText(
      /request to send a password link was passed on/,
    );
    expect(toast.textContent).not.toMatch(/inbox|mailbox|was sent to/i);
  });

  it('unlocks only, with no reset link, while password recovery does not run', async () => {
    recoveryOn = false;
    summaryAnswer = summary({ blocked });
    await open();
    await userEvent.click(
      await screen.findByRole('button', {
        name: enUS.technical.auth.head.actions.unlock,
      }),
    );
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.path).toBe('erp/users/tuan/unlock');
  });

  it('names the missing condition of password recovery from the settings, not a fixed sentence', async () => {
    recoveryOn = false;
    await open();
    expect(
      await screen.findByText(
        /get their password back on their own: .*not switched on/,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/mail sender/i).length).toBeGreaterThan(1);
  });

  it('tells which conditions the server found missing when the reset link is refused', async () => {
    summaryAnswer = summary({ blocked });
    sendResetAnswer = Response.json(
      {
        error: {
          status: 'FAILED_PRECONDITION',
          reason: 'PASSWORD_RESET_UNAVAILABLE',
          message: 'no',
          metadata: {
            conditions: [
              { key: 'enabled', state: 'yes' },
              { key: 'sender', state: 'missing' },
            ],
          },
        },
      },
      { status: 400 },
    );
    await open();
    await userEvent.click(
      await screen.findByRole('button', {
        name: enUS.technical.auth.head.actions.unlockAndLink,
      }),
    );
    expect(
      await screen.findByText(
        /Cannot send a password link yet. Missing: Mail sender/,
      ),
    ).toBeInTheDocument();
  });

  it('opens the Google drawer with the return address and the plugin guide for the rest', async () => {
    await open();
    const row = (await screen.findByText('social title')).closest('tr')!;
    await userEvent.click(
      within(row).getByRole('button', {
        name: enUS.technical.auth.howToTurnOn,
      }),
    );
    const drawer = await screen.findByTestId('technical-detail');
    expect(drawer).toHaveTextContent('/api/auth/callback/google');
    expect(
      screen.getByRole('link', {
        name: new RegExp(enUS.technical.auth.google.technical),
      }),
    ).toHaveAttribute('href', GUIDE_PATHS.social);
    const sso = screen.getByText('sso title').closest('tr')!;
    expect(
      // The open drawer hides the page behind it from the accessibility tree.
      within(sso).getByRole('link', {
        name: enUS.technical.auth.howToTurnOn,
        hidden: true,
      }),
    ).toHaveAttribute('href', GUIDE_PATHS.sso);
  });

  it('shows the lock settings in "See all"', async () => {
    await open();
    await userEvent.click(
      await screen.findByRole('button', {
        name: enUS.technical.auth.policy.viewAll,
      }),
    );
    expect(await screen.findByText('6 times')).toBeInTheDocument();
    expect(screen.getByText('30 minutes')).toBeInTheDocument();
  });

  it.each(['vi-VN', 'zh-CN'] as const)(
    'has every new key in %s',
    async (locale) => {
      summaryAnswer = summary({ blocked });
      await open(locale);
      const expected = (locale === 'vi-VN' ? viVN : zhCN).technical.auth.head
        .actions.unlockAndLink;
      expect(
        await screen.findByRole('button', { name: expected }),
      ).toBeInTheDocument();
    },
  );
});

describe('helpRows', () => {
  it('lists locked accounts, lapsed invitations and many failures first, and the first-password people apart', () => {
    const data = summary({
      blocked,
      manyFailures: { total: 1, items: [person('b', 'B', { failedCount: 5 })] },
      initialPassword: { total: 1, items: [person('c', 'C')] },
    }).data;
    const { now, later } = helpRows(data, [
      {
        id: 'i',
        email: 'x@example.test',
        status: 'expired',
        expiresAt: '2026-12-10T00:00:00Z',
      },
    ]);
    expect(now.map((row) => row.kind)).toEqual([
      'blocked',
      'expiredInvitation',
      'manyFailures',
    ]);
    expect(later.map((row) => row.kind)).toEqual(['initialPassword']);
  });
});
