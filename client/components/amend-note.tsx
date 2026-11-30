import { useTranslation } from '@nocobase/i18n/client';
import { FilePen } from 'lucide-react';
import type { ReactElement } from 'react';

import { Alert, AlertTitle } from '#components/ui/alert';
import type { AmendDraft } from '#hooks/use-amend-draft';

/**
 * The line above a create form that opened as Frappe's Amend: which cancelled document it amends and the name the save gives it.
 * Frappe shows the same as the read-only `amended_from` field; the name is only assigned when the form is saved.
 */
export function AmendNote({
  draft,
}: {
  readonly draft: AmendDraft | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!draft) return null;
  return (
    <div className='px-3 pt-3 @min-[40rem]/overlay:px-6' data-slot='amend-note'>
      <Alert>
        <FilePen />
        <AlertTitle>
          {t('recordPage.amendingFrom', { from: draft.from, name: draft.name })}
        </AlertTitle>
      </Alert>
    </div>
  );
}
