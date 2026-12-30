import { useTranslation } from '@nocobase/i18n/client';
import type { LucideIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';

/** A page of the plan with its name and nothing on it yet. Goes away with the last page that uses it. */
export function EmptyPage({
  title,
  icon,
}: {
  /** A key of the language. */
  readonly title: string;
  readonly icon: LucideIcon;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <PageHeader compact title={t(title)} icon={icon} tone='orange' />
      <EmptyState icon={icon} tone='orange' title={t('dtvCrm.empty')} />
    </PageContainer>
  );
}
