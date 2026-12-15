import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheetIcon, FileTextIcon, UploadIcon } from 'lucide-react';
import {
  useId,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
} from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { FeedbackForm } from '#components/feedback-form';
import { Loading } from '#components/loading';
import { DrawerActions, FormField } from '#components/overlay';
import type { PrintTemplate } from '#components/print/model';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from 'cn';
import { saveStream } from '#components/excel/model';

import {
  sizeText,
  useAdminTemplate,
  useAdminTemplates,
  useRefresh,
  useRefusalText,
  useTags,
  useTargets,
  write,
} from './admin.js';

const NONE = 'none';
const ACCEPT =
  '.docx,.xlsx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** `phieu_thu_2026.docx` as "phieu thu 2026": the name a template gets from its file until the person types one. */
const nameFromFile = (file: string): string =>
  file
    .replace(/\.(docx|xlsx)$/iu, '')
    .replace(/[_]+/gu, ' ')
    .trim();

/**
 * The new-template route (`upload`): the type, the file and, after the file, its name already filled in. Under a
 * template (`:templateId/replace`) the same drawer replaces its file and asks a note about the version.
 */
export default function UploadTemplateDrawer(): ReactElement {
  const { templateId } = useParams();
  return templateId ? <Replace id={templateId} /> : <UploadForm />;
}

function Replace({ id }: { readonly id: string }): ReactElement {
  const template = useAdminTemplate(id);
  return template.data ? <UploadForm template={template.data} /> : <Loading />;
}

/**
 * "Tải mẫu mới" (a new template) and "Thay tệp" (a new revision of `template`) in the shared drawer
 * (docs/design/lam-lai-5-module.md, "In ấn"): what it prints for, the file (dropped or chosen) and the name the file
 * gives it. The note about a version is asked only when replacing a file. The server checks the file (real format, size,
 * structure, tags) and the drawer shows what it refused, naming the tag.
 */
function UploadForm({
  template,
}: {
  readonly template?: PrintTemplate;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const refresh = useRefresh();
  const refusal = useRefusalText();
  const formId = useId();
  const pickerRef = useRef<HTMLInputElement>(null);
  const targets = useTargets();
  const all = useAdminTemplates();
  // "Tải mẫu mới cho loại này" arrives with the type already chosen.
  const [params] = useSearchParams();
  const [target, setTarget] = useState(params.get('target') ?? '');
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [condition, setCondition] = useState(NONE);
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File>();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string>();
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, key] = template
    ? [template.targetKind, template.targetKey]
    : (target.split(':') as [
        'document' | 'report' | undefined,
        string | undefined,
      ]);
  const tags = useTags(template ? undefined : kind, key);
  const conditions = tags.data?.conditions ?? [];

  const items = (targets ?? []).map((item) => ({
    value: `${item.kind}:${item.key}`,
    label: item.title,
  }));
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

  const choose = (next: File | undefined) => {
    setFile(next);
    setError(undefined);
    if (next && !nameTouched) setName(nameFromFile(next.name));
  };
  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  const submit = async () => {
    setSubmitted(true);
    if (!file || (!template && (!target || !name.trim()))) return;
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
      // A new template opens in its own drawer, where its preview is; a new file goes back to the one it replaced in.
      void navigate(template ? '..' : `../${encodeURIComponent(result.id)}`, {
        relative: 'path',
        replace: true,
      });
    } catch (caught) {
      setError(refusal(caught));
    } finally {
      setBusy(false);
    }
  };

  const FileIcon = file?.name.toLowerCase().endsWith('.xlsx')
    ? FileSpreadsheetIcon
    : FileTextIcon;
  return (
    <RouteDrawer
      title={t(
        template ? 'print.admin.actions.revise' : 'print.admin.upload.open',
      )}
      dirty={() => !!file}
      resizeKey='print.upload'
      footer={
        <DrawerActions
          primary={t(
            template
              ? 'print.admin.upload.revisionSubmit'
              : 'print.admin.upload.submit',
          )}
          form={formId}
          busy={busy}
        />
      }
    >
      <FeedbackForm
        id={formId}
        noValidate
        submitting={busy}
        className='flex flex-col gap-3'
        onSubmit={submit}
      >
        {template ? null : (
          <FormField
            id={`${formId}-target`}
            label={t('print.admin.upload.target')}
            error={submitted && !target ? t('printRedo.pickType') : undefined}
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
        )}
        <FormField
          id={`${formId}-file`}
          label={t('print.admin.upload.file')}
          error={
            error ?? (submitted && !file ? t('printRedo.pickFile') : undefined)
          }
        >
          <input
            ref={pickerRef}
            id={`${formId}-file`}
            type='file'
            accept={ACCEPT}
            className='sr-only'
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <button
            type='button'
            data-slot='print-dropzone'
            className={cn(
              'flex min-h-20 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-center text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50',
              dragging && 'border-primary bg-primary/5',
            )}
            onClick={() => pickerRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {file ? (
              <>
                <FileIcon className='size-6 text-primary' aria-hidden />
                <span className='font-medium break-all'>{file.name}</span>
                <span className='text-muted-foreground'>
                  {sizeText(file.size, i18n.language)}
                </span>
              </>
            ) : (
              <>
                <UploadIcon
                  className='size-6 text-muted-foreground'
                  aria-hidden
                />
                <span>{t('printRedo.drop')}</span>
              </>
            )}
          </button>
        </FormField>
        {template ? (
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
        ) : (
          <>
            <FormField
              id={`${formId}-name`}
              label={t('print.admin.upload.name')}
              error={
                submitted && !name.trim()
                  ? t('printRedo.nameRequired')
                  : undefined
              }
            >
              <Input
                id={`${formId}-name`}
                value={name}
                maxLength={200}
                onChange={(event) => {
                  setName(event.target.value);
                  setNameTouched(true);
                }}
              />
            </FormField>
            {conditions.length ? (
              <FormField
                id={`${formId}-condition`}
                label={t('print.admin.upload.condition')}
              >
                <Select
                  items={conditionItems}
                  value={condition}
                  onValueChange={(value) => setCondition(String(value ?? NONE))}
                >
                  <SelectTrigger id={`${formId}-condition`} className='w-full'>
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
            <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm'>
              {original ? (
                <Button
                  type='button'
                  variant='link'
                  className='h-auto p-0'
                  onClick={() => void downloadOriginal()}
                >
                  {t('chungTu.print.upload.original')}
                </Button>
              ) : null}
              <Link
                to='/settings/print/tags'
                className='text-primary underline'
              >
                {t('chungTu.print.upload.tags')}
              </Link>
            </div>
            <p className='text-xs text-muted-foreground'>
              {t('chungTu.print.upload.logo')}
            </p>
          </>
        )}
      </FeedbackForm>
    </RouteDrawer>
  );
}
