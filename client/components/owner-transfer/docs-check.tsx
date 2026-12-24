import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { Checkbox } from '#components/ui/checkbox';

import { documentsText } from './use-transfer.js';

/** "Chuyển cả 3 báo giá đang mở", ticked at the start; left out when the records have no open document. */
export function DocumentsCheck({
  totals,
  checked,
  onChange,
}: {
  readonly totals: Readonly<Record<string, number>> | undefined;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const docs = totals ? documentsText(t, totals) : '';
  if (!docs) return null;
  return (
    <label className='flex min-w-0 cursor-pointer items-center gap-2.5 text-sm font-medium pointer-coarse:text-base'>
      <Checkbox
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
        className='size-4.5 rounded-[5px] pointer-coarse:size-5.5'
      />
      <span className='min-w-0'>{t('ownerTransfer.moveDocs', { docs })}</span>
    </label>
  );
}
