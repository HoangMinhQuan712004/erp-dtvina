import { useTranslation } from '@nocobase/i18n/client';
import { PencilIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

/**
 * "Sửa sau khi duyệt" in the header bar of an approved voucher: it brings the details tab (where the card is) forward and
 * opens the card. Ghost, third tier. In a pane under 60rem the header has no room for the words, so it is a pencil with a
 * tooltip (and the accessible name); from 60rem the words stand beside it.
 */
export function AfterApprovalTrigger({
  onOpen,
}: {
  readonly onOpen: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const label = t('accountingPayment.afterApproval.title');
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            data-action='after-approval-open'
            aria-label={label}
            className='pointer-coarse:min-h-11 pointer-coarse:min-w-11 @max-[60rem]/record:px-2'
            onClick={() => {
              if (params.has('detailTab')) {
                const next = new URLSearchParams(params);
                next.delete('detailTab');
                setParams(next, { replace: true });
              }
              onOpen();
            }}
          />
        }
      >
        <PencilIcon aria-hidden />
        <span className='@max-[60rem]/record:sr-only'>{label}</span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
