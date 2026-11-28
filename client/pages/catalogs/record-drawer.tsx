import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleOff, Hourglass, RotateCcw, UsersRound } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, useParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';

import { useRoutePaths } from '../accounting/home/use-route-paths.js';

import { subjectOf, useCatalogActions } from './actions.js';
import { CATALOG_CONFIGS, type CatalogConfig } from './config.js';
import { focusFirstInvalid, invalidForm, useFormProblems } from './errors.js';
import { CatalogFields } from './fields.js';
import {
  changesOf,
  draftOf,
  formFields,
  movedProblems,
  problemsOf,
  textOf,
  type CatalogDraft,
} from './form-model.js';
import { useCatalogLinks } from './links.js';
import { STATE_TONES, stateOf } from './list-model.js';
import type { CatalogPlace } from './modules.js';
import { CATALOG_PARTS } from './parts.js';

/** A form being edited, and the version of the record it started from. */
interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

const noSummary = () => [];

function InfoTab({
  page,
  place,
  config,
  description,
  edits,
  onEdit,
}: {
  readonly page: RecordPageContextValue;
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits) => void;
}): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const errors = page.errors;
  const seenRef = useRef(errors);
  // The errors an edit rewrote (moved with their lines) are not a save's: they must not move the person.
  const rewrittenRef = useRef<typeof errors>(undefined);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const fields = Object.keys(errors);
    // An error dropped while the person types must not move them to the next one.
    const dropped =
      fields.length < Object.keys(before).length &&
      fields.every((field) => before[field] === errors[field]);
    if (fields.length && !dropped && errors !== rewrittenRef.current)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  if (!description) return <Skeleton className='h-40 w-full' />;
  const record = page.bundle.record;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  // What is typed stays over a record read again; an untouched or saved form follows the record.
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft) => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    // A field changed to something that passes the form's own check drops the error of the last save; a line's error
    // follows its line.
    const found = problemsOf(description, next, (field) => field.name, config);
    const moved = movedProblems(page.errors, draft, next);
    const still = Object.fromEntries(
      Object.entries(moved).filter(
        ([path]) =>
          found[path] ||
          !(path.startsWith('lines.')
            ? next.lines !== draft.lines
            : next.values[path] !== draft.values[path]),
      ),
    );
    if (
      Object.keys(still).join() !== Object.keys(page.errors).join() ||
      Object.keys(moved).length !== Object.keys(page.errors).length
    ) {
      rewrittenRef.current = still;
      page.replaceErrors(still);
    }
  };
  const Lead = CATALOG_PARTS[config.key]?.Lead;
  return (
    <div ref={rootRef} className='flex flex-col gap-5'>
      {Lead ? (
        <Lead recordId={String(record.id)} name={textOf(record.name)} />
      ) : null}
      <CatalogFields
        place={place}
        config={config}
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        mode='edit'
        idPrefix={`catalog-${place.key}`}
        recordId={String(record.id)}
      />
    </div>
  );
}

function CatalogRecord({
  place,
  config,
  id,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const search = usePageSearch();
  const type = config.key;
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = described.data?.data;
  const links = useCatalogLinks(place.module);
  const listPath = links.listPath(type) ?? `/${place.module}${place.path}`;
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  // A deleted record is not read again while its drawer closes: that read could only answer "not found".
  const [deleted, setDeleted] = useState(false);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const actions = useCatalogActions(place, {
    onDeleted: async () => {
      // What was typed goes with the record: leaving asks nothing.
      // The leave question reads `dirty` as rendered, so it is cleared on screen before the drawer closes.
      // eslint-disable-next-line @eslint-react/dom-no-flush-sync
      flushSync(() => {
        setEdits(undefined);
        setDeleted(true);
      });
      await navigate(listTo, { replace: true });
    },
  });

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(description, edits.draft, (field) => t(field.title), config),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(type, id);
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!saved) return;
    } catch (error) {
      settleSubmission(submission, error);
      const failed = problems.server(error, edits.draft);
      throw Object.keys(failed).length ? invalidForm(failed, error) : error;
    }
    // The saved values stay on screen until the record is read again.
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${type}`] });
  }, [api, config, description, edits, id, problems, submission, t, type]);

  // A customer's or supplier's ledger and ageing, filtered to that party (docs/design/accounting-ui.md 8.4): the entries
  // show only to someone who may open the report, and the same address is what the report's own filters write.
  const reportPaths = useRoutePaths([
    'accountingPartyLedger',
    'accountingAgingReceivable',
    'accountingAgingPayable',
  ]);
  const partyKind =
    type === 'customer' ? 'customer' : type === 'supplier' ? 'supplier' : null;
  const partyReports = partyKind
    ? [
        {
          key: 'partyLedger',
          label: t('accountingReports.partyLedger.link'),
          icon: UsersRound,
          to: reportPaths.get('accountingPartyLedger'),
          query: { partyType: partyKind } as Record<string, string>,
        },
        {
          key: 'aging',
          label: t('accountingReports.aging.link'),
          icon: Hourglass,
          to: reportPaths.get(
            partyKind === 'customer'
              ? 'accountingAgingReceivable'
              : 'accountingAgingPayable',
          ),
          query: {} as Record<string, string>,
        },
      ].flatMap((item) => (item.to ? [{ ...item, to: item.to }] : []))
    : [];

  const useSummary = CATALOG_PARTS[type]?.useSummary ?? noSummary;
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const summary = useSummary(bundle, place);

  // "Ngừng dùng", or "Tạm khoá" for a customer on hold; a record in use and free of holds shows nothing.
  const stateBadge = (page: RecordPageBundle) => {
    const state = stateOf(page.record);
    return state === 'active' ? null : (
      <StatusBadge tone={STATE_TONES[state]} size='sm'>
        {t(`catalogs.state.${state}`)}
      </StatusBadge>
    );
  };

  return (
    <>
      <DocumentRecordDrawer
        type={type}
        recordId={id}
        width={
          config.drawer === 'simple'
            ? DRAWER_WIDTH.catalogSimple
            : DRAWER_WIDTH.record
        }
        icon={config.icon}
        list={{ label: t(`catalogs.${type}.title`), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) => textOf(record.name)}
        // The head is drawn on every tab, so the summary also reads when the drawer opens on "Nhật ký".
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            {stateBadge(current)}
          </>
        )}
        // A catalog shows who is responsible, except the accounting set-up ones (`noOwner`, owner 2026-11-28); only the
        // larger ones also take files (docs/design/catalogs.md, "Đợt 2").
        blocks={[
          ...(config.noOwner ? [] : (['owner'] as const)),
          ...(config.drawer === 'simple' ? [] : (['attachments'] as const)),
        ]}
        comments={config.drawer === 'record'}
        summary={() => summary}
        fieldLabel={(name) => {
          const field = description
            ? formFields(description).find((item) => item.name === name)
            : undefined;
          return field && !field.common
            ? t(field.title)
            : t(`documents.columns.${name}`, { defaultValue: name });
        }}
        tabs={[
          {
            value: 'info',
            label: t('catalogs.common.infoTab'),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            content: (page) => (
              <InfoTab
                page={page}
                place={place}
                config={config}
                description={description}
                edits={edits}
                onEdit={setEdits}
              />
            ),
          },
        ]}
        stateActions={({ bundle: current }) =>
          // The record's own answer: with record scope "Cá nhân" only the person's own records may be changed.
          current.record.active === false && current.permissions.update ? (
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11 pointer-coarse:min-w-11'
              title={t('catalogs.common.reactivate')}
              onClick={() =>
                void actions.setActive(subjectOf(current.record), true)
              }
            >
              <RotateCcw aria-hidden />
              {/* A narrow head keeps the words for the code and name; the button is then its icon. */}
              <span className='@max-xl/record:sr-only'>
                {t('catalogs.common.reactivate')}
              </span>
            </Button>
          ) : null
        }
        menuItems={({ record, permissions: own }) => [
          ...partyReports.map((item) => ({
            key: item.key,
            label: item.label,
            icon: item.icon,
            onSelect: () =>
              void navigate(
                `${item.to}?${new URLSearchParams({ ...item.query, parties: String(record.id) })}`,
              ),
          })),
          ...(own.update
            ? [
                {
                  key: 'active',
                  label: t(
                    record.active === false
                      ? 'catalogs.common.reactivate'
                      : 'catalogs.common.deactivate',
                  ),
                  icon: record.active === false ? RotateCcw : CircleOff,
                  // Unsaved changes would be lost to a record that then reads only.
                  disabled: dirty && record.active !== false,
                  onSelect: () =>
                    void actions.setActive(
                      subjectOf(record),
                      record.active === false,
                    ),
                },
              ]
            : []),
        ]}
        onDelete={({ record }) => actions.askDelete(subjectOf(record))}
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={deleted ? [] : [`documents/${type}`]}
      />
      {actions.dialog}
    </>
  );
}

/** Hands the record the page read to the summary hook, which lives above the page. */
function BundleReport({
  bundle,
  onBundle,
}: {
  readonly bundle: RecordPageBundle;
  readonly onBundle: (bundle: RecordPageBundle) => void;
}): null {
  useEffect(() => onBundle(bundle), [bundle, onBundle]);
  return null;
}

/** The record's drawer of one catalog under one module: the shared record page over the list. */
export function CatalogRecordPage({
  place,
}: {
  readonly place: CatalogPlace;
}): ReactElement {
  const { id = '' } = useParams();
  // Another record is another form: nothing typed follows along.
  return (
    <CatalogRecord
      key={id}
      place={place}
      config={CATALOG_CONFIGS[place.key]!}
      id={id}
    />
  );
}
