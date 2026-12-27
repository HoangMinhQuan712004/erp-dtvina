import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import { focusDocField } from '#components/document-form/focus-field';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import type { SubmitGate } from '#components/approval/submit-actions';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import { withoutRecordTab } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { markOf, type ContentMark } from '#lib/content-mark';
import { useFeatureOff } from '#lib/features';

import { textOf } from '../../catalogs/form-model.js';
import { PAYMENT_PATH } from './paths.js';
import { useSalesDefaults } from '../selling/defaults.js';
import { PayFields } from './fields.js';
import { ReceiptViewLeft, ReceiptViewMain } from './receipt-view.js';
import {
  bodyOf,
  formOfDetail,
  refundBodyOf,
  missingOf,
  bankRefMissing,
  PAYMENT_ENTRY,
  type PayForm,
  type PaymentDetail,
} from './model.js';
import { PayChip } from './status.js';
import { usePayData } from './use-pay.js';

/** What the person changed of a draft, with the version of the record it was changed from. */
interface Edits {
  readonly stamp: string;
  readonly form: PayForm;
  /** Of the record as read when the typing began (`#lib/content-mark`). */
  readonly mark?: ContentMark;
}

function DraftTab({
  page,
  detail,
  companyCurrency,
  kept,
  onEdit,
  onData,
  problems,
  saveRef,
}: {
  readonly page: RecordPageContextValue;
  readonly detail: PaymentDetail;
  readonly companyCurrency: string;
  readonly kept: PayForm | undefined;
  readonly onEdit: (form: PayForm | undefined) => void;
  /** What the server says of the form on screen, for the save and the submit step. */
  readonly onData: (facts: {
    readonly foreign: boolean;
    readonly needRate: boolean;
  }) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly saveRef: () => void;
}): ReactElement {
  const stored = formOfDetail(detail, companyCurrency);
  const form = kept ?? stored;
  const data = usePayData(form, onEdit, { companyCurrency, active: true });
  const needRate = Boolean(data.open) && data.currency !== data.sourceCurrency;
  const { foreign } = data;
  useEffect(() => {
    onData({ foreign, needRate });
  }, [onData, foreign, needRate]);
  return (
    <div data-slot='payment-info-tab'>
      <PayFields
        form={form}
        data={data}
        onChange={onEdit}
        detail={detail}
        companyCurrency={companyCurrency}
        problems={problems}
        errors={Object.entries(problems).map(([field, label]) => ({
          field,
          label,
        }))}
        idPrefix='payment'
        bar={
          // After the first change, or while a refusal has something to show.
          kept || Object.keys(problems).length
            ? {
                edited: kept ? 1 : 0,
                busy: page.saving,
                pageSaves: true,
                onSave: saveRef,
                onDiscard: () => onEdit(undefined),
              }
            : undefined
        }
      />
    </div>
  );
}

function PaymentRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const submission = useSubmission();
  const noAccounting = useFeatureOff('accounting');
  const short = useFeatureOff('fullEntry');
  const { companyCurrency } = useSalesDefaults();
  const listTo = `${PAYMENT_PATH}${withoutRecordTab(search)}`;
  // One read with the page under it, so the record is known in the same render and nothing draws twice.
  const recordRead = useRecordRead(PAYMENT_ENTRY, id);
  const bundle = recordRead.data?.data;
  const status = textOf(bundle?.record.status);
  const stamp = textOf(bundle?.record.updatedAt);
  const read = useListData<{ data: PaymentDetail }>(
    `sales/receipts/${encodeURIComponent(id)}`,
    {
      keepPreviousData: true,
      remember: true,
      scopes: [`documents/${PAYMENT_ENTRY}`],
    },
  );
  const reload = read.reload;
  // The record changed (saved, approved, cancelled): its figures are read again.
  useEffect(() => {
    if (stamp) reload();
  }, [stamp, reload]);
  const detail = read.data?.data;
  const [edits, setEdits] = useState<Edits>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [facts, setFacts] = useState({
    foreign: false,
    needRate: false,
  });
  const form =
    edits && (edits.stamp === stamp || !stamp) ? edits.form : undefined;
  const stored = detail ? formOfDetail(detail, companyCurrency) : undefined;
  // A project of short forms opens a confirmed receipt or refund on its view.
  const viewing =
    short && Boolean(detail) && Boolean(status) && status !== 'draft';
  const dirty = Boolean(
    form && stored && JSON.stringify(form) !== JSON.stringify(stored),
  );

  const write = useCallback(
    async (next: PayForm): Promise<void> => {
      const missing = missingOf(next, facts.needRate);
      setProblems(
        Object.fromEntries(
          missing.map((name) => [name, t(`salesCollect.required.${name}`)]),
        ),
      );
      if (missing.length) throw new Error('missing');
      const refund = next.mode === 'refund';
      const json = refund
        ? refundBodyOf(next, {
            draft: true,
            id,
            companyCurrency,
            foreign: facts.foreign,
          })
        : bodyOf(next, {
            draft: true,
            id,
            companyCurrency,
            foreign: facts.foreign,
          });
      const mark = edits?.mark ?? markOf(bundle?.record);
      const path = refund ? 'sales/collect/refund' : 'sales/collect';
      try {
        const saved = await submission.run(
          { path, body: { ...json, mark } },
          (key, signal) =>
            api
              .request({
                path,
                method: 'POST',
                json: { ...json, ...(mark ? { mark } : {}) },
                headers: { 'Idempotency-Key': key },
                signal,
              })
              .then(() => true),
        );
        if (!saved) return;
      } catch (error) {
        settleSubmission(submission, error);
        const found = error as {
          reason?: string;
          metadata?: Record<string, unknown>;
        } | null;
        toaster.show({
          type: 'error',
          title: t(`docs.errors.${found?.reason ?? ''}`, {
            ...found?.metadata,
            defaultValue: t('salesCollect.screens.saveFirstFailed'),
          }),
        });
        throw error;
      }
      announceDataChange({ scopes: [`documents/${PAYMENT_ENTRY}`] });
    },
    [api, bundle, companyCurrency, edits, facts, id, submission, t, toaster],
  );
  const save = useCallback(async (): Promise<void> => {
    if (!form) return;
    await write(form);
    setEdits(undefined);
  }, [form, write]);

  // Before the submit step: the typed changes are saved first.
  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        const current = form ?? stored;
        if (current && bankRefMissing(current)) {
          setProblems({ referenceNo: t('salesCollect.required.referenceNo') });
          focusDocField('referenceNo', () => {});
          return;
        }
        if (current && dirty) {
          try {
            await write(current);
          } catch {
            return;
          }
          setEdits(undefined);
        }
        void go();
      })();
    },
    onError: (error) => {
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      if (!found?.reason?.startsWith('SALES_RECEIPT_')) return false;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found.reason}`, { ...found.metadata }),
      });
      return true;
    },
  };

  const paid = detail
    ? detail.kind === 'refund'
      ? detail.returns.length
      : detail.invoices.filter((one) => one.amount > 0).length ||
        detail.orders.length
    : undefined;
  return (
    <DocumentRecordDrawer
      type={PAYMENT_ENTRY}
      recordId={id}
      read={recordRead}
      width={short ? DRAWER_WIDTH.shortLines : DRAWER_WIDTH.invoice}
      propertyColumn={!viewing}
      {...(viewing
        ? {
            shortView: true,
            sideColumn: false,
            leftColumn: () =>
              detail ? (
                <ReceiptViewLeft
                  detail={detail}
                  companyCurrency={companyCurrency}
                />
              ) : null,
          }
        : {})}
      saveInHeader={false}
      icon={Banknote}
      tone='green'
      list={{ label: t('salesCollect.title'), to: listTo }}
      recordHref={(other) =>
        `${PAYMENT_PATH}/${encodeURIComponent(other)}${search}`
      }
      amendPath={`${PAYMENT_PATH}/new`}
      typeLabel={() =>
        viewing
          ? `shortForms.view.types.${detail?.kind === 'refund' ? 'refundPayment' : 'receipt'}`
          : 'salesCollect.eyebrow'
      }
      title={(current) => textOf(current.record.number)}
      badges={(current) => (
        <>
          <PayChip
            status={textOf(current.record.status)}
            refund={detail?.kind === 'refund'}
          />
        </>
      )}
      singleStatus={() => true}
      blocks={['quickActions', 'approval', 'assignments', 'owner']}
      comments
      createItems={() => []}
      tabs={[
        {
          value: 'info',
          label: t(
            detail?.kind === 'refund'
              ? 'salesCollect.tabReturns'
              : detail && !detail.invoices.length && detail.orders.length
                ? 'salesCollect.tabOrders'
                : viewing
                  ? 'shortForms.view.paidInvoices'
                  : 'salesCollect.tabInvoices',
          ),
          count: paid,
          content: (page) => {
            if (!detail) return <Skeleton className='h-40 w-full' />;
            if (viewing)
              return (
                <ReceiptViewMain
                  detail={detail}
                  companyCurrency={companyCurrency}
                />
              );
            return page.editable &&
              textOf(page.bundle.record.status) === 'draft' ? (
              <DraftTab
                page={page}
                detail={detail}
                companyCurrency={companyCurrency}
                kept={form}
                onEdit={(next) => {
                  setEdits(
                    next
                      ? {
                          stamp,
                          form: next,
                          mark: form ? edits?.mark : markOf(page.bundle.record),
                        }
                      : undefined,
                  );
                  setProblems({});
                }}
                onData={setFacts}
                problems={problems}
                saveRef={() => void page.save()}
              />
            ) : (
              <PayFields
                form={formOfDetail(detail, companyCurrency)}
                detail={detail}
                companyCurrency={companyCurrency}
                problems={{}}
                idPrefix='payment'
              />
            );
          },
        },
        {
          value: 'ledger',
          label: t('accountingDocument.ledger.tab'),
          hidden: noAccounting,
          content: (page) => (
            <LedgerTab
              type={PAYMENT_ENTRY}
              recordId={id}
              status={textOf(page.bundle.record.status)}
              version={page.refreshKey}
              dirty={dirty}
            />
          ),
        },
      ]}
      submitGate={gate}
      headerPrintLabel={
        status && status !== 'draft' && status !== 'cancelled'
          ? t('salesCollect.print')
          : undefined
      }
      fillActionsOnPhone
      // Nothing else is left to do with money already taken: printing leads.
      printPrimary
      frame={viewing ? 'record' : 'document'}
      {...(noAccounting ? {} : { ledgerType: PAYMENT_ENTRY })}
      dirtyCount={dirty ? 1 : 0}
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${PAYMENT_ENTRY}`]}
    />
  );
}

/** A customer payment's drawer over its list. */
export function PaymentRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <PaymentRecord key={id} id={id} />;
}
