import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Camera, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { ChoiceCombobox } from '#components/choice-combobox';
import { DatePicker } from '#components/date-picker';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { FormField } from '#components/overlay';
import { MAX_ITEMS } from '#components/record-page/comment-upload';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { refusalData } from '#lib/refusal-metadata';

import { today } from '../../../pages/accounting/invoices/draft.js';
import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { useSendAfterSave } from '../../../pages/stock/use-send.js';
import {
  asksDefects,
  bodyOf,
  DEFECT_KINDS,
  INSPECTION,
  inspectionHref,
  numberOf,
  problemsOf,
  useInspectedOrder,
  type DefectKind,
  type DefectRow,
  type InspectionDraft,
  type Result,
} from './model.js';
import { PhotoSender } from './photos.js';
import { LatestInspection } from './result.js';
import { useDefectWords } from './use-defect-words.js';

const RECORDS = `documents/${INSPECTION}/records`;
const ORDERS = `documents/workOrder/records?limit=100&count=false&filter=${encodeURIComponent(
  JSON.stringify([
    {
      field: 'status',
      op: 'in',
      value: ['approved', 'active', 'paused', 'completed'],
    },
  ]),
)}`;

const photoKey = (file: File): string =>
  `${file.name}-${file.size}-${file.lastModified}`;

/** What the person typed; the rest follows from the order and from the quantities. */
interface Typed {
  readonly orderId: string;
  readonly operationId: string;
  readonly inspectedOn: string;
  readonly inspector?: string;
  /** Until it is typed, all of the order. */
  readonly checkedQty?: string;
  readonly failedQty: string;
  readonly result?: Result;
  readonly note: string;
  readonly defects?: readonly DefectRow[];
}

/** "Phiếu KCS mới", from a work order (`?order=`, `&operation=`) or with one chosen here. Saving confirms it: an inspection is done once it is written. */
export default function CreateInspectionPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const submission = useSubmission();
  const send = useSendAfterSave(INSPECTION);
  const words = useDefectWords();
  const [params] = useSearchParams();
  const day = useMemo(() => today(), []);
  const [typed, setTyped] = useState<Typed>({
    orderId: params.get('order') ?? '',
    operationId: params.get('operation') ?? '',
    inspectedOn: day,
    failedQty: '',
    note: '',
  });
  const [photos, setPhotos] = useState<readonly File[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  // Saved: its pictures go to it before it opens.
  const [saved, setSaved] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);
  const { order, failed: unread } = useInspectedOrder(typed.orderId);
  const orders = useListData<{
    data: { items: readonly Readonly<Record<string, unknown>>[] };
  }>(ORDERS, { scopes: ['documents/workOrder'] }).data?.data.items;

  const result: Result =
    typed.result ?? (numberOf(typed.failedQty) > 0 ? 'fail' : 'pass');
  const draft: InspectionDraft = {
    ...typed,
    inspector: typed.inspector ?? order?.me ?? '',
    checkedQty: typed.checkedQty ?? (order?.qty ? String(order.qty) : ''),
    result,
    // One line to begin with, for all of what failed.
    defects: typed.defects ?? [
      { key: 'first', kind: 'broken', qty: typed.failedQty, note: '' },
    ],
  };
  const problems = tried ? problemsOf(draft) : {};
  const problem = (name: string): string | undefined =>
    problems[name] && t(`dtvInspection.missing.${problems[name]}`);
  const label = (name: string): string => t(`dtvInspection.fields.${name}`);
  const set = (next: Partial<Typed>): void => {
    setRefused(undefined);
    setTyped((held) => ({ ...held, ...next }));
  };
  const setDefect = (key: string, next: Partial<DefectRow>): void =>
    set({
      defects: draft.defects.map((row) =>
        row.key === key ? { ...row, ...next } : row,
      ),
    });

  const options = (orders ?? []).map((row) => ({
    value: textOf(row.id),
    label: textOf(row.number),
    note: textOf(row.itemName),
  }));
  // An order named by the address may be older than the newest hundred.
  if (order && !options.some(({ value }) => value === order.id))
    options.unshift({
      value: order.id,
      label: order.number,
      note: order.itemName,
    });

  const open = (id: string): void =>
    void navigate(inspectionHref(id), { replace: true });

  async function save(): Promise<void> {
    if (busy) return;
    setTried(true);
    setRefused(undefined);
    if (Object.keys(problemsOf(draft)).length) return;
    setBusy(true);
    const body = bodyOf(draft);
    try {
      const made = await submission.run(
        { path: RECORDS, body },
        (key, signal) =>
          api
            .request<{ data: { id: string } }>({
              path: RECORDS,
              method: 'POST',
              json: body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data),
      );
      if (!made) {
        setBusy(false);
        return;
      }
      announceDataChange({ scopes: [`documents/${INSPECTION}`] });
      // Confirmed or refused, `send` says it; refused, the inspection opens as a draft.
      await send(made.id);
      if (photos.length) setSaved(made.id);
      else open(made.id);
    } catch (error) {
      settleSubmission(submission, error);
      setRefused(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${(error as { reason?: string } | null)?.reason}`, {
              ...refusalData(error),
              defaultValue: t('dtvInspection.form.failed'),
            }),
      );
      setBusy(false);
    }
  }

  return (
    <RouteDrawer
      title={t('dtvInspection.newTitle')}
      className={DRAWER_WIDTH.catalogSimple}
      footer={
        <Button
          disabled={busy}
          className='pointer-coarse:min-h-11'
          onClick={() => void save()}
        >
          {t('dtvInspection.form.save')}
        </Button>
      }
    >
      {saved ? (
        <PhotoSender
          recordId={saved}
          files={photos}
          onDone={() => open(saved)}
        />
      ) : (
        <fieldset
          disabled={busy}
          className='flex min-w-0 flex-col gap-4'
          data-slot='dtv-inspection-create'
        >
          <FormField
            id='dtv-kcs-order'
            label={label('workOrderId')}
            required
            error={
              problem('orderId') ??
              (unread
                ? t('dtvInspection.form.orderUnread')
                : order && !order.open
                  ? t('docs.errors.ACCOUNTING_DTV_KCS_ORDER', {
                      number: order.number,
                    })
                  : undefined)
            }
          >
            <ChoiceCombobox
              id='dtv-kcs-order'
              label={label('workOrderId')}
              value={typed.orderId}
              options={options}
              placeholder={t('dtvInspection.form.pickOrder')}
              invalid={Boolean(problem('orderId'))}
              className='w-full min-w-0'
              onChange={(orderId) => set({ orderId, operationId: '' })}
            />
          </FormField>
          {order ? (
            <div className='flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-muted/60 px-3 py-2 text-sm'>
              <b className='min-w-0 break-words'>{order.itemName}</b>
              <span className='text-muted-foreground tabular-nums'>
                {t('dtvInspection.form.orderQty', {
                  value: formatAmount(String(order.qty), i18n.language),
                })}
              </span>
              {order.latest ? <LatestInspection latest={order.latest} /> : null}
            </div>
          ) : null}
          <div className='grid gap-4 sm:grid-cols-2'>
            {order?.operations.length ? (
              <FormField
                id='dtv-kcs-operation'
                label={label('operationId')}
                className='sm:col-span-2'
              >
                <ChoiceCombobox
                  id='dtv-kcs-operation'
                  label={label('operationId')}
                  value={typed.operationId}
                  options={order.operations.map(({ id, name }) => ({
                    value: id,
                    label: name,
                  }))}
                  placeholder={t('dtvInspection.form.wholeOrder')}
                  clearable
                  className='w-full min-w-0'
                  onChange={(operationId) => set({ operationId })}
                />
              </FormField>
            ) : null}
            <FormField
              id='dtv-kcs-day'
              label={label('inspectedOn')}
              required
              error={problem('inspectedOn')}
            >
              <DatePicker
                id='dtv-kcs-day'
                label={label('inspectedOn')}
                value={typed.inspectedOn}
                clearable={false}
                className='w-full'
                onChange={(inspectedOn) => set({ inspectedOn })}
              />
            </FormField>
            <FormField
              id='dtv-kcs-inspector'
              label={label('inspector')}
              required
              error={problem('inspector')}
            >
              <Input
                id='dtv-kcs-inspector'
                maxLength={140}
                value={draft.inspector}
                onChange={(event) => set({ inspector: event.target.value })}
              />
            </FormField>
            <FormField
              id='dtv-kcs-checked'
              label={label('checkedQty')}
              required
              error={problem('checkedQty')}
            >
              <NumberCell
                id='dtv-kcs-checked'
                label={label('checkedQty')}
                unit='number'
                value={draft.checkedQty}
                invalid={Boolean(problem('checkedQty'))}
                onChange={(checkedQty) => set({ checkedQty })}
              />
            </FormField>
            <FormField
              id='dtv-kcs-failed'
              label={label('failedQty')}
              hint={t('dtvInspection.form.passed', {
                value: formatAmount(
                  String(
                    Math.max(
                      0,
                      numberOf(draft.checkedQty) - numberOf(typed.failedQty),
                    ),
                  ),
                  i18n.language,
                ),
              })}
              error={problem('failedQty')}
            >
              <NumberCell
                id='dtv-kcs-failed'
                label={label('failedQty')}
                unit='number'
                value={typed.failedQty}
                invalid={Boolean(problem('failedQty'))}
                onChange={(failedQty) => set({ failedQty })}
              />
            </FormField>
          </div>
          <fieldset className='flex flex-col gap-2 text-sm'>
            <legend className='mb-1.5 text-[13px] font-medium'>
              {label('result')}
            </legend>
            <div className='flex flex-wrap gap-x-6 gap-y-1'>
              {(['pass', 'fail'] as const).map((value) => (
                <label
                  key={value}
                  className='flex items-center gap-2 pointer-coarse:min-h-11'
                >
                  <input
                    type='radio'
                    name='dtv-kcs-result'
                    className='accent-primary'
                    checked={result === value}
                    onChange={() => set({ result: value })}
                  />
                  {t(`dtvInspection.results.${value}`)}
                </label>
              ))}
            </div>
            {result === 'fail' ? (
              <p className='text-13 text-muted-foreground'>
                {t('dtvInspection.form.holds')}
              </p>
            ) : null}
          </fieldset>
          {asksDefects(draft) ? (
            <section
              className='flex flex-col gap-2'
              aria-label={t('dtvInspection.defects')}
            >
              <h3 className='text-[13px] font-medium'>
                {t('dtvInspection.defects')}
              </h3>
              {draft.defects.map((row, index) => (
                <div
                  key={row.key}
                  className='grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2 rounded-lg border p-3'
                >
                  <FormField
                    id={`dtv-kcs-kind-${row.key}`}
                    label={label('kind')}
                  >
                    <ChoiceCombobox
                      id={`dtv-kcs-kind-${row.key}`}
                      label={label('kind')}
                      value={row.kind}
                      options={DEFECT_KINDS.map((value) => ({
                        value,
                        label: words.kind(value),
                      }))}
                      className='w-full min-w-0'
                      onChange={(kind) =>
                        setDefect(row.key, { kind: kind as DefectKind })
                      }
                    />
                  </FormField>
                  <FormField
                    id={`dtv-kcs-qty-${row.key}`}
                    label={
                      row.kind === 'overdue'
                        ? t('dtvInspection.form.lateDays')
                        : label('qty')
                    }
                  >
                    <NumberCell
                      id={`dtv-kcs-qty-${row.key}`}
                      label={label('qty')}
                      unit='number'
                      value={row.qty}
                      onChange={(qty) => setDefect(row.key, { qty })}
                    />
                  </FormField>
                  <Button
                    variant='ghost'
                    size='icon'
                    className='pointer-coarse:size-11'
                    aria-label={t('dtvInspection.form.removeDefect', {
                      number: index + 1,
                    })}
                    onClick={() =>
                      set({
                        defects: draft.defects.filter(
                          ({ key }) => key !== row.key,
                        ),
                      })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                  <Input
                    className='col-span-3'
                    maxLength={500}
                    aria-label={label('defectNote')}
                    placeholder={t('dtvInspection.form.describe')}
                    value={row.note}
                    onChange={(event) =>
                      setDefect(row.key, { note: event.target.value })
                    }
                  />
                </div>
              ))}
              {problem('defects') ? (
                <p role='alert' className='text-13 text-destructive'>
                  {problem('defects')}
                </p>
              ) : null}
              <Button
                variant='outline'
                size='sm'
                className='self-start pointer-coarse:min-h-11'
                onClick={() =>
                  set({
                    defects: [
                      ...draft.defects,
                      {
                        key: `defect-${Date.now()}`,
                        kind: 'spec',
                        qty: '',
                        note: '',
                      },
                    ],
                  })
                }
              >
                <Plus aria-hidden />
                {t('dtvInspection.form.addDefect')}
              </Button>
            </section>
          ) : null}
          <FormField id='dtv-kcs-note' label={label('note')}>
            <Textarea
              id='dtv-kcs-note'
              rows={2}
              value={typed.note}
              onChange={(event) => set({ note: event.target.value })}
            />
          </FormField>
          <div className='flex flex-col gap-2'>
            <span className='text-[13px] font-medium'>
              {t('dtvInspection.photos.title')}
            </span>
            {photos.length ? (
              <ul className='flex flex-wrap gap-2 text-sm'>
                {photos.map((file) => (
                  <li
                    key={photoKey(file)}
                    className='flex max-w-full min-w-0 items-center gap-1 rounded-md border py-1 pr-1 pl-2'
                  >
                    <span className='min-w-0 truncate'>{file.name}</span>
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      className='pointer-coarse:size-11'
                      aria-label={t('dtvInspection.photos.remove', {
                        name: file.name,
                      })}
                      onClick={() =>
                        setPhotos(photos.filter((one) => one !== file))
                      }
                    >
                      <X aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input
              ref={picker}
              type='file'
              accept='image/*'
              multiple
              hidden
              onChange={(event) => {
                const added = [...(event.target.files ?? [])];
                event.target.value = '';
                setPhotos((held) =>
                  [
                    // The same picture chosen twice goes once.
                    ...new Map(
                      [...held, ...added].map((file) => [photoKey(file), file]),
                    ).values(),
                  ].slice(0, MAX_ITEMS),
                );
              }}
            />
            <Button
              variant='outline'
              size='sm'
              className='self-start pointer-coarse:min-h-11'
              disabled={busy || photos.length >= MAX_ITEMS}
              onClick={() => picker.current?.click()}
            >
              <Camera aria-hidden />
              {t('dtvInspection.photos.add')}
            </Button>
          </div>
          {refused ? (
            <p role='alert' className='text-sm text-destructive'>
              {refused}
            </p>
          ) : null}
        </fieldset>
      )}
    </RouteDrawer>
  );
}
