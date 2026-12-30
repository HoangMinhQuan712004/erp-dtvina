import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Calculator, FileText } from 'lucide-react';
import { useCallback, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import { DatePicker } from '#components/date-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { ConfirmDialog, FormField } from '#components/overlay';
import type { RecordPageContextValue } from '#components/record-page/context';
import { recordPath, withoutRecordTab } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { useVisibleDescription } from '#lib/visible-type';

import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import {
  invalidForm,
  useFormProblems,
} from '../../../pages/catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formatAmount,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../../pages/catalogs/form-model.js';
import { editedCells } from '../../../pages/stock/entry/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  COSTING,
  costingHref,
  COSTINGS_PATH,
  numberOf,
  rowOf,
  type CostGroup,
  type Suggestion,
} from './model.js';
import { QuoteDialog } from './quote-dialog.js';
import { CostSheet } from './sheet.js';
import { CostQuotations, CostTotals } from './totals.js';
import { useReason } from './use-reason.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

function CostingTab({
  page,
  description,
  priced,
  edits,
  onEdit,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription;
  readonly priced: boolean;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const reason = useReason();
  const [asking, setAsking] = useState<CostGroup>();
  const [suggesting, setSuggesting] = useState(false);
  const record = page.bundle.record;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const rows = draft.lines.items ?? [];
  const lot = numberOf(draft.values.lot);
  // Who may not see the money does not write the lines either: a line without its price would lose it.
  const readOnly = !page.editable || !priced;

  const change = (next: CatalogDraft): void => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    if (Object.keys(page.errors).length) page.replaceErrors({});
  };
  const set = (name: string, value: string): void =>
    change({ ...draft, values: { ...draft.values, [name]: value } });
  const setRows = (items: CatalogDraft['lines'][string]): void =>
    change({ ...draft, lines: { ...draft.lines, items } });

  async function suggest(group: CostGroup): Promise<void> {
    setAsking(undefined);
    setSuggesting(true);
    try {
      const { data } = await api.request<{ data: Suggestion }>({
        path: 'dtv/costing/suggest',
        method: 'POST',
        json: { itemId: draft.values.itemId },
      });
      setRows([
        ...rows.filter((row) => row.values.group !== group),
        ...data.lines
          .filter((line) => line.group === group)
          .map((line, index) =>
            rowOf(line, `suggested-${Date.now()}-${index}`),
          ),
      ]);
    } catch (error) {
      toaster.show({ type: 'error', title: reason(error) });
    } finally {
      setSuggesting(false);
    }
  }

  const word = (name: string): string => t(`dtvCosting.fields.${name}`);
  const itemName = textOf(
    page.bundle.refs?.catalogs?.item?.[draft.values.itemId ?? '']?.name,
  );
  return (
    <div className='@container' data-slot='dtv-costing-tab'>
      <div className='grid items-start gap-6 @min-[60rem]:grid-cols-[minmax(0,1fr)_18rem]'>
        <div className='flex min-w-0 flex-col gap-6'>
          {readOnly ? (
            <dl className='grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm'>
              {(
                [
                  ['name', draft.values.name],
                  ['itemId', itemName],
                  ['postingDate', dayText(draft.values.postingDate ?? '')],
                  ['lot', formatAmount(draft.values.lot ?? '', i18n.language)],
                  ['note', draft.values.note],
                ] as const
              ).map(([name, value]) =>
                value ? (
                  <div key={name} className='contents'>
                    <dt className='text-muted-foreground'>{word(name)}</dt>
                    <dd>{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          ) : (
            <div className='grid gap-4 @min-[36rem]:grid-cols-2'>
              <FormField
                id='dtv-costing-name'
                label={word('name')}
                required
                error={page.errors.name}
              >
                <Input
                  id='dtv-costing-name'
                  value={draft.values.name ?? ''}
                  maxLength={255}
                  onChange={(event) => set('name', event.target.value)}
                />
              </FormField>
              <div className='flex flex-col gap-1.5 text-sm'>
                <span className='text-[13px] leading-5 font-medium'>
                  {word('itemId')}
                </span>
                <span className='py-1.5'>{itemName}</span>
              </div>
              <FormField
                id='dtv-costing-date'
                label={word('postingDate')}
                required
                error={page.errors.postingDate}
              >
                <DatePicker
                  id='dtv-costing-date'
                  label={word('postingDate')}
                  value={draft.values.postingDate ?? ''}
                  onChange={(value) => set('postingDate', value)}
                  clearable={false}
                  className='w-full'
                />
              </FormField>
              <FormField
                id='dtv-costing-lot'
                label={word('lot')}
                error={page.errors.lot}
              >
                <NumberCell
                  id='dtv-costing-lot'
                  label={word('lot')}
                  unit='number'
                  value={draft.values.lot ?? ''}
                  invalid={Boolean(page.errors.lot)}
                  onChange={(value) => set('lot', value)}
                />
              </FormField>
              <FormField
                id='dtv-costing-note'
                label={word('note')}
                error={page.errors.note}
                className='@min-[36rem]:col-span-2'
              >
                <Input
                  id='dtv-costing-note'
                  value={draft.values.note ?? ''}
                  onChange={(event) => set('note', event.target.value)}
                />
              </FormField>
            </div>
          )}
          <CostSheet
            rows={rows}
            onChange={setRows}
            onSuggest={(group) =>
              rows.some((row) => row.values.group === group)
                ? setAsking(group)
                : void suggest(group)
            }
            suggesting={suggesting}
            readOnly={readOnly}
            priced={priced}
            errors={page.errors}
            refs={page.bundle.refs?.catalogs}
          />
        </div>
        {priced ? (
          <aside className='flex flex-col gap-4 @min-[60rem]:sticky @min-[60rem]:top-4'>
            <CostTotals rows={rows} lot={lot} />
            <CostQuotations costingId={textOf(record.id)} />
          </aside>
        ) : null}
      </div>
      <ConfirmDialog
        open={asking !== undefined}
        onClose={() => setAsking(undefined)}
        tone='neutral'
        title={t('dtvCosting.suggest.ask')}
        description={t('dtvCosting.suggest.replaces', {
          group: asking ? t(`dtvCosting.groups.${asking}`) : '',
        })}
        confirmLabel={t('dtvCosting.suggest.replace')}
        onConfirm={() => asking && void suggest(asking)}
      />
    </div>
  );
}

function CostingRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${COSTING}`,
  );
  const description = useVisibleDescription(COSTING, described.data?.data);
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const canQuote = useDocumentCan('quotation', 'create').can;
  const [edits, setEdits] = useState<Edits>();
  const [quoting, setQuoting] = useState(false);
  const recordRead = useRecordRead(COSTING, id);
  const record = recordRead.data?.data.record;
  const priced =
    description?.lines[0]?.fields.some((field) => field.name === 'price') ??
    false;
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(description, edits.draft, (field) => t(field.title)),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(COSTING, id);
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
      const shown = problems.server(error, edits.draft);
      throw Object.keys(shown).length ? invalidForm(shown, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${COSTING}`] });
  }, [api, description, edits, id, problems, submission, t]);

  return (
    <>
      <DocumentRecordDrawer
        type={COSTING}
        recordId={id}
        read={recordRead}
        width={DRAWER_WIDTH.shortLines}
        icon={Calculator}
        list={{
          label: t('dtvCosting.title'),
          to: `${COSTINGS_PATH}${withoutRecordTab(search)}`,
        }}
        recordHref={(other) => `${costingHref(other)}${search}`}
        title={(bundle) => textOf(bundle.record.number)}
        purpose={(bundle) => textOf(bundle.record.name)}
        blocks={['quickActions', 'approval', 'assignments', 'related', 'owner']}
        comments
        sideColumn={false}
        secondaryActions={() =>
          priced && canQuote && record && record.status !== 'cancelled' ? (
            <Button
              variant='outline'
              // The price is made of what is saved.
              disabled={dirty || !(numberOf(record.unitCost) > 0)}
              title={
                dirty
                  ? t('dtvCosting.quote.saveFirst')
                  : numberOf(record.unitCost) > 0
                    ? undefined
                    : t('docs.errors.ACCOUNTING_DTV_COSTING_ZERO')
              }
              onClick={() => setQuoting(true)}
            >
              <FileText aria-hidden />
              {t('dtvCosting.quote.title')}
            </Button>
          ) : null
        }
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
            label: t('dtvCosting.sheet'),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            content: (page) =>
              description ? (
                <CostingTab
                  page={page}
                  description={description}
                  priced={priced}
                  edits={edits}
                  onEdit={setEdits}
                />
              ) : (
                <Skeleton className='h-40 w-full' />
              ),
          },
        ]}
        dirtyCount={edits ? editedCells(edits.base, edits.draft) : 0}
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${COSTING}`]}
      />
      {quoting && record ? (
        <QuoteDialog
          costingId={id}
          productName={textOf(
            recordRead.data?.data.refs?.catalogs?.item?.[textOf(record.itemId)]
              ?.name,
          )}
          unitCost={numberOf(record.unitCost)}
          lot={numberOf(record.lot)}
          onClose={() => setQuoting(false)}
        />
      ) : null}
    </>
  );
}

export default function CostingRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <CostingRecord key={id} id={id} />;
}
