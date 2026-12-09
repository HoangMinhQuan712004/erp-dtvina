import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';

import { SettingsModulePage } from '../settings-module-page.js';
import { useClosingTabHints } from './closing-hint.js';

/**
 * The frame every tab of System settings › Kế toán sits in (docs/design/accounting-ui.md, "Khung trang"): the form layout
 * of `SettingsModulePage`, the module's own name and sentence at the head (a tab no longer names the page), a button to
 * the chart of accounts, and a tab hint where a state is worth knowing. ERPNext has no settings search box.
 */
export function AccountingSettingsPage({
  tabHints,
  children,
}: {
  readonly tabHints?: Readonly<Record<string, string>>;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  // The Khoá sổ tab says up to when the books are closed, on every tab; Khoá sổ passes its own saved date instead.
  const closingHints = useClosingTabHints(tabHints ? '' : undefined);
  const hints = tabHints ?? closingHints;
  return (
    <SettingsModulePage
      layout='form'
      description={t('accounting.module.description')}
      {...(hints ? { tabHints: hints } : {})}
      actions={
        <Button
          variant='outline'
          className='max-sm:hidden'
          nativeButton={false}
          render={<Link to='/accounting/accounts' />}
        >
          <BookOpenText aria-hidden />
          {t('accounting.module.openChart')}
        </Button>
      }
    >
      {children}
    </SettingsModulePage>
  );
}
