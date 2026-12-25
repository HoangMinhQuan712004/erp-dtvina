import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardCheck } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useParams } from 'react-router';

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
import { Skeleton } from '#components/ui/skeleton';
import type { SubmitGate } from '#components/approval/submit-actions';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';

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
import { COUNT_KEY, COUNT_PATH } from '../voucher-config.js';
import { StatusBadge } from '#components/status-badge';
import { PrintButton } from '#components/print/print-button';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { useStockLedgerRows } from '../ledger-rows.js';
import { StockLedgerTab } from '../ledger-tab.js';
import { useCatalogRows } from '../catalog-rows.js';
import { CountFields } from './fields.js';
import { CountViewLeft, CountViewMain } from './view.js';
import { editedCells, openingUsedProblems } from './model.js';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

/** A line of a saved count whose stock moved since (`stock/reconciliations/:id/bookChanges`). */
interface MovedBook {
  readonly itemName: string;
  readonly from: number;
  readonly to: number;
}

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/** The form's own checks run on the page's names of the fields (`problemsOf`); a stock count has no rule beyond the required cells. */
const HEAD_RULES = {
  key: COUNT_KEY,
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
  const warehouses = useCatalogRows('warehouse');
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
  const short = useFeatureOff('fullEntry');
  const record = page.bundle.record;
  if (!description) return <Skeleton className='h-40 w-full' />;
  if (short && textOf(record.status) !== 'draft')
    return <CountViewMain page={page} description={description} />;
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
  const facts: DocMetaItem[] = [
    {
      key: 'purpose',
      label: t('stockVouchers.stockReconciliation.fields.purpose'),
      value: t(`stockVouchers.options.purpose.${textOf(record.purpose)}`, {
        defaultValue: textOf(record.purpose),
      }),
      strong: true,
    },
    {
      key: 'date',
      label: t('stockScreens.count.fields.countedAt'),
      value:
        `${dayText(textOf(record.postingDate))} ${textOf(record.postingTime).slice(0, 5)}`.trim(),
    },
    {
      key: 'warehouse',
      label: t('stockVouchers.stockReconciliation.fields.setWarehouse'),
      value: warehouses.name(record.setWarehouse),
    },
  ];
  return (
    <div ref={rootRef} data-slot='stock-count-info-tab'>
      <CountFields
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='stock-count'
        status={status}
        recordId={recordId}
        facts={facts}
        cancelledNote={t('stockScreens.count.cancelled')}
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

function CountRecord({ id }: { readonly id: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${COUNT_KEY}`,
  );
  const description = useVisibleDescription(COUNT_KEY, described.data?.data);
  const noAccounting = useFeatureOff('accounting');
  const short = useFeatureOff('fullEntry');
  const listTo = `${COUNT_PATH}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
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
    const path = recordPath(COUNT_KEY, id);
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
    announceDataChange({ scopes: [`documents/${COUNT_KEY}`] });
  }, [api, description, edits, id, problems, submission, t]);

  /**
   * Stock may have moved since the draft was saved (another count, a delivery): the new figures are written into the
   * draft and said, and nothing is confirmed until the person presses again.
   */
  const refreshBook = async (): Promise<boolean> => {
    const { data: moved } = await api.request<{ data: readonly MovedBook[] }>({
      path: `stock/reconciliations/${encodeURIComponent(id)}/bookChanges`,
    });
    if (dirty) await save();
    if (!moved.length || !description || !bundle) return false;
    if (!dirty) {
      // Sending the lines again makes the server read the books afresh.
      const stored = draftOf(description, bundle.record);
      const body = changesOf(
        description,
        { ...stored, lines: { ...stored.lines, items: [] } },
        stored,
      );
      const path = recordPath(COUNT_KEY, id);
      await submission.run({ path, body, moved }, (key, signal) =>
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
    }
    const figure = new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 6,
    });
    toaster.show({
      type: 'warning',
      title: t('stockScreens.count.errors.bookMoved'),
      description: moved
        .map(
          (line) =>
            `${line.itemName}: ${figure.format(line.from)} → ${figure.format(line.to)}`,
        )
        .join('; '),
      duration: 15_000,
    });
    announceDataChange({ scopes: [`documents/${COUNT_KEY}`] });
    return true;
  };

  /** "Xác nhận": the draft is saved first, then the server posts it; a refusal (stock short, a frozen day) is shown at its cell. */
  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        try {
          if (await refreshBook()) return;
        } catch (error) {
          settleSubmission(submission, error);
          toaster.show({
            type: 'error',
            title: t('stockScreens.entry.saveFirstFailed'),
          });
          return;
        }
        void go();
      })();
    },
    onError: (error) => {
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const draft = edits?.draft ?? draftOf(description, bundle.record);
      const shown = openingUsedProblems(
        error,
        problems.server(error, draft),
        (values) => t('stockScreens.count.errors.openingUsed', values),
        dayText,
      );
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  const ledger = useStockLedgerRows(
    'reconciliations',
    id,
    textOf(bundle?.record.status),
    0,
    Boolean(bundle) &&
      (textOf(bundle?.record.status) !== 'draft' ||
        textOf(bundle?.record.purpose) === 'openingStock'),
  );

  // An opening stock on a pair that already moved says so at its line as soon as the draft is saved, not at "Xác nhận": the preview
  // of the draft answers with the refusal (the item, the warehouse and the first day of movement).
  const refusal = ledger.refusal;
  useEffect(() => {
    if (
      !bundle ||
      !description ||
      dirty ||
      textOf(bundle.record.status) !== 'draft' ||
      refusal?.reason !== 'ACCOUNTING_STOCK_COUNT_OPENING_USED'
    )
      return;
    const error = new ApiClientError(refusal.message ?? '', {
      status: 400,
      reason: refusal.reason,
      method: 'GET',
      url: '',
      payload: {
        error: {
          metadata: refusal.metadata,
          fieldViolations: refusal.field
            ? [{ field: refusal.field, description: refusal.message ?? '' }]
            : [],
        },
      },
    });
    const shown = openingUsedProblems(
      error,
      problems.server(
        error,
        edits?.draft ?? draftOf(description, bundle.record),
      ),
      (values) => t('stockScreens.count.errors.openingUsed', values),
      dayText,
    );
    if (Object.keys(shown).length) pageRef.current?.replaceErrors(shown);
  }, [bundle, description, dirty, edits?.draft, problems, refusal, t]);

  const status = textOf(bundle?.record.status);
  // A count that is no longer a draft opens on its view (de-bai-man-xem.md).
  const viewing = short && Boolean(status) && status !== 'draft';

  return (
    <DocumentRecordDrawer
      type={COUNT_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      propertyColumn
      saveInHeader={false}
      purpose={({ record }) =>
        textOf(record.status) !== 'draft' && textOf(record.remarks) ? (
          <CutText text={textOf(record.remarks)} lines={1} />
        ) : (
          ''
        )
      }
      icon={ClipboardCheck}
      list={{ label: t('stockScreens.count.title'), to: listTo }}
      recordHref={(other) =>
        `${COUNT_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={({ record }) => textOf(record.number)}
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
          {viewing && booked(current.record) ? (
            <StatusBadge size='sm' tone='success'>
              {t('stockShort.view.booked')}
            </StatusBadge>
          ) : null}
        </>
      )}
      singleStatus={({ record }) => short && booked(record)}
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
          label: viewing
            ? t('stockShort.view.counted')
            : t('stockScreens.count.lines.title'),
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
              kind='reconciliations'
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
              type={COUNT_KEY}
              recordId={id}
              status={textOf(page.bundle.record.status)}
              version={page.refreshKey}
              dirty={dirty}
            />
          ),
        },
      ]}
      stateActions={(page) =>
        textOf(page.bundle.record.status) === 'approved' ? (
          <PrintButton
            target={{
              kind: 'document',
              type: COUNT_KEY,
              ids: [id],
              fileName: textOf(page.bundle.record.number) || id,
            }}
            title={textOf(page.bundle.record.number) || id}
            label={t('stockScreens.count.print')}
          />
        ) : null
      }
      submitGate={gate}
      frame='document'
      {...(noAccounting ? {} : { ledgerType: COUNT_KEY })}
      dirtyCount={
        description && edits ? editedCells(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${COUNT_KEY}`]}
      {...(viewing
        ? {
            shortView: true,
            propertyColumn: false,
            sideColumn: false,
            frame: 'record' as const,
            leftColumn: (current: RecordPageContextValue) => (
              <CountViewLeft page={current} description={description} />
            ),
            headerPrintLabel: t('print.button'),
            printPrimary: true,
            typeLabel: () =>
              textOf(bundle?.record.purpose) === 'openingStock'
                ? 'stockShort.count.titles.opening'
                : 'stockShort.count.titles.count',
            stateActions: () => null,
          }
        : {})}
    />
  );
}

/** A confirmed count has adjusted the books; opening stock only says it is confirmed. */
const booked = (record: Readonly<Record<string, unknown>>): boolean =>
  textOf(record.status) === 'approved' &&
  textOf(record.purpose) !== 'openingStock';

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

/** A stock count's drawer over its list: the counting table, the stock ledger and the entries. */
export function CountRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <CountRecord key={id} id={id} />;
}
