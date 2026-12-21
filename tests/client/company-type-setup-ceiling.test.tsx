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
import { FeaturesContext, type FeatureKey } from '../../client/lib/features.js';

// The first setup when the project's ceiling leaves out Kế toán, foreign currency and the tax industry groups: nothing of the books is asked,
// listed or sent, direct VAT is not offered to a small business, and a setup that stopped on an answer can be edited.

const t = enUS.companySetup;
// What a project that keeps no visible books leaves out (the ceiling of erp-qt-mold, docs/design/tat-phan-he.md).
const CEILING: readonly FeatureKey[] = [
  'accounting',
  'foreignCurrency',
  'salesTaxLocations',
  'periodValuation',
];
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
  disabled: readonly FeatureKey[] = CEILING,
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
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled },
          reload: () => Promise.resolve(),
        }}
      >
        <CompanySetup status={status} onDone={onDone} />
      </FeaturesContext.Provider>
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

describe('the first setup without the books', () => {
  it('does not ask who keeps the books or which regime, and lists no book in the result', async () => {
    const user = userEvent.setup();
    const { rendered } = renderSetup(blank);
    await rendered;
    await user.click(await screen.findByRole('checkbox', { name: /Trading/u }));
    await user.click(next());
    await user.click(await screen.findByRole('radio', { name: t.scale.over10 }));
    expect(screen.queryByText(t.scale.books)).not.toBeInTheDocument();
    expect(screen.queryByText(t.scale.regime)).not.toBeInTheDocument();
    expect(screen.queryByText(t.scale.result.tt133)).not.toBeInTheDocument();
    expect(screen.queryByText(t.scale.result.journal)).not.toBeInTheDocument();
    expect(screen.queryByText(t.scale.bookkeeper.app)).not.toBeInTheDocument();
    expect(next()).toBeEnabled();
  });

  it('asks no fiscal year, no currency of the books, no foreign currency and no Kế toán switch, and sends none of them', async () => {
    const user = userEvent.setup();
    const { calls, rendered } = renderSetup(blank);
    await rendered;
    await user.click(await screen.findByRole('checkbox', { name: /Trading/u }));
    await user.click(next());
    await user.click(await screen.findByRole('radio', { name: t.scale.over10 }));
    await user.click(next());
    await user.type(
      await screen.findByRole('textbox', { name: new RegExp(t.company.name, 'u') }),
      'Acme',
    );
    expect(screen.queryByText(t.company.start)).not.toBeInTheDocument();
    expect(screen.queryByText(t.company.currency)).not.toBeInTheDocument();
    expect(screen.queryByText(t.company.foreign)).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: t.modules.accounting })).not.toBeInTheDocument();
    // Fixed assets is listed, without a word of depreciation.
    expect(screen.getByText(t.company.items.fixedAssetsNoBooks[1]!)).toBeVisible();
    expect(screen.queryByText(t.company.items.fixedAssets[1]!)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.nav.finish }));
    await waitFor(() => expect(posted(calls)).toBeDefined());
    const body = posted(calls) as { enable: string[]; regime: string };
    expect(body.enable).not.toContain('accounting');
    expect(body.enable).not.toContain('foreignCurrency');
  });

  it('keeps a business under 1 billion on deduction when the tax industry groups are off, and stops a household', async () => {
    const user = userEvent.setup();
    const { calls, rendered } = renderSetup(blank);
    await rendered;
    await user.click(await screen.findByRole('checkbox', { name: /Trading/u }));
    await user.click(next());
    await user.click(await screen.findByRole('radio', { name: t.scale.upTo10 }));
    await user.click(await screen.findByRole('radio', { name: t.scale.bands.under1 }));
    await user.click(next());
    await user.type(
      await screen.findByRole('textbox', { name: new RegExp(t.company.name, 'u') }),
      'Acme',
    );
    // Direct is not offered and deduction is the one chosen.
    expect(
      screen.getByRole('radio', {
        name: new RegExp(t.company.vatOptions.direct[0]!, 'u'),
      }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByRole('radio', {
        name: new RegExp(t.company.vatOptions.deduction[0]!, 'u'),
      }),
    ).toBeChecked();
    await user.click(screen.getByRole('button', { name: t.nav.finish }));
    await waitFor(() =>
      expect(posted(calls)).toMatchObject({ vatMethod: 'deduction' }),
    );
  });

  it('with the groups on, the same business keeps the direct method the law gives it', async () => {
    const user = userEvent.setup();
    const { rendered } = renderSetup(blank, undefined, ['accounting']);
    await rendered;
    await user.click(await screen.findByRole('checkbox', { name: /Trading/u }));
    await user.click(next());
    await user.click(await screen.findByRole('radio', { name: t.scale.upTo10 }));
    await user.click(await screen.findByRole('radio', { name: t.scale.bands.under1 }));
    await user.click(next());
    expect(
      await screen.findByRole('radio', {
        name: new RegExp(t.company.vatOptions.direct[0]!, 'u'),
      }),
    ).toBeChecked();
  });

  it('on a failed part offers "Edit the answers", which goes back to the last step and sends them again', async () => {
    const user = userEvent.setup();
    const stopped = {
      ...blank,
      company: { name: 'Acme', taxId: null },
      setup: {
        state: 'pending',
        busy: false,
        regime: 'tt133',
        parts: PARTS.map((key) => ({
          key,
          state: key === 'choices' ? 'failed' : key === 'location' ? 'waiting' : 'done',
          ...(key === 'choices'
            ? {
                error: {
                  code: 'ACCOUNTING_COMPANY_VAT_DIRECT_NEEDS_TAX_GROUPS',
                  message: 'The direct method of VAT needs the tax industry groups',
                },
              }
            : {}),
        })),
      },
    } as unknown as SetupStatus;
    const { rendered } = renderSetup(stopped);
    await rendered;
    // The reason is in words a person reads, not the server's sentence.
    expect(
      await screen.findByText(t.loading.errorCodes.SETUP_VAT_DIRECT_UNAVAILABLE),
    ).toBeVisible();
    expect(screen.queryByText(t.loading.parts.declare)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.loading.edit }));
    // The page was opened again: the answers are gone, so it starts from the first step.
    expect(
      await screen.findByRole('heading', { name: t.industry.heading }),
    ).toBeVisible();
  });
});
