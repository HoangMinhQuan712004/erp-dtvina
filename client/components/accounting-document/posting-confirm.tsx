import { useTranslation } from '@nocobase/i18n/client';
import { BookCheck, TriangleAlert } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
  useImperativeHandle,
} from 'react';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Skeleton } from '#components/ui/skeleton';

export interface PostingConfirmProps {
  /** Open while the person is asked; null otherwise. */
  readonly open: boolean;
  /** The document's number, named in the question. */
  readonly number: string;
  /** What the server cautions about (it refuses nothing): `null` while they are being read. */
  readonly warnings?: readonly ReactNode[] | null;
  /** Sends the step; resolves when it is done, throws nothing (a refusal is shown by the page). */
  readonly onConfirm: () => Promise<void>;
  readonly onClose: () => void;
  /** `purchase` says "Xác nhận" where the books say "Duyệt": the purchase chain (order, receipt, invoice) has one set of words. */
  readonly wording?: 'books' | 'purchase' | 'purchaseSend';
}

/**
 * "Permanently Submit <số>?" before the submit step of an accounting document (frappe's `frappe.confirm` of the form's Submit): the
 * person is asked once. Whatever else the document cautions about (the credit limit of an invoice, the advance account of a
 * journal entry) is listed and does not block the button. A budget is not here: it is told after the step, to the person who
 * pressed it, and is not kept (budget_controller.py:293-299,377).
 */
export function PostingConfirmDialog({
  open,
  number,
  warnings = [],
  onConfirm,
  onClose,
  wording = 'books',
}: PostingConfirmProps): ReactElement {
  const { t } = useTranslation();
  const words =
    wording === 'purchase'
      ? 'confirmPurchase'
      : wording === 'purchaseSend'
        ? 'sendPurchase'
        : 'confirm';
  const [busy, setBusy] = useState(false);
  async function confirm(): Promise<void> {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      onClose();
    }
  }
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={BookCheck} tone='green' />}
          eyebrow={t(`accountingDocument.${words}.eyebrow`)}
          title={t(`accountingDocument.${words}.title`, { number })}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t(`accountingDocument.${words}.irreversible`)}
          primary={{
            label: t(`accountingDocument.${words}.action`),
            busy,
            onClick: () => void confirm(),
          }}
        />
      }
    >
      {warnings !== null && !warnings.length ? null : (
        <FormSection>
          {warnings === null ? (
            <div aria-busy='true' className='flex flex-col gap-2'>
              <Skeleton className='h-5 w-full' />
              <Skeleton className='h-5 w-2/3' />
            </div>
          ) : warnings.length ? (
            <div
              role='status'
              data-slot='posting-warnings'
              className='flex flex-col gap-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) p-3 text-sm'
            >
              <p className='flex items-center gap-2 font-medium'>
                <TriangleAlert aria-hidden className='size-4 shrink-0' />
                {t(`accountingDocument.${words}.warnings`)}
              </p>
              <ul className='flex flex-col gap-1 pl-6 [&>li]:list-disc'>
                {warnings.map((warning, index) => (
                  <li
                    // The warnings are plain sentences that can repeat and have no id; the list never reorders.
                    // eslint-disable-next-line @eslint-react/no-array-index-key
                    key={index}
                    className='break-words'
                  >
                    {warning}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </FormSection>
      )}
    </FormDialog>
  );
}

export interface PostingConfirmHandle {
  /** Asks the question; `go` sends the step when the person confirms. */
  readonly ask: (go: () => Promise<void>) => void;
}

/**
 * `PostingConfirmDialog` with the question's own state (perf-client4a): the host page holds only a ref and calls
 * `ask`, so opening the question draws this dialog and nothing else. When the host held `confirm` and `warnings` in
 * its own state, each of the three steps of opening (asking, waiting for the cautions, showing them) drew the
 * whole record drawer again. `load` reads the cautions the server gives for the document (`format` words each);
 * without it the host passes `warnings` itself.
 */
export function PostingConfirm<W = never>({
  ref,
  number,
  warnings,
  load,
  format,
  wording,
}: {
  readonly ref: Ref<PostingConfirmHandle>;
  readonly number: string;
  readonly warnings?: readonly ReactNode[];
  readonly load?: () => Promise<readonly W[]>;
  readonly format?: (warning: W) => ReactNode;
  readonly wording?: 'books' | 'purchase' | 'purchaseSend';
}): ReactElement {
  const [confirm, setConfirm] = useState<{
    readonly go: () => Promise<void>;
  }>();
  const [loaded, setLoaded] = useState<readonly W[] | null>(null);
  // The host's words and reader change on its every render; the question keeps the latest.
  const latestRef = useRef({ load, format });
  useEffect(() => {
    latestRef.current = { load, format };
  });
  useImperativeHandle(ref, () => ({
    ask: (go) => {
      setLoaded(null);
      setConfirm({ go });
      const read = latestRef.current.load;
      if (!read) return;
      // The cautions are only advice: the question is asked without them when they cannot be read.
      read().then(setLoaded, () => setLoaded([]));
    },
  }));
  return (
    <PostingConfirmDialog
      open={confirm !== undefined}
      number={number}
      wording={wording}
      warnings={
        load
          ? loaded === null
            ? null
            : loaded.map((warning) => format?.(warning) ?? null)
          : warnings
      }
      onConfirm={async () => {
        const pending = confirm;
        setConfirm(undefined);
        await pending?.go();
      }}
      onClose={() => setConfirm(undefined)}
    />
  );
}
