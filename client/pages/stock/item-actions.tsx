import { useTranslation } from '@nocobase/i18n/client';
import { BookOpen, GitBranch } from 'lucide-react';
import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';

/**
 * The buttons at the head of an item (mock bien-the.html and ma-vach.html): a template has "Tạo biến thể" (it opens the Biến thể tab
 * with the dialog for many), another item has "Xem số kho" (it opens its stock tab). Both only move to a tab of the same record.
 */
export function ItemActions({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const isTemplate = page.bundle.record.hasVariants === true;
  const open = (tab: string, extra?: Record<string, string>): void => {
    const next = new URLSearchParams(params);
    next.set('detailTab', tab);
    for (const [key, value] of Object.entries(extra ?? {})) next.set(key, value);
    setParams(next);
  };
  if (isTemplate)
    return page.editable ? (
      <Button
        type='button'
        className='pointer-coarse:min-h-11'
        onClick={() => open('variants', { createVariants: '1' })}
      >
        <GitBranch aria-hidden />
        {t('k57.variants.headCreate')}
      </Button>
    ) : null;
  return (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      onClick={() => open('stock')}
    >
      <BookOpen aria-hidden />
      {t('k57.variants.headStock')}
    </Button>
  );
}
