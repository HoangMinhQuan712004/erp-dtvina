import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { useShortLineWidth } from '#components/short-line-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { useDraftWording } from '#hooks/use-draft-wording';
import { announceDataChange } from '#hooks/use-data-changes';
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
import { editedCells } from '../../../pages/stock/entry/model.js';
import { useSendAfterSave } from '../../../pages/stock/use-send.js';
import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { SlipForm } from './form.js';
import { ISSUE_KIND, RECEIPT_KIND, type SlipKind } from './kinds.js';
import {
  orderAsked,
  recordOf,
  slipBody,
  takeAsked,
  writtenLines,
  type SourceDraft,
} from './model.js';
import { useRefusal } from './use-refusal.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}
interface OrderHead {
  readonly number?: string;
  readonly supplierName?: string;
  readonly customerName?: string;
}

/** What the order still waits for, as the server counts it; a refusal in words when the order takes no slip now. */
function useOrderDraft(
  kind: SlipKind,
  orderId: string,
): { readonly draft?: SourceDraft; readonly refused?: string } {
  const { t } = useTranslation();
  const api = useApiClient();
  const [found, setFound] = useState<{
    readonly of: string;
    readonly draft?: SourceDraft;
    readonly refused?: string;
  }>();
  useEffect(() => {
    if (!orderId) return;
    let live = true;
    void api
      .request<{ data: SourceDraft }>({
        path: `documents/${kind.key}/draft`,
        method: 'POST',
        json: { sources: [{ type: kind.order, id: orderId }] },
      })
      .then(({ data }) => {
        if (live) setFound({ of: orderId, draft: data });
      })
      .catch((error: unknown) => {
        if (live)
          setFound({
            of: orderId,
            refused: t(
              `docs.errors.${(error as { reason?: string } | null)?.reason}`,
              {
                ...refusalData(error),
                defaultValue: t('dtvGoods.form.orderFailed'),
              },
            ),
          });
      });
    return () => {
      live = false;
    };
  }, [api, kind, orderId, t]);
  return found?.of === orderId ? found : {};
}

function CreateHead({
  kind,
  title,
}: {
  readonly kind: SlipKind;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={kind.icon} tone='teal' size={40} />
      <h2 className='min-w-0 flex-1 font-heading text-xl font-semibold break-words'>
        {title}
      </h2>
      {controls?.end}
    </header>
  );
}

function CreateSlip({ kind }: { readonly kind: SlipKind }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const orderId = orderAsked(kind, params);
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${kind.key}`,
  );
  const description = useVisibleDescription(kind.key, described.data?.data);
  const source = useOrderDraft(kind, orderId);
  const order = useListData<{ data: OrderHead }>(
    `documents/${kind.order}/records/${encodeURIComponent(orderId)}`,
    { active: Boolean(orderId) },
  ).data?.data;
  const problemsText = useFormProblems(description);
  const refusal = useRefusal(kind, problemsText.server);
  const submission = useSubmission();
  const send = useSendAfterSave(kind.key);
  const width = useShortLineWidth(kind.key, DRAWER_WIDTH.invoice);
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const day = useMemo(() => today(), []);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [notices, setNotices] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>(async () => undefined);

  const start = (): CatalogDraft | undefined => {
    if (!description) return undefined;
    if (orderId)
      return source.draft
        ? draftOf(
            description,
            recordOf(kind, orderId, source.draft, day, takeAsked(params)),
          )
        : undefined;
    const empty = draftOf(description, undefined, { postingDate: day });
    // A slip of no order opens with one line to type in; left blank, it is not saved.
    return {
      ...empty,
      lines: { ...empty.lines, items: [{ key: 'first', values: {} }] },
    };
  };
  const initial = start();
  const draft = typed ?? initial;
  const nothing = Boolean(
    orderId && source.draft && initial && !initial.lines.items?.length,
  );
  const wording = useDraftWording(kind.key, description, draft);

  const edited = typed && initial ? editedCells(initial, typed) : 0;
  const leave = usePageLeave(
    edited > 0 && !busy,
    busy,
    () => setTyped(undefined),
    {
      save: async () => {
        await submitRef.current();
        return savedRef.current;
      },
      summary: t('doc.leave.title', { count: edited }),
    },
  );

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
    const path = `documents/${kind.key}/records`;
    const body = slipBody(kind, description, draft);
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
      const { shown, homeless } = refusal(error, draft);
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
                      defaultValue: t('dtvGoods.form.saveFailed'),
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
    announceDataChange({
      scopes: [`documents/${kind.key}`, `documents/${kind.order}`],
    });
    savedRef.current = true;
    leave.allow();
    // Confirmed or refused, `send` says it; the slip opens behind, a draft still when it was refused.
    if (confirm) await send(created.id);
    else
      toaster.show({
        type: 'success',
        title: t('dtvGoods.form.saved', { number: created.number ?? '' }),
      });
    await navigate(`${kind.path}/${encodeURIComponent(created.id)}`, {
      replace: true,
    });
  }

  useEffect(() => {
    submitRef.current = () => submit();
  });

  const title = t(`dtvGoods.${kind.words}.newTitle`);
  const stopped =
    source.refused ??
    (nothing
      ? t(
          // Something of the order still waits, but not what this slip was opened for.
          source.draft?.lines.items?.length
            ? 'dtvGoods.form.takenAlready'
            : 'dtvGoods.form.nothingLeft',
        )
      : undefined);
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${kind.key}`}
      className={width}
    >
      <div
        className='@container/overlay flex h-full min-h-0 flex-col'
        data-slot='goods-slip-create'
      >
        {leave.dialog}
        <CreateHead kind={kind} title={title} />
        {stopped ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant={source.refused ? 'destructive' : 'default'}>
              <CircleAlert />
              <AlertTitle>{stopped}</AlertTitle>
            </Alert>
          </div>
        ) : null}
        {stopped ? null : (
          <fieldset
            ref={rootRef}
            disabled={busy}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.defaultPrevented &&
                (event.ctrlKey || event.metaKey)
              ) {
                event.preventDefault();
                void submit();
              }
            }}
            className='contents'
          >
            {description && draft ? (
              <SlipForm
                kind={kind}
                description={description}
                draft={draft}
                onChange={(next) => {
                  setTyped(next);
                  setProblems((held) => untouchedProblems(held, draft, next));
                }}
                problems={problems}
                notices={notices}
                idPrefix='goods-slip-new'
                orderNumber={order?.number}
                partyName={order?.supplierName ?? order?.customerName}
                bar={{
                  busy,
                  onSave: () => void submit(),
                  onDiscard: () => {
                    setTyped(undefined);
                    setProblems({});
                    setNotices([]);
                  },
                  send: {
                    // An approval flow has a word of its own ("Gửi duyệt"); without one the button says what happens.
                    label:
                      description.submitLabel === 'submit'
                        ? wording.label
                        : t(`dtvGoods.${kind.words}.make`),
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

export function ReceiptCreatePage(): ReactElement {
  return <CreateSlip kind={RECEIPT_KIND} />;
}
export function IssueCreatePage(): ReactElement {
  return <CreateSlip kind={ISSUE_KIND} />;
}
