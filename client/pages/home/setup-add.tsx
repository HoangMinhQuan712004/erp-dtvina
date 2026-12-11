import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, type ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';

import type { CatalogKey } from '../catalogs/config.js';
import QuickCreateDialog from '../catalogs/quick-create.js';
import { readSettingDefaults } from '../catalogs/setting-defaults.js';

/** What the setup adds is the company's own: its bank account, not a customer's or a supplier's. */
const SETUP_DEFAULTS: Readonly<Record<string, Record<string, string>>> = {
  bankAccount: { isCompanyAccount: 'true' },
};

/**
 * Adding from the first setup without leaving the home page: the catalog's own add dialog (`catalogs/quick-create.tsx`),
 * with the group, territory and unit the settings name, as its add page starts.
 */
export default function SetupAdd({
  target,
  onClose,
  onSaved,
}: {
  readonly target: CatalogKey;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const form = useQuery({
    queryKey: ['setup-add', target],
    queryFn: async ({ signal }) => {
      const [description, defaults] = await Promise.all([
        api.request<{ data: DocumentTypeDescription }>({
          path: `documents/${target}`,
          signal,
        }),
        readSettingDefaults(api, target),
      ]);
      return {
        description: description.data,
        defaults: { ...defaults, ...SETUP_DEFAULTS[target] },
      };
    },
    retry: false,
    gcTime: 0,
  });
  const failed = form.isError;
  useEffect(() => {
    if (!failed) return;
    toaster.show({ type: 'error', title: t('homeSetup.guide.openFailed') });
    onClose();
  }, [failed, onClose, toaster, t]);
  if (!form.data) return null;
  return (
    <QuickCreateDialog
      target={target}
      name=''
      description={form.data.description}
      defaults={form.data.defaults}
      onClose={onClose}
      onCreated={onSaved}
    />
  );
}
