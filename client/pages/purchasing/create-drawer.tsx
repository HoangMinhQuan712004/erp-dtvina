import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Send, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  useMemo,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import {
  sourceKeyOf,
  useSourceWork,
  sourcesIn,
} from '#components/assignment/use-source-work';
import { WorkHeldContext } from '#components/draft-papers';
import {
  approverOf,
  createSendStore,
  goodsOf,
  sendWording,
  SendEstimateContext,
  useSend,
  useSendPreview,
} from '#components/approval/send-preview';
import { LiveSendStrip, SendName } from '#components/approval/send-live';
import { handRefused } from '#components/approval/send-refused';
import { AboveBarContext } from '#components/short-form/above-bar';

import { WorkFormBar } from '../work/work-form-bar.js';

import { AmendNote } from '#components/amend-note';
import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { IconTile } from '#components/icon-tile';
import { RouteDrawer } from '#components/route-drawer';
import {
  SHORT_FRAME_TYPES,
  useShortLineWidth,
} from '#components/short-line-drawer';
import { useFeatureOff } from '#lib/features';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { useAfterPaint } from '#hooks/use-after-paint';
import { useOneRun } from '#hooks/use-one-run';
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
  /** Head values the form fills in by itself: part of the document as it opened, so not counted as typed work. */
  readonly onFill: (values: Readonly<Record<string, string>>) => void;
  readonly bar: {
    readonly onSave: () => void;
    readonly busy: boolean;
    readonly edited: number;
    readonly onDiscard: () => void;
    /** On a phone, "Xác nhận" of the new document stands in the bar. */
    readonly send?: {
      readonly label: ReactNode;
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
export function CreateHead({
  icon: Icon,
  eyebrow,
  title,
  tone,
  action,
}: {
  readonly icon: LucideIcon;
  readonly eyebrow?: string;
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
        {eyebrow ? (
          <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        ) : null}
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
  emptyLines,
  onCreated,
  onRefused,
  children,
  notice,
  note,
  tone,
  confirm,
  locked,
  onScreen,
  initialDraft,
  shortTitle,
  headAction,
  afterSave,
}: {
  readonly typeKey: string;
  /** A short form that is not the type's own (a return): the shared frame's head with this title. */
  readonly shortTitle?: string;
  readonly listPath: string;
  readonly icon: LucideIcon;
  readonly eyebrow?: string;
  readonly title: string;
  readonly description: DocumentTypeDescription | undefined;
  /** The values a new draft starts with; `undefined` while they are still being read. */
  readonly initial: Readonly<Record<string, unknown>> | undefined;
  /** What goes besides the form's own values and lines (the source documents). */
  readonly body?: (
    made: ReturnType<typeof createBody>,
    draft: CatalogDraft,
    sendOn: boolean,
  ) => Record<string, unknown>;
  /** The new paper's id, before its page opens. */
  readonly onCreated?: (id: string) => void;
  /** A new paper saved for "Xác nhận" was refused and stays a draft: what the page puts back on it. */
  readonly onRefused?: (id: string) => Promise<void>;
  /** Said at the lines, and nothing is written, when the body would carry none of them (#308). */
  readonly emptyLines?: string;
  readonly children: (props: CreateFormProps) => ReactElement;
  /** A button of the page in the head, beside the close button ("Chép từ định mức khác"). */
  readonly headAction?: (form: {
    readonly draft: CatalogDraft;
    readonly onChange: (draft: CatalogDraft) => void;
  }) => ReactNode;
  /** A message over the form (the source could not be read). */
  readonly notice?: ReactNode;
  /** A note over the form that is no failure, drawn as it comes (why the new paper is empty, #278). */
  readonly note?: ReactNode;
  /** The paper is not the reader's to write (`notice` says why): the form is read, nothing of it is typed or saved. */
  readonly locked?: boolean;
  readonly tone?: 'blue' | 'amber';
  /** "Xác nhận" in the head of the new document: it saves, then sends the draft on. */
  readonly confirm?: {
    readonly label: string;
    readonly disabled?: boolean;
    /** On a phone the button moves from the head to the form's own bar (`bar.send`). */
    readonly inBarOnPhone?: boolean;
    /** The button stands in the form's own bar at every width; the head holds none. */
    readonly inBar?: boolean;
  };
  /** Where the server's refusals stand, for a form that does not send every row it shows. */
  readonly onScreen?: (
    fields: Record<string, string>,
    draft: CatalogDraft,
  ) => Record<string, string>;
  /** A draft the page builds itself, in place of one read from `initial`: its rows are not the type's own. */
  readonly initialDraft?: CatalogDraft;
  /** Runs once the draft is written, before the person is taken to it (a work order buys what it is short of). */
  readonly afterSave?: (id: string) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const phone = useIsMobile();
  const toaster = useToaster();
  const width = useShortLineWidth(typeKey, DRAWER_WIDTH.invoice);
  // The shared frame of the short forms (mb-moi-*): "… mới" as the title, no eyebrow, the send button in the bar.
  const shortEntry = useFeatureOff('fullEntry');
  const framed =
    shortEntry && (Boolean(shortTitle) || SHORT_FRAME_TYPES.has(typeKey));
  const heading = framed
    ? (shortTitle ?? t(`shortForms.titles.${typeKey}`, { defaultValue: title }))
    : title;
  const sendAction =
    confirm ??
    (framed
      ? {
          label: t(
            description?.submitLabel === 'submit'
              ? 'approval.submit.submit'
              : 'approval.submit.confirm',
          ),
          inBar: true,
          inBarOnPhone: true,
          disabled: false,
        }
      : undefined);
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  // eslint-disable-next-line react/hook-use-state -- read once when the page opens, never set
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
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>(async () => undefined);
  const amend = useAmendDraft(typeKey);
  const [started, setStarted] = useState<CatalogDraft>();
  // Kept from the first read: the page builds it anew on every draw, with the clock in it.
  if (initialDraft && !started) setStarted(initialDraft);
  const [fills, setFills] = useState<Readonly<Record<string, string>>>({});
  const filled = (from: CatalogDraft): CatalogDraft => ({
    ...from,
    values: { ...from.values, ...fills },
  });
  const opened = initialDraft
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
  const base = opened && filled(opened);
  const draft = typed ?? base;
  // "Gửi đi sẽ qua ai": asked again when a header value or what the lines add up to changes. The totals and the
  // answer live in a store that only the strip and the send buttons listen to, so neither draws the form again.
  const [road] = useState(createSendStore);
  const header = useMemo(() => {
    if (description?.submitLabel !== 'submit' || !draft) return undefined;
    return createBody(description, draft).values;
  }, [description, draft]);
  // The work of the source is someone else's (#309): said and locked as the form opens. A page that locks by itself
  // says it by itself.
  const fromSource = sourceKeyOf(params);
  const asked =
    fromSource && locked === undefined && description && base
      ? {
          sources: sourcesIn(
            params,
            typeKey.startsWith('purchase') ? 'purchase' : 'sales',
          ),
          ...(body
            ? body(createBody(description, base), base, false)
            : createBody(description, base)),
        }
      : undefined;
  const held = useSourceWork(typeKey, fromSource, asked);
  const shut = Boolean(locked || held.shut);
  const said = notice ?? held.notice;
  const edited = draft && base ? editedCells(base, draft) : 0;
  const dirty = typed !== undefined && edited > 0;
  useSendPreview(
    road,
    typeKey,
    header,
    header && draft ? goodsOf(draft) : undefined,
    dirty,
  );
  const blocked = useSend(road, (from) => Boolean(from.preview()?.blocked));
  const leave = usePageLeave(dirty && !busy, busy, () => setTyped(undefined), {
    save: async () => {
      await submitRef.current();
      return savedRef.current;
    },
    summary: t('doc.leave.title', { count: edited }),
  });

  const submit = (sendOn = false): Promise<void> =>
    once.run(() => make(sendOn));

  async function make(sendOn: boolean): Promise<void> {
    if (!description || !draft || busy || held.shut) return;
    setFailure(undefined);
    setProblems({});
    savedRef.current = false;
    const path = `documents/${typeKey}/records`;
    const made = createBody(description, draft);
    const json = {
      ...(body ? body(made, draft, sendOn) : made),
      ...(amend.draft ? { amendedFrom: amend.draft.id } : {}),
    };
    const lines = (json as { lines?: { items?: readonly unknown[] } }).lines;
    if (emptyLines && lines?.items && !lines.items.length) {
      setProblems({ items: emptyLines });
      return;
    }
    setSaving(true);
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
        payload?: { error?: { metadata?: Record<string, unknown> } };
      } | null;
      const shown = problemsText.server(error, draft);
      const fields = onScreen ? onScreen(shown, draft) : shown;
      setProblems(fields);
      if (!Object.keys(fields).length)
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${found?.reason ?? ''}`, {
                ...found?.payload?.error?.metadata,
                defaultValue: t('purchasingScreens.createFailed'),
              }),
        );
      setSaving(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setSaving(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${typeKey}`] });
    savedRef.current = true;
    onCreated?.(created.id);
    leave.allow();
    // A refused send says why by itself; a "created" notice over it would hide the reason.
    if (sendOn) {
      if (!(await send(created.id))) await onRefused?.(created.id);
    } else
      toaster.show({
        type: 'success',
        title: t('purchasingScreens.created', { number: created.number ?? '' }),
      });
    await navigate(
      { pathname: `${listPath}/${encodeURIComponent(created.id)}`, search },
      { replace: true, state: location.state as unknown },
    );
    await afterSave?.(created.id);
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
      const asked =
        data.submitLabel === 'submit'
          ? await approverOf(api, typeKey, id)
          : null;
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
        title: sendWording(t, data.submitLabel, undefined, asked).sent,
      });
      return true;
    } catch (error) {
      settleSubmission(step, error);
      const found = error as {
        reason?: string;
        payload?: { error?: { metadata?: Record<string, unknown> } };
      } | null;
      const message = t(`docs.errors.${found?.reason ?? ''}`, {
        ...found?.payload?.error?.metadata,
        defaultValue: t('approval.submit.failed'),
      });
      // The draft's page says it (#308); no toast beside that.
      handRefused(
        id,
        {
          error,
          message,
          kind: description?.submitLabel === 'submit' ? 'submit' : 'confirm',
        },
        () => toaster.show({ type: 'error', title: message }),
      );
      return false;
    }
  }

  // The panel and its head first, the body in the frame after (.agents/rules/performance.md).
  const painted = useAfterPaint();
  const sendRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    submitRef.current = () => submit();
    sendRef.current = () => void submit(true);
  });
  const [sendNow] = useState(() => () => sendRef.current());

  // With a button of the page in the head, "Xác nhận" stands in the foot.
  const sendInBar = Boolean(
    headAction || sendAction?.inBar || (phone && sendAction?.inBarOnPhone),
  );

  return (
    <RouteDrawer
      title={heading}
      bare
      expandable
      resizeKey={`documents.${typeKey}`}
      className={width}
    >
      <div
        className='@container/overlay flex min-h-full flex-col'
        data-slot='purchase-create-drawer'
      >
        {leave.dialog}
        <CreateHead
          icon={Icon}
          eyebrow={framed ? undefined : eyebrow}
          title={heading}
          tone={tone}
          action={
            headAction && draft ? (
              headAction({
                draft,
                onChange: (next) => {
                  setTyped(next);
                  setProblems({});
                },
              })
            ) : sendAction && draft && !sendInBar ? (
              <Button
                type='button'
                className='pointer-coarse:min-h-11'
                disabled={busy || shut || sendAction.disabled || blocked}
                onClick={() => void submit(true)}
              >
                <Send data-icon='inline-start' />
                <SendName
                  store={road}
                  confirm={confirm}
                  submitLabel={description?.submitLabel}
                  fallback={sendAction.label}
                  refused
                />
              </Button>
            ) : null
          }
        />
        {(failure ?? said) ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{failure ?? said}</AlertTitle>
            </Alert>
          </div>
        ) : null}
        {note && !held.notice ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>{note}</div>
        ) : null}
        <AmendNote draft={amend.draft} />
        <fieldset
          ref={rootRef}
          disabled={busy || shut}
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
          // No box of its own: a fieldset does not hand a flex-grown height to its children, so the form would not
          // reach the drawer's foot without the screen-height rule that made an empty form scroll (document-form.tsx).
          className='contents'
        >
          {description && draft && !painted ? null : description && draft ? (
            <WorkHeldContext.Provider value={Boolean(held.notice)}>
              <SendEstimateContext.Provider value={road.setEstimate}>
                <AboveBarContext.Provider
                  value={
                    params.get('workItem') ? (
                      <WorkFormBar itemId={params.get('workItem')!} />
                    ) : header ? (
                      <LiveSendStrip
                        store={road}
                        type={typeKey}
                        confirm={confirm}
                        submitLabel={description.submitLabel}
                        fallback={sendAction?.label ?? ''}
                        send={
                          sendAction && !headAction
                            ? {
                                disabled: busy || sendAction.disabled,
                                onSelect: sendNow,
                              }
                            : undefined
                        }
                      />
                    ) : null
                  }
                >
                  <CreateBody
                    render={children}
                    draft={draft}
                    onChange={(next) => {
                      setTyped(next);
                      setProblems({});
                    }}
                    problems={problems}
                    onFill={(patch) => {
                      setFills((held) => ({ ...held, ...patch }));
                      setTyped(
                        (held) =>
                          held && {
                            ...held,
                            values: { ...held.values, ...patch },
                          },
                      );
                    }}
                    bar={{
                      send:
                        sendInBar && sendAction
                          ? {
                              label: (
                                <SendName
                                  store={road}
                                  confirm={confirm}
                                  submitLabel={description.submitLabel}
                                  fallback={sendAction.label}
                                />
                              ),
                              disabled: sendAction.disabled || blocked,
                              onSelect: () => void submit(true),
                            }
                          : undefined,
                      onSave: () => void submit(),
                      busy,
                      // A new document has nothing saved to differ from: the short foot says no "Đã sửa".
                      edited: shortEntry ? 0 : edited,
                      onDiscard: () => {
                        setTyped(undefined);
                        setProblems({});
                        setFailure(undefined);
                      },
                    }}
                  />
                </AboveBarContext.Provider>
              </SendEstimateContext.Provider>
            </WorkHeldContext.Provider>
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
