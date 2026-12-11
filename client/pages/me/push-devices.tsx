import { PushPreferences } from '@nocobase/app-plugin-notification-web-push/client';
import { useTranslation } from '@nocobase/i18n/client';
import { type ReactElement } from 'react';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';

/**
 * Personal settings → Thông báo trình duyệt (docs/design/cai-dat-gon.md, "Menu góc phải"): each signed-in person
 * subscribes, pauses, tests or removes the browsers that receive their Web Push notifications. The block is the
 * plugin's; its `/api/webPush` endpoints answer only the caller's own devices, so the page needs no authorization.
 */
export default function PushDevicesPage(): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <PageHeader
        title={t('pushDevices.title')}
        description={t('pushDevices.description')}
      />
      <div className='max-w-2xl'>
        <PushPreferences />
      </div>
    </PageContainer>
  );
}
