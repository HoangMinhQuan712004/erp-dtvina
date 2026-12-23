import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { operationKey } from '#lib/server-clock';
import { DiscardScope } from '#components/discard-guard';
import { LifecycleDiagram } from '#components/lifecycle-diagram';
import { SaveBar } from '#components/list-detail';
import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';

import {
  isDocumentStatus,
  parameterValue,
  STATE_KIND,
  typePath,
  useProcessCan,
  type ProcessParameter,
  type ProcessTypeDetail,
} from '../data.js';
import { draftOf, problemOf, type Draft } from '../parameters-model.js';

type Description = ProcessTypeDetail['diagram']['description'];
type StateInfo = Description['stateInfo'][number];

interface Base {
  readonly version: number;
  readonly values: Readonly<Record<string, number | boolean>>;
}

/** What `PUT /process/types/:type/parameters` answers a stale save with: the version in force now. */
interface Newer extends Base {
  readonly savedByName: string | null;
  readonly savedAt: string;
}

/**
 * The tab "Trạng thái" of a type's page (docs/design/luong-duyet-dag.md, 5.10; mock-v4 30-37): the state diagram on the
 * left and, beside it, one block for each state (the diagram's own states, in the order it draws them) with where the
 * state goes next, the parts of its execution, the parameters that govern it, edited right there, and the work the
 * system does on entering it, read only. The tab has its own save bar; saving makes a new version of the parameters that
 * only new documents take. Someone else's save in the meantime answers 409 with the version in force: it is loaded, what
 * the person typed stays, and a field both of them changed says what the other put.
 */
export function StatesTab({
  detail,
  loading,
  error,
  reload,
  onFlow,
}: {
  readonly detail: ProcessTypeDetail | undefined;
  readonly loading: boolean;
  readonly error: unknown;
  readonly reload: () => void;
  /** "Ai duyệt: xem Luồng duyệt": the first tab. */
  readonly onFlow?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  if (!detail)
    return error && !loading ? (
      <div className='grid justify-items-start gap-3 p-4'>
        <p role='alert' className='text-14 text-destructive'>
          {t('luongDuyet.states.loadError')}
        </p>
        <Button type='button' variant='outline' onClick={reload}>
          {t('luongDuyet.states.retry')}
        </Button>
      </div>
    ) : (
      <div
        className='grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_480px]'
        aria-busy='true'
      >
        <Skeleton className='h-96 w-full' />
        <div className='grid content-start gap-3'>
          <Skeleton className='h-8 w-48' />
          <Skeleton className='h-24 w-full' />
          <Skeleton className='h-24 w-full' />
          <Skeleton className='h-24 w-full' />
        </div>
      </div>
    );
  return (
    <Loaded key={detail.type} detail={detail} reload={reload} onFlow={onFlow} />
  );
}

const key = (): string => operationKey();

function Loaded({
  detail,
  reload,
  onFlow,
}: {
  readonly detail: ProcessTypeDetail;
  readonly reload: () => void;
  readonly onFlow?: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const phone = useMediaQuery(PHONE_QUERY);
  const canEdit = useProcessCan('parameters');
  const description = detail.diagram.description;

  const fromDetail = useCallback(
    (): Base => ({
      version: detail.parameterVersion?.version ?? 0,
      values: Object.fromEntries(
        detail.parameters.map((item) => [item.name, item.value]),
      ),
    }),
    [detail],
  );
  const [base, setBase] = useState<Base>(fromDetail);
  // The page read again after a save (or a newer version came with another reload): the server's word is the base.
  const seen = useRef(detail.parameterVersion?.version ?? 0);
  useEffect(() => {
    const version = detail.parameterVersion?.version ?? 0;
    if (version !== seen.current) {
      seen.current = version;
      setBase(fromDetail());
    }
  }, [detail, fromDetail]);

  const baseDraft: Draft = useMemo(
    () =>
      draftOf(
        detail.parameters.map((item) => ({
          ...item,
          value: base.values[item.name] ?? item.value,
        })),
      ),
    [detail.parameters, base],
  );
  const [edits, setEdits] = useState<Draft>({});
  const [theySet, setTheySet] = useState<
    Readonly<Record<string, { name: string; value: string }>>
  >({});
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const blocks = useRef(new Map<string, HTMLElement>());

  const draft: Draft = { ...baseDraft, ...edits };
  const changedNames = detail.parameters
    .map((item) => item.name)
    .filter((name) => draft[name] !== baseDraft[name]);
  const problems = Object.fromEntries(
    detail.parameters.map((item) => [
      item.name,
      problemOf(item, draft[item.name] ?? ''),
    ]),
  );
  const wrong = changedNames.filter((name) => problems[name]);
  const dirty = changedNames.length > 0;

  const edit = (name: string, value: string | boolean) => {
    setNote(null);
    setEdits((old) => {
      const next = { ...old };
      if (value === baseDraft[name]) delete next[name];
      else next[name] = value;
      return next;
    });
    setTheySet((old) => {
      if (!(name in old)) return old;
      const next = { ...old };
      delete next[name];
      return next;
    });
  };
  const discard = () => {
    setEdits({});
    setTheySet({});
    setNote(null);
    setTried(false);
  };

  const save = async (): Promise<void> => {
    if (!dirty || busy) return;
    setTried(true);
    if (wrong.length) return;
    setBusy(true);
    setNote(null);
    const values = Object.fromEntries(
      detail.parameters.map((item) => {
        const value = draft[item.name];
        return [item.name, typeof value === 'boolean' ? value : Number(value)];
      }),
    ) as Record<string, number | boolean>;
    try {
      await api.request({
        path: `${typePath(detail.type)}/parameters`,
        method: 'PUT',
        json: { values, expectedVersion: base.version },
        headers: { 'Idempotency-Key': key() },
      });
      toaster.show({ type: 'success', title: t('luongDuyet.states.saved') });
      setBase({ version: base.version + 1, values });
      setEdits({});
      setTheySet({});
      setTried(false);
      seen.current = base.version + 1;
      reload();
    } catch (failure) {
      const newer = newerOf(failure);
      if (newer) {
        // Someone saved first: their version is the base now, what I typed stays, and where we both changed a field
        // it says what they put there.
        const mine = { ...edits };
        const clash: Record<string, { name: string; value: string }> = {};
        for (const item of detail.parameters) {
          const was = base.values[item.name];
          const now = newer.values[item.name];
          if (item.name in mine && now !== undefined && now !== was)
            clash[item.name] = {
              name: newer.savedByName ?? t('approval.progress.someone'),
              value: parameterValue(item, now, t, i18n.language),
            };
          if (
            item.name in mine &&
            now !== undefined &&
            String(now) === String(mine[item.name])
          )
            delete mine[item.name];
        }
        setBase({ version: newer.version, values: newer.values });
        seen.current = newer.version;
        setEdits(mine);
        setTheySet(clash);
        setNote(
          newer.savedByName
            ? t('luongDuyet.states.conflict', {
                name: newer.savedByName,
                at: new Date(newer.savedAt).toLocaleTimeString(i18n.language, {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              })
            : t('luongDuyet.states.conflictUnknown'),
        );
        reload();
      } else setNote(t('luongDuyet.states.failed'));
    } finally {
      setBusy(false);
    }
  };
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit]);

  // Which block each parameter, follow-up and part belongs to.
  const states = description.stateInfo ?? [];
  const transitions = description.transitions ?? [];
  const first = states[0]?.name;
  const stateOfParameter = (item: ProcessParameter): string | undefined => {
    const binding = item.binding;
    if (binding?.state) return binding.state;
    if (binding?.transition)
      return transitions.find(
        (transition) => transition.name === binding.transition,
      )?.from[0];
    return first;
  };
  const followUpStates = (on: string | readonly string[]): readonly string[] =>
    typeof on === 'string' ? [on] : on;
  const hasAnything =
    detail.parameters.length > 0 || detail.followUps.length > 0;

  const open = (state: StateInfo) => {
    const block = blocks.current.get(state.name);
    // jsdom has no layout, hence no scrollIntoView.
    block?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    setLit(state.name);
  };

  const stamp = detail.parameterVersion
    ? new Date(detail.parameterVersion.savedAt).toLocaleString(i18n.language, {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : null;
  const titleOf = (name: string): string => {
    const state = states.find((item) => item.name === name);
    return t(state?.title ?? name, { defaultValue: name });
  };

  const column = (
    <section
      aria-label={t('luongDuyet.states.column')}
      className='flex min-w-0 flex-col'
      data-states-column=''
    >
      <header className='grid gap-1 border-b px-4 py-3'>
        <h2 className='text-14 font-semibold'>
          {t('luongDuyet.states.column')}
        </h2>
        {detail.parameters.length ? (
          <p className='text-13 text-muted-foreground'>
            {stamp
              ? detail.parameterVersion?.savedByName
                ? t('luongDuyet.states.columnHintBy', {
                    at: stamp,
                    name: detail.parameterVersion.savedByName,
                  })
                : t('luongDuyet.states.columnHint', { at: stamp })
              : t('luongDuyet.states.columnHintDefault')}
          </p>
        ) : null}
        {!hasAnything ? (
          <p className='text-13 text-muted-foreground'>
            {t('luongDuyet.states.nothing')}
          </p>
        ) : null}
        {!canEdit && detail.parameters.length ? (
          <p className='text-13 text-muted-foreground'>
            {t('luongDuyet.states.viewOnly')}
          </p>
        ) : null}
      </header>
      {states.map((state) => {
        const next = transitions
          .filter((transition) => transition.from.includes(state.name))
          .map((transition) => ({
            key: transition.name,
            text: t(
              transition.manual === false
                ? 'luongDuyet.states.nextAutoTo'
                : 'luongDuyet.states.nextTo',
              {
                action: t(transition.title, { defaultValue: transition.name }),
                to: transition.to.map(titleOf).join(', '),
              },
            ),
          }));
        const own = detail.parameters.filter(
          (item) => stateOfParameter(item) === state.name,
        );
        const work = detail.followUps.filter((item) =>
          followUpStates(item.on).includes(state.name),
        );
        const parts =
          state.name === 'active' && detail.parts.length
            ? detail.parts.map((part) =>
                t(part.title, { defaultValue: part.key }),
              )
            : [];
        return (
          <article
            key={state.name}
            ref={(element) => {
              if (element) blocks.current.set(state.name, element);
              else blocks.current.delete(state.name);
            }}
            data-state-block={state.name}
            aria-labelledby={`state-${state.name}`}
            className={cn(
              'grid gap-2 border-b px-4 py-3',
              lit === state.name && 'bg-accent/60',
            )}
            onClick={() => setLit(state.name)}
          >
            <header className='flex flex-wrap items-center justify-between gap-2'>
              <h3 id={`state-${state.name}`} className='text-14'>
                {isDocumentStatus(state.name) ? (
                  <StatusBadge status={state.name}>
                    {t(state.title, { defaultValue: state.name })}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone={tone(state.name)}>
                    {t(state.title, { defaultValue: state.name })}
                  </StatusBadge>
                )}
              </h3>
              {state.name === 'review' && onFlow ? (
                <Button
                  type='button'
                  variant='link'
                  size='sm'
                  className='px-0 text-13 pointer-coarse:min-h-11'
                  onClick={onFlow}
                >
                  {t('luongDuyet.states.reviewer')}
                </Button>
              ) : parts.length ? (
                <span className='text-13 text-muted-foreground'>
                  {t('luongDuyet.states.partsCount', { count: parts.length })}
                </span>
              ) : null}
            </header>
            {next.length ? (
              <p className='text-14'>
                <span className='text-muted-foreground'>
                  {t('luongDuyet.states.next')}
                </span>{' '}
                {next.map((item, index) => (
                  <span key={item.key}>
                    {index ? ', ' : ''}
                    {item.text}
                  </span>
                ))}
              </p>
            ) : null}
            {parts.length ? (
              <p className='text-14'>
                {t('luongDuyet.states.parts', { parts: parts.join(', ') })}
              </p>
            ) : null}
            {own.map((item) => (
              <Field
                key={item.name}
                parameter={item}
                value={draft[item.name] ?? ''}
                before={
                  draft[item.name] !== baseDraft[item.name]
                    ? parameterValue(
                        item,
                        base.values[item.name],
                        t,
                        i18n.language,
                      )
                    : null
                }
                problem={tried ? problems[item.name] : null}
                theySet={theySet[item.name] ?? null}
                canEdit={canEdit}
                onChange={(value) => edit(item.name, value)}
              />
            ))}
            {work.length ? (
              <div className='grid gap-1'>
                <h4 className='text-13 font-medium text-muted-foreground'>
                  {t('luongDuyet.states.followUps')}
                </h4>
                <ul className='grid gap-1'>
                  {work.map((item) => (
                    <li key={item.name} className='text-14'>
                      {t(item.title, { defaultValue: item.name })}
                      <span className='text-13 text-muted-foreground'>
                        {', '}
                        {t('luongDuyet.states.followUpRetry', {
                          n: item.retry?.attempts ?? item.attempts,
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </article>
        );
      })}
    </section>
  );

  const diagram = (
    <section
      aria-label={t('luongDuyet.states.diagram')}
      className='min-w-0 p-4'
      data-states-diagram=''
    >
      <LifecycleDiagram
        description={description}
        presentation='process'
        ariaLabel={t('process.admin.definition.diagram')}
        stateKind={(state) => STATE_KIND[state.name] ?? 'work'}
        stateLabel={(state) => t(state.title, { defaultValue: state.name })}
        transitionLabel={(transition) =>
          t(transition.title, { defaultValue: transition.name })
        }
        selectedState={lit}
        onStateClick={open}
      />
    </section>
  );

  return (
    <DiscardScope containerRef={null} dirty={dirty}>
      <div
        data-flow-states=''
        className='flex min-h-0 flex-1 flex-col bg-background'
      >
        <div
          className={cn(
            'grid min-h-0 flex-1 overflow-auto',
            phone
              ? 'grid-cols-1'
              : 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] lg:overflow-hidden xl:grid-cols-[minmax(0,1fr)_480px]',
          )}
        >
          {phone ? null : (
            <div className='min-w-0 lg:overflow-auto'>{diagram}</div>
          )}
          <div
            className={cn(
              'min-w-0 bg-background',
              !phone && 'border-t lg:border-t-0 lg:border-l lg:overflow-auto',
            )}
          >
            {column}
          </div>
        </div>
        {canEdit && (dirty || note) ? (
          <SaveBar
            title={
              wrong.length && tried
                ? t('luongDuyet.states.wrong', { count: wrong.length })
                : t('luongDuyet.states.changed', {
                    count: changedNames.length,
                  })
            }
            status={note ?? undefined}
            end={
              <>
                <Button
                  type='button'
                  variant='outline'
                  disabled={busy || !dirty}
                  onClick={discard}
                >
                  {t('luongDuyet.states.discard')}
                </Button>
                <Button
                  type='button'
                  disabled={busy || !dirty}
                  onClick={() => void save()}
                >
                  {t('luongDuyet.states.save')}
                </Button>
              </>
            }
          />
        ) : null}
      </div>
    </DiscardScope>
  );
}

/** A state that is not one of the document's statuses (a type's own): its colour by what it is. */
const tone = (
  state: string,
): 'neutral' | 'info' | 'warning' | 'success' | 'danger' =>
  state === 'cancelled'
    ? 'danger'
    : state === 'completed' || state === 'closed'
      ? 'success'
      : state === 'paused' || state === 'returned'
        ? 'warning'
        : 'info';

/** The version in force now, when the API refused the save because a newer one exists. */
function newerOf(failure: unknown): Newer | null {
  if (!(failure instanceof ApiClientError) || failure.status !== 409)
    return null;
  const metadata = (
    failure.payload as { error?: { metadata?: Partial<Newer> } } | undefined
  )?.error?.metadata;
  if (!metadata || typeof metadata.version !== 'number' || !metadata.values)
    return null;
  return {
    version: metadata.version,
    values: metadata.values,
    savedByName: metadata.savedByName ?? null,
    savedAt: metadata.savedAt ?? new Date().toISOString(),
  };
}

function Field({
  parameter,
  value,
  before,
  problem,
  theySet,
  canEdit,
  onChange,
}: {
  readonly parameter: ProcessParameter;
  readonly value: string | boolean;
  /** The value now in force, shown under a field that was changed. */
  readonly before: string | null;
  readonly problem: { key: string; values?: object } | null;
  readonly theySet: { name: string; value: string } | null;
  readonly canEdit: boolean;
  readonly onChange: (value: string | boolean) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const id = `param-${parameter.name}`;
  const title = t(parameter.title, { defaultValue: parameter.name });
  const hint = parameter.description ? t(parameter.description) : null;
  if (!canEdit)
    return (
      <div className='flex flex-wrap items-baseline justify-between gap-2 text-14'>
        <span>{title}</span>
        <span className='font-medium'>
          {parameterValue(
            parameter,
            typeof value === 'boolean' ? value : Number(value),
            t,
            i18n.language,
          )}
        </span>
      </div>
    );
  return (
    <div className='grid gap-1' data-parameter={parameter.name}>
      <div className='flex items-start justify-between gap-3'>
        <div className='grid min-w-0 gap-0.5'>
          <Label htmlFor={id} className='text-14 break-words'>
            {title}
          </Label>
          {hint ? (
            <span className='text-13 text-muted-foreground'>{hint}</span>
          ) : null}
        </div>
        {typeof value === 'boolean' ? (
          <Switch id={id} checked={value} onCheckedChange={onChange} />
        ) : (
          <div className='flex shrink-0 items-center gap-1.5'>
            <Input
              id={id}
              value={value}
              inputMode={
                parameter.type === 'number' || parameter.type === 'percent'
                  ? 'decimal'
                  : 'numeric'
              }
              aria-invalid={Boolean(problem)}
              aria-describedby={`${id}-hint`}
              className={cn(
                'w-24 text-right pointer-coarse:min-h-11',
                before !== null && !problem && 'border-primary',
              )}
              onChange={(event) => onChange(event.target.value)}
            />
            {parameter.type === 'percent' ? (
              <span
                aria-hidden='true'
                className='text-14 text-muted-foreground'
              >
                %
              </span>
            ) : null}
          </div>
        )}
      </div>
      <div id={`${id}-hint`} className='grid gap-0.5 text-right text-13'>
        {problem ? (
          <p className='text-destructive'>
            {t(problem.key, (problem.values ?? {}) as Record<string, unknown>)}
          </p>
        ) : null}
        {before !== null ? (
          <p className='text-muted-foreground'>
            {t('luongDuyet.states.before', { value: before })}
          </p>
        ) : null}
        {theySet ? (
          <p className='text-(--status-warning)'>
            {t('luongDuyet.states.theySet', theySet)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
