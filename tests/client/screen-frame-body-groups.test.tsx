// qt-mold re-check, item 3: a card with no table (an asset without depreciation books) opened with a blank tab body beside a full
// property column. Its groups now stand in the body; a body with nothing at all says so; a frame with a table is unchanged.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { ScreenFrame } from '../../client/pages/accounting/doc-screen/screen-frame.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const cells = {
  values: {},
  field: () => undefined,
  label: (name: string) => name,
  control: () => null,
  head: () => null,
  headSwitch: () => null,
} as never;

const render = (props: Record<string, unknown>) =>
  renderWithApp(
    <RouteTreeProvider routes={[]}>
      <ScreenFrame
        cells={cells}
        editing={false}
        problems={{}}
        band={[]}
        saveLabel='Save'
        {...(props as object)}
      />
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => Response.json({ data: [] })),
    },
  );

const group = {
  key: 'holder',
  title: 'More facts',
  node: <span>Serial 0099</span>,
  filled: true,
};

describe('the body of a screen frame without a table', () => {
  it('holds the groups the column would hold', async () => {
    await render({ groups: [group] });
    const body = await screen.findByText('Serial 0099');
    expect(body.closest('[data-slot="doc-body-groups"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="doc-empty-body"]')).toBeNull();
  });

  it('says it has nothing when there is no group either', async () => {
    await render({ groups: [] });
    expect(
      await screen.findByText(enUS.doc.frame.emptyBody),
    ).toBeTruthy();
  });

  it('leaves the groups to the column when it has a table of its own', async () => {
    await render({ groups: [group], lines: <p>The table</p> });
    await screen.findByText('The table');
    expect(document.querySelector('[data-slot="doc-body-groups"]')).toBeNull();
  });
});
