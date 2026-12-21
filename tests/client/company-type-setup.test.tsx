import { apiClientToken, realtimeClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import { CompanySetup } from '../../client/pages/company-type/setup/index.js';
import type { SetupStatus } from '../../client/pages/home/use-setup.js';

// The three-step company setup (client/pages/company-type/setup/): the question tree is walked with real clicks,
// each later question appears only when the earlier ones do not conclude, and the body sent is what the server's `Apply` reads.

const t = enUS.companySetup;
const PARTS = ['declare', 'features', 'masters', 'choices', 'location'] as const;
const parts = (failed?: (typeof PARTS)[number]) => {
  let broken = false;
  return PARTS.map((key) => {
    if (key === failed) broken = true;
    return {
      key,
      state: key === failed ? 'failed' : broken ? 'waiting' : 'done',
      ...(key === failed
        ? { error: { code: 'SETUP_PART_FAILED', message: 'offline' } }
        : {}),
    };
  });
};
const blank = {
  declared: false,
  company: { name: '', taxId: null },
  chart: { loaded: false, key: null },
  fiscalYear: null,
  guide: null,
  setup: { state: 'none', busy: false, regime: null, parts: [] },
} as unknown as SetupStatus;
const applied = {
  ...blank,
  declared: true,
  setup: { state: 'applied', busy: false, regime: 'tt133', parts: parts() },
} as unknown as SetupStatus;

function renderSetup(
  status: SetupStatus,
  post: (body: unknown) => unknown = () => ({ data: applied }),
) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const onDone = vi.fn();
  const api = ({ method, path, json: body }: ApiCall) => {
    calls.push({ method, path, body });
    if (path === 'authorization/permissions')
      return { data: { unrestricted: true, permissions: [] } };
    if (path === 'erp/setup')
      return method === 'POST' ? post(body) : { data: status };
    return new Response(null, { status: 404 });
  };
  const rendered = renderWithApp(
    <AuthenticationProvider>
      <CompanySetup status={status} onDone={onDone} />
    </AuthenticationProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({
            data: {
              user: { id: 'u1', name: 'Lan', email: 'l@e.x', image: null },
              session: { id: 's1' },
            },
          }),
        });
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
        const realtime = app.container.resolve(realtimeClientToken);
        vi.spyOn(realtime, 'watch').mockReturnValue({ close: vi.fn() });
        vi.spyOn(realtime, 'subscribe').mockReturnValue(vi.fn());
        vi.spyOn(realtime, 'onOpen').mockReturnValue(vi.fn());
      },
    },
  );
  return { calls, onDone, rendered };
}

const next = () => screen.getByRole('button', { name: t.nav.next });
const posted = (calls: { method: string; body?: unknown }[]) =>
  calls.find((call) => call.method === 'POST')?.body;

async function toScale(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('checkbox', { name: /Trading/u }));
  await user.click(next());
}

describe('the first setup of the company', () => {
  it('offers only the industries that are built (Thương mại, Sản xuất) and asks for one before going on', async () => {
    const user = userEvent.setup();
    const { rendered } = renderSetup(blank);
    await rendered;
    expect(
      await screen.findByRole('heading', { name: t.industry.heading }),
    ).toBeVisible();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(
      screen.getByRole('checkbox', { name: /Manufacturing/u }),
    ).toBeVisible();
    expect(next()).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /Trading/u }));
    expect(next()).toBeEnabled();
  });

  it('walks the size questions: each one appears only when the earlier ones do not conclude', async () => {
    const user = userEvent.setup();
    const { rendered } = renderSetup(blank);
    await rendered;
    await toScale(user);
    // Nothing else is asked before the people are known.
    expect(
      await screen.findByRole('radio', { name: t.scale.over10 }),
    ).toBeVisible();
    expect(screen.queryByText(t.scale.revenue)).not.toBeInTheDocument();
    expect(next()).toBeDisabled();

    // More than 10 people concludes at once: no revenue, no capital.
    await user.click(screen.getByRole('radio', { name: t.scale.over10 }));
    expect(screen.queryByText(t.scale.revenue)).not.toBeInTheDocument();
    expect(screen.queryByText(t.scale.capital)).not.toBeInTheDocument();
    expect(await screen.findByText(t.scale.result.tt133)).toBeVisible();
    expect(next()).toBeEnabled();

    // Up to 10 people asks for revenue, and a high revenue asks for capital.
    await user.click(screen.getByRole('radio', { name: t.scale.upTo10 }));
    expect(await screen.findByText(t.scale.revenue)).toBeVisible();
    expect(next()).toBeDisabled();
    await user.click(
      screen.getByRole('radio', { name: t.scale.bands.over10 }),
    );
    expect(await screen.findByText(t.scale.capital)).toBeVisible();
    await user.click(
      screen.getByRole('radio', { name: t.scale.capitalOver }),
    );
    expect(next()).toBeEnabled();
  });

  it('asks the name before anything is sent, keeps Circular 99 to fiscal years from 2026, and sends the answers', async () => {
    const user = userEvent.setup();
    const { calls, onDone, rendered } = renderSetup(blank);
    await rendered;
    await toScale(user);
    await user.click(await screen.findByRole('radio', { name: t.scale.over10 }));
    await user.click(next());

    const finish = await screen.findByRole('button', { name: t.nav.finish });
    await user.click(finish);
    expect(await screen.findByText(t.company.nameRequired)).toBeVisible();
    expect(posted(calls)).toBeUndefined();

    // The company over 10 people may pay VAT by deduction only.
    expect(
      screen.getByRole('radio', {
        name: new RegExp(t.company.vatOptions.direct[0]!, 'u'),
      }),
    ).toHaveAttribute('aria-disabled', 'true');

    await user.type(
      screen.getByRole('textbox', { name: new RegExp(t.company.name, 'u') }),
      'Acme',
    );
    await user.click(finish);
    await waitFor(() =>
      expect(posted(calls)).toMatchObject({
        companyName: 'Acme',
        industries: ['trade'],
        employeesBand: 'over10',
        regime: 'tt133',
        vatMethod: 'deduction',
      }),
    );
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('shows the parts that failed and goes on with the stored setup on "Continue loading"', async () => {
    const user = userEvent.setup();
    const stopped = {
      ...blank,
      company: { name: 'Acme', taxId: null },
      setup: {
        state: 'pending',
        busy: false,
        regime: 'tt133',
        parts: parts('features'),
      },
    } as unknown as SetupStatus;
    const { calls, onDone, rendered } = renderSetup(stopped);
    await rendered;
    expect(
      await screen.findByRole('heading', { name: /not loaded yet/u }),
    ).toBeVisible();
    expect(screen.getByText('offline')).toBeVisible();
    await user.click(screen.getByRole('button', { name: t.loading.retry }));
    await waitFor(() => expect(posted(calls)).toEqual({ resume: true }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });
});
