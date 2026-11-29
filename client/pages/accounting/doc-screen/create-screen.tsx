import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { IconTile } from '#components/icon-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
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
import { useCatalogLinks } from '../../catalogs/links.js';
import { catalogModule } from '../../catalogs/modules.js';
import { landingOf } from '../invoices/edited.js';
import type { ScreenConfig } from './types.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

function CreateHead({
  eyebrow,
  title,
  config,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly config: ScreenConfig;
}): ReactElement {
  const controls = useDrawerHeadControls();
  const tone = catalogModule('accounting').tone;
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <IconTile icon={config.icon} tone={tone} size={40} />
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        <h2 className='font-heading text-lg font-semibold break-words'>
          {title}
        </h2>
      </div>
      {controls?.end}
    </header>
  );
}

function CreateForm({
  description,
  config,
}: {
  readonly description: DocumentTypeDescription | undefined;
  readonly config: ScreenConfig;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    return kept.size ? `?${kept}` : '';
  });
  const links = useCatalogLinks('accounting');
  const listPath = links.listPath(config.key) ?? `/accounting${config.path}`;
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const savedRef = useRef(false);

  // The date starts as today; a form nobody has typed in is not "edited" for that.
  const initial = description
    ? draftOf(description, undefined, config.initial?.() ?? {})
    : undefined;
  const draft = typed ?? initial;

  function edit(next: CatalogDraft): void {
    setTyped(next);
    setProblems((held) =>
      draft ? untouchedProblems(held, draft, next) : held,
    );
  }

  const edited =
    draft && initial
      ? Object.keys(draft.values).filter(
          (name) => (draft.values[name] ?? '') !== (initial.values[name] ?? ''),
        ).length +
        Object.keys(draft.lines).filter(
          (key) =>
            JSON.stringify(draft.lines[key]?.map((row) => row.values)) !==
            JSON.stringify(initial.lines[key]?.map((row) => row.values)),
        ).length
      : 0;
  const dirty = typed !== undefined && edited > 0;
  const submitRef = useRef<(approve?: boolean) => Promise<void>>(
    async () => undefined,
  );
  // The question of luồng 8: "Còn N ô chưa lưu" with save and leave, discard and stay. A refused save keeps the person here,
  // where the strip says what was refused.
  const leave = usePageLeave(dirty && !busy, busy, () => setTyped(undefined), {
    save: async () => {
      await submitRef.current();
      return savedRef.current;
    },
    summary: t('doc.leave.title', { count: edited }),
  });

  /** `approve`: "Lưu và duyệt" saves the draft and goes to its page, which approves it through the usual questions. */
  async function submit(approve = false): Promise<void> {
    if (!description || !draft || busy) return;
    setFailure(undefined);
    savedRef.current = false;
    const found = problemsText.local(
      problemsOf(description, draft, (field) => t(field.title)),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    const path = `documents/${config.key}/records`;
    const body = config.body
      ? config.body(description, draft)
      : createBody(description, draft);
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
                defaultValue: t(config.text.createFailed),
              }),
        );
      setBusy(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setBusy(false);
    if (!created) return;
    await finish(created, approve);
  }

  /** The entry is saved: tell the lists, say so, and open it. */
  async function finish(created: Created, approve = false): Promise<void> {
    announceDataChange({ scopes: [`documents/${config.key}`] });
    savedRef.current = true;
    leave.allow();
    toaster.show({
      type: 'success',
      title: t(config.text.created, {
        number: created.number ?? '',
      }),
    });
    await navigate(landingOf(listPath, created.id, search, approve), {
      replace: true,
    });
  }

  useEffect(() => {
    submitRef.current = submit;
  });

  // No `<form>` (the overlay would count it as unsaved after saving); Ctrl+Enter saves. Enter in a line cell moves down.
  function onKeyDown(event: KeyboardEvent): void {
    if (
      event.key !== 'Enter' ||
      event.defaultPrevented ||
      !(event.ctrlKey || event.metaKey)
    )
      return;
    event.preventDefault();
    void submit();
  }

  const title = t(config.text.newTitle);
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${config.key}`}
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='flex min-h-full flex-col'
        data-slot='doc-screen-create'
      >
        {leave.dialog}
        <CreateHead
          eyebrow={t(config.text.new)}
          title={title}
          config={config}
        />
        <fieldset
          ref={rootRef}
          disabled={busy}
          onKeyDown={onKeyDown}
          className='@container/overlay flex min-h-0 min-w-0 flex-1 flex-col'
        >
          {failure ? (
            <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertTitle>{failure}</AlertTitle>
              </Alert>
            </div>
          ) : null}
          {description && draft ? (
            <config.Fields
              description={description}
              draft={draft}
              onChange={edit}
              problems={problems}
              idPrefix={`${config.key}-new`}
              bar={{
                onSave: () => void submit(),
                onSaveApprove: config.approvable
                  ? () => void submit(true)
                  : undefined,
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

/** The add form of a B12 screen, a drawer over its list. */
export function DocCreateScreen({
  config,
}: {
  readonly config: ScreenConfig;
}): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${config.key}`,
  );
  return <CreateForm description={described.data?.data} config={config} />;
}
