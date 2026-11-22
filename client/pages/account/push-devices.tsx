import { PushPreferences } from '@nocobase/app-plugin-notification-web-push/client';
import { useTranslation } from '@nocobase/i18n/client';
import { BellRingIcon } from 'lucide-react';
import { type ReactElement } from 'react';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SHELL_PAGE_TONES } from '#lib/module-tone';

/**
 * Route `/account/push-devices`: each signed-in person subscribes, pauses, tests or removes the browsers that receive
 * their Web Push notifications. The plugin's `/api/webPush` endpoints answer only the caller's own devices, so the page
 * needs no page authorization of its own. It is reached from the account menu.
 *
 * Application change (docs/design/visual-language.md, bước 3): the header carries the page's identity (rose, the
 * personal notifications' tone). The plugin's block stays as it is, in a readable column. Its three figures (devices,
 * devices receiving, this browser) left the header (docs/design/table.md, "Số liệu trên trang danh sách", 2026-11-22):
 * the plugin's list already shows each device with its switch, marks "This device" and says when the browser blocks
 * or cannot receive push.
 */
export default function PushDevicesPage(): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <PageHeader
        icon={BellRingIcon}
        tone={SHELL_PAGE_TONES.pushDevices}
        title={t('pushDevices.title')}
        description={t('pushDevices.description')}
      />
      <div className='max-w-2xl'>
        <PushPreferences />
      </div>
    </PageContainer>
  );
}
