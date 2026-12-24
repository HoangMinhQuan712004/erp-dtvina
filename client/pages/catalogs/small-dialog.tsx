/**
 * "Thêm đơn vị tính" and "Thêm lô" of a project of short forms (mau-kho-dvt-lo, chủ dự án 2026-12-22): a small box with
 * only what has to be answered. It adds, is what a picker's "Thêm" opens, and is what "Sửa" of the record opens, filled in.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Box,
  ChevronDown,
  CircleAlert,
  Ruler,
  TriangleAlert,
} from 'lucide-react';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';

import type { CatalogOption } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { recordPath } from '#components/record-page/model';
import { FormDialog, TileLead } from '#components/overlay';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { Kbd } from '#components/ui/kbd';
import { Switch } from '#components/ui/switch';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';

import { refusalData } from '#lib/refusal-metadata';
import { DocControl } from '../accounting/payments/doc-control.js';
import { useCatalogRows } from '../stock/catalog-rows.js';
import type { CatalogConfig } from './config.js';
import { useFormProblems } from './errors.js';
import { changesOf, createBody, draftOf } from './form-model.js';
import type { catalogModule } from './modules.js';

/** The day `days` after `from`, both `yyyy-mm-dd`. */
function daysAfter(from: string, days: number): string {
  const date = new Date(`${from}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function SmallDialog({
  config,
  tone,
  description,
  record,
  initialName,
  once,
  onClose,
  onSaved,
}: {
  readonly config: CatalogConfig;
  readonly tone: ReturnType<typeof catalogModule>['tone'];
  readonly description: DocumentTypeDescription;
  /** The record being edited; absent when one is added. */
  readonly record?: Readonly<Record<string, unknown>> & {
    readonly id: string;
  };
  readonly initialName?: string;
  /** A picker takes the new record at once, so there is no "and the next one". */
  readonly once?: boolean;
  readonly onClose: () => void;
  readonly onSaved?: (option: CatalogOption, again: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const problemsText = useFormProblems(description);
  const batch = config.key === 'batch';
  // Read once: a later change by someone else is told at the save, not typed over what is here.
  const [base] = useState(() =>
    record ? draftOf(description, record) : undefined,
  );
  const was = (field: string): string => base?.values[field] ?? '';
  const [name, setName] = useState(initialName ?? was('name'));
  const [whole, setWhole] = useState(was('wholeNumber') === 'true');
  const [item, setItem] = useState(was('itemCode'));
  const [made, setMade] = useState(was('manufacturingDate').slice(0, 10));
  const [expiry, setExpiry] = useState(was('expiryDate').slice(0, 10));
  const [problem, setProblem] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const uoms = useCatalogRows('uom');
  const itemField = description.fields.find((one) => one.name === 'itemCode');
  const dated = description.fields.some((one) => one.name === 'expiryDate');
  const found = useListData<{ data: Record<string, unknown> }>(
    `documents/item/records/${encodeURIComponent(item)}`,
    { active: batch && Boolean(item) },
  );
  const life = Number(item ? (found.data?.data.shelfLifeInDays ?? 0) : 0);
  // The item's usual life fills the date of a new lot only; an edit keeps what the lot says.
  const usual = !record && life > 0 && made ? daysAfter(made, life) : '';
  const taken =
    !batch &&
    name.trim() !== '' &&
    uoms.rows.some(
      (row) =>
        row.id !== record?.id &&
        String(row.name).trim().toLocaleLowerCase('vi') ===
          name.trim().toLocaleLowerCase('vi'),
    );
  const title = record
    ? t(`groupForm.editTitle.${config.key}`)
    : t(`catalogs.${config.key}.new`);
  const primary = record ? t('groupForm.save') : title;
  const changed = record
    ? [
        name.trim() !== was('name'),
        whole !== (was('wholeNumber') === 'true'),
        made !== was('manufacturingDate').slice(0, 10),
        expiry !== was('expiryDate').slice(0, 10),
      ].filter(Boolean).length
    : [name.trim(), whole, item, made, expiry].filter(Boolean).length;

  async function submit(again: boolean): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    const missing: Record<string, string> = {};
    if (!name.trim()) missing.name = t('stockShort.small.required');
    if (batch && !item) missing.itemCode = t('stockShort.small.required');
    setProblem(missing);
    if (Object.keys(missing).length) return;
    const values: Record<string, string> = batch
      ? {
          name: name.trim(),
          itemCode: item,
          ...(made ? { manufacturingDate: made } : {}),
          ...(expiry || usual ? { expiryDate: expiry || usual } : {}),
        }
      : { name: name.trim(), wholeNumber: String(whole) };
    // An edit sends what differs, a date emptied too.
    const edited = base
      ? {
          values: {
            ...base.values,
            ...values,
            ...(batch ? { manufacturingDate: made, expiryDate: expiry } : {}),
          },
          lines: base.lines,
        }
      : undefined;
    const draft = edited ?? { values, lines: {} };
    const body =
      base && edited
        ? changesOf(description, base, edited)
        : createBody(description, {
            values: { ...config.defaults, ...values },
            lines: {},
          });
    if (!body) {
      onClose();
      return;
    }
    const path = record
      ? recordPath(config.key, record.id)
      : `documents/${config.key}/records`;
    setBusy(true);
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { id: string; code: string } }>({
            path,
            method: record ? 'PATCH' : 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      setBusy(false);
      if (!saved) return;
      announceDataChange({ scopes: [`documents/${config.key}`] });
      toaster.show({
        type: 'success',
        title: record
          ? t('groupForm.saved', { name: name.trim() })
          : t('catalogs.picker.created', { name: name.trim() }),
      });
      onSaved?.(
        {
          id: record?.id ?? saved.id,
          code: saved.code,
          name: name.trim(),
          active: true,
        },
        again,
      );
      if (again) {
        // The item stays for its next lot; the dates are the lot's own.
        setName('');
        setMade('');
        setExpiry('');
        setTimeout(() => nameRef.current?.focus());
      } else onClose();
    } catch (error) {
      settleSubmission(submission, error);
      const fields = problemsText.server(error, draft);
      setProblem(fields);
      if (!Object.keys(fields).length)
        setFailure(
          t(`docs.errors.${(error as { reason?: string } | null)?.reason}`, { ...refusalData(error),
            defaultValue: t('catalogs.common.createFailed'),
          }),
        );
      setBusy(false);
    }
  }

  const label = (text: string, required?: boolean): ReactNode => (
    <span className='mb-[7px] block text-[13px] font-semibold'>
      {text}
      {required ? <b className='text-destructive'> *</b> : null}
    </span>
  );
  const refused = (field: string): ReactNode =>
    problem[field] ? (
      <p role='alert' className='mt-1.5 text-[13px] text-destructive'>
        {problem[field]}
      </p>
    ) : null;

  return (
    <FormDialog
      open
      onClose={onClose}
      size='sm'
      // Opened from a picker's form, which is drawn at 87.5% on a low window (styles.css, `laptop-zoom`).
      className={once ? 'laptop-zoom' : undefined}
      dirty={changed > 0}
      busy={busy}
      header={
        <header className='flex shrink-0 items-center gap-3 border-b py-4 pr-14 pl-6 max-sm:pl-4'>
          <TileLead icon={batch ? Box : Ruler} tone={tone} />
          <DialogTitle className='min-w-0 text-[19px]! font-bold'>
            {title}
          </DialogTitle>
        </header>
      }
      footer={
        <div className='flex shrink-0 items-center justify-end gap-3 border-t bg-popover px-6 py-4 max-sm:px-4 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
          <span className='mr-auto text-[13px] text-muted-foreground'>
            {changed ? t('groupForm.changed', { count: changed }) : null}
          </span>
          <Button
            type='button'
            variant='ghost'
            className='h-10 pointer-coarse:h-11'
            onClick={onClose}
          >
            {t('settings.cancel')}
            <Kbd className='max-sm:hidden'>Esc</Kbd>
          </Button>
          <div className='flex'>
            <Button
              type='button'
              disabled={busy}
              className={`h-10 font-semibold pointer-coarse:h-11 ${once || record ? '' : 'rounded-r-none'}`}
              onClick={() => void submit(false)}
            >
              {primary}
              <Kbd className='bg-primary-foreground/20 text-primary-foreground max-sm:hidden'>
                Ctrl ↵
              </Kbd>
            </Button>
            {once || record ? null : (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type='button'
                      disabled={busy}
                      aria-label={t('shortForms.item.saveAndNext')}
                      className='h-10 rounded-l-none border-l border-l-primary-foreground/30 px-2.5 pointer-coarse:size-11'
                    />
                  }
                >
                  <ChevronDown />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' side='top' className='w-64'>
                  <DropdownMenuItem
                    className='pointer-coarse:min-h-11'
                    onClick={() => void submit(true)}
                  >
                    {t('shortForms.item.saveAndNext')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      }
    >
      <div
        data-slot='small-form'
        className='flex flex-col gap-5'
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void submit(false);
          }
        }}
      >
        {failure ? (
          <Alert variant='destructive'>
            <CircleAlert />
            <AlertTitle>{failure}</AlertTitle>
          </Alert>
        ) : null}
        <div>
          {label(t(batch ? 'stockShort.small.lotNo' : 'groupForm.name'), true)}
          <Input
            ref={nameRef}
            value={name}
            autoFocus
            autoComplete='off'
            aria-label={t(batch ? 'stockShort.small.lotNo' : 'groupForm.name')}
            aria-invalid={problem.name ? true : undefined}
            className='h-12 text-[17px]! font-semibold'
            onChange={(event) => {
              setName(event.target.value);
              setProblem({});
            }}
          />
          {refused('name')}
          {taken && !problem.name ? (
            <p
              role='status'
              className='mt-1.5 flex items-center gap-1.5 text-[13px] text-tone-amber-foreground'
            >
              <TriangleAlert className='size-4 shrink-0' />
              {t('stockShort.small.uomTaken')}
            </p>
          ) : null}
        </div>
        {batch && itemField ? (
          <div>
            {label(t(itemField.title), true)}
            <DocControl
              docType='batch'
              field={itemField}
              id='small-item'
              label={t(itemField.title)}
              value={item}
              onChange={(next) => {
                setItem(next);
                setProblem({});
              }}
              head={{}}
              invalid={Boolean(problem.itemCode)}
              className='w-full min-w-0'
              // A lot never changes its item.
              disabled={record !== undefined}
            />
            {refused('itemCode')}
          </div>
        ) : null}
        {batch && dated ? (
          <div className='grid gap-3 sm:grid-cols-2'>
            <div>
              {label(t('stockShort.small.mfg'))}
              <DatePicker
                id='small-made'
                label={t('stockShort.small.mfg')}
                value={made}
                onChange={setMade}
                typable
                className='w-full min-w-0'
              />
              {refused('manufacturingDate')}
            </div>
            <div>
              {label(t('stockShort.exp'))}
              <DatePicker
                id='small-expiry'
                label={t('stockShort.exp')}
                value={expiry}
                onChange={setExpiry}
                typable
                className='w-full min-w-0'
              />
              {usual && !expiry ? (
                <p className='mt-1.5 text-[13px] text-muted-foreground'>
                  {t('stockShort.small.usual', { date: dayText(usual) })}
                </p>
              ) : null}
              {refused('expiryDate')}
            </div>
          </div>
        ) : null}
        {batch ? null : (
          <label className='flex cursor-pointer items-center gap-3 pointer-coarse:min-h-11'>
            <Switch checked={whole} onCheckedChange={setWhole} />
            <span>
              <span className='block font-semibold'>
                {t('stockShort.small.whole')}
              </span>
              <span className='mt-0.5 block text-[13px] text-muted-foreground'>
                {t('stockShort.small.wholeHint')}
              </span>
            </span>
          </label>
        )}
      </div>
    </FormDialog>
  );
}
