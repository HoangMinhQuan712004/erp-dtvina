import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardCheck, CircleAlert } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { useDraftWording } from '#hooks/use-draft-wording';
import { useAfterPaint } from '#hooks/use-after-paint';
import { useOneRun } from '#hooks/use-one-run';
import { AmendNote } from '#components/amend-note';
import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { useShortLineWidth } from '#components/short-line-drawer';
import { HeadTile } from '#components/head-tile';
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
import { catalogModule } from '../../catalogs/modules.js';
import { today } from '../../accounting/invoices/draft.js';
import { COUNT_KEY, COUNT_PATH } from '../voucher-config.js';
import { useSendAfterSave } from '../use-send.js';
import { CountFields } from './fields.js';
import { editedCells } from './model.js';
import { useVisibleDescription } from '#lib/visible-type';
import { useFeatureOff } from '#lib/features';
import { cn } from 'cn';

interface Created {
  readonly id: string;
  readonly number?: string;
}

const HEAD_RULES = { key: COUNT_KEY, columns: [] } as never;

function CreateHead({
  eyebrow,
  title,
  action,
}: {
  readonly eyebrow?: string;
  readonly title: string;
  readonly action?: ReactNode;
}): ReactElement {
  const controls = useDrawerHeadControls();
  const tone = catalogModule('stock').tone;
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 max-sm:flex-wrap sm:px-6'>
      {controls?.start}
      <HeadTile icon={ClipboardCheck} tone={tone} size={40} />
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
    kept.delete('purpose');
    kept.delete(AMEND_PARAM);
    return kept.size ? `?${kept}` : '';
  });
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const short = useFeatureOff('fullEntry');
  const width = useShortLineWidth(COUNT_KEY, DRAWER_WIDTH.invoice);
  const send = useSendAfterSave(COUNT_KEY);
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>(async () => undefined);

  const amend = useAmendDraft(COUNT_KEY);
  // The time the form was opened: the clock is not read while drawing.
  const [openedAt] = useState(() => new Date().toTimeString().slice(0, 8));
  let initial =
    description && !amend.pending
      ? amend.draft
        ? draftOf(description, amend.draft.record)
        : draftOf(description, undefined, {
            postingDate: today(),
            purpose:
              params.get('purpose') === 'openingStock'
                ? 'openingStock'
                : 'stockReconciliation',
            setPostingTime: 'true',
            postingTime: openedAt,
          })
      : undefined;
  // A new short opening stock starts with one line to type in; a line left blank is not saved.
  const opening = (typed ?? initial)?.values.purpose === 'openingStock';
  if (short && initial && !amend.draft && !initial.lines.items?.length)
    initial = {
      ...initial,
      lines: {
        ...initial.lines,
        items:
          initial.values.purpose === 'openingStock'
            ? [{ key: 'first-items', values: {} }]
            : [],
      },
    };
  const draft = typed ?? initial;
  const wording = useDraftWording(COUNT_KEY, description, draft);
  const written = (held: CatalogDraft): CatalogDraft =>
    short
      ? {
          ...held,
          lines: {
            ...held.lines,
            items: (held.lines.items ?? []).filter(
              (row) => row.values.itemCode || row.values.qty,
            ),
          },
        }
      : held;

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

  const submit = (sendOn = false): Promise<void> =>
    once.run(() => make(sendOn));

  async function make(sendOn: boolean): Promise<void> {
    if (!description || !draft || busy) return;
    setFailure(undefined);
    savedRef.current = false;
    const found = problemsText.local(
      problemsOf(
        description,
        written(draft),
        (field) => t(field.title),
        HEAD_RULES,
      ),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    const path = `documents/${COUNT_KEY}/records`;
    const made = createBody(description, written(draft));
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
                defaultValue: t('stockScreens.count.createFailed'),
              }),
        );
      setSaving(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setSaving(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${COUNT_KEY}`] });
    savedRef.current = true;
    leave.allow();
    // A refused send is said on the draft: no "created" notice over it.
    if (sendOn) await send(created.id);
    else
      toaster.show({
        type: 'success',
        title: t('stockScreens.count.created', {
          number: created.number ?? '',
        }),
      });
    await navigate(
      { pathname: `${COUNT_PATH}/${encodeURIComponent(created.id)}`, search },
      { replace: true, state: location.state as unknown },
    );
  }

  useEffect(() => {
    submitRef.current = () => submit();
  });

  const title = short
    ? t(`stockShort.count.titles.${opening ? 'opening' : 'count'}`)
    : t('stockScreens.count.newTitle');
  /** "Kiểm kê" or "Tồn đầu kỳ": the lines of the one are not the lines of the other. */
  const purposeSwitch =
    short && draft ? (
      <div
        role='radiogroup'
        aria-label={t('stockVouchers.stockReconciliation.fields.purpose')}
        className='flex gap-1 rounded-xl bg-muted p-1 max-sm:order-last max-sm:w-full'
      >
        {(['stockReconciliation', 'openingStock'] as const).map((value) => {
          const on = value === draft.values.purpose;
          return (
            <button
              key={value}
              type='button'
              role='radio'
              aria-checked={on}
              onClick={() => {
                if (on) return;
                edit({
                  values: {
                    ...draft.values,
                    purpose: value,
                    scanMode: 'false',
                  },
                  lines: {
                    ...draft.lines,
                    items:
                      value === 'openingStock'
                        ? [{ key: `first-${Date.now()}`, values: {} }]
                        : [],
                  },
                });
              }}
              className={cn(
                'min-h-9 flex-1 rounded-lg px-3 text-14 font-semibold whitespace-nowrap pointer-coarse:min-h-11',
                on
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground',
              )}
            >
              {t(
                `stockShort.count.switch.${value === 'openingStock' ? 'opening' : 'count'}`,
              )}
            </button>
          );
        })}
      </div>
    ) : null;
  // The panel and its head first, the body in the frame after (.agents/rules/performance.md).
  const painted = useAfterPaint();
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${COUNT_KEY}`}
      className={width}
    >
      <div
        className={
          short
            ? '@container/overlay flex h-full min-h-0 flex-col'
            : '@container/overlay flex min-h-full flex-col'
        }
        data-slot='stock-count-create-drawer'
      >
        {leave.dialog}
        <CreateHead
          eyebrow={short ? undefined : t('stockScreens.count.new')}
          title={title}
          action={purposeSwitch}
        />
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
          className={
            short
              ? 'contents'
              : '@container/overlay flex min-h-0 min-w-0 flex-1 flex-col'
          }
        >
          {description && draft && !painted ? null : description && draft ? (
            <CountFields
              description={description}
              draft={draft}
              onChange={edit}
              problems={problems}
              idPrefix='stock-count-new'
              status='draft'
              openFetch={Boolean(params.get('fetch'))}
              bar={{
                onSave: () => void submit(),
                busy,
                edited: short ? 0 : edited,
                send: short
                  ? {
                      label: wording.label,
                      onSelect: () => void submit(true),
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

/** The add form of a stock count, a drawer over its list. */
export function CountCreatePage(): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${COUNT_KEY}`,
  );
  const description = useVisibleDescription(COUNT_KEY, described.data?.data);
  return <CreateForm description={description} />;
}
