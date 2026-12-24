import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { CutText } from '#components/cut-text';
import type { DocumentTypeDescription } from '#components/document-list';
import type { DocMetaItem } from '#components/document-form';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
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
import type { SubmitGate } from '#components/approval/submit-actions';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import {
  ENTRY_KEY,
  ENTRY_PATH,
  type TransitStatus,
} from '../voucher-config.js';
import { useStockLedgerRows } from '../ledger-rows.js';
import { StockLedgerTab } from '../ledger-tab.js';
import { EntryLinksTab } from '../links-tab.js';
import { useEntryLinks } from './links.js';
import { useCatalogRows } from '../catalog-rows.js';
import { noCostErrors, noCostOf, type NoCost } from '../no-cost.js';
import { TransitChip } from './chips.js';
import { PrintButton } from '#components/print/print-button';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { iconOf, toneOf } from './purpose.js';
import { EntryFields } from './fields.js';
import { EntryViewLeft, EntryViewMain } from './view.js';
import { editedCells } from './model.js';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/** The form's own checks run on the page's names of the fields (`problemsOf`); a stock entry has no rule beyond the required cells. */
const HEAD_RULES = {
  key: ENTRY_KEY,
  columns: [],
} as never;

function InfoTab({
  page,
  description,
  edits,
  onEdit,
  recordId,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly recordId: string;
}): ReactElement {
  const { t } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  const warehouses = useCatalogRows('warehouse');
  const types = useCatalogRows('stockEntryType');
  const rootRef = useRef<HTMLDivElement>(null);
  const errors = page.errors;
  const seenRef = useRef(errors);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const fields = Object.keys(errors);
    if (fields.length && fields.length >= Object.keys(before).length)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  const record = page.bundle.record;
  const links = useEntryLinks({
    recordId,
    outgoing: textOf(record.outgoingStockEntry),
    version: 0,
  });
  const short = useFeatureOff('fullEntry');
  // The create form lands here when the confirmation was refused for a missing cost: say it on the line, once.
  const refused = (useLocation().state as { noCost?: NoCost } | null)?.noCost;
  const said = useRef(false);
  useEffect(() => {
    if (!refused || !description || said.current) return;
    said.current = true;
    page.replaceErrors(
      noCostErrors(
        refused,
        t('stockShort.view.noCost', { item: refused.item }),
      ),
    );
  }, [refused, description, page, t]);
  if (!description) return <Skeleton className='h-40 w-full' />;
  if (short && textOf(record.status) !== 'draft')
    return <EntryViewMain page={page} description={description} />;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft): void => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    if (Object.keys(page.errors).length) {
      const found = problemsOf(
        description,
        next,
        (field) => field.name,
        HEAD_RULES,
      );
      const still = Object.fromEntries(
        Object.entries(page.errors).filter(([path]) => found[path]),
      );
      if (Object.keys(still).length !== Object.keys(page.errors).length)
        page.replaceErrors(still);
    }
  };
  const status = textOf(record.status);
  const type = types.byId.get(textOf(record.stockEntryType));
  const facts: DocMetaItem[] = [
    {
      key: 'type',
      label: t('stockVouchers.stockEntry.fields.stockEntryType'),
      value: textOf(type?.name),
      strong: true,
    },
    {
      key: 'date',
      label: t(
        noAccounting
          ? 'stockScreens.documentDate'
          : 'stockVouchers.stockEntry.fields.postingDate',
      ),
      value: dayText(textOf(record.postingDate)),
    },
    ...(record.fromWarehouse
      ? [
          {
            key: 'from',
            label: t('stockVouchers.stockEntry.fields.fromWarehouse'),
            value: warehouses.name(record.fromWarehouse),
          },
        ]
      : []),
    ...(record.toWarehouse
      ? [
          {
            key: 'to',
            label: t('stockVouchers.stockEntry.fields.toWarehouse'),
            value: warehouses.name(record.toWarehouse),
          },
        ]
      : []),
    ...(links.source
      ? [
          {
            key: 'source',
            label: t('stockVouchers.stockEntry.fields.outgoingStockEntry'),
            value: (
              <Link
                to={`${ENTRY_PATH}/${encodeURIComponent(links.source.id)}`}
                className='font-medium text-primary underline-offset-4 hover:underline'
              >
                {textOf(links.source.number)}
              </Link>
            ),
          },
        ]
      : []),
  ];
  return (
    <div ref={rootRef} data-slot='stock-entry-info-tab'>
      <EntryFields
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='stock-entry'
        status={status}
        recordId={recordId}
        facts={facts}
        cancelledNote={t(
          noAccounting
            ? 'stockScreens.entry.cancelledPlain'
            : 'stockScreens.entry.cancelled',
          {
            date: dayText(stamp.slice(0, 10)),
            warehouses: [
              ...new Set(
                [
                  record.fromWarehouse,
                  record.toWarehouse,
                  ...(stored.lines.items ?? []).flatMap((row) => [
                    row.values.sWarehouse,
                    row.values.tWarehouse,
                  ]),
                ]
                  .map((id) => warehouses.name(id))
                  .filter(Boolean),
              ),
            ].join(', '),
          },
        )}
        editingStamp={clockNow()}
        bar={
          page.editable
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, draft),
                pageSaves: true,
                onDiscard: () => {
                  onEdit(undefined);
                  page.replaceErrors({});
                },
              }
            : undefined
        }
      />
    </div>
  );
}

function EntryRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ENTRY_KEY}`,
  );
  const description = useVisibleDescription(ENTRY_KEY, described.data?.data);
  const noAccounting = useFeatureOff('accounting');
  const listTo = `${ENTRY_PATH}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const create = useDocumentCan(ENTRY_KEY, 'create').can;
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(
        description,
        edits.draft,
        (field) => t(field.title),
        HEAD_RULES,
      ),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(ENTRY_KEY, id);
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
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${ENTRY_KEY}`] });
  }, [api, description, edits, id, problems, submission, t]);

  /** "Xác nhận": the draft is saved first, then the server posts it; a refusal (stock short, a frozen day) is shown at its cell. */
  const priced = (shape: DocumentTypeDescription): boolean =>
    shape.lines.some((line) =>
      line.fields.some((field) => field.name === 'basicRate'),
    );
  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        if (dirty) {
          try {
            await save();
          } catch {
            toaster.show({
              type: 'error',
              title: t('stockScreens.entry.saveFirstFailed'),
            });
            return;
          }
        }
        void go();
      })();
    },
    onError: (error) => {
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const draft = edits?.draft ?? draftOf(description, bundle.record);
      // A price box this person does not have: the sentence goes on the item of the line instead.
      const unpriced = priced(description) ? undefined : noCostOf(error);
      const shown = unpriced
        ? noCostErrors(
            unpriced,
            t('stockShort.view.noCost', { item: unpriced.item }),
          )
        : problems.server(error, draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  // A draft's count would be the real posting worked out and rolled back on every open (preview): only the posted ledger is counted here.
  const status = textOf(bundle?.record.status);
  const ledger = useStockLedgerRows(
    'entries',
    id,
    status,
    0,
    Boolean(bundle) && status !== 'draft',
  );
  const links = useEntryLinks({
    recordId: id,
    outgoing: textOf(bundle?.record.outgoingStockEntry),
    version: 0,
  });

  const short = useFeatureOff('fullEntry');
  const viewing = short && Boolean(status) && status !== 'draft';

  const goReceive = (): void =>
    void navigate({
      pathname: `${ENTRY_PATH}/new`,
      search: `?receive=${encodeURIComponent(id)}`,
    });

  return (
    <DocumentRecordDrawer
      type={ENTRY_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      propertyColumn
      saveInHeader={false}
      purpose={({ record }) =>
        // The short view says the note among its facts: not a second time under the number.
        !short && textOf(record.status) !== 'draft' && textOf(record.remarks) ? (
          <CutText text={textOf(record.remarks)} lines={1} />
        ) : (
          ''
        )
      }
      icon={iconOf(textOf(bundle?.record.purpose))}
      tone={toneOf(textOf(bundle?.record.purpose))}
      list={{ label: t('stockScreens.entry.title'), to: listTo }}
      recordHref={(other) =>
        `${ENTRY_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={({ record }) => textOf(record.number)}
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
          {textOf(current.record.status) === 'approved' &&
          textOf(current.record.transitStatus) ? (
            <TransitChip
              size='sm'
              label={
                short && textOf(current.record.transitStatus) === 'inTransit'
                  ? t('stockShort.view.onTheWay')
                  : undefined
              }
              status={textOf(current.record.transitStatus) as TransitStatus}
            />
          ) : null}
          {viewing &&
          textOf(current.record.status) === 'approved' &&
          textOf(current.record.purpose) === 'materialIssue' ? (
            <StatusBadge size='sm' tone='success'>
              {t('stockShort.view.issued')}
            </StatusBadge>
          ) : null}
          {viewing &&
          textOf(current.record.status) === 'approved' &&
          textOf(current.record.purpose) === 'materialReceipt' ? (
            <StatusBadge size='sm' tone='success'>
              {t('stockShort.view.receivedIn')}
            </StatusBadge>
          ) : null}
          {current.record.isOpening === true ? (
            <StatusBadge tone='neutral' size='sm'>
              {t('stockScreens.entry.openingBadge')}
            </StatusBadge>
          ) : null}
        </>
      )}
      // The badge above already says where the goods are: no second "Đã xác nhận".
      singleStatus={({ record }) =>
        short &&
        textOf(record.status) === 'approved' &&
        (textOf(record.purpose) === 'materialIssue' ||
          textOf(record.purpose) === 'materialReceipt' ||
          Boolean(textOf(record.transitStatus)))
      }
      blocks={[
        'quickActions',
        'progress',
        'approval',
        'assignments',
        'related',
        'owner',
      ]}
      comments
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
          // Rule 33: the first tab is named for the main content with its count.
          label: t('stockScreens.entry.lines.title'),
          count:
            typedLines(viewing ? undefined : edits?.draft.lines.items) ??
            (description && bundle
              ? draftOf(description, bundle.record).lines.items?.length
              : undefined),
          fields: [
            ...(description
              ? formFields(description).map((field) => field.name)
              : []),
            'lines',
          ],
          content: (page) => {
            pageRef.current = page;
            return (
              <InfoTab
                page={page}
                description={description}
                edits={edits}
                onEdit={setEdits}
                recordId={id}
              />
            );
          },
        },
        {
          value: 'stockLedger',
          label: t('stockScreens.ledger.tab'),
          count: ledger.ready ? ledger.rows.length : undefined,
          content: (page) => (
            <StockLedgerTab
              kind='entries'
              recordId={id}
              status={textOf(page.bundle.record.status)}
              version={0}
              dirty={dirty}
            />
          ),
        },
        {
          value: 'ledger',
          label: t('accountingDocument.ledger.tab'),
          hidden: noAccounting,
          content: (page) => (
            <LedgerTab
              type={ENTRY_KEY}
              recordId={id}
              status={textOf(page.bundle.record.status)}
              version={page.refreshKey}
              dirty={dirty}
            />
          ),
        },
        {
          value: 'links',
          label: viewing
            ? t('stockShort.view.documents')
            : t('stockScreens.entry.links.tab'),
          count: links.ready
            ? (links.source ? 1 : 0) + links.receipts.length
            : undefined,
          content: (page) => (
            <EntryLinksTab
              recordId={id}
              outgoing={textOf(page.bundle.record.outgoingStockEntry)}
              version={0}
            />
          ),
        },
      ]}
      stateActions={(page) => {
        const approved = textOf(page.bundle.record.status) === 'approved';
        const receivable =
          create &&
          approved &&
          page.bundle.record.addToTransit === true &&
          textOf(page.bundle.record.transitStatus) !== 'received';
        if (!approved) return null;
        return (
          <>
            <PrintButton
              target={{
                kind: 'document',
                type: ENTRY_KEY,
                ids: [id],
                fileName: textOf(page.bundle.record.number) || id,
              }}
              title={textOf(page.bundle.record.number) || id}
              label={t('stockScreens.entry.print')}
            />
            {receivable ? (
              <Button
                type='button'
                size='sm'
                className='pointer-coarse:h-11'
                onClick={goReceive}
              >
                <PackageCheck data-icon='inline-start' />
                {t('stockScreens.entry.receive')}
              </Button>
            ) : null}
          </>
        );
      }}
      submitGate={gate}
      frame='document'
      {...(noAccounting ? {} : { ledgerType: ENTRY_KEY })}
      dirtyCount={
        description && edits ? editedCells(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${ENTRY_KEY}`]}
      {...(viewing
        ? {
            shortView: true,
            propertyColumn: false,
            sideColumn: false,
            frame: 'record' as const,
            leftColumn: (current: RecordPageContextValue) => (
              <EntryViewLeft page={current} source={links.source} />
            ),
            headerPrintLabel: t('stockScreens.entry.print'),
            printPrimary: true,
            typeLabel: () =>
              `stockShort.titles.${textOf(bundle?.record.purpose) || 'materialReceipt'}`,
            stateActions: () => null,
            stateSteps: (current: RecordPageContextValue) =>
              create &&
              textOf(current.bundle.record.status) === 'approved' &&
              current.bundle.record.addToTransit === true &&
              textOf(current.bundle.record.transitStatus) !== 'received'
                ? [
                    {
                      key: 'receive',
                      label: t('stockScreens.entry.receive'),
                      icon: PackageCheck,
                      onSelect: goReceive,
                    },
                  ]
                : [],
          }
        : {})}
    />
  );
}

/** The clock as the head of a draft shows it. */
const clockNow = (): string =>
  new Date().toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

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

/** A stock entry's drawer over its list: the shared record page with the lines, the stock ledger, the entries and the links. */
export function EntryRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <EntryRecord key={id} id={id} />;
}
