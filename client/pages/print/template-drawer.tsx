import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  DownloadIcon,
  EyeIcon,
  StarIcon,
  Trash2Icon,
  UploadIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate, useParams } from 'react-router';

import { saveStream } from '#components/excel/model';
import { Loading } from '#components/loading';
import { ConfirmDialog } from '#components/overlay';
import { PRINT_LANGUAGES, type PrintTemplate } from '#components/print/model';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { TouchSwitch } from '#components/touch-switch';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { SettingsError } from '../settings/shared.js';
import {
  sizeText,
  useAdminTemplate,
  useRefresh,
  useRefusalText,
  useRevisions,
  useTargets,
  write,
} from './admin.js';
import { TemplatePreview } from './preview.js';
import { UploadDialog } from './upload-dialog.js';

const NO_LANGUAGE = 'none';

/**
 * One template: what it prints and when, its revisions, and the actions. The first drawer line says whether it is the
 * default; the revisions list keeps every file ever uploaded, newest first, and "Dùng bản này" makes an older one current.
 */
export default function TemplateDrawer(): ReactElement {
  const { templateId = '' } = useParams();
  const { t } = useTranslation();
  const template = useAdminTemplate(templateId);
  return (
    <RouteDrawer
      title={template.data?.name ?? t('print.admin.drawer.title')}
      className='sm:max-w-xl'
    >
      {template.error ? (
        <SettingsError error={template.error} retry={() => void template.refetch()} />
      ) : template.data ? (
        <Body template={template.data} />
      ) : (
        <Loading />
      )}
    </RouteDrawer>
  );
}

function Body({ template }: { readonly template: PrintTemplate }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const refresh = useRefresh();
  const refusal = useRefusalText();
  const targets = useTargets();
  const revisions = useRevisions(template.id);
  const [uploading, setUploading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const target = targets?.find(
    (item) => item.kind === template.targetKind && item.key === template.targetKey,
  );
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const act = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      await refresh();
      if (done) toaster.show({ type: 'success', title: done });
    } catch (error) {
      toaster.show({ type: 'error', title: refusal(error) });
    } finally {
      setBusy(false);
    }
  };
  const patch = (json: Record<string, unknown>, done?: string) =>
    act(
      () =>
        write(api, {
          path: `print/templates/${encodeURIComponent(template.id)}`,
          method: 'PATCH',
          json,
        }),
      done,
    );
  const download = (revisionId?: string) =>
    act(async () => {
      const stream = await api.stream({
        path: `print/templates/${encodeURIComponent(template.id)}/file`,
        ...(revisionId ? { query: { revisionId } } : {}),
      });
      await saveStream(
        stream,
        `${template.name}.${template.format}`,
      );
    });

  return (
    <div className='flex flex-col gap-5 p-4 @container'>
      <section className='flex flex-col gap-2'>
        <div className='flex flex-wrap items-center gap-1.5'>
          {template.isDefault ? (
            <StatusBadge tone='success'>{t('print.admin.state.default')}</StatusBadge>
          ) : null}
          {template.active ? null : (
            <StatusBadge tone='neutral'>{t('print.admin.state.off')}</StatusBadge>
          )}
          {template.builtin ? (
            <StatusBadge tone='info'>{t('print.admin.state.builtin')}</StatusBadge>
          ) : null}
          {template.builtin && template.edited ? (
            <StatusBadge tone='warning'>{t('print.admin.state.edited')}</StatusBadge>
          ) : null}
        </div>
        {template.description ? (
          <p className='text-muted-foreground text-sm'>{template.description}</p>
        ) : null}
        <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm'>
          <dt className='text-muted-foreground'>{t('print.admin.columns.target')}</dt>
          <dd>{target?.title ?? template.targetKey}</dd>
          <dt className='text-muted-foreground'>{t('print.admin.columns.format')}</dt>
          <dd>
            {t(template.format === 'xlsx' ? 'print.admin.formatExcel' : 'print.admin.formatWord')}
          </dd>
          {template.whenField && template.whenValue ? (
            <>
              <dt className='text-muted-foreground'>{t('print.admin.upload.condition')}</dt>
              <dd>
                {t(`print.admin.conditionFields.${template.whenField}`, {
                  defaultValue: template.whenField,
                })}{' '}
                {t('print.admin.equals')}{' '}
                {t(`print.admin.conditionValues.${template.whenValue}`, {
                  defaultValue: template.whenValue,
                })}
              </dd>
            </>
          ) : null}
        </dl>
      </section>

      <section className='flex flex-col gap-2'>
        <div className='flex flex-wrap gap-2'>
          <Button
            variant='outline'
            className='pointer-coarse:min-h-11'
            onClick={() => setPreviewing(true)}
          >
            <EyeIcon aria-hidden />
            {t('print.admin.actions.preview')}
          </Button>
          <Button
            variant='outline'
            disabled={busy}
            className='pointer-coarse:min-h-11'
            onClick={() => void download()}
          >
            <DownloadIcon aria-hidden />
            {t('print.admin.actions.download')}
          </Button>
          <Button
            variant='outline'
            className='pointer-coarse:min-h-11'
            onClick={() => setUploading(true)}
          >
            <UploadIcon aria-hidden />
            {t('print.admin.actions.revise')}
          </Button>
        </div>
        <div className='flex flex-wrap items-center gap-x-6 gap-y-1'>
          <Button
            variant={template.isDefault ? 'secondary' : 'outline'}
            disabled={busy || template.isDefault || !template.active}
            className='pointer-coarse:min-h-11'
            onClick={() =>
              void patch({ isDefault: true }, t('print.admin.actions.defaultDone', { name: template.name }))
            }
          >
            <StarIcon aria-hidden />
            {t('print.admin.actions.makeDefault')}
          </Button>
          <TouchSwitch
            id='print-template-active'
            checked={template.active}
            disabled={busy || (template.isDefault && template.active)}
            onCheckedChange={(active) => void patch({ active })}
            label={t('print.admin.actions.active')}
          />
        </div>
        {template.isDefault && template.active ? (
          <p className='text-muted-foreground text-xs'>{t('print.admin.actions.defaultHint')}</p>
        ) : null}
        <div className='flex flex-col gap-1'>
          <span className='text-sm font-medium'>{t('print.admin.defaultLanguage.title')}</span>
          <Select
            items={[
              { value: NO_LANGUAGE, label: t('print.admin.defaultLanguage.none') },
              ...PRINT_LANGUAGES.map((item) => ({ value: item, label: t(`print.languages.${item}`) })),
            ]}
            value={template.defaultPrintLanguage ?? NO_LANGUAGE}
            disabled={busy}
            onValueChange={(value) =>
              void patch({
                defaultPrintLanguage: value === NO_LANGUAGE ? null : value,
              })
            }
          >
            <SelectTrigger
              aria-label={t('print.admin.defaultLanguage.title')}
              data-slot='print-default-language'
              className='w-full sm:w-72'
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_LANGUAGE}>{t('print.admin.defaultLanguage.none')}</SelectItem>
              {PRINT_LANGUAGES.map((item) => (
                <SelectItem key={item} value={item}>
                  {t(`print.languages.${item}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-muted-foreground text-xs'>{t('print.admin.defaultLanguage.hint')}</p>
        </div>
      </section>

      <section className='flex flex-col gap-2'>
        <h3 className='text-sm font-semibold'>{t('print.admin.revisions.title')}</h3>
        {revisions.isPending ? <Loading /> : null}
        <ul className='divide-border border-border flex flex-col divide-y rounded-lg border'>
          {(revisions.data ?? []).map((revision) => (
            <li
              key={revision.id}
              className='flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm'
            >
              {/* `flex-1 basis-60`: the text takes the room the buttons leave, so every row puts them beside it (or all of them
                  below on a narrow drawer) instead of each row wrapping by the length of its note. */}
              <span className='flex min-w-0 flex-1 basis-60 flex-col'>
                <span className='font-medium'>
                  {t('print.admin.revisionNumber', { number: revision.revision })}
                  {revision.current ? (
                    <StatusBadge tone='success' className='ml-2'>
                      {t('print.admin.revisions.current')}
                    </StatusBadge>
                  ) : null}
                </span>
                <span className='text-muted-foreground text-xs break-words'>
                  {[
                    dateFormat.format(new Date(revision.createdAt)),
                    sizeText(revision.size, i18n.language),
                    revision.note,
                  ]
                    .filter(Boolean)
                    .join(' - ')}
                </span>
              </span>
              <span className='flex gap-1'>
                <Button
                  variant='ghost'
                  size='sm'
                  disabled={busy}
                  className='pointer-coarse:min-h-11'
                  onClick={() => void download(revision.id)}
                >
                  {t('print.admin.actions.downloadRevision')}
                </Button>
                {revision.current ? null : (
                  <Button
                    variant='ghost'
                    size='sm'
                    disabled={busy}
                    className='pointer-coarse:min-h-11'
                    onClick={() =>
                      void act(
                        () =>
                          write(api, {
                            path: `print/templates/${encodeURIComponent(template.id)}/useRevision`,
                            method: 'POST',
                            json: { revisionId: revision.id },
                          }),
                        t('print.admin.revisions.useDone', { number: revision.revision }),
                      )
                    }
                  >
                    {t('print.admin.revisions.use')}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {template.builtin ? null : (
        <Button
          variant='outline'
          disabled={busy}
          className='text-destructive self-start pointer-coarse:min-h-11'
          onClick={() => setDeleting(true)}
        >
          <Trash2Icon aria-hidden />
          {t('print.admin.actions.delete')}
        </Button>
      )}

      <UploadDialog open={uploading} onClose={() => setUploading(false)} template={template} />
      {previewing ? (
        <TemplatePreview template={template} onClose={() => setPreviewing(false)} />
      ) : null}
      <ConfirmDialog
        open={deleting}
        onClose={() => !busy && setDeleting(false)}
        title={t('print.admin.delete.title', { name: template.name })}
        description={t('print.admin.delete.description')}
        confirmLabel={t('print.admin.actions.delete')}
        busy={busy}
        onConfirm={() =>
          void act(async () => {
            await write(api, {
              path: `print/templates/${encodeURIComponent(template.id)}`,
              method: 'DELETE',
            });
            setDeleting(false);
            void navigate('..', { relative: 'path' });
          })
        }
      />
    </div>
  );
}
