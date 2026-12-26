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

import { useDraftWording } from '#hooks/use-draft-wording';
import { useOneRun } from '#hooks/use-one-run';
import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { AmendNote } from '#components/amend-note';
import { announceDataChange } from '#hooks/use-data-changes';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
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
import { useSendAfterSave } from '../../stock/use-send.js';
import { useShortLineWidth } from '#components/short-line-drawer';
import { useFeatureOff } from '#lib/features';
import type { ScreenConfig } from './types.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

function CreateHead({
  title,
  config,
}: {
  readonly title: string;
  readonly config: ScreenConfig;
}): ReactElement {
  const controls = useDrawerHeadControls();
  const tone = catalogModule('accounting').tone;
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={config.icon} tone={tone} size={40} />
      <div className='min-w-0 flex-1'>
        <h2 className='font-heading text-20 font-semibold break-words'>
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
    if (config.from) kept.delete(config.from.param);
    kept.delete(AMEND_PARAM);
    return kept.size ? `?${kept}` : '';
  });
  // The record the form starts from (`config.from`): the values and rows the server answers, read once.
  const fromId = config.from ? (params.get(config.from.param) ?? '') : '';
  const [seed, setSeed] = useState<{
    readonly id: string;
    readonly record?: Record<string, unknown>;
  }>();
  useEffect(() => {
    if (!config.from || !fromId) return undefined;
    let live = true;
    void config.from
      .load(api, fromId, params)
      .then((found) => {
        if (live)
          setSeed({
            id: fromId,
            record: {
              ...(config.initial?.() ?? {}),
              ...found.values,
              lines: found.lines,
            },
          });
      })
      .catch((error: unknown) => {
        if (!live) return;
        const reason = (error as { reason?: string } | null)?.reason;
        toaster.show({
          type: 'error',
          title: t(`docs.errors.${reason}`, {
            ...refusalData(error),
            defaultValue: t(config.text.createFailed),
          }),
        });
        setSeed({ id: fromId });
      });
    return () => {
      live = false;
    };
  }, [api, config, fromId, params, t, toaster]);
  // Sửa đổi: the form opens on the copy of the cancelled document, saves nothing until it is saved (form.js amend_doc).
  const amend = useAmendDraft(config.key);
  const seeding = (Boolean(fromId) && seed?.id !== fromId) || amend.pending;
  const links = useCatalogLinks('accounting');
  const listPath = config.base
    ? `${config.base}${config.path}`
    : (links.listPath(config.key) ?? `/accounting${config.path}`);
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const send = useSendAfterSave(config.key);
  const short = useFeatureOff('fullEntry') && Boolean(config.shortFrame);
  const width = useShortLineWidth(config.key, DRAWER_WIDTH.invoice);
  const sendNext = useRef(false);
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);

  // The date starts as today; a form nobody has typed in is not "edited" for that.
  const initial =
    description && !seeding
      ? amend.draft
        ? draftOf(description, amend.draft.record)
        : seed?.record
          ? draftOf(description, seed.record)
          : draftOf(description, undefined, {
              ...config.initial?.(),
              ...(short ? config.shortInitial : {}),
            })
      : undefined;
  const draft = typed ?? initial;
  const wording = useDraftWording(config.key, description, draft);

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
  const submitRef = useRef<() => Promise<void>>(async () => undefined);
  // The question of luồng 8: "Còn N ô chưa lưu" with save and leave, discard and stay. A refused save keeps the person here,
  // where the strip says what was refused.
  const leave = usePageLeave(dirty && !busy, busy, () => setTyped(undefined), {
    save: async () => {
      await submitRef.current();
      return savedRef.current;
    },
    summary: t('doc.leave.title', { count: edited }),
  });

  const submit = (): Promise<void> => once.run(make);

  async function make(): Promise<void> {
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
    const made = config.body
      ? config.body(description, draft)
      : createBody(description, draft);
    const body = amend.draft ? { ...made, amendedFrom: amend.draft.id } : made;
    setSaving(true);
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
                ...refusalData(error),
                defaultValue: t(config.text.createFailed),
              }),
        );
      setSaving(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setSaving(false);
    if (!created) return;
    await finish(created);
  }

  /** The entry is saved: tell the lists, say so, and open it (after "Xác nhận" when asked). */
  async function finish(created: Created): Promise<void> {
    announceDataChange({ scopes: [`documents/${config.key}`] });
    savedRef.current = true;
    leave.allow();
    // A refused send is said on the draft: no "created" notice over it.
    const sending = sendNext.current;
    if (sending) await send(created.id);
    sendNext.current = false;
    if (!sending)
      toaster.show({
        type: 'success',
        title: t(config.text.created, {
          number: created.number ?? '',
        }),
      });
    await navigate(landingOf(listPath, created.id, search), {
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
      className={width}
    >
      <div
        className={
          short
            ? '@container/overlay flex h-full min-h-0 flex-col'
            : '@container/overlay flex min-h-full flex-col'
        }
        data-slot='doc-screen-create'
      >
        {leave.dialog}
        <CreateHead title={title} config={config} />
        {/* Outside the fieldset: a sibling above the document frame inside a `<fieldset>` flex column left the frame no height (the form
            vanished under a refused save); here the fieldset stays the only flexible child. */}
        {failure ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{failure}</AlertTitle>
            </Alert>
          </div>
        ) : null}
        <AmendNote draft={amend.draft} />
        <fieldset
          ref={rootRef}
          disabled={busy}
          onKeyDown={onKeyDown}
          className={
            short
              ? 'contents'
              : '@container/overlay flex min-h-0 min-w-0 flex-1 flex-col'
          }
        >
          {config.from?.required && !fromId ? (
            <div
              data-slot='doc-screen-from-required'
              className='mx-3 my-4 grid gap-1 rounded-xl border border-dashed p-5 text-center @min-[40rem]/overlay:mx-6'
            >
              <p className='font-medium'>{t(config.from.required.titleKey)}</p>
              <p className='text-sm text-muted-foreground'>
                {t(config.from.required.textKey)}
              </p>
            </div>
          ) : description && draft ? (
            <config.Fields
              description={description}
              draft={draft}
              onChange={edit}
              problems={problems}
              idPrefix={`${config.key}-new`}
              bar={{
                onSave: () => void submit(),
                busy,
                edited: short ? 0 : edited,
                send:
                  short && config.approvable
                    ? {
                        label: wording.label,
                        onSelect: () => {
                          sendNext.current = true;
                          void submit();
                        },
                      }
                    : undefined,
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
