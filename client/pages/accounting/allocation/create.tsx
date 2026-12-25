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
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { AmendNote } from '#components/amend-note';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { useOneRun } from '#hooks/use-one-run';
import { announceDataChange } from '#hooks/use-data-changes';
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
import { today } from '../invoices/draft.js';
import { landingOf } from '../invoices/edited.js';
import { ALLOCATION_ICON, ALLOCATION_KEY, ALLOCATION_PATH } from './config.js';
import { AllocationFields } from './fields.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

function CreateHead({
  eyebrow,
  title,
}: {
  readonly eyebrow: string;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  const tone = catalogModule('accounting').tone;
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={ALLOCATION_ICON} tone={tone} size={40} />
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
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete(AMEND_PARAM);
    return kept.size ? `?${kept}` : '';
  });
  const links = useCatalogLinks('accounting');
  const listPath =
    links.listPath(ALLOCATION_KEY) ?? `/accounting${ALLOCATION_PATH}`;
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);

  // The date starts as today; a form nobody has typed in is not "edited" for that.
  // Sửa đổi: the form opens on the copy of the cancelled allocation and saves nothing until it is saved (form.js amend_doc).
  const amend = useAmendDraft(ALLOCATION_KEY);
  const initial =
    description && !amend.pending
      ? amend.draft
        ? draftOf(description, amend.draft.record)
        : draftOf(description, undefined, { validFrom: today() })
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
    const path = `documents/${ALLOCATION_KEY}/records`;
    const made = createBody(description, draft);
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
            : t(`docs.errors.${reason}`, { ...refusalData(error),
                defaultValue: t(
                  'accounting.costCenterAllocation.screen.createFailed',
                ),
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

  /** The entry is saved: tell the lists, say so, and open it. */
  async function finish(created: Created): Promise<void> {
    announceDataChange({ scopes: [`documents/${ALLOCATION_KEY}`] });
    savedRef.current = true;
    leave.allow();
    toaster.show({
      type: 'success',
      title: t('accounting.costCenterAllocation.screen.created', {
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

  const title = t('accounting.costCenterAllocation.screen.newTitle');
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${ALLOCATION_KEY}`}
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='@container/overlay flex min-h-full flex-col'
        data-slot='allocation-create-drawer'
      >
        {leave.dialog}
        <CreateHead
          eyebrow={t('accounting.costCenterAllocation.screen.new')}
          title={title}
        />
        {/* Outside the fieldset: a sibling above the document frame inside a `<fieldset>` flex column left the frame no height. */}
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
          className='@container/overlay flex min-h-0 min-w-0 flex-1 flex-col'
        >
          {description && draft ? (
            <AllocationFields
              description={description}
              draft={draft}
              onChange={edit}
              problems={problems}
              idPrefix='allocation-new'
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

/** The add form of a cost centre allocation, a drawer over its list. */
export function AllocationCreatePage(): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ALLOCATION_KEY}`,
  );
  return <CreateForm description={described.data?.data} />;
}
