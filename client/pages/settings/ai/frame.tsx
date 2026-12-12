import type { ReactElement, ReactNode } from 'react';

import { PageContainer } from '#components/page-container';

/**
 * The four AI tabs' frame (docs/design/lam-lai-ai-2.md, docs/design/lam-lai-5-module.md): the common tab strip above is
 * drawn by the layout and names the page, so there is no head block here, only the standard room under the strip.
 */
export function AiDeskFrame({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <PageContainer>
      <div className='flex flex-col gap-6' data-testid='ai-desk'>
        {children}
      </div>
    </PageContainer>
  );
}
