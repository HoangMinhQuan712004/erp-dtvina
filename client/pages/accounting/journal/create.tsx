import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, CircleAlert, EllipsisVertical, Zap } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { IconTile } from '#components/icon-tile';
import { OverlayFooter } from '#components/overlay';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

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
import { JOURNAL_HEAD, JOURNAL_KEY } from './config.js';
import { JournalFields } from './form.js';
import { QuickEntryDialog, type QuickEntryCreated } from './quick-entry.js';

/** Today as the posting date starts: the person's own calendar day, not UTC's. */
function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

interface Created {
  readonly id: string;
  readonly number?: string;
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
    return kept.size ? `?${kept}` : '';
  });
  const links = useCatalogLinks('accounting');
  const listPath = links.listPath(JOURNAL_KEY) ?? '/accounting/journal-entries';
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [start] = useState(() => ({ postingDate: today() }));
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dirtyRef = useRef(false);
  const [quick, setQuick] = useState(false);

  const initial = description
    ? draftOf(description, undefined, start)
    : undefined;
  const draft = typed ?? initial;
  const tone = catalogModule('accounting').tone;

  function edit(next: CatalogDraft): void {
    dirtyRef.current = true;
    setTyped(next);
    setProblems((held) =>
      draft ? untouchedProblems(held, draft, next) : held,
    );
  }

  async function submit(): Promise<void> {
    if (!description || !draft || busy) return;
    setFailure(undefined);
    const found = problemsText.local(
      problemsOf(description, draft, (field) => t(field.title), JOURNAL_HEAD),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      focusFirstInvalid(rootRef.current);
      return;
    }
    const path = `documents/${JOURNAL_KEY}/records`;
    const body = createBody(description, draft);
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
                defaultValue: t('accountingDocument.journal.createFailed'),
              }),
        );
      setBusy(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setBusy(false);
    if (!created) return;
    await finish(created);
  }

  /** The entry is saved: tell the lists, say so, and open it. */
  async function finish(created: Created): Promise<void> {
    announceDataChange({ scopes: [`documents/${JOURNAL_KEY}`] });
    dirtyRef.current = false;
    toaster.show({
      type: 'success',
      title: t('accountingDocument.journal.created', {
        number: created.number ?? '',
      }),
    });
    await navigate(
      { pathname: `${listPath}/${encodeURIComponent(created.id)}`, search },
      { replace: true },
    );
  }

  // No `<form>`: the overlay would count it as unsaved even after the entry was saved (`discard-guard.tsx`). Enter in a
  // line cell moves down (the table's own); it never saves.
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

  return (
    <RouteDrawer
      title={t('accountingDocument.journal.newTitle')}
      dirty={() => dirtyRef.current && typed !== undefined}
      bare
      expandable
      resizeKey={`documents.${JOURNAL_KEY}`}
      className={DRAWER_WIDTH.record}
    >
      <div
        className='flex min-h-full flex-col'
        data-slot='journal-create-drawer'
      >
        <CreateHead
          tone={tone}
          eyebrow={t('accountingDocument.journal.new')}
          title={t('accountingDocument.journal.newTitle')}
          menu={
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={t('accountingDocument.journal.moreActions')}
                    data-action='journal-more'
                    className='pointer-coarse:size-11'
                  />
                }
              >
                <EllipsisVertical />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-auto min-w-48'>
                <DropdownMenuItem
                  disabled={!description || busy}
                  onClick={() => setQuick(true)}
                  className='pointer-coarse:min-h-11'
                >
                  <Zap />
                  {t('accountingDocument.journal.quick.menu')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
        <div className='flex-1 px-4 py-5 sm:px-6'>
          <fieldset
            ref={rootRef}
            disabled={busy}
            onKeyDown={onKeyDown}
            className='@container/overlay flex min-w-0 flex-col gap-4'
          >
            {failure ? (
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertTitle>{failure}</AlertTitle>
              </Alert>
            ) : null}
            {description && draft ? (
              <JournalFields
                description={description}
                draft={draft}
                onChange={edit}
                problems={problems}
                idPrefix='journal-new'
              />
            ) : (
              <Skeleton className='h-24 w-full' />
            )}
          </fieldset>
        </div>
        <OverlayFooter
          className='sticky bottom-0 z-10'
          primary={{
            label: t('accountingDocument.journal.save'),
            busy,
            pendingLabel: t('catalogs.common.adding'),
            disabled: !description,
            onClick: () => void submit(),
          }}
          errorCount={Object.keys(problems).length}
        />
      </div>
      {quick ? (
        <QuickEntryDialog
          open
          postingDate={draft?.values.postingDate || today()}
          onClose={() => setQuick(false)}
          onCreated={(created: QuickEntryCreated) => finish(created)}
        />
      ) : null}
    </RouteDrawer>
  );
}

function CreateHead({
  tone,
  eyebrow,
  title,
  menu,
}: {
  readonly menu?: ReactElement;
  readonly tone: ReturnType<typeof catalogModule>['tone'];
  readonly eyebrow: string;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <IconTile icon={BookOpenText} tone={tone} size={40} />
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        <h2 className='font-heading text-lg font-semibold break-words'>
          {title}
        </h2>
      </div>
      {menu}
      {controls?.end}
    </header>
  );
}

/** The add form of a journal entry, a drawer over its list. */
export function JournalCreatePage(): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${JOURNAL_KEY}`,
  );
  return <CreateForm description={described.data?.data} />;
}
