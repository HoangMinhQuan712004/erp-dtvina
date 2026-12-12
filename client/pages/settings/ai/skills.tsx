import { useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import {
  GLOBAL_SKILL_TARGET,
  type Skill,
} from '@nocobase/app-plugin-agents/shared/skills';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { BookOpenIcon, PlusIcon, TerminalIcon } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';
import { Outlet, useNavigate } from 'react-router';

import { DataTable } from '#components/data-table';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

import { agoText, bytesText } from '../technical/format.js';
import {
  LoadError,
  LookCell,
  PlainEmpty,
  Section,
  TableSkeleton,
} from './bits.js';
import { AiDeskFrame } from './frame.js';
import { forgetAi, useLoad } from './use-load.js';

/**
 * System settings → AI → Skill (docs/design/lam-lai-ai-2.md, mục 7.1): the list. Opening a skill, "Skill mới" and the
 * editor stay the plugin's own child routes (`skills/new`, `skills/:skillId`), which `<Outlet />` keeps working.
 */
export default function SkillsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const navigate = useNavigate();
  const manage = useSetting('agents.skills', 'manage');
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const skills = useLoad<Skill[]>('ai:skills', () => api.skills());
  const attached = useLoad<string[]>('ai:skills-default', () =>
    api.scopeSkills(GLOBAL_SKILL_TARGET.scope, GLOBAL_SKILL_TARGET.scopeId),
  );
  const list = skills.data ?? [];
  const defaults = new Set(attached.data ?? []);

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

  const columns: ColumnDef<Skill>[] = [
    {
      id: 'name',
      header: t('aiDesk.skills.columns.name'),
      accessorFn: (skill) => skill.name,
      meta: { wrap: true, minWidth: 220 },
      cell: ({ row }) => (
        <LookCell
          look={
            row.original.scriptCount > 0
              ? { icon: TerminalIcon, tone: 'amber' }
              : { icon: BookOpenIcon, tone: 'blue' }
          }
          primary={row.original.name}
          secondary={
            row.original.description ? (
              <span className='line-clamp-1'>{row.original.description}</span>
            ) : undefined
          }
        />
      ),
    },
    {
      id: 'version',
      header: t('aiDesk.skills.columns.version'),
      accessorFn: (skill) => skill.version,
      meta: { autoHide: 3, fitWidth: 100 },
      cell: ({ row }) => `v${row.original.version}`,
    },
    {
      id: 'files',
      header: t('aiDesk.skills.columns.files'),
      accessorFn: (skill) => skill.fileCount,
      meta: { autoHide: 4, fitWidth: 100 },
      cell: ({ row }) =>
        `${row.original.fileCount} (${bytesText(row.original.size, i18n.language)})`,
    },
    {
      id: 'updated',
      header: t('aiDesk.skills.columns.updated'),
      accessorFn: (skill) => skill.updatedAt,
      meta: { autoHide: 2, fitWidth: 140 },
      cell: ({ row }) => agoText(row.original.updatedAt, i18n.language),
    },
    {
      id: 'default',
      header: t('aiDesk.skills.columns.default'),
      enableSorting: false,
      meta: { autoHide: 5, fitWidth: 140 },
      cell: ({ row }) =>
        defaults.has(row.original.id) ? t('aiDesk.yes') : t('aiDesk.no'),
    },
  ];
  const open = (skill: Skill) => void navigate(`/settings/skills/${skill.id}`);

  return (
    <AiDeskFrame>
      <>
        <LoadError error={skills.error} retry={skills.reload} />
        <Section
          testId='ai-skills'
          actions={
            manage ? (
              <>
                <input
                  ref={fileRef}
                  type='file'
                  accept='.zip,application/zip'
                  className='hidden'
                  data-testid='ai-skill-file'
                  onChange={(event) => {
                    const picked = event.target.files?.[0];
                    if (picked) void importZip(picked);
                  }}
                />
                <PendingButton
                  type='button'
                  variant='outline'
                  busy={importing}
                  onClick={() => fileRef.current?.click()}
                >
                  {t('aiDesk.skills.import')}
                </PendingButton>
                <Button onClick={() => void navigate('/settings/skills/new')}>
                  <PlusIcon aria-hidden />
                  {t('aiDesk.skills.add')}
                </Button>
              </>
            ) : null
          }
        >
          {!skills.data && !skills.error ? <TableSkeleton /> : null}
          {skills.data ? (
            list.length === 0 ? (
              <PlainEmpty
                title={t('aiDesk.skills.emptyTitle')}
                icon={BookOpenIcon}
                tone='amber'
              />
            ) : (
              <DataTable<Skill>
                tableId={null}
                columns={columns}
                data={list}
                getRowId={(skill) => skill.id}
                pagination={false}
                onRowClick={(row) => open(row.original)}
                renderCard={(row) => (
                  <div
                    role='button'
                    tabIndex={0}
                    onClick={() => open(row.original)}
                    onKeyDown={(event) =>
                      event.key === 'Enter' && open(row.original)
                    }
                    className='flex min-h-11 flex-col gap-1 rounded-lg border p-3 text-sm'
                  >
                    <span className='font-medium'>{row.original.name}</span>
                    {row.original.description ? (
                      <span className='line-clamp-2 text-muted-foreground'>
                        {row.original.description}
                      </span>
                    ) : null}
                  </div>
                )}
              />
            )
          ) : null}
        </Section>
      </>
      <Outlet />
    </AiDeskFrame>
  );
}
