import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { DownloadIcon, UploadIcon } from 'lucide-react';
import { useId, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { saveStream } from '#components/excel/model';

import {
  FormDialog,
  FormField,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import type { PrintTemplate } from '#components/print/model';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Textarea } from '#components/ui/textarea';

import {
  sizeText,
  useRefresh,
  useAdminTemplates,
  useRefusalText,
  useTags,
  useTargets,
  write,
} from './admin.js';

const NONE = 'none';
const ACCEPT =
  '.docx,.xlsx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * "Tải mẫu mới" (a new template) and "Tải bản sửa đổi" (a new revision of `template`): the file and the few words about it.
 * The server checks the file (real format, size, structure, tags) and tries it on sample data before it keeps it, and
 * the dialog shows what it refused, naming the tag.
 */
export function UploadDialog({
  open,
  onClose,
  template,
  onDone,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  /** Given: a revision of this template. Absent: a new template. */
  readonly template?: PrintTemplate;
  readonly onDone?: (saved: PrintTemplate) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const refresh = useRefresh();
  const refusal = useRefusalText();
  const formId = useId();
  const pickerRef = useRef<HTMLInputElement>(null);
  const targets = useTargets();
  const [target, setTarget] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [condition, setCondition] = useState(NONE);
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<PrintTemplate>();
  const all = useAdminTemplates();
  const [kind, key] = template
    ? [template.targetKind, template.targetKey]
    : (target.split(':') as [
        'document' | 'report' | undefined,
        string | undefined,
      ]);
  const tags = useTags(template ? undefined : kind, key);
  const conditions = tags.data?.conditions ?? [];

  const items = [
    ...(targets ?? []).map((item) => ({
      value: `${item.kind}:${item.key}`,
      label: item.title,
    })),
  ];
  const conditionItems = [
    { value: NONE, label: t('print.admin.upload.always') },
    ...conditions.flatMap((item) =>
      item.values.map((value) => ({
        value: `${item.field}=${value}`,
        label: `${t(`print.admin.conditionFields.${item.field}`, { defaultValue: item.field })} = ${t(`print.admin.conditionValues.${value}`, { defaultValue: value })}`,
      })),
    ),
  ];
  const original = template
    ? undefined
    : (all.data ?? []).find(
        (item) =>
          item.builtin && item.targetKind === kind && item.targetKey === key,
      );
  const targetTitle = items.find((item) => item.value === target)?.label ?? '';
  const downloadOriginal = async () => {
    if (!original) return;
    try {
      const stream = await api.stream({
        path: `print/templates/${encodeURIComponent(original.id)}/file`,
      });
      await saveStream(stream, `${original.name}.${original.format}`);
    } catch (caught) {
      setError(refusal(caught));
    }
  };
  const valid = !!file && (template ? true : !!target && !!name.trim());

  const submit = async () => {
    if (!file || !valid) return;
    setBusy(true);
    setError(undefined);
    try {
      const body = new FormData();
      body.append('file', file);
      if (note.trim()) body.append('note', note.trim());
      let result: PrintTemplate;
      if (template) {
        result = await write<PrintTemplate>(api, {
          path: `print/templates/${encodeURIComponent(template.id)}/revisions`,
          method: 'POST',
          body,
        });
      } else {
        body.append('targetKind', kind ?? '');
        body.append('targetKey', key ?? '');
        body.append('name', name.trim());
        if (description.trim()) body.append('description', description.trim());
        if (condition !== NONE) {
          const [field, value] = condition.split('=');
          body.append('whenField', field ?? '');
          body.append('whenValue', value ?? '');
        }
        result = await write<PrintTemplate>(api, {
          path: 'print/templates',
          method: 'POST',
          body,
        });
      }
      await refresh();
      toaster.show({
        type: 'success',
        title: t(
          template
            ? 'print.admin.upload.revisionDone'
            : 'print.admin.upload.done',
          { name: result.name },
        ),
      });
      if (template) {
        onDone?.(result);
        onClose();
      } else {
        setSaved(result);
      }
    } catch (caught) {
      setError(refusal(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      dirty={!!file || !!name}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={UploadIcon} tone='rose' />}
          title={t(
            template
              ? 'print.admin.upload.revisionTitle'
              : 'print.admin.upload.title',
          )}
          description={
            template
              ? t('print.admin.upload.revisionDescription', {
                  name: template.name,
                })
              : t('print.admin.upload.description')
          }
        />
      }
      footer={
        saved ? undefined : (
          <OverlayFooter
            primary={{
              label: t(
                template
                  ? 'print.admin.upload.revisionSubmit'
                  : 'print.admin.upload.submit',
              ),
              form: formId,
              disabled: !valid,
              busy,
            }}
          />
        )
      }
    >
      {saved ? (
        <div className='flex flex-col gap-4'>
          <p className='text-sm'>
            {t('chungTu.print.upload.done', { name: saved.name })}
          </p>
          <div className='flex flex-wrap gap-2'>
            <button
              type='button'
              className='bg-primary text-primary-foreground inline-flex min-h-9 items-center rounded-md px-3 text-sm pointer-coarse:min-h-11'
              onClick={() => {
                onDone?.(saved);
                onClose();
              }}
            >
              {t('chungTu.print.upload.tryNow')}
            </button>
            <button
              type='button'
              className='border-input hover:bg-muted inline-flex min-h-9 items-center rounded-md border px-3 text-sm pointer-coarse:min-h-11'
              onClick={onClose}
            >
              {t('chungTu.print.upload.later')}
            </button>
          </div>
        </div>
      ) : (
        <form
          id={formId}
          className='flex flex-col gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {template ? null : (
            <>
              <FormField
                id={`${formId}-target`}
                label={t('print.admin.upload.target')}
              >
                <Select
                  items={items}
                  value={target}
                  onValueChange={(value) => {
                    setTarget(String(value ?? ''));
                    setCondition(NONE);
                  }}
                >
                  <SelectTrigger id={`${formId}-target`} className='w-full'>
                    <SelectValue
                      placeholder={t('print.admin.upload.targetPlaceholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField
                id={`${formId}-name`}
                label={t('print.admin.upload.name')}
              >
                <Input
                  id={`${formId}-name`}
                  value={name}
                  maxLength={200}
                  onChange={(event) => setName(event.target.value)}
                />
              </FormField>
              <FormField
                id={`${formId}-description`}
                label={t('print.admin.upload.descriptionField')}
                optional
              >
                <Textarea
                  id={`${formId}-description`}
                  value={description}
                  maxLength={1000}
                  rows={2}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </FormField>
              {conditions.length ? (
                <FormField
                  id={`${formId}-condition`}
                  label={t('print.admin.upload.condition')}
                  hint={t('print.admin.upload.conditionHint')}
                >
                  <Select
                    items={conditionItems}
                    value={condition}
                    onValueChange={(value) =>
                      setCondition(String(value ?? NONE))
                    }
                  >
                    <SelectTrigger
                      id={`${formId}-condition`}
                      className='w-full'
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {conditionItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
              ) : null}
            </>
          )}
          <FormField
            id={`${formId}-file`}
            label={t('print.admin.upload.file')}
            hint={t('print.admin.upload.fileHint')}
            error={error}
          >
            <div className='flex flex-wrap items-center gap-3'>
              <input
                ref={pickerRef}
                id={`${formId}-file`}
                type='file'
                accept={ACCEPT}
                className='sr-only'
                onChange={(event) => {
                  setFile(event.target.files?.[0]);
                  setError(undefined);
                }}
              />
              <button
                type='button'
                className='border-input hover:bg-muted inline-flex min-h-9 items-center gap-2 rounded-md border px-3 text-sm pointer-coarse:min-h-11'
                onClick={() => pickerRef.current?.click()}
              >
                <UploadIcon className='size-4' aria-hidden />
                {t('print.admin.upload.choose')}
              </button>
              {file ? (
                <span className='text-muted-foreground min-w-0 truncate text-sm'>
                  {file.name} ({sizeText(file.size, i18n.language)})
                </span>
              ) : null}
            </div>
          </FormField>
          <FormField
            id={`${formId}-note`}
            label={t('print.admin.upload.note')}
            optional
          >
            <Input
              id={`${formId}-note`}
              value={note}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
            />
          </FormField>
          {template ? null : (
            <div className='bg-muted/40 flex flex-col gap-2 rounded-md p-3 text-sm'>
              {target ? (
                original ? (
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='min-w-0 flex-1'>
                      {t('chungTu.print.upload.originalTitle', {
                        target: targetTitle,
                      })}
                    </span>
                    <button
                      type='button'
                      className='border-input hover:bg-muted inline-flex min-h-9 items-center gap-2 rounded-md border px-3 pointer-coarse:min-h-11'
                      onClick={() => void downloadOriginal()}
                    >
                      <DownloadIcon className='size-4' aria-hidden />
                      {t('chungTu.print.upload.original')}
                    </button>
                  </div>
                ) : (
                  <span>{t('chungTu.print.upload.originalNone')}</span>
                )
              ) : null}
              <Link
                to='/settings/print/tags'
                className='text-primary underline'
              >
                {t('chungTu.print.upload.tags')}
              </Link>
              <span className='text-muted-foreground'>
                {t('chungTu.print.upload.logo')}
              </span>
            </div>
          )}
        </form>
      )}
    </FormDialog>
  );
}
