import { useTranslation } from '@nocobase/i18n/client';
import { HomeIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { useCommandPalette } from '#components/command-palette';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';

import { HomeDashboard } from './dashboard.js';

/**
 * The landing page. Application change (docs/design/visual-language.md, bước 3; storage/ui-workflow/visual-redo-a1/
 * design.md): a page header in the Home tone with today's date, then, inside the signed-in shell, a strip of figures
 * (unread, to do, and the people and units an administrator may see) and the pages and documents opened recently.
 *
 * Application change (2026-11-22, owner request): the template's introduction to building with a coding agent ("Bạn
 * mô tả, Agent xây dựng") and the featured capabilities from the Foundation guide ("Những gì ứng dụng đã có sẵn") are
 * removed; both speak to whoever builds the application, not to the people using it. The capability guide itself is
 * still reached from System settings.
 */
export default function HomePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const palette = useCommandPalette();
  // The day the page was opened; a page left open overnight shows it until the next visit.
  const [now] = useState(() => new Date());
  const today = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'full',
  }).format(now);

  return (
    <PageContainer className='mx-auto max-w-6xl space-y-10'>
      <PageHeader
        icon={HomeIcon}
        tone='green'
        title={t('navigation.home')}
        description={today}
      />
      {/* The figures and the recent lists read the shell's inbox and palette; outside the shell they are left out. */}
      {palette ? (
        <HomeDashboard pages={palette.pages} recent={palette.recent} />
      ) : null}
    </PageContainer>
  );
}
