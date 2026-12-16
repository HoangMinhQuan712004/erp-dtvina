import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { AmendNote } from '#components/amend-note';
import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { IconTile } from '#components/icon-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { focusFirstInvalid, useFormProblems } from '../../catalogs/errors.js';
import {
  createBody,
  draftOf,
  problemsOf,
  untouchedProblems,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { catalogModule } from '../../catalogs/modules.js';
import { iconOf, toneOf } from './purpose.js';
import { useCatalogRows } from '../catalog-rows.js';
import { today } from '../../accounting/invoices/draft.js';
import { ENTRY_KEY, ENTRY_PATH } from '../voucher-config.js';
import { EntryFields } from './fields.js';
import { editedCells } from './model.js';
import { useVisibleDescription } from '#lib/visible-type';

interface Created {
  readonly id: string;
  readonly number?: string;
}

interface ReceiveDraft {
  readonly header: Record<string, unknown>;
  readonly items: readonly Record<string, unknown>[];
}

const HEAD_RULES = { key: ENTRY_KEY, columns: [] } as never;

function CreateHead({
  eyebrow,
  title,
  purpose,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly purpose: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  const tone = purpose ? toneOf(purpose) : catalogModule('stock').tone;
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      {purpose ? (
        <IconTile icon={iconOf(purpose)} tone={tone} size={40} />
      ) : (
        <HeadTile icon={iconOf(purpose)} tone={tone} size={40} />
      )}
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        <h2 className='font-heading text-xl font-semibold break-words'>
          {title}
        </h2>
      </div>
      {controls?.end}
    </header>
  );
}

function CreateForm({
  description,
}: {
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('receive');
    kept.delete(AMEND_PARAM);
    return kept.size ? `?${kept}` : '';
  });
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const savedRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>(async () => undefined);

  // "Nhận hàng" opens this form on the lines still to receive of a transfer in two steps, saved only when the person saves it
  // (`GET /api/stock/entries/:id/receive-draft`); "Sửa đổi" opens it on the copy of a cancelled entry.
  const receiveId = params.get('receive');
  const [received, setReceived] = useState<Record<string, unknown>>();
  const [receiveFailure, setReceiveFailure] = useState<string>();
  useEffect(() => {
    if (!receiveId) return;
    let live = true;
    void api
      .request<{ data: ReceiveDraft }>({
        path: `stock/entries/${encodeURIComponent(receiveId)}/receive-draft`,
      })
      .then(({ data }) => {
        if (!live) return;
        setReceived({
          ...data.header,
          postingDate: today(),
          lines: { items: data.items },
        });
      })
      .catch((error: unknown) => {
        if (!live) return;
        const reason = (error as { reason?: string } | null)?.reason;
        setReceiveFailure(
          t(`docs.errors.${reason}`, {
            defaultValue: t('stockScreens.entry.receiveFailed'),
          }),
        );
      });
    return () => {
      live = false;
    };
  }, [api, receiveId, t]);

  const amend = useAmendDraft(ENTRY_KEY);
  const initial =
    description && !amend.pending
      ? amend.draft
        ? draftOf(description, amend.draft.record)
        : receiveId
          ? received
            ? draftOf(description, received)
            : undefined
          : draftOf(description, undefined, { postingDate: today() })
      : undefined;
  const draft = typed ?? initial;
  const types = useCatalogRows('stockEntryType');
  const typeId = draft ? String(draft.values.stockEntryType ?? '') : '';
  const found = types.byId.get(typeId)?.purpose;
  const purpose = typeof found === 'string' ? found : '';

  function edit(next: CatalogDraft): void {
    setTyped(next);
    setProblems((held) =>
      draft ? untouchedProblems(held, draft, next) : held,
    );
  }

  const edited = draft && initial ? editedCells(initial, draft) : 0;
  const dirty = typed !== undefined && edited > 0;
  const leave = usePageLeave(dirty && !busy, busy, () => setTyped(undefined), {
    save: async () => {
      await submitRef.current();
      return savedRef.current;
    },
    summary: t('doc.leave.title', { count: edited }),
  });

  async function submit(): Promise<void> {
    if (!description || !draft || busy) return;
    setFailure(undefined);
    savedRef.current = false;
    const found = problemsText.local(
      problemsOf(description, draft, (field) => t(field.title), HEAD_RULES),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    const path = `documents/${ENTRY_KEY}/records`;
    const made = createBody(description, draft);
    const body = amend.draft
      ? { ...made, amendedFrom: amend.draft.id }
      : receiveId
        ? { ...made, values: { ...made.values, outgoingStockEntry: receiveId } }
        : made;
    setBusy(true);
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
      const reason = (error as { reason?: string } | null)?.reason;
      const fields = problemsText.server(error, draft);
      setProblems(fields);
      if (!Object.keys(fields).length)
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${reason}`, {
                defaultValue: t('stockScreens.entry.createFailed'),
              }),
        );
      setBusy(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setBusy(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${ENTRY_KEY}`] });
    savedRef.current = true;
    leave.allow();
    toaster.show({
      type: 'success',
      title: t('stockScreens.entry.created', { number: created.number ?? '' }),
    });
    await navigate(
      { pathname: `${ENTRY_PATH}/${encodeURIComponent(created.id)}`, search },
      { replace: true, state: location.state as unknown },
    );
  }

  useEffect(() => {
    submitRef.current = submit;
  });

  const title = receiveId
    ? t('stockScreens.entry.receiveTitle')
    : t('stockScreens.entry.newTitle');
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${ENTRY_KEY}`}
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='@container/overlay flex min-h-full flex-col'
        data-slot='stock-entry-create-drawer'
      >
        {leave.dialog}
        <CreateHead
          eyebrow={t('stockScreens.entry.new')}
          title={title}
          purpose={purpose}
        />
        {failure || receiveFailure ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{failure ?? receiveFailure}</AlertTitle>
            </Alert>
          </div>
        ) : null}
        <AmendNote draft={amend.draft} />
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
          className='@container/overlay flex min-h-0 min-w-0 flex-1 flex-col'
        >
          {description && draft ? (
            <EntryFields
              description={description}
              draft={draft}
              onChange={edit}
              problems={problems}
              idPrefix='stock-entry-new'
              status='draft'
              bar={{
                onSave: () => void submit(),
                busy,
                edited,
                onDiscard: () => {
                  setTyped(undefined);
                  setProblems({});
                  setFailure(undefined);
                },
              }}
            />
          ) : (
            <div className='px-3 py-4 @min-[40rem]/overlay:px-6'>
              <Skeleton className='h-24 w-full' />
            </div>
          )}
        </fieldset>
      </div>
    </RouteDrawer>
  );
}

/** The add form of a stock entry, a drawer over its list. */
export function EntryCreatePage(): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ENTRY_KEY}`,
  );
  const description = useVisibleDescription(ENTRY_KEY, described.data?.data);
  return <CreateForm description={description} />;
}
