import { copyText } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '#components/ui/button';

/**
 * The description of an error toast for a failed request: what the code that showed it said, then "Error code: …"
 * with a copy button (docs/design/logging.md, "Một mã cho cả ba nơi"). The code is the request's trace id, which
 * finds the request in the technical log, its trace and its audit rows.
 */
export function ErrorCodeDescription({
  description,
  requestId,
}: {
  readonly description?: ReactNode;
  readonly requestId: string;
}): ReactNode {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <span className='flex flex-col gap-1'>
      {description === undefined ? null : <span>{description}</span>}
      <span className='flex items-center gap-1 text-muted-foreground'>
        <span className='font-mono text-xs break-all' data-testid='error-code'>
          {t('errorCode.label', { code: requestId })}
        </span>
        <Button
          type='button'
          variant='ghost'
          size='icon-xs'
          aria-label={copied ? t('errorCode.copied') : t('errorCode.copy')}
          title={copied ? t('errorCode.copied') : t('errorCode.copy')}
          onClick={() => {
            void copyText(requestId).then((ok) => setCopied(ok));
          }}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </span>
    </span>
  );
}
