import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Handshake } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { useShortLineWidth } from '#components/short-line-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useDraftWording } from '#hooks/use-draft-wording';
import { useListData } from '#hooks/use-list-data';
import { useOneRun } from '#hooks/use-one-run';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { refusalData } from '#lib/refusal-metadata';
import { useVisibleDescription } from '#lib/visible-type';

import { today } from '../../../pages/accounting/invoices/draft.js';
import {
  focusFirstInvalid,
  useFormProblems,
} from '../../../pages/catalogs/errors.js';
import {
  draftOf,
  problemsOf,
  untouchedProblems,
  type CatalogDraft,
} from '../../../pages/catalogs/form-model.js';
import { useSendAfterSave } from '../../../pages/stock/use-send.js';
import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { writtenLines } from '../goods/model.js';
import { ContractForm } from './form.js';
import {
  CONTRACT_KEY,
  CONTRACT_PATH,
  contractBody,
  sixMonthsAfter,
  splitProblems,
  typedCells,
  type ContractStart,
} from './model.js';
import { QuotationPicker } from './quotation-picker.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

/** The day, the terms and the lines a new contract opens with. */
function startOf(
  description: DocumentTypeDescription,
  start: ContractStart,
  quotationId: string,
  customerId: string,
  day: string,
  title: (name: string) => string,
): CatalogDraft {
  const { quotation, sellerRep } = start;
  const common = {
    signDate: day,
    startDate: day,
    endDate: sixMonthsAfter(day),
    depositPercent: '30',
    sellerRep: sellerRep ?? '',
  };
  if (quotation)
    return draftOf(description, {
      ...common,
      quotation: quotationId,
      title: title(quotation.customerName),
      customerId: quotation.customerId,
      buyerRep: quotation.buyerRep,
      deliveryAddress: quotation.deliveryAddress,
      terms: quotation.terms,
      lines: { items: quotation.lines },
    });
  const empty = draftOf(description, undefined, { ...common, customerId });
  // One line to type in; left blank, it is not saved.
  return {
    ...empty,
    lines: { ...empty.lines, items: [{ key: 'first', values: {} }] },
  };
}

function CreateHead({ title }: { readonly title: string }): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={Handshake} tone='orange' size={40} />
      <h2 className='min-w-0 flex-1 font-heading text-xl font-semibold break-words'>
        {title}
      </h2>
      {controls?.end}
    </header>
  );
}

/** "Lập hợp đồng": from the quotation `?quotation=` names or one chosen on the form, or by hand (`?customer=` fills the customer). */
export default function ContractCreatePage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const quotationId = params.get('quotation') ?? '';
  const customerId = params.get('customer') ?? '';
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${CONTRACT_KEY}`,
  );
  const description = useVisibleDescription(CONTRACT_KEY, described.data?.data);
  const started = useListData<{ data: ContractStart }>(
    `dtv/contracts/start${quotationId ? `?quotation=${encodeURIComponent(quotationId)}` : ''}`,
  );
  const start = started.data?.data;
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const send = useSendAfterSave(CONTRACT_KEY);
  const width = useShortLineWidth(CONTRACT_KEY, DRAWER_WIDTH.invoice);
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const day = useMemo(() => today(), []);
  // What was typed belongs to the quotation it was typed on.
  const [typed, setTyped] = useState<{
    readonly of: string;
    readonly draft: CatalogDraft;
  }>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [notices, setNotices] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>(async () => undefined);

  const initial =
    description && start
      ? startOf(description, start, quotationId, customerId, day, (name) =>
          t('dtvContract.form.titleOf', { name }),
        )
      : undefined;
  const changed = typed?.of === quotationId ? typed.draft : undefined;
  const draft = initial && (changed ?? initial);
  const wording = useDraftWording(CONTRACT_KEY, description, draft);
  const clear = (): void => {
    setTyped(undefined);
    setProblems({});
    setNotices([]);
  };

  const edited =
    changed && initial ? typedCells(initial, changed, !quotationId) : 0;
  const leave = usePageLeave(edited > 0 && !busy, busy, clear, {
    save: async () => {
      await submitRef.current();
      return savedRef.current;
    },
    summary: t('doc.leave.title', { count: edited }),
  });

  const submit = (confirm = false): Promise<void> =>
    once.run(() => make(confirm));

  async function make(confirm: boolean): Promise<void> {
    if (!description || !draft || busy) return;
    savedRef.current = false;
    setNotices([]);
    const found = problemsText.local(
      problemsOf(description, writtenLines(draft), (field) => t(field.title)),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setSaving(true);
    const path = `documents/${CONTRACT_KEY}/records`;
    const body = contractBody(description, draft);
    let created: Created | undefined;
    try {
      created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: Created }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
    } catch (error) {
      settleSubmission(submission, error);
      const { shown, homeless } = splitProblems(
        problemsText.server(error, draft),
      );
      setProblems(shown);
      setNotices(
        homeless.length || Object.keys(shown).length
          ? homeless
          : [
              isPendingSubmission(error)
                ? t(PENDING_SUBMISSION_MESSAGE)
                : t(
                    `docs.errors.${(error as { reason?: string } | null)?.reason}`,
                    {
                      ...refusalData(error),
                      defaultValue: t('dtvContract.form.saveFailed'),
                    },
                  ),
            ],
      );
      setSaving(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setSaving(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${CONTRACT_KEY}`] });
    savedRef.current = true;
    leave.allow();
    // Confirmed or refused, `send` says it; the contract opens behind, a draft still when it was refused.
    if (confirm) await send(created.id);
    else
      toaster.show({
        type: 'success',
        title: t('dtvContract.form.saved', { number: created.number ?? '' }),
      });
    await navigate(`${CONTRACT_PATH}/${encodeURIComponent(created.id)}`, {
      replace: true,
    });
  }

  useEffect(() => {
    submitRef.current = () => submit();
  });

  const title = t('dtvContract.newTitle');
  const refused =
    started.error && !start
      ? t(
          `docs.errors.${(started.error as { reason?: string } | null)?.reason}`,
          { defaultValue: t('dtvContract.form.quotationFailed') },
        )
      : described.error && !description
        ? t('dtvContract.form.loadFailed')
        : undefined;
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${CONTRACT_KEY}`}
      className={width}
    >
      <div
        className='@container/overlay flex h-full min-h-0 flex-col'
        data-slot='contract-create'
      >
        {leave.dialog}
        <CreateHead title={title} />
        {refused ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{refused}</AlertTitle>
            </Alert>
            <Button
              variant='outline'
              className='mt-3 pointer-coarse:min-h-11'
              onClick={() => {
                if (described.error) described.reload();
                if (started.error) started.reload();
              }}
            >
              {t('dtvContract.form.retry')}
            </Button>
          </div>
        ) : (
          <fieldset ref={rootRef} disabled={busy} className='contents'>
            {description && draft ? (
              <ContractForm
                // Another quotation is another paper: no cell keeps what it was drawn with.
                key={quotationId}
                description={description}
                draft={draft}
                onChange={(next) => {
                  setTyped({ of: quotationId, draft: next });
                  setProblems((held) => untouchedProblems(held, draft, next));
                }}
                problems={problems}
                notices={notices}
                idPrefix='contract-new'
                quotationControl={
                  <QuotationPicker
                    id='contract-new-quotation'
                    value={quotationId}
                    // What was typed is asked about first, and thrown away only once the person says so (`leave`).
                    onChange={(next) => {
                      setProblems({});
                      setNotices([]);
                      setParams(next ? { quotation: next } : {}, {
                        replace: true,
                      });
                    }}
                  />
                }
                customerName={start?.quotation?.customerName}
                figures={start?.quotation?.figures ?? undefined}
                bar={{
                  busy,
                  onSave: () => void submit(),
                  onDiscard: clear,
                  send: {
                    // An approval flow has a word of its own ("Gửi duyệt"); without one the button says what happens.
                    label:
                      description.submitLabel === 'submit'
                        ? wording.label
                        : t('dtvContract.form.sign'),
                    onSelect: () => void submit(true),
                  },
                }}
              />
            ) : (
              <div className='px-3 py-4 @min-[40rem]/overlay:px-6'>
                <Skeleton className='h-24 w-full' />
              </div>
            )}
          </fieldset>
        )}
      </div>
    </RouteDrawer>
  );
}
