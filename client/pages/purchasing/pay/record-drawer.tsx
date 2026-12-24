import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import { focusDocField } from '#components/document-form/focus-field';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { markOf, type ContentMark } from '#lib/content-mark';
import { useFeatureOff } from '#lib/features';

import { textOf } from '../../catalogs/form-model.js';
import { PAYMENT_PATH } from '../config.js';
import { usePurchaseDefaults } from '../shared-hooks.js';
import { PayEditForm } from './edit-form.js';
import { PayFields } from './fields.js';
import {
  bodyOf,
  formOfDetail,
  missingOf,
  bankRefMissing,
  PAYMENT_ENTRY,
  sameForm,
  type PayForm,
  type PaymentDetail,
} from './model.js';
import { PayViewLeft, PayViewMain } from './pay-view.js';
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
  gate,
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
    readonly cashLoses: boolean;
  }) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly saveRef: () => void;
  readonly gate: SubmitGate;
}): ReactElement {
  const { t } = useTranslation();
  const step = useSubmitStep({
    type: PAYMENT_ENTRY,
    recordId: textOf(page.bundle.record.id),
    gate,
    onChanged: page.reload,
  });
  const stored = formOfDetail(detail, companyCurrency);
  const form = kept ?? stored;
  const data = usePayData(form, onEdit, {
    companyCurrency,
    active: true,
    keepSource: true,
  });
  const cashLoses =
    form.source === 'cash' && Boolean(data.preview?.cashWarning);
  const needRate = Boolean(data.open) && data.currency !== data.sourceCurrency;
  const { foreign } = data;
  useEffect(() => {
    onData({ foreign, needRate, cashLoses });
  }, [onData, foreign, needRate, cashLoses]);
  return (
    // Marked as a document frame: the record page then gives the tab no padding, and the form fills it exactly.
    <div data-slot='document-frame'>
      <PayEditForm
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
        inRecord
        bar={{
          busy: page.saving,
          pageSaves: true,
          onSave: saveRef,
          onDiscard: () => onEdit(undefined),
          send: step?.canSubmit
            ? {
                label: cashLoses
                  ? t('purchasingPay.payCashAnyway')
                  : step.label,
                disabled: step.busy,
                weak: cashLoses,
                onSelect: step.send,
              }
            : undefined,
        }}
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

function PaymentRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const submission = useSubmission();
  const noAccounting = useFeatureOff('accounting');
  const shortEntry = useFeatureOff('fullEntry');
  const { companyCurrency } = usePurchaseDefaults();
  const listTo = `${PAYMENT_PATH}${withoutRecordTab(search)}`;
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const status = textOf(bundle?.record.status);
  const stamp = textOf(bundle?.record.updatedAt);
  const read = useListData<{ data: PaymentDetail }>(
    `purchasing/payments/${encodeURIComponent(id)}`,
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
    cashLoses: false,
  });
  const form =
    edits && (edits.stamp === stamp || !stamp) ? edits.form : undefined;
  const stored = detail ? formOfDetail(detail, companyCurrency) : undefined;
  const dirty = Boolean(form && stored && !sameForm(form, stored));
  // A project of short forms opens a confirmed payment on its view.
  const viewing =
    shortEntry && Boolean(detail) && Boolean(status) && status !== 'draft';

  const write = useCallback(
    async (next: PayForm, confirmCash: boolean): Promise<void> => {
      const missing = missingOf(next, facts.needRate);
      setProblems(
        Object.fromEntries(
          missing.map((name) => [name, t(`purchasingPay.required.${name}`)]),
        ),
      );
      if (missing.length) throw new Error('missing');
      const json = bodyOf(next, {
        draft: true,
        id,
        confirmCash,
        companyCurrency,
        foreign: facts.foreign,
      });
      const mark = edits?.mark ?? markOf(bundle?.record);
      const path = 'purchasing/pay';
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
            defaultValue: t('purchasingScreens.saveFirstFailed'),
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
    await write(form, false);
    setEdits(undefined);
  }, [form, write]);

  // Before the submit step: the typed changes are saved, and cash that loses the deduction is accepted by pressing
  // "Vẫn trả tiền mặt", which is written on the payment.
  const warned = facts.cashLoses || Boolean(detail?.cashWarning && !form);
  const gate: SubmitGate = {
    ...(warned ? { warningLabel: t('purchasingPay.payCashAnyway') } : {}),
    before: (go) => {
      void (async () => {
        const current = form ?? stored;
        if (current && bankRefMissing(current)) {
          setProblems({ referenceNo: t('purchasingPay.required.referenceNo') });
          focusDocField('referenceNo', () => {});
          return;
        }
        if (current && (dirty || (warned && !detail?.confirmedCash))) {
          try {
            await write(current, warned);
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
      if (!found?.reason?.startsWith('PURCHASING_')) return false;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found.reason}`, { ...found.metadata }),
      });
      return true;
    },
  };

  const paid = detail
    ? detail.invoices.filter((one) => one.amount > 0).length ||
      detail.orders.length
    : undefined;
  return (
    <DocumentRecordDrawer
      type={PAYMENT_ENTRY}
      recordId={id}
      width={shortEntry ? DRAWER_WIDTH.shortLines : DRAWER_WIDTH.invoice}
      propertyColumn={!viewing}
      {...(viewing
        ? {
            shortView: true,
            sideColumn: false,
            leftColumn: () => (
              <PayViewLeft detail={detail!} companyCurrency={companyCurrency} />
            ),
          }
        : {})}
      saveInHeader={false}
      icon={Banknote}
      tone='green'
      list={{ label: t('purchasingPay.title'), to: listTo }}
      recordHref={(other) =>
        `${PAYMENT_PATH}/${encodeURIComponent(other)}${search}`
      }
      amendPath={`${PAYMENT_PATH}/new`}
      typeLabel={() =>
        viewing
          ? 'shortForms.view.types.purchasePayment'
          : 'purchasingPay.eyebrow'
      }
      title={(current) => textOf(current.record.number)}
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
          <PayChip status={textOf(current.record.status)} />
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
            detail && !detail.invoices.length && detail.orders.length
              ? 'purchasingPay.tabOrders'
              : viewing
                ? 'shortForms.purchaseView.paidInvoicesTab'
                : 'purchasingPay.tabInvoices',
          ),
          count: paid,
          content: (page) => {
            if (!detail) return <Skeleton className='h-40 w-full' />;
            if (viewing)
              return (
                <PayViewMain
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
                gate={gate}
              />
            ) : (
              <PayFields detail={detail} companyCurrency={companyCurrency} />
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
      // A draft's "Xác nhận" stands in the form's own foot, at every width.
      submitInBarOnPhone={status === 'draft'}
      submitInBar={status === 'draft'}
      headerPrintLabel={
        status && status !== 'draft' && status !== 'cancelled'
          ? t('purchasingPay.print')
          : undefined
      }
      printPrimary={viewing}
      fillActionsOnPhone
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

/** A supplier payment's drawer over its list. */
export function PaymentRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <PaymentRecord key={id} id={id} />;
}
