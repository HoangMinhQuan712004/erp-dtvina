import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CheckIcon,
  DownloadIcon,
  PrinterIcon,
  Trash2Icon,
  UploadIcon,
} from 'lucide-react';
import { useCallback, useState, type ReactElement } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router';

import { saveStream } from '#components/excel/model';
import { Loading } from '#components/loading';
import { ConfirmDialog } from '#components/overlay';
import { PRINT_LANGUAGES, type PrintTemplate } from '#components/print/model';
import { RouteDrawer } from '#components/route-drawer';
import { TouchSwitch } from '#components/touch-switch';
import { Badge } from '#components/ui/badge';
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
  useAdminTemplates,
  useRefresh,
  useRefusalText,
  useRevisions,
  useTemplateStats,
  write,
} from './admin.js';
import { TemplatePreviewPane } from './preview.js';

const NO_LANGUAGE = 'none';

/**
 * One template (docs/design/lam-lai-5-module.md, "In ấn"): the preview of what it prints is the main part; under it the
 * actions (try print, download, replace the file), the "default for this type" switch and the revisions.
 */
export default function TemplateDrawer(): ReactElement {
  const { templateId = '' } = useParams();
  const { t } = useTranslation();
  const template = useAdminTemplate(templateId);
  return (
    <RouteDrawer
      title={template.data?.name ?? t('print.admin.drawer.title')}
      className='sm:max-w-3xl'
      resizeKey='print.template'
    >
      {template.error ? (
        <SettingsError
          error={template.error}
          retry={() => void template.refetch()}
        />
      ) : template.data ? (
        <Body template={template.data} />
      ) : (
        <Loading />
      )}
      <Outlet />
    </RouteDrawer>
  );
}

function Body({
  template,
}: {
  readonly template: PrintTemplate;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const refresh = useRefresh();
  const refusal = useRefusalText();
  const all = useAdminTemplates();
  const revisions = useRevisions(template.id);
  const stats = useTemplateStats(template.id);
  const siblings = (all.data ?? []).filter(
    (item) =>
      item.targetKind === template.targetKind &&
      item.targetKey === template.targetKey,
  );
  const [pdf, setPdf] = useState<Blob>();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const onBlob = useCallback((blob: Blob | undefined) => setPdf(blob), []);
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const act = async (
    work: () => Promise<unknown>,
    done?: string,
    refreshAfter = true,
  ) => {
    setBusy(true);
    try {
      await work();
      if (refreshAfter) await refresh();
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
      await saveStream(stream, `${template.name}.${template.format}`);
    });
  // "In thử" opens the PDF the preview already made; nothing is asked of the server twice.
  const tryPrint = () => {
    if (!pdf) return;
    const url = URL.createObjectURL(pdf);
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className='flex flex-col gap-3 p-3 @container'>
      {template.builtin && template.active ? null : (
        <div className='flex flex-wrap items-center gap-2'>
          {template.builtin ? null : (
            <Badge variant='outline' className='rounded-md'>
              {t('printRedo.own')}
            </Badge>
          )}
          {template.active ? null : (
            <Badge variant='outline' className='rounded-md'>
              {t('print.admin.state.off')}
            </Badge>
          )}
        </div>
      )}

      <div className='grid gap-3 @2xl:grid-cols-[minmax(0,1fr)_17rem] @2xl:items-start'>
        <TemplatePreviewPane template={template} onBlob={onBlob} />

        <div className='flex min-w-0 flex-col gap-3'>
          <div className='grid grid-cols-3 gap-2 @2xl:grid-cols-1'>
            <Button
              variant='outline'
              disabled={!pdf}
              className='pointer-coarse:min-h-11'
              onClick={tryPrint}
            >
              <PrinterIcon aria-hidden />
              {t('printRedo.tryPrint')}
            </Button>
            <Button
              variant='outline'
              disabled={busy}
              className='pointer-coarse:min-h-11'
              onClick={() => void download()}
            >
              <DownloadIcon aria-hidden />
              {t('printRedo.downloadShort')}
            </Button>
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              render={<Link to='replace' />}
              nativeButton={false}
            >
              <UploadIcon aria-hidden />
              {t('printRedo.replaceShort')}
            </Button>
          </div>

          <div className='flex flex-col gap-2'>
            {/* A switch that cannot be moved is not drawn: the default says so, the on/off switch waits for another default. */}
            {template.isDefault ? (
              <span className='inline-flex items-center gap-1.5 text-sm'>
                <CheckIcon
                  className='size-4 text-(--status-success)'
                  aria-hidden
                />
                {t('printRedo.defaultFor')}
              </span>
            ) : (
              <TouchSwitch
                id='print-template-default'
                checked={false}
                disabled={busy || !template.active}
                onCheckedChange={(next) =>
                  next
                    ? void patch(
                        { isDefault: true },
                        t('print.admin.actions.defaultDone', {
                          name: template.name,
                        }),
                      )
                    : undefined
                }
                label={t('printRedo.defaultFor')}
              />
            )}
            {template.isDefault && template.active ? null : (
              <TouchSwitch
                id='print-template-active'
                checked={template.active}
                disabled={busy}
                onCheckedChange={(active) => void patch({ active })}
                label={t('printRedo.activeLabel')}
              />
            )}
            {!template.followsLanguage ? null : (
              <Select
                items={[
                  {
                    value: NO_LANGUAGE,
                    label: t('print.admin.defaultLanguage.none'),
                  },
                  ...PRINT_LANGUAGES.map((item) => ({
                    value: item,
                    label: t(`print.languages.${item}`),
                  })),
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
                  className='w-full'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LANGUAGE}>
                    {t('print.admin.defaultLanguage.none')}
                  </SelectItem>
                  {PRINT_LANGUAGES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {t(`print.languages.${item}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {stats ? (
            <section
              className='flex flex-col gap-2'
              data-testid='print-template-stats'
            >
              <h3 className='text-sm font-semibold'>
                {t('printRedo.stats.title', { days: stats.days })}
              </h3>
              {stats.runs === 0 ? (
                <p className='text-sm text-muted-foreground'>
                  {t('printRedo.stats.none')}
                </p>
              ) : (
                <>
                  <p className='text-sm'>
                    {t('printRedo.stats.summary', {
                      runs: stats.runs,
                      people: stats.people,
                    })}
                  </p>
                  <ul className='flex flex-col divide-y rounded-lg border text-sm'>
                    {stats.recent.map((run) => (
                      <li
                        key={`${run.at}-${run.by ?? ''}`}
                        className='flex flex-wrap justify-between gap-x-4 px-3 py-2'
                      >
                        <span>{run.by ?? t('printRedo.stats.system')}</span>
                        <span className='text-muted-foreground'>
                          {dateFormat.format(new Date(run.at))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          ) : null}

          <section className='flex flex-col gap-2'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <h3 className='text-sm font-semibold'>{t('printRedo.others')}</h3>
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                nativeButton={false}
                render={
                  <Link
                    to={{
                      pathname: '../upload',
                      search: `?target=${template.targetKind}:${template.targetKey}`,
                    }}
                    relative='path'
                  />
                }
              >
                <UploadIcon aria-hidden />
                {t('printRedo.newForType')}
              </Button>
            </div>
            <ul className='divide-border border-border flex flex-col divide-y rounded-lg border'>
              {siblings.map((item) => (
                <li
                  key={item.id}
                  className='flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm'
                >
                  <Link
                    to={`../${encodeURIComponent(item.id)}`}
                    relative='path'
                    replace
                    aria-current={item.id === template.id ? 'true' : undefined}
                    className={
                      item.id === template.id
                        ? 'min-w-0 flex-1 basis-48 font-semibold break-words'
                        : 'min-w-0 flex-1 basis-48 break-words hover:underline'
                    }
                  >
                    {item.builtin ? t('printRedo.standard') : item.name}
                    {item.whenValue
                      ? ` (${t(`print.admin.conditionValues.${item.whenValue}`, { defaultValue: item.whenValue })})`
                      : ''}
                  </Link>
                  {item.isDefault ? (
                    <CheckIcon
                      className='size-4 text-(--status-success)'
                      aria-label={t('print.admin.state.default')}
                    />
                  ) : (
                    <Button
                      variant='ghost'
                      size='sm'
                      disabled={busy || !item.active}
                      className='pointer-coarse:min-h-11'
                      onClick={() =>
                        void act(
                          () =>
                            write(api, {
                              path: `print/templates/${encodeURIComponent(item.id)}`,
                              method: 'PATCH',
                              json: { isDefault: true },
                            }),
                          t('print.admin.actions.defaultDone', {
                            name: item.name,
                          }),
                        )
                      }
                    >
                      {t('printRedo.makeDefault')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className='flex flex-col gap-2'>
            <h3 className='text-sm font-semibold'>
              {t('print.admin.revisions.title')}
            </h3>
            {revisions.isPending ? <Loading /> : null}
            <ul className='divide-border border-border flex flex-col divide-y rounded-lg border'>
              {(revisions.data ?? []).map((revision) => (
                <li
                  key={revision.id}
                  className='flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm'
                >
                  <span className='flex min-w-0 flex-1 basis-60 flex-col'>
                    <span className='font-medium'>
                      {t('print.admin.revisionNumber', {
                        number: revision.revision,
                      })}
                      {revision.current ? (
                        <Badge
                          variant='outline'
                          className='text-[var(--status-success)] ml-2 rounded-md'
                        >
                          {t('print.admin.revisions.current')}
                        </Badge>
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
                            t('print.admin.revisions.useDone', {
                              number: revision.revision,
                            }),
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
        </div>
      </div>

      <ConfirmDialog
        open={deleting}
        onClose={() => !busy && setDeleting(false)}
        title={t('print.admin.delete.title', { name: template.name })}
        description={t('print.admin.delete.description')}
        confirmLabel={t('print.admin.actions.delete')}
        busy={busy}
        onConfirm={() =>
          void act(
            async () => {
              await write(api, {
                path: `print/templates/${encodeURIComponent(template.id)}`,
                method: 'DELETE',
              });
              setDeleting(false);
              void navigate('..', { relative: 'path' });
              // The drawer is still closing: refresh everything but the template that is gone.
              await refresh(template.id);
            },
            undefined,
            false,
          )
        }
      />
    </div>
  );
}
