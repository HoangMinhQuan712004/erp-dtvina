import { copyText } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { useMediaQuery } from '#components/list-detail/layout';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';

import { resultText } from './bash-command.js';

/**
 * The detail of one command of the runner agent (`bash-card.tsx`): the command and its result, in a dialog (a sheet from the
 * bottom on a narrow screen). It is the only place the raw command and output are shown; the line of the card stays a sentence.
 */

const NARROW = '(max-width: 639px)';

function CopyButton({ text }: { readonly text: string }): ReactElement {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <Button
      type='button'
      variant='outline'
      size='xs'
      onClick={() => {
        void copyText(text).then((copied) => {
          if (copied) setDone(true);
        });
      }}
    >
      {done ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
      {done ? t('luongDuyet.ai.bash.copied') : t('luongDuyet.ai.bash.copy')}
    </Button>
  );
}

function Body({
  command,
  output,
  error,
  running,
}: {
  readonly command: string;
  readonly output: unknown;
  readonly error: string;
  readonly running: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const result = resultText(output);
  return (
    <div className='grid gap-4 text-sm' data-slot='bash-detail'>
      <section className='grid gap-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='font-semibold'>
            {t('luongDuyet.ai.bash.commandTitle')}
          </h3>
          <CopyButton text={command} />
        </div>
        <pre className='max-h-[30vh] overflow-auto rounded-lg border bg-muted px-3 py-2 font-mono text-13 whitespace-pre-wrap break-words'>
          {command}
        </pre>
      </section>
      <section className='grid gap-1.5'>
        <h3 className='font-semibold'>{t('luongDuyet.ai.bash.resultTitle')}</h3>
        {error ? <p className='text-destructive'>{error}</p> : null}
        {running ? (
          <p className='text-muted-foreground'>
            {t('luongDuyet.ai.bash.runningNow')}
          </p>
        ) : result.text ? (
          <>
            <pre className='max-h-[60vh] overflow-auto rounded-lg border bg-muted px-3 py-2 font-mono text-13 whitespace-pre-wrap break-words'>
              {result.text}
            </pre>
            {result.cut ? (
              <p className='text-muted-foreground'>
                {t('luongDuyet.ai.bash.truncated')}
              </p>
            ) : null}
          </>
        ) : error ? null : (
          <p className='text-muted-foreground'>
            {t('luongDuyet.ai.bash.noOutput')}
          </p>
        )}
      </section>
    </div>
  );
}

export function CommandDetail({
  open,
  onOpenChange,
  title,
  command,
  output,
  error,
  running,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The sentence of the card's line. */
  readonly title: string;
  readonly command: string;
  readonly output: unknown;
  /** One line of why it failed, '' when it did not. */
  readonly error: string;
  readonly running: boolean;
}): ReactElement | null {
  const narrow = useMediaQuery(NARROW);
  if (!open) return null;
  const body = (
    <Body command={command} output={output} error={error} running={running} />
  );
  return narrow ? (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent
        side='bottom'
        className='max-h-[90dvh] gap-3 overflow-y-auto p-4'
      >
        <SheetHeader className='p-0'>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        {body}
      </SheetContent>
    </Sheet>
  ) : (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
