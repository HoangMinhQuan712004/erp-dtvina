import { midSentence } from '#lib/day-text';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, PencilLine, RotateCcw, Send } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useOutletContext, useParams } from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import { FeedbackForm } from '#components/feedback-form';
import { SaveBar } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { ToneChip } from '#components/tone-chip';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';

import { ConfirmAction, SettingsError } from '../shared.js';
import { useLocalCopy, useNotificationCan } from './data.js';
import {
  CHANNEL_KEYS,
  checkContent,
  GROUP_LOOK,
  hasErrors,
  lengthOf,
  paths,
  reasonOf,
  textOf,
  violationsOf,
  type ContentField,
  type ContentIssue,
  type Scenario,
  type ScenarioContent,
  type ServerViolation,
} from './model.js';
import { ChannelCell } from './parts.js';
import { ChannelPreviews } from './previews.js';
import { HighlightedText, TemplateField } from './template-field.js';
import { TestSendDialog } from './test-send.js';
import type { NotificationTypesOutlet } from './types.js';

/**
 * A scenario's drawer over the matrix (`/settings/notifications/types/:scenarioId`): who gets it and when, its three
 * switches, its content with the editor, the three previews and "Send me a test". The drawer has its own address, so
 * Back closes it; while the content has unsaved changes every way out asks first (the `FeedbackForm` reports them).
 */
export default function NotificationTypeDrawer(): ReactElement {
  const { t } = useTranslation();
  const { scenarioId = '' } = useParams();
  const outlet = useOutletContext<NotificationTypesOutlet | undefined>();
  const scenario = outlet?.scenarios?.find((item) => item.id === scenarioId);
  const busyRef = useRef(false);
  return (
    <RouteDrawer
      title={
        scenario ? (
          <>
            {/* The record's kind above its name (record-layout.md rule 1). */}
            <span className='block text-12 font-medium text-muted-foreground'>
              {t('notificationSettings.drawer.title')}
            </span>
            {textOf(t, scenario.name)}
          </>
        ) : (
          t('notificationSettings.drawer.title')
        )
      }
      description={
        scenario ? (
          <span className='flex flex-wrap items-center gap-2'>
            <ToneChip
              tone={GROUP_LOOK[scenario.group].tone}
              icon={GROUP_LOOK[scenario.group].icon}
            >
              {textOf(t, scenario.category)}
            </ToneChip>
            {scenario.content.customized ? (
              <StatusBadge tone='info' size='sm'>
                {t('notificationSettings.content.customized')}
              </StatusBadge>
            ) : null}
          </span>
        ) : undefined
      }
      className={DRAWER_WIDTH.notificationType}
      beforeClose={() => !busyRef.current}
    >
      {!outlet?.scenarios ? (
        <div className='grid gap-3'>
          <Skeleton className='h-6 w-1/2' />
          <Skeleton className='h-24 w-full' />
        </div>
      ) : !scenario ? (
        <p role='alert' className='text-sm text-muted-foreground'>
          {t('notificationSettings.drawer.missing')}
        </p>
      ) : (
        <ScenarioDetail
          key={scenario.id}
          scenario={scenario}
          outlet={outlet}
          busyRef={busyRef}
        />
      )}
    </RouteDrawer>
  );
}

function ScenarioDetail({
  scenario,
  outlet,
  busyRef,
}: {
  readonly scenario: Scenario;
  readonly outlet: NotificationTypesOutlet;
  readonly busyRef: { current: boolean };
}): ReactElement {
  const { t } = useTranslation();
  const can = useNotificationCan();
  // A kind whose words belong to its plugin has none to read: the route answers 400 CONTENT_NOT_EDITABLE, so it is not asked.
  const request = useListData<{ data: ScenarioContent }>(
    paths.content(scenario.id),
    { active: scenario.content.editable },
  );
  const [content, updateContent] = useLocalCopy(request.data?.data);
  const setContent = (saved: ScenarioContent) => updateContent(() => saved);
  const [draft, setDraft] = useState<{ title: string; body: string } | null>(
    null,
  );
  const [testing, setTesting] = useState(false);
  const channelOf = (key: string) =>
    outlet.channels?.find((item) => item.channel === key);
  const issues = useMemo(
    () => (content && draft ? checkContent(draft, content) : undefined),
    [content, draft],
  );
  const shown = draft ?? content;
  return (
    <div className='grid min-w-0 gap-6 @3xl/drawer:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] @3xl/drawer:items-start'>
      <div className='grid min-w-0 gap-6'>
        <dl className='grid gap-3 text-sm @md/drawer:grid-cols-[8rem_minmax(0,1fr)]'>
          <dt className='text-muted-foreground'>
            {t('notificationSettings.drawer.when')}
          </dt>
          <dd className='break-words'>{textOf(t, scenario.trigger)}</dd>
          <dt className='text-muted-foreground'>
            {t('notificationSettings.drawer.recipients')}
          </dt>
          <dd className='break-words'>{textOf(t, scenario.recipients)}</dd>
        </dl>

        <section
          aria-labelledby='notification-drawer-channels'
          className='grid gap-1'
        >
          <h3
            id='notification-drawer-channels'
            className='text-sm font-semibold'
          >
            {t('notificationSettings.drawer.channels')}
          </h3>
          <div className='grid divide-y rounded-xl border bg-card px-3'>
            {CHANNEL_KEYS.map((channel) => (
              <ChannelCell
                key={channel}
                scenario={scenario}
                channel={channel}
                global={channelOf(channel)}
                canUpdate={can.update}
                switches={outlet.switches}
                showLabel
              />
            ))}
          </div>
        </section>

        <section
          aria-labelledby='notification-drawer-content'
          className='grid gap-3'
        >
          <h3
            id='notification-drawer-content'
            className='text-sm font-semibold'
          >
            {t('notificationSettings.content.title')}
          </h3>
          {!scenario.content.editable ? (
            <p className='text-xs text-muted-foreground'>
              {t('notificationSettings.content.notEditable')}
            </p>
          ) : request.error && !content ? (
            <SettingsError error={request.error} retry={request.reload} />
          ) : !content ? (
            <div className='grid gap-2'>
              <Skeleton className='h-9 w-full' />
              <Skeleton className='h-20 w-full' />
            </div>
          ) : draft && issues ? (
            <ContentEditor
              scenario={scenario}
              content={content}
              draft={draft}
              issues={issues}
              onDraft={setDraft}
              busyRef={busyRef}
              onSaved={(saved) => {
                setContent(saved);
                setDraft(null);
                outlet.setScenario({
                  ...scenario,
                  content: {
                    ...scenario.content,
                    customized: saved.customized,
                    updatedAt: saved.updatedAt,
                    updatedBy: saved.updatedBy,
                  },
                });
              }}
              onCancel={() => setDraft(null)}
            />
          ) : (
            <ContentView
              scenario={scenario}
              content={content}
              canEdit={can.update && content.editable}
              onEdit={() =>
                setDraft({ title: content.title, body: content.body })
              }
              onReset={(saved) => {
                setContent(saved);
                outlet.setScenario({
                  ...scenario,
                  content: {
                    ...scenario.content,
                    customized: saved.customized,
                    updatedAt: saved.updatedAt,
                    updatedBy: saved.updatedBy,
                  },
                });
              }}
            />
          )}
        </section>

        {can.test ? (
          <div className='grid gap-1'>
            <Button
              variant='outline'
              className='justify-self-start'
              onClick={() => setTesting(true)}
            >
              <Send aria-hidden />
              {t('notificationSettings.test.open')}
            </Button>
            {draft ? (
              <p className='text-xs text-muted-foreground'>
                {t('notificationSettings.test.draftNote')}
              </p>
            ) : null}
            <TestSendDialog
              open={testing}
              onOpenChange={setTesting}
              scenario={scenario}
              channels={outlet.channels}
              draft={draft ?? undefined}
              draftInvalid={issues ? hasErrors(issues) : false}
              canLogs={can.logs}
            />
          </div>
        ) : null}

        <Collapsible>
          <CollapsibleTrigger className='flex min-h-9 items-center gap-1 rounded-md text-sm font-medium outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 [&[data-panel-open]>svg]:rotate-90'>
            <ChevronRight
              aria-hidden
              className='size-4 text-muted-foreground transition-transform'
            />
            {t('notificationSettings.drawer.technical')}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <dl className='mt-2 grid gap-2 text-xs @md/drawer:grid-cols-[8rem_minmax(0,1fr)]'>
              <dt className='text-muted-foreground'>
                {t('notificationSettings.drawer.scenarioId')}
              </dt>
              <dd className='font-mono break-all'>{scenario.id}</dd>
              {content ? (
                <>
                  <dt className='text-muted-foreground'>
                    {t('notificationSettings.drawer.locale')}
                  </dt>
                  <dd>{content.locale}</dd>
                  <dt className='text-muted-foreground'>
                    {t('notificationSettings.drawer.variables')}
                  </dt>
                  <dd className='grid gap-1'>
                    {content.variables.map((item) => (
                      <span key={item.name} className='break-words'>
                        <code className='font-mono'>{`{{${item.name}}}`}</code>{' '}
                        <span className='text-muted-foreground'>
                          {textOf(t, item.description)}
                        </span>
                      </span>
                    ))}
                  </dd>
                </>
              ) : null}
            </dl>
          </CollapsibleContent>
        </Collapsible>
      </div>

      <section
        aria-labelledby='notification-drawer-preview'
        className='grid min-w-0 gap-3 @3xl/drawer:sticky @3xl/drawer:top-0'
      >
        <h3 id='notification-drawer-preview' className='text-sm font-semibold'>
          {t('notificationSettings.preview.title')}
        </h3>
        {shown && content ? (
          <ChannelPreviews
            scenario={scenario}
            content={{
              title: shown.title,
              body: shown.body,
              variables: content.variables,
              appended: content.appended,
              titleWarn: content.limits.titleWarn,
            }}
          />
        ) : (
          <Skeleton className='h-40 w-full' />
        )}
      </section>
    </div>
  );
}

function LastEdit({
  content,
}: {
  readonly content: ScenarioContent;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!content.updatedAt) return null;
  return (
    <p className='text-xs text-muted-foreground'>
      {t('notificationSettings.content.lastEdit', {
        name:
          content.updatedBy?.name ?? t('notificationSettings.content.someone'),
        when: midSentence(relativeTime(content.updatedAt, i18n.language)),
      })}
    </p>
  );
}

function ContentView({
  scenario,
  content,
  canEdit,
  onEdit,
  onReset,
}: {
  readonly scenario: Scenario;
  readonly content: ScenarioContent;
  readonly canEdit: boolean;
  readonly onEdit: () => void;
  readonly onReset: (saved: ScenarioContent) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const known = useMemo(
    () => new Set(content.variables.map((item) => item.name)),
    [content.variables],
  );
  const reset = async () => {
    setFailed(false);
    try {
      const saved = await submission.run({ id: scenario.id }, (key, signal) =>
        api
          .request<{ data: ScenarioContent }>({
            path: paths.content(scenario.id),
            method: 'DELETE',
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!saved) return;
      setAsking(false);
      onReset(saved);
      toaster.show({
        type: 'success',
        title: t('notificationSettings.content.resetDone'),
      });
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className='grid gap-3'>
      <div className='grid gap-2 rounded-xl border bg-card p-3 text-sm'>
        <div className='grid gap-0.5'>
          <span className='text-xs text-muted-foreground'>
            {t('notificationSettings.content.titleField')}
          </span>
          <HighlightedText
            text={content.title}
            known={known}
            className='font-medium'
          />
        </div>
        <div className='grid gap-0.5'>
          <span className='text-xs text-muted-foreground'>
            {t('notificationSettings.content.bodyField')}
          </span>
          <HighlightedText text={content.body} known={known} />
        </div>
      </div>
      <LastEdit content={content} />
      {!content.editable ? (
        <p className='text-xs text-muted-foreground'>
          {t('notificationSettings.content.notEditable')}
        </p>
      ) : null}
      {canEdit ? (
        <div className='flex flex-wrap gap-2'>
          <Button variant='outline' onClick={onEdit}>
            <PencilLine aria-hidden />
            {t('notificationSettings.content.edit')}
          </Button>
          {content.customized ? (
            <Button variant='ghost' onClick={() => setAsking(true)}>
              <RotateCcw aria-hidden />
              {t('notificationSettings.content.reset')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <ConfirmAction
        open={asking}
        busy={submission.submitting}
        title={t('notificationSettings.content.resetTitle')}
        description={
          <div className='grid gap-2'>
            <p>{t('notificationSettings.content.resetDescription')}</p>
            <div className='grid gap-1 rounded-lg bg-muted p-3 text-sm text-foreground'>
              <HighlightedText
                text={content.default.title}
                known={known}
                className='font-medium'
              />
              <HighlightedText text={content.default.body} known={known} />
            </div>
          </div>
        }
        error={
          failed ? (
            <p role='alert' className='text-sm text-destructive'>
              {t('notificationSettings.content.resetFailed')}
            </p>
          ) : undefined
        }
        confirmLabel={t('notificationSettings.content.resetConfirm')}
        onCancel={() => setAsking(false)}
        onConfirm={() => void reset()}
      />
    </div>
  );
}

const ISSUE_KEYS: Readonly<Record<ContentIssue['code'], string>> = {
  empty: 'notificationSettings.content.issue.empty',
  tooLong: 'notificationSettings.content.issue.tooLong',
  multiline: 'notificationSettings.content.issue.multiline',
  unknownVariable: 'notificationSettings.content.issue.unknownVariable',
  brokenBraces: 'notificationSettings.content.issue.brokenBraces',
  html: 'notificationSettings.content.issue.html',
  link: 'notificationSettings.content.issue.link',
  titleCut: 'notificationSettings.content.issue.titleCut',
  missingSubject: 'notificationSettings.content.issue.missingSubject',
};

function ContentEditor({
  scenario,
  content,
  draft,
  issues,
  onDraft,
  onSaved,
  onCancel,
  busyRef,
}: {
  readonly scenario: Scenario;
  readonly content: ScenarioContent;
  readonly draft: { readonly title: string; readonly body: string };
  readonly issues: Record<ContentField, ContentIssue[]>;
  readonly onDraft: (draft: { title: string; body: string }) => void;
  readonly onSaved: (saved: ScenarioContent) => void;
  readonly onCancel: () => void;
  readonly busyRef: { current: boolean };
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [attempted, setAttempted] = useState(false);
  const [server, setServer] = useState<
    Partial<Record<ContentField, ServerViolation[]>>
  >({});
  const [failure, setFailure] = useState<unknown>();
  const [asking, setAsking] = useState(false);
  const fieldsRef = useRef<Record<ContentField, HTMLTextAreaElement | null>>({
    title: null,
    body: null,
  });
  const lastFieldRef = useRef<ContentField>('body');
  const known = useMemo(
    () => new Set(content.variables.map((item) => item.name)),
    [content.variables],
  );
  const saved = { title: content.title, body: content.body };
  const dirty = draft.title !== saved.title || draft.body !== saved.body;
  useEffect(() => {
    busyRef.current = submission.submitting;
  }, [busyRef, submission.submitting]);

  const update = (field: ContentField, value: string) => {
    setServer((old) => ({ ...old, [field]: undefined }));
    onDraft({ ...draft, [field]: value });
  };
  const insert = (name: string) => {
    const field = lastFieldRef.current;
    const node = fieldsRef.current[field];
    const text = draft[field];
    const start = node?.selectionStart ?? text.length;
    const end = node?.selectionEnd ?? text.length;
    const token = `{{${name}}}`;
    update(field, text.slice(0, start) + token + text.slice(end));
    requestAnimationFrame(() => {
      const target = fieldsRef.current[field];
      if (!target) return;
      target.focus();
      target.setSelectionRange(start + token.length, start + token.length);
    });
  };
  const submit = async () => {
    setAttempted(true);
    setFailure(undefined);
    if (hasErrors(issues)) {
      const first = issues.title.some((item) => item.severity === 'error')
        ? 'title'
        : 'body';
      fieldsRef.current[first]?.focus();
      return;
    }
    try {
      const result = await submission.run(
        { id: scenario.id, title: draft.title, body: draft.body },
        (key, signal, input) =>
          api
            .request<{ data: ScenarioContent }>({
              path: paths.content(input.id),
              method: 'PUT',
              headers: { 'Idempotency-Key': key },
              json: { title: input.title, body: input.body },
              signal,
            })
            .then(({ data }) => data),
      );
      if (!result) return;
      toaster.show({
        type: 'success',
        title: t('notificationSettings.content.saved'),
      });
      onSaved(result);
    } catch (error) {
      if (reasonOf(error) === 'INVALID_CONTENT') setServer(violationsOf(error));
      else setFailure(error);
    }
  };

  const fieldBlock = (field: ContentField) => {
    const id = `notification-content-${field}`;
    const messageId = `${id}-messages`;
    const limit = content.limits[field];
    const own = issues[field].filter(
      (item) =>
        item.severity === 'warning' || attempted || item.code !== 'empty',
    );
    const errors = own.filter((item) => item.severity === 'error');
    // A server rule the page also checks says it in the page's words, an unknown variable with the names the server
    // sent; a rule without its words here keeps the server's description.
    const serverMessages = (server[field] ?? [])
      .filter((item) => !own.some((issue) => issue.code === item.code))
      .map((item) =>
        item.code && (item.code !== 'unknownVariable' || item.names?.length)
          ? t(ISSUE_KEYS[item.code], {
              limit,
              count: lengthOf(draft[field]),
              names: (item.names ?? []).map((name) => `{{${name}}}`).join(', '),
              example: '{{name}}',
              interpolation: { escapeValue: false },
            })
          : item.description,
      )
      .filter(Boolean);
    return (
      <div className='grid gap-1.5'>
        <div className='flex items-baseline justify-between gap-2'>
          <Label htmlFor={id}>
            {t(
              field === 'title'
                ? 'notificationSettings.content.titleField'
                : 'notificationSettings.content.bodyField',
            )}
          </Label>
          <span
            className={
              lengthOf(draft[field]) > limit
                ? 'text-xs text-destructive tabular-nums'
                : 'text-xs text-muted-foreground tabular-nums'
            }
          >
            {lengthOf(draft[field])}/{limit}
          </span>
        </div>
        <TemplateField
          id={id}
          ref={(node) => {
            fieldsRef.current[field] = node;
          }}
          value={draft[field]}
          onValueChange={(value) => update(field, value)}
          onFocus={() => {
            lastFieldRef.current = field;
          }}
          known={known}
          singleLine={field === 'title'}
          rows={field === 'body' ? 4 : undefined}
          aria-invalid={
            errors.length > 0 || serverMessages.length > 0 || undefined
          }
          aria-describedby={messageId}
        />
        <ul id={messageId} className='grid gap-0.5 text-xs' aria-live='polite'>
          {own.map((item) => (
            <li
              key={item.code}
              className={
                item.severity === 'error'
                  ? 'text-destructive'
                  : 'text-tone-orange-foreground'
              }
            >
              {t(ISSUE_KEYS[item.code], {
                ...item.values,
                example: '{{name}}',
                interpolation: { escapeValue: false },
              })}
            </li>
          ))}
          {serverMessages.map((message, index) => (
            <li key={`server-${index}`} className='text-destructive'>
              {message}
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <FeedbackForm
      id='notification-content-form'
      className='grid gap-4'
      noValidate
      values={() => draft}
      savedValues={saved}
      submitting={submission.submitting}
      onSubmit={async (event) => {
        event.preventDefault();
        await submit();
      }}
      onKeyDown={(event) => {
        if (
          (event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          event.key.toLowerCase() === 's'
        ) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        } else if (event.key === 'Escape' && !event.defaultPrevented) {
          // Esc here asks before dropping typed words, as Bỏ thay đổi does, and does not close the drawer.
          event.preventDefault();
          event.stopPropagation();
          if (submission.submitting) return;
          if (dirty) setAsking(true);
          else onCancel();
        }
      }}
    >
      {fieldBlock('title')}
      {fieldBlock('body')}
      <div className='grid gap-1.5'>
        <span className='text-xs text-muted-foreground'>
          {t('notificationSettings.content.variablesHint')}
        </span>
        <ul className='flex flex-wrap gap-1.5'>
          {content.variables.map((item) => (
            <li key={item.name}>
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='h-auto min-h-7 max-w-full gap-1 py-1 text-left whitespace-normal'
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insert(item.name)}
                aria-label={t('notificationSettings.content.insert', {
                  name: textOf(t, item.description),
                  token: `{{${item.name}}}`,
                })}
              >
                <span className='font-medium'>
                  {textOf(t, item.description)}
                </span>
                <span className='text-muted-foreground'>({item.sample})</span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
      {failure !== undefined ? (
        <Alert variant='destructive'>
          <AlertDescription>
            <SettingsError error={failure} inline />
          </AlertDescription>
        </Alert>
      ) : null}
      {/* The sticky foot of an edit screen (owner-ref-entry, wave 6b): Bỏ thay đổi Esc, Lưu Ctrl S. */}
      <div className='sticky bottom-0 z-10 -mx-1 bg-background pt-2'>
        <SaveBar
          title={t('notificationSettings.content.edit')}
          end={
            <>
              <Button
                type='button'
                variant='secondary'
                className='pointer-coarse:h-10'
                disabled={submission.submitting}
                onClick={() => (dirty ? setAsking(true) : onCancel())}
              >
                {t('notificationSettings.content.discard')}
                <Kbd className='pointer-coarse:hidden'>Esc</Kbd>
              </Button>
              <PendingButton
                type='submit'
                form='notification-content-form'
                busy={submission.submitting}
                className='pointer-coarse:h-10'
              >
                {t('notificationSettings.content.save')}
                <Kbd className='ml-1 bg-primary-foreground/20 text-primary-foreground pointer-coarse:hidden'>
                  Ctrl S
                </Kbd>
              </PendingButton>
            </>
          }
        />
      </div>
      <ConfirmAction
        open={asking}
        busy={false}
        title={t('notificationSettings.content.discardTitle')}
        description={t('notificationSettings.content.discardDescription')}
        confirmLabel={t('notificationSettings.content.discard')}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          onCancel();
        }}
      />
    </FeedbackForm>
  );
}
