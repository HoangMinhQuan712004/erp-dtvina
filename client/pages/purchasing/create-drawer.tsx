import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Send, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { AmendNote } from '#components/amend-note';
import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { IconTile } from '#components/icon-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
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
    /** On a phone, "Xác nhận" of the new document stands in the bar. */
    readonly send?: {
      readonly label: string;
      readonly onSelect: () => void;
      readonly disabled?: boolean;
    };
  };
}

/** A new document opens with one row to type in; a row left blank is neither counted nor saved. */
function withFirstRows(
  draft: CatalogDraft,
  description: DocumentTypeDescription,
): CatalogDraft {
  const lines = { ...draft.lines };
  for (const table of ['items', 'suppliers'])
    if (
      description.lines.some((line) => line.key === table) &&
      !lines[table]?.length
    )
      lines[table] = [{ key: `first-${table}`, values: {} }];
  return { ...draft, lines };
}

/** A component of its own: the drawer's buttons are read inside `RouteDrawer`, never by the component that draws it. */
function CreateHead({
  icon: Icon,
  eyebrow,
  title,
  tone,
  action,
}: {
  readonly icon: LucideIcon;
  readonly eyebrow: string;
  readonly title: string;
  readonly tone?: 'blue' | 'amber';
  readonly action?: ReactNode;
}): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      {/* As the record page: a page that gives its own tone skips the subsystem's tone of HeadTile. */}
      {tone ? (
        <IconTile icon={Icon} tone={tone} size={40} />
      ) : (
        <HeadTile icon={Icon} tone='blue' size={40} />
      )}
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        <h2 className='font-heading text-xl font-semibold break-words'>
          {title}
        </h2>
      </div>
      {action}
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
  tone,
  confirm,
  onScreen,
  initialDraft,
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
  readonly tone?: 'blue' | 'amber';
  /** "Xác nhận" in the head of the new document: it saves, then sends the draft on. */
  readonly confirm?: {
    readonly label: string;
    readonly disabled?: boolean;
    /** On a phone the button moves from the head to the form's own bar (`bar.send`). */
    readonly inBarOnPhone?: boolean;
  };
  /** Where the server's refusals stand, for a form that does not send every row it shows. */
  readonly onScreen?: (
    fields: Record<string, string>,
    draft: CatalogDraft,
  ) => Record<string, string>;
  /** A draft the page builds itself, in place of one read from `initial`: its rows are not the type's own. */
  readonly initialDraft?: CatalogDraft;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const phone = useIsMobile();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('order');
    kept.delete('supplier');
    // Bán hàng: an order made from a quotation, a quotation or an order for a customer.
    kept.delete('quotation');
    kept.delete('customer');
    kept.delete('returnType');
    kept.delete('returnOf');
    kept.delete('landedType');
    kept.delete('landedOf');
    kept.delete(AMEND_PARAM);
    return kept.size ? `?${kept}` : '';
  });
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const step = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const savedRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>(async () => undefined);
  const amend = useAmendDraft(typeKey);
  const [started, setStarted] = useState<CatalogDraft>();
  // Kept from the first read: the page builds it anew on every draw, with the clock in it.
  if (initialDraft && !started) setStarted(initialDraft);
  const base = initialDraft
    ? description
      ? started
      : undefined
    : description && !amend.pending
      ? amend.draft
        ? draftOf(description, amend.draft.record)
        : initial
          ? withFirstRows(draftOf(description, initial), description)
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

  async function submit(sendOn = false): Promise<void> {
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
      const shown = problemsText.server(error, draft);
      const fields = onScreen ? onScreen(shown, draft) : shown;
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
    if (!sendOn || !(await send(created.id)))
      toaster.show({
        type: 'success',
        title: t('purchasingScreens.created', { number: created.number ?? '' }),
      });
    await navigate(
      { pathname: `${listPath}/${encodeURIComponent(created.id)}`, search },
      { replace: true, state: location.state as unknown },
    );
  }

  /** A refusal leaves the person on the saved draft, which says it again. */
  async function send(id: string): Promise<boolean> {
    const record = `documents/${typeKey}/records/${encodeURIComponent(id)}`;
    try {
      const { data } = await api.request<{
        data: { version: number; submitLabel: 'submit' | 'confirm' };
      }>({ path: `${record}/process` });
      const path = `${record}/transitions/submit`;
      const json = { expectVersion: data.version };
      await step.run({ path, body: json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({ scopes: [`documents/${typeKey}`] });
      toaster.show({
        type: 'success',
        title: t(
          data.submitLabel === 'confirm'
            ? 'approval.submit.confirmed'
            : 'approval.submit.submitted',
        ),
      });
      return true;
    } catch (error) {
      settleSubmission(step, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, {
          ...found?.metadata,
          defaultValue: t('approval.submit.failed'),
        }),
      });
      return false;
    }
  }

  useEffect(() => {
    submitRef.current = () => submit();
  });

  const sendInBar = Boolean(phone && confirm?.inBarOnPhone);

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
        <CreateHead
          icon={Icon}
          eyebrow={eyebrow}
          title={title}
          tone={tone}
          action={
            confirm && draft && !sendInBar ? (
              <Button
                type='button'
                className='pointer-coarse:min-h-11'
                disabled={busy || confirm.disabled}
                onClick={() => void submit(true)}
              >
                <Send data-icon='inline-start' />
                {confirm.label}
              </Button>
            ) : null
          }
        />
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
                send:
                  sendInBar && confirm
                    ? {
                        label: confirm.label,
                        disabled: confirm.disabled,
                        onSelect: () => void submit(true),
                      }
                    : undefined,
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
