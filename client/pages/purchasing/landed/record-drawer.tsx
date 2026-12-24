import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Split } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useParams } from 'react-router';

import { LedgerTab } from '#components/accounting-document/ledger-tab';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../catalogs/errors.js';
import { textOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { StockLedgerTab } from '../../stock/ledger-tab.js';
import { useStockLedgerRows } from '../../stock/ledger-rows.js';
import { PurchaseLinksTab } from '../links-tab.js';
import { editedCells, relatedDocuments } from '../model.js';
import { LandedForm } from './form.js';
import {
  draftOfLanded,
  isEditable,
  landedBody,
  LANDED_KEY,
  LANDED_PATH,
  onScreen,
  typedCharges,
  type Checks,
} from './model.js';
import { LandedChip } from './status.js';
import { LandedDetails } from './view.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

const changed = (base: CatalogDraft, draft: CatalogDraft): boolean =>
  JSON.stringify(landedBody(base)) !== JSON.stringify(landedBody(draft));

function InfoTab({
  page,
  checks,
  edits,
  onEdit,
  id,
  gate,
}: {
  readonly page: RecordPageContextValue;
  readonly checks: Checks | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly id: string;
  readonly gate: SubmitGate;
}): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const phone = useIsMobile();
  // On a phone a draft's "Xác nhận" sits in the form's bottom bar beside "Lưu nháp" (mock `phan-bo-chi-phi-nhap-390`).
  const step = useSubmitStep({
    type: LANDED_KEY,
    recordId: id,
    gate,
    onChanged: page.reload,
  });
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
  if (!isEditable(textOf(record.status))) {
    const refs = page.bundle.refs?.catalogs?.supplier;
    return (
      <div data-slot='purchase-landed-info-tab'>
        <LandedDetails
          record={record}
          checks={checks}
          supplierName={(supplier) => String(refs?.[supplier]?.name ?? '')}
        />
      </div>
    );
  }
  const stamp = textOf(record.updatedAt);
  const stored = draftOfLanded(record);
  const kept =
    edits && (edits.stamp === stamp || changed(edits.base, edits.draft))
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  return (
    <div ref={rootRef} data-slot='purchase-landed-info-tab'>
      <LandedForm
        draft={draft}
        voucherId={id}
        supplierName={(supplier) =>
          String(page.bundle.refs?.catalogs?.supplier?.[supplier]?.name ?? '')
        }
        onChange={
          page.editable
            ? (next) => {
                onEdit({
                  stamp: kept?.stamp ?? stamp,
                  base: kept?.base ?? stored,
                  draft: next,
                });
                if (Object.keys(page.errors).length) page.replaceErrors({});
              }
            : undefined
        }
        problems={page.errors}
        idPrefix='purchase-landed'
        bar={
          page.editable
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, draft),
                pageSaves: true,
                send:
                  phone && step?.canSubmit
                    ? {
                        label: step.label,
                        disabled: step.busy,
                        onSelect: step.send,
                      }
                    : undefined,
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

/** "Chứng từ" of a voucher: the receipts and invoices it shares into and the invoices its charges came from. */
function LandedLinksTab({
  bundle,
}: {
  readonly bundle: RecordPageBundle;
}): ReactElement {
  const record = bundle.record;
  const lines = (record.lines ?? {}) as Record<
    string,
    Record<string, unknown>[] | undefined
  >;
  const seen = new Set<string>();
  const made = [
    ...(lines.receipts ?? []).map((row) => ({
      type: textOf(row.receiptType),
      typeTitle:
        row.receiptType === 'purchaseInvoice'
          ? 'accountingInvoice.purchase.title'
          : 'purchasingDocs.receipt.title',
      id: textOf(row.receiptId),
      number: textOf(row.receiptNumber),
    })),
    ...(lines.charges ?? [])
      .filter((row) => textOf(row.purchaseInvoice))
      .map((row) => ({
        type: 'purchaseInvoice',
        typeTitle: 'accountingInvoice.purchase.title',
        id: textOf(row.purchaseInvoice),
        number: textOf(row.invoiceNumber),
      })),
  ].filter((row) => {
    const key = `${row.type}:${row.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return (
    <PurchaseLinksTab
      bundle={{
        ...bundle,
        related: {
          ...bundle.related,
          ancestors:
            made as unknown as RecordPageBundle['related']['ancestors'],
          descendants: bundle.related.descendants,
        },
      }}
    />
  );
}

function LandedRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${LANDED_KEY}`,
  );
  const description = useVisibleDescription(LANDED_KEY, described.data?.data);
  const noAccounting = useFeatureOff('accounting');
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const status = textOf(bundle?.record.status);
  // Without the "Giá" group the stock and ledger tabs would show nothing but zeros and amounts: they stay away.
  const priced = bundle ? bundle.record.totalToStock !== undefined : true;
  const checks = useListData<{ data: Checks }>(
    `purchasing/landedCosts/${encodeURIComponent(id)}/checks`,
    {
      keepPreviousData: true,
      scopes: [`documents/${LANDED_KEY}`, 'documents/purchaseReceipt'],
    },
  );
  // A step of the approval process reads the record again but announces nothing: read the checks with it.
  const seenStatusRef = useRef('');
  const reload = checks.reload;
  useEffect(() => {
    if (seenStatusRef.current && seenStatusRef.current !== status) reload();
    seenStatusRef.current = status;
  }, [reload, status]);
  const ledger = useStockLedgerRows(
    'landed',
    id,
    status,
    0,
    Boolean(bundle) && status !== 'draft' && status !== '',
  );
  const dirty =
    edits !== undefined &&
    isEditable(status) &&
    changed(edits.base, edits.draft);

  const save = useCallback(async () => {
    if (!edits) return;
    const body = landedBody(edits.draft);
    const path = recordPath(LANDED_KEY, id);
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: {
              ...body,
              ...(edits.base.mark ? { mark: edits.base.mark } : {}),
            },
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!saved) return;
    } catch (error) {
      settleSubmission(submission, error);
      const failed = onScreen(problems.server(error, edits.draft), edits.draft);
      throw Object.keys(failed).length ? invalidForm(failed, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${LANDED_KEY}`] });
  }, [api, edits, id, problems, submission]);

  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        if (dirty) {
          try {
            await save();
          } catch {
            toaster.show({
              type: 'error',
              title: t('purchasingScreens.saveFirstFailed'),
            });
            return;
          }
        }
        void go();
      })();
    },
    onError: (error) => {
      const page = pageRef.current;
      if (!page || !bundle) return false;
      const draft = edits?.draft ?? draftOfLanded(bundle.record);
      const shown = onScreen(problems.server(error, draft), draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  const listTo = `${LANDED_PATH}${withoutRecordTab(search)}`;
  const count = isEditable(status)
    ? edits
      ? typedCharges(edits.draft).length
      : (bundle?.record.lines as { charges?: readonly unknown[] } | undefined)
          ?.charges?.length
    : (bundle?.record.lines as { charges?: readonly unknown[] } | undefined)
        ?.charges?.length;

  return (
    <DocumentRecordDrawer
      key={id}
      type={LANDED_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      propertyColumn
      saveInHeader={false}
      icon={Split}
      tone='amber'
      list={{ label: t('purchasingLanded.title'), to: listTo }}
      recordHref={(other) =>
        `${LANDED_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={(current) => textOf(current.record.number)}
      typeLabel='purchasingLanded.kind'
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
          <LandedChip status={textOf(current.record.status)} />
        </>
      )}
      singleStatus={() => true}
      blocks={[
        'quickActions',
        'approval',
        'assignments',
        'owner',
      ]}
      comments
      createItems={() => []}
      copyable={false}
      fieldLabel={(name) =>
        t(`purchasingLanded.fields.${name}`, {
          defaultValue: t(`documents.columns.${name}`, { defaultValue: name }),
        })
      }
      tabs={[
        {
          value: 'info',
          label: t('purchasingLanded.tabs.charges'),
          count,
          fields: [
            'postingDate',
            'distributeBy',
            'remarks',
            'cashConfirmed',
            'lines',
          ],
          content: (page) => {
            pageRef.current = page;
            if (!bundle && !checks.data)
              return <Skeleton className='h-40 w-full' />;
            return (
              <InfoTab
                page={page}
                checks={checks.data?.data}
                edits={edits}
                onEdit={setEdits}
                id={id}
                gate={gate}
              />
            );
          },
        },
        {
          value: 'stockLedger',
          label: t('stockScreens.ledger.tab'),
          hidden:
            !priced ||
            status === 'draft' ||
            status === '' ||
            isEditable(status),
          count: ledger.ready ? ledger.rows.length : undefined,
          content: (page) => (
            <StockLedgerTab
              kind='landed'
              recordId={id}
              status={textOf(page.bundle.record.status)}
              version={page.refreshKey}
            />
          ),
        },
        {
          value: 'ledger',
          label: t('accountingDocument.ledger.tab'),
          hidden: noAccounting || !priced,
          content: (page) => (
            <LedgerTab
              type={LANDED_KEY}
              recordId={id}
              status={textOf(page.bundle.record.status)}
              version={page.refreshKey}
              dirty={dirty}
            />
          ),
        },
        {
          value: 'links',
          label: t('purchasingScreens.links.tab'),
          count: bundle
            ? relatedDocuments(bundle).length + countOf(bundle)
            : undefined,
          content: (page) => <LandedLinksTab bundle={page.bundle} />,
        },
      ]}
      submitGate={gate}
      submitInBarOnPhone
      fillActionsOnPhone
      frame='document'
      {...(noAccounting || !priced ? {} : { ledgerType: LANDED_KEY })}
      dirtyCount={edits ? editedCells(edits.base, edits.draft) : 0}
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${LANDED_KEY}`]}
    />
  );
}

/** The receipts and invoices a voucher names, once each. */
function countOf(bundle: RecordPageBundle): number {
  const lines = (bundle.record.lines ?? {}) as Record<
    string,
    Record<string, unknown>[] | undefined
  >;
  const keys = new Set<string>();
  for (const row of lines.receipts ?? [])
    keys.add(`${textOf(row.receiptType)}:${textOf(row.receiptId)}`);
  for (const row of lines.charges ?? [])
    if (textOf(row.purchaseInvoice))
      keys.add(`purchaseInvoice:${textOf(row.purchaseInvoice)}`);
  return keys.size;
}

/** A voucher's drawer over its list. */
export function LandedRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <LandedRecord key={id} id={id} />;
}
