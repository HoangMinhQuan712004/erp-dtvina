import { useLayoutEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { renderWithApp } from '@nocobase/app-testing/client';
import { act, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import {
  RouteLeaveBoundary,
  usePageLeave,
} from '../../client/routing/route-leave-boundary.js';
import enUS from '../../client/locales/en-US.js';
import metadata from '../../package.json' with { type: 'json' };

// The patched NavigationGuardProvider of @nocobase/app-client (.agents/rules/shell.md, "Navigation guard patch"):
// every approved PUSH/REPLACE is remembered until its location arrives. Upstream kept one slot, so a second approved
// replace sent before the first location was decided took the first one's approval, and the second location then
// looked like an unapproved POP and asked "Discard changes?" over the draft.

type Write = (value: string, push?: boolean) => void;
interface Controls {
  readonly write: Write;
  readonly back: () => void;
}

function Editor({
  onReady,
}: {
  readonly onReady: (controls: Controls) => void;
}) {
  const leave = usePageLeave(true, false);
  const [, setParams] = useSearchParams();
  const navigate = useNavigate();
  useLayoutEffect(() => {
    onReady({
      write: (value, push = false) => {
        leave.allow();
        setParams({ q: value }, { replace: !push });
      },
      back: () => void navigate(-1),
    });
  }, [leave, onReady, setParams, navigate]);
  return (
    <>
      <output data-testid='search'>{useLocation().search}</output>
      {leave.dialog}
    </>
  );
}

async function renderEditor(): Promise<Controls> {
  let controls: Controls | undefined;
  await renderWithApp(
    <RouteLeaveBoundary hidden={false}>
      <Editor onReady={(next) => (controls = next)} />
    </RouteLeaveBoundary>,
    {
      route: '/editor',
      namespace: metadata.name,
      namespaces: { [metadata.name]: enUS },
    },
  );
  return {
    write: (value, push) => controls!.write(value, push),
    back: () => controls!.back(),
  };
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

it('lets two allowed address changes in a row through over a draft', async () => {
  const { write } = await renderEditor();
  // The first location renders and its decision waits for a microtask; the second replace is sent before that
  // decision runs, the order a click right after a debounced search write produces in the browser.
  act(() => write('a'));
  write('b');
  await settle();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.getByTestId('search')).toHaveTextContent('?q=b');
});

it('still asks before going back after approved changes', async () => {
  const { write, back } = await renderEditor();
  act(() => write('start', true));
  await settle();
  act(() => write('a'));
  write('b');
  await settle();
  // No approval may be left over for the back button.
  act(() => back());
  await settle();
  expect(await screen.findByRole('alertdialog')).toBeVisible();
  expect(screen.getByTestId('search')).toHaveTextContent('?q=b');
});
