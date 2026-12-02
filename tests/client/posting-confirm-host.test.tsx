// perf-client4a: the question before posting keeps its own state, so asking it draws the dialog and not the host
// page (the record drawer drew again three times per opening: asking, waiting for the cautions, showing them).
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { act, screen, waitFor } from '@testing-library/react';
import { createRef, useRef, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  PostingConfirm,
  type PostingConfirmHandle,
} from '../../client/components/accounting-document/posting-confirm.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const options = {
  namespace: packageMetadata.name,
  namespaces: { [packageMetadata.name]: enUS },
};

describe('PostingConfirm', () => {
  it('opens, shows the cautions it loaded and sends the step, without drawing its host', async () => {
    const handle = createRef<PostingConfirmHandle>();
    let hostRenders = 0;
    function Host(): ReactElement {
      hostRenders += 1;
      const load = useRef(async () => ['no advance account']).current;
      return (
        <PostingConfirm<string>
          ref={handle}
          number='PKT-1'
          load={load}
          format={(text) => `caution: ${text}`}
        />
      );
    }
    await renderWithApp(<Host />, options);
    const before = hostRenders;
    const go = vi.fn(async () => undefined);
    act(() => handle.current?.ask(go));
    expect(await screen.findByText('caution: no advance account')).toBeInTheDocument();
    expect(hostRenders).toBe(before);
    act(() => screen.getByRole('button', { name: /^(Post|Submit|Confirm|Approve)/u }).click());
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  });
});
