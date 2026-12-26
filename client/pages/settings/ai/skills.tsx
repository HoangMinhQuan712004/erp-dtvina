import { useToaster } from '@nocobase/app-client';
import { slashed } from '#lib/day-text';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import {
  GLOBAL_SKILL_TARGET,
  type Skill,
  type SkillView,
} from '@nocobase/app-plugin-agents/shared/skills';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { BookOpenIcon, PencilIcon, PlusIcon, UploadIcon } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';
import { Outlet, useNavigate } from 'react-router';

import { DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { useMediaQuery, TWO_PANES_QUERY } from '#components/list-detail/layout';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';
import { Skeleton } from '#components/ui/skeleton';

import { StatusLine } from '../technical/status-line.js';
import { LoadError, LookCell, PlainEmpty, TableSkeleton } from './bits.js';
import { AiDeskFrame } from './frame.js';
import { skillPreview } from './model.js';
import { forgetAi, useLoad } from './use-load.js';

/** "10/12" from an ISO time, in the viewer's own calendar. */
function shortDay(iso: string, locale: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? ''
    : slashed(
        new Intl.DateTimeFormat(locale, {
          day: '2-digit',
          month: '2-digit',
        }).format(at),
      );
}

/**
 * System settings → AI → Skill (vong-3/tinh-trang-ai v3): one sentence, the table of skills, and beside it (from 1024px)
 * the panel of the skill picked, which a phone opens as a bottom sheet. Opening the editor, "Viết skill" and the
 * version pages stay the plugin's own child routes (`skills/new`, `skills/:skillId`), which `<Outlet />` keeps working.
 *
 * What the skill library knows is what shows: who attached a skill comes from the team defaults (the list) and the
 * skill's own attachments (the panel). The plugin records neither how often a skill was used nor when last, so neither
 * shows: a column that is always empty is noise (principle 19). Add them when the server records usage.
 */
export default function SkillsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const navigate = useNavigate();
  const manage = useSetting('agents.skills', 'manage');
  const twoPanes = useMediaQuery(TWO_PANES_QUERY);
  const [importing, setImporting] = useState(false);
  const [picked, setPicked] = useState<string>();
  const [sheet, setSheet] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const skills = useLoad<Skill[]>('ai:skills', () => api.skills());
  const attached = useLoad<string[]>('ai:skills-default', () =>
    api.scopeSkills(GLOBAL_SKILL_TARGET.scope, GLOBAL_SKILL_TARGET.scopeId),
  );
  const people = useLoad('ai:people', () => api.users());
  const list = skills.data ?? [];
  const defaults = new Set(attached.data ?? []);
  const used = list.filter((skill) => defaults.has(skill.id)).length;
  const selectedId =
    picked && list.some((skill) => skill.id === picked) ? picked : list[0]?.id;
  const nameOfPerson = (id: string | null): string =>
    id === null
      ? t('aiDesk.skills.bySystem')
      : (people.data?.find((person) => person.id === id)?.name ?? '');

  const importZip = async (zip: File) => {
    setImporting(true);
    try {
      const upload = await api.uploadSkillFile(zip);
      const view = await api.importSkill({ archive: upload.id });
      toaster.show({ type: 'success', title: t('aiDesk.skills.imported') });
      forgetAi('ai:skills');
      skills.reload();
      void navigate(`/settings/skills/${view.id}`);
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.skills.importFailed') });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const edit = (id: string) => void navigate(`/settings/skills/${id}`);

  const columns: ColumnDef<Skill>[] = [
    {
      id: 'name',
      header: t('aiDesk.skills.columns.name'),
      accessorFn: (skill) => skill.name,
      meta: { wrap: true, minWidth: 220 },
      cell: ({ row }) => (
        <span data-selected={row.original.id === selectedId}>
          <LookCell
            look={{ icon: BookOpenIcon, tone: 'violet' }}
            primary={row.original.name}
            secondary={row.original.description || undefined}
          />
        </span>
      ),
    },
    {
      id: 'attached',
      header: t('aiDesk.skills.columns.attached'),
      accessorFn: (skill) => (defaults.has(skill.id) ? 0 : 1),
      meta: { wrap: true, fitWidth: 130 },
      cell: ({ row }) =>
        defaults.has(row.original.id) ? (
          t('aiDesk.skills.allAgents')
        ) : (
          <span className='text-muted-foreground'>
            {t('aiDesk.skills.notDefault')}
          </span>
        ),
    },
    {
      id: 'updated',
      header: t('aiDesk.skills.columns.updated'),
      accessorFn: (skill) => skill.updatedAt,
      meta: { wrap: true, autoHide: 2, fitWidth: 170 },
      cell: ({ row }) =>
        [
          nameOfPerson(row.original.updatedById),
          shortDay(row.original.updatedAt, i18n.language),
        ]
          .filter(Boolean)
          .join(', '),
    },
  ];
  const open = (skill: Skill) => {
    setPicked(skill.id);
    if (!twoPanes) setSheet(skill.id);
  };

  const buttons = manage ? (
    <>
      <input
        ref={fileRef}
        type='file'
        accept='.zip,application/zip'
        className='hidden'
        data-testid='ai-skill-file'
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importZip(file);
        }}
      />
      <PendingButton
        type='button'
        variant='outline'
        busy={importing}
        onClick={() => fileRef.current?.click()}
      >
        <UploadIcon aria-hidden />
        {t('aiDesk.skills.import')}
      </PendingButton>
      <Button onClick={() => void navigate('/settings/skills/new')}>
        <PlusIcon aria-hidden />
        {t('aiDesk.skills.add')}
      </Button>
    </>
  ) : null;

  const panel = (id: string) => (
    <SkillPanel
      id={id}
      global={defaults.has(id)}
      canEdit={manage}
      onEdit={() => edit(id)}
    />
  );

  return (
    <AiDeskFrame>
      <>
        <LoadError error={skills.error} retry={skills.reload} />
        <section className='flex flex-col gap-3' data-testid='ai-skills'>
          <StatusLine level={list.length > 0 ? 'ok' : 'idle'} actions={buttons}>
            {skills.data
              ? list.length === 0
                ? t('aiDesk.skills.summaryNone')
                : // The count of skills every agent uses waits for the team defaults, so it never reads "0" while they load.
                  attached.data
                  ? t('aiDesk.skills.summary', { total: list.length, used })
                  : t('aiDesk.skills.summaryTotal', { total: list.length })
              : t('settings.loading')}
          </StatusLine>
          <p className='text-sm text-muted-foreground'>
            {t('aiDesk.skills.hint')}
          </p>
          {!skills.data && !skills.error ? <TableSkeleton /> : null}
          {skills.data ? (
            list.length === 0 ? (
              <PlainEmpty
                title={t('aiDesk.skills.emptyTitle')}
                icon={BookOpenIcon}
                tone='violet'
              />
            ) : (
              <div className='grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]'>
                <div className="min-w-0 [&_tr:has([data-selected='true'])>td]:bg-accent">
                  <DataTable<Skill>
                    tableId='settings.ai.skills'
                    actionsColumnId={null}
                    columns={columns}
                    data={list}
                    getRowId={(skill) => skill.id}
                    pagination={false}
                    rowKeyboard
                    onRowClick={(row) => open(row.original)}
                    renderCard={(row) => (
                      <button
                        type='button'
                        onClick={() => open(row.original)}
                        className='flex min-h-8 pointer-coarse:min-h-11 w-full items-start gap-2.5 rounded-lg border p-3 text-left text-sm'
                      >
                        <IconTile icon={BookOpenIcon} tone='violet' size={32} />
                        <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                          <span className='font-medium break-words [overflow-wrap:anywhere]'>
                            {row.original.name}
                          </span>
                          {row.original.description ? (
                            <span className='text-muted-foreground'>
                              {row.original.description}
                            </span>
                          ) : null}
                          <span className='text-xs text-muted-foreground'>
                            {defaults.has(row.original.id)
                              ? t('aiDesk.skills.allAgents')
                              : t('aiDesk.skills.notDefault')}
                          </span>
                        </span>
                      </button>
                    )}
                  />
                </div>
                {twoPanes && selectedId ? (
                  <aside
                    aria-label={t('aiDesk.skills.title')}
                    className='min-w-0 rounded-lg border'
                    data-testid='ai-skill-panel'
                  >
                    {panel(selectedId)}
                  </aside>
                ) : null}
              </div>
            )
          ) : null}
        </section>
        {!twoPanes ? (
          <Sheet
            open={sheet !== undefined}
            onOpenChange={(next) => !next && setSheet(undefined)}
          >
            <SheetContent
              side='bottom'
              // The sheet's own × sits at the top right; the panel's head keeps 56px free on that side so "Sửa" never lies
              // under it (390, 2026-12-13).
              className='max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl p-0 [&_[data-testid=ai-skill-detail]>div:first-child]:pr-14'
              data-testid='ai-skill-sheet'
            >
              <SheetTitle className='sr-only'>
                {t('aiDesk.skills.title')}
              </SheetTitle>
              {sheet ? panel(sheet) : null}
            </SheetContent>
          </Sheet>
        ) : null}
      </>
      <Outlet />
    </AiDeskFrame>
  );
}

/**
 * The panel of one skill: its name and "Sửa", what it is for, the first lines of its text, then who it is attached to and
 * the files that go with it. Read from the plugin's own `GET /skills/:id`; nothing is guessed.
 */
function SkillPanel({
  id,
  global,
  canEdit,
  onEdit,
}: {
  readonly id: string;
  readonly global: boolean;
  readonly canEdit: boolean;
  readonly onEdit: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useAgentsApi();
  const detail = useLoad<SkillView>(`ai:skill:${id}`, () => api.skill(id));
  const view = detail.data;
  const preview = view ? skillPreview(view.content) : undefined;
  const attachments = [
    ...(global ? [t('aiDesk.skills.allAgents')] : []),
    ...(view?.attachments ?? [])
      .map((item) => item.name)
      .filter((name): name is string => Boolean(name)),
  ];
  const extras = (view?.files ?? []).filter((file) => file.path !== 'SKILL.md');
  const row = (label: string, value: ReactElement | string) => (
    <div className='flex items-baseline justify-between gap-4'>
      <dt className='shrink-0 text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 text-right break-words [overflow-wrap:anywhere]'>
        {value}
      </dd>
    </div>
  );
  return (
    <div className='flex min-w-0 flex-col' data-testid='ai-skill-detail'>
      <div className='flex items-center gap-2.5 border-b p-3'>
        <IconTile icon={BookOpenIcon} tone='violet' size={32} />
        <h2 className='min-w-0 flex-1 text-sm font-semibold break-words [overflow-wrap:anywhere]'>
          {view?.name ?? <Skeleton className='h-4 w-40' />}
        </h2>
        {canEdit && view ? (
          <Button variant='outline' size='sm' onClick={onEdit}>
            <PencilIcon aria-hidden />
            {t('aiDesk.skills.edit')}
          </Button>
        ) : null}
      </div>
      <LoadError error={detail.error} retry={detail.reload} />
      {!view && !detail.error ? (
        <div className='flex flex-col gap-2 p-3'>
          <Skeleton className='h-4 w-full' />
          <Skeleton className='h-4 w-4/5' />
          <Skeleton className='h-4 w-3/5' />
        </div>
      ) : null}
      {view && preview ? (
        <>
          <div className='flex flex-col gap-2 border-b p-3 text-sm'>
            {view.description ? (
              <p className='text-muted-foreground'>{view.description}</p>
            ) : null}
            {preview.lines.length > 0 ? (
              <p className='whitespace-pre-wrap'>{preview.lines.join('\n')}</p>
            ) : (
              <p className='text-muted-foreground'>
                {t('aiDesk.skills.noBody')}
              </p>
            )}
            {preview.more > 0 ? (
              <p className='text-muted-foreground'>
                {t('aiDesk.skills.more', { count: preview.more })}
              </p>
            ) : null}
          </div>
          <dl className='flex flex-col gap-2 p-3 text-sm'>
            {row(
              t('aiDesk.skills.detail.attached'),
              attachments.length > 0
                ? attachments.join(', ')
                : t('aiDesk.skills.notDefault'),
            )}
            {row(
              t('aiDesk.skills.detail.files'),
              extras.length > 0
                ? extras.map((file) => file.path).join(', ')
                : t('aiDesk.skills.detail.noFiles'),
            )}
          </dl>
        </>
      ) : null}
    </div>
  );
}
