import { useTranslation } from '@nocobase/i18n/client';
import { DraftPapersNote, StoppedOrderNote } from '#components/draft-papers';
import { useDraftPapers } from '#hooks/use-draft-papers';
import { PackagePlus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import { useApplySources, type ApplySources } from './apply-sources.js';
import { useCustomerSources } from './source-lines.js';

/**
 * `?source=salesOrder:<id>` or `?source=deliveryNote:<id>` ("Tạo ▾" on an order or a note): the new invoice starts with what that document
 * still has to bill, and the customer is its own.
 */
export function SalesSourcesFromAddress(
  apply: ApplySources,
): ReactElement | null {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const from = params.get('source') ?? '';
  const sources = useCustomerSources(
    `from=${encodeURIComponent(from)}`,
    /^(salesOrder|deliveryNote):/u.test(from),
  );
  const run = useApplySources(apply);
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current || !sources) return;
    const picked = [...sources.notes, ...sources.orders];
    doneRef.current = true;
    const customer = picked[0]?.customer;
    if (picked.length && customer) void run(picked, customer);
  });
  const [type = '', sourceId = ''] = from.split(':');
  const drafts = useDraftPapers(
    type,
    sourceId,
    'salesInvoice',
    /^(salesOrder|deliveryNote):/u.test(from),
  );
  // Said as soon as the screen opens, when a closed or held order has nothing delivered left to bill (#290).
  if (sources?.stopped && !sources.notes.length)
    return (
      <StoppedOrderNote
        text={t(
          `sales.screens.invoice.sources.${sources.stopped.status === 'paused' ? 'stoppedPaused' : 'stoppedClosed'}`,
          { number: sources.stopped.number },
        )}
      />
    );
  return (
    <DraftPapersNote
      target='salesInvoice'
      found={drafts}
      nothing={Boolean(
        sources && !sources.notes.length && !sources.orders.length,
      )}
    />
  );
}

/** "Lấy dòng từ": the customer's delivery notes and orders still to be billed, several at once. */
export function TakeSalesSources({
  customer,
  ...apply
}: ApplySources & { readonly customer: string }): ReactElement | null {
  const { t } = useTranslation();
  const sources = useCustomerSources(
    `customer=${encodeURIComponent(customer)}`,
    Boolean(customer),
  );
  const run = useApplySources(apply);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const taken = new Set(
    (apply.draft().lines.items ?? []).map((row) => row.key),
  );
  const found = sources
    ? [...sources.notes, ...sources.orders].filter((one) =>
        one.lines.some((line) => !taken.has(`src-${line.id}`)),
      )
    : [];
  if (!found.length) return null;
  const words = (key: string) => t(`sales.screens.invoice.sources.${key}`);
  return (
    <div>
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='pointer-coarse:min-h-11'
        onClick={() => {
          setChosen([]);
          setOpen(true);
        }}
      >
        <PackagePlus aria-hidden />
        {words('take')}
      </Button>
      {open ? (
        <FormDialog
          open
          onClose={() => setOpen(false)}
          size='sm'
          header={
            <OverlayHeader
              lead={<TileLead icon={PackagePlus} tone='teal' />}
              eyebrow={words('eyebrow')}
              title={words('take')}
            />
          }
          footer={
            <OverlayFooter
              primary={{
                label: words('add'),
                disabled: !chosen.length,
                onClick: () => {
                  setOpen(false);
                  void run(
                    found.filter((one) => chosen.includes(one.id)),
                    customer,
                  );
                },
              }}
            />
          }
        >
          <FormSection description={words('hint')}>
            <ul className='divide-y'>
              {found.map((document) => (
                <li key={document.id}>
                  <label className='flex min-h-11 items-center gap-3 py-2 text-sm'>
                    <input
                      type='checkbox'
                      className='size-4 accent-primary'
                      checked={chosen.includes(document.id)}
                      onChange={(event) =>
                        setChosen(
                          event.target.checked
                            ? [...chosen, document.id]
                            : chosen.filter((id) => id !== document.id),
                        )
                      }
                    />
                    <span className='min-w-0 flex-1'>
                      <span className='block font-medium tabular-nums'>
                        {document.number}
                      </span>
                      <span className='block text-13 text-muted-foreground'>
                        {words(document.kind)}
                        {', '}
                        {t('sales.screens.invoice.sources.lines', {
                          count: document.lines.length,
                        })}
                      </span>
                    </span>
                    <span className='text-13 text-muted-foreground tabular-nums'>
                      {dayText((document.date ?? '').slice(0, 10))}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </FormSection>
        </FormDialog>
      ) : null}
    </div>
  );
}
