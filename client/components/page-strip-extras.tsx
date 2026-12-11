import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { AiSetupBand } from '#components/ai-setup-band';
import { pageTabsOf } from '#lib/page-tabs';

import { useRouteTrail } from '../routing/route-context.js';

/**
 * What the application puts under the common tab strip, inside the scrolling page area (docs/design/lam-lai-ai.md):
 * for AI, the "Bắt đầu" band on every tab and a note about the cost column on the usage tab. Nothing for other strips.
 */
export function PageStripExtras(): ReactElement | null {
  const { t } = useTranslation();
  const trail = useRouteTrail();
  const current = pageTabsOf(trail.map(({ route }) => route.name));
  if (current?.strip.key !== 'ai') return null;
  return (
    <div data-slot='page-strip-extras' data-page-strip='ai'>
      <AiSetupBand page={current.page} />
      {current.page === 'usage' ? (
        <p className='mx-4 mt-3 text-xs text-muted-foreground sm:mx-6 md:mx-8'>
          {t('pageTabs.ai.usageNote')}
        </p>
      ) : null}
    </div>
  );
}
