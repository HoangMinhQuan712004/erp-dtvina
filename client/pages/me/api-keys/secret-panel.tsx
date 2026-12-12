import {
  copyText,
  resolveAppUrl,
  useClientApplication,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, Copy } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';

/** The address a person runs the example against. */
function useApiBase(): string {
  const app = useClientApplication();
  const configured = app.config.get('api.baseURL');
  const base =
    typeof configured === 'string' ? configured : resolveAppUrl('/api');
  return new URL(base, window.location.href).toString().replace(/\/+$/u, '');
}

/**
 * The key's secret, shown once: the value with one copy button and a command to try it. The page that shows it also
 * says it cannot be seen again.
 */
export function SecretPanel({
  secret,
}: {
  readonly secret: string;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const [copied, setCopied] = useState(false);
  const base = useApiBase();
  const command = `curl -H 'x-api-key: ${secret}' ${base}/auth/get-session`;
  const copy = async (text: string): Promise<void> => {
    const done = await copyText(text).catch(() => false);
    if (!done) {
      toaster.show({ type: 'error', title: t('personal.apiKeys.copyFailed') });
      return;
    }
    setCopied(true);
    toaster.show({ type: 'success', title: t('personal.apiKeys.copied') });
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className='flex min-w-0 flex-col gap-4'>
      <div className='flex min-w-0 items-center gap-2 rounded-lg border bg-muted/40 p-2'>
        <code
          data-slot='api-key-secret'
          className='min-w-0 flex-1 px-1 font-mono text-sm break-all select-all'
        >
          {secret}
        </code>
        <Button
          type='button'
          variant='outline'
          className='pointer-coarse:min-h-11'
          onClick={() => void copy(secret)}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? t('personal.apiKeys.copied') : t('personal.apiKeys.copy')}
        </Button>
      </div>
      <div className='flex min-w-0 flex-col gap-1.5'>
        <span className='text-[13px] leading-5 font-medium'>
          {t('personal.apiKeys.tryIt')}
        </span>
        <pre className='overflow-x-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs'>
          {command}
        </pre>
      </div>
    </div>
  );
}
