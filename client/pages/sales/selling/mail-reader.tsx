import { useTranslation } from '@nocobase/i18n/client';
import type { LostWords } from './conversation-data.js';
import { Loader2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { useMediaQuery } from '#components/list-detail/layout';
import { FormDialog } from '#components/overlay';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';

import { useConversation } from './conversation-data.js';
import ConversationView from './conversation.js';
import { useSentFile } from './send-helpers.js';
import { FileRow, FileViewer, PreviewPane } from './send-preview.js';

/** What "Gửi lại" hands to the box that sends. */
export interface MailAgain {
  readonly to: readonly string[];
  readonly subject: string | null;
  readonly message: string | null;
  /** The letter did not arrive: the cursor goes to the address. */
  readonly focusTo: boolean;
}

/** The same frame as the box that sends ("Gửi khách"): two columns from here. */
const WIDE = '(min-width: 900px)';

export interface MailReaderProps {
  readonly recordId: string;
  readonly number: string;
  /** The letter the person came for. */
  readonly selected: string;
  readonly onClose: () => void;
  /** Absent: the person may not send it again (no right, expired, lost). */
  readonly onResend?: (again: MailAgain) => void;
  /** Absent: the quotation is not ordered from, or the person may not. */
  readonly onOrder?: () => void;
  readonly onLost?: (words: LostWords | null) => void;
  readonly onRequote?: (() => void) | undefined;
  /** Whether the person is sent prices: without them there is no file and no words. */
  readonly priced: boolean;
  /** "42.103.800 đ, 3 mặt hàng", under the file's name on a phone. */
  readonly summary: string;
}

/** "Thư với khách" of a quotation: the file the customer has beside the whole conversation. */
export default function MailReader({
  recordId,
  number,
  selected,
  onClose,
  onResend,
  onOrder,
  onLost,
  onRequote,
  priced,
  summary,
}: MailReaderProps): ReactElement {
  const { t } = useTranslation();
  const wide = useMediaQuery(WIDE);
  const read = useConversation(recordId, selected);
  // The file shown: of the letter pressed last, else of the one come for.
  const [picked, setPicked] = useState<string>();
  const path = `sales/quotations/${encodeURIComponent(recordId)}/mails/${encodeURIComponent(picked ?? selected)}/pdf`;
  const file = useSentFile(priced ? path : undefined, 0);
  const [viewing, setViewing] = useState(false);
  const shown = read.data?.letters.find(
    (one) => one.id === (picked ?? selected),
  );
  const name = `${shown?.number ?? number}.pdf`;
  const view = (letterId: string): void => {
    setPicked(letterId);
    if (!wide) setViewing(true);
  };
  return (
    <FormDialog
      open
      onClose={onClose}
      header={null}
      footer={null}
      initialFocus={false}
      bodyClassName='p-0 sm:px-0 gap-0 overflow-hidden'
      className={cn(
        'max-sm:h-[92dvh] max-sm:max-h-none max-sm:pt-3',
        'sm:h-[min(692px,calc(100dvh-2rem))] sm:max-h-none',
        wide && priced
          ? 'sm:max-w-[min(1080px,calc(100vw-2rem))]'
          : 'sm:max-w-[min(38rem,calc(100vw-2rem))]',
      )}
    >
      <div
        data-slot='quotation-mail-reader'
        className={cn(
          'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)]',
          wide && priced && 'grid-cols-[min(470px,45%)_minmax(0,1fr)]',
        )}
      >
        {wide && priced ? (
          <PreviewPane
            file={file}
            name={name}
            onZoom={() => setViewing(true)}
          />
        ) : null}
        <div className='flex min-h-0 min-w-0 flex-col'>
          <div className='flex h-14 shrink-0 items-center pr-14 pl-4 sm:pl-[22px] sm:pointer-coarse:h-[72px]'>
            <DialogTitle className='text-[17px] font-semibold tracking-tight max-sm:text-[19px]'>
              {t('sales.screens.quotation.mail.titleBoth')}
            </DialogTitle>
          </div>
          <div className='flex min-h-0 flex-1 flex-col px-4 pb-3.5 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-[22px]'>
            {read.data ? (
              <ConversationView
                quotationId={recordId}
                data={read.data}
                reload={read.reload}
                asked={selected}
                onOrder={onOrder}
                onLost={onLost}
                onRequote={onRequote}
                onResend={onResend}
                onShowFile={priced ? view : undefined}
                head={
                  !wide && priced ? (
                    <FileRow
                      file={file}
                      name={name}
                      summary={summary}
                      onView={() => setViewing(true)}
                    />
                  ) : null
                }
              />
            ) : (
              <div className='flex flex-1 items-center justify-center'>
                {read.error ? (
                  <Button
                    type='button'
                    variant='outline'
                    onClick={() => read.reload()}
                  >
                    {t('sales.screens.quotation.send.retry')}
                  </Button>
                ) : (
                  <Loader2 aria-hidden className='size-5 animate-spin' />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <FileViewer
        file={file}
        name={name}
        open={viewing}
        onClose={() => setViewing(false)}
      />
    </FormDialog>
  );
}
