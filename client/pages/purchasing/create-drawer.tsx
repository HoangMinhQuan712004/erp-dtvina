import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { AmendNote } from '#components/amend-note';
import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { usePageLeave } from '../../routing/route-leave-boundary.js';
import { focusFirstInvalid, useFormProblems } from '../catalogs/errors.js';
import {
  createBody,
  draftOf,
  type CatalogDraft,
} from '../catalogs/form-model.js';
import { editedCells } from './model.js';

export interface CreateFormProps {
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly bar: {
    readonly onSave: () => void;
    readonly busy: boolean;
    readonly edited: number;
    readonly onDiscard: () => void;
  };
}

/** A component of its own: the drawer's buttons are read inside `RouteDrawer`, never by the component that draws it. */
function CreateHead({
  icon: Icon,
  eyebrow,
  title,
}: {
  readonly icon: LucideIcon;
  readonly eyebrow: string;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={Icon} tone='blue' size={40} />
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

/** The form of the drawer, drawn from its own component: the callbacks it takes read refs only when pressed. */
function CreateBody({
  render,
  ...props
}: CreateFormProps & {
  readonly render: (props: CreateFormProps) => ReactElement;
}): ReactElement {
  return render(props);
}

/**
 * The add drawer of a purchase document over its list: one save by POST with its operation key, the server's refusals at
 * their cells, a warning before leaving typed work, then the saved draft's own drawer.
 */
export function PurchaseCreateDrawer({
  typeKey,
  listPath,
  icon: Icon,
  eyebrow,
  title,
  description,
  initial,
  body,
  children,
  notice,
}: {
  readonly typeKey: string;
  readonly listPath: string;
  readonly icon: LucideIcon;
  readonly eyebrow: string;
  readonly title: string;
  readonly description: DocumentTypeDescription | undefined;
  /** The values a new draft starts with; `undefined` while they are still being read. */
  readonly initial: Readonly<Record<string, unknown>> | undefined;
  /** What goes besides the form's own values and lines (the source documents). */
  readonly body?: (
    made: ReturnType<typeof createBody>,
    draft: CatalogDraft,
  ) => Record<string, unknown>;
  readonly children: (props: CreateFormProps) => ReactElement;
  /** A message over the form (the source could not be read). */
  readonly notice?: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('order');
    kept.delete('supplier');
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
  const amend = useAmendDraft(typeKey);
  const base =
    description && !amend.pending
      ? amend.draft
        ? draftOf(description, amend.draft.record)
        : initial
          ? draftOf(description, initial)
          : undefined
      : undefined;
  const draft = typed ?? base;
  const edited = draft && base ? editedCells(base, draft) : 0;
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
    setProblems({});
    savedRef.current = false;
    const path = `documents/${typeKey}/records`;
    const made = createBody(description, draft);
    const json = {
      ...(body ? body(made, draft) : made),
      ...(amend.draft ? { amendedFrom: amend.draft.id } : {}),
    };
    setBusy(true);
    let created: { id: string; number?: string } | undefined;
    try {
      created = await submission.run({ path, body: json }, (key, signal) =>
        api
          .request<{ data: { id: string; number?: string } }>({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      const fields = problemsText.server(error, draft);
      setProblems(fields);
      if (!Object.keys(fields).length)
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${found?.reason ?? ''}`, {
                ...found?.metadata,
                defaultValue: t('purchasingScreens.createFailed'),
              }),
        );
      setBusy(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setBusy(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${typeKey}`] });
    savedRef.current = true;
    leave.allow();
    toaster.show({
      type: 'success',
      title: t('purchasingScreens.created', { number: created.number ?? '' }),
    });
    await navigate(
      { pathname: `${listPath}/${encodeURIComponent(created.id)}`, search },
      { replace: true, state: location.state as unknown },
    );
  }

  useEffect(() => {
    submitRef.current = submit;
  });

  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${typeKey}`}
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='@container/overlay flex min-h-full flex-col'
        data-slot='purchase-create-drawer'
      >
        {leave.dialog}
        <CreateHead icon={Icon} eyebrow={eyebrow} title={title} />
        {(failure ?? notice) ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{failure ?? notice}</AlertTitle>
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
            <CreateBody
              render={children}
              draft={draft}
              onChange={(next) => {
                setTyped(next);
                setProblems({});
              }}
              problems={problems}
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
