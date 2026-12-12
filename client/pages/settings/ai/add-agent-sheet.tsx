import { useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import type { AvailableModelsPage } from '@nocobase/app-plugin-agents/shared/agents';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { AiSheet, AiSheetFrame } from './ai-sheet.js';
import { Skeleton } from '#components/ui/skeleton';

import { LoadError, PlainEmpty } from './bits.js';
import { toolTitle } from './model.js';
import { useLoad } from './use-load.js';

type Row = AvailableModelsPage['data'][number];

/**
 * "Thêm agent": the tool and model pairs the runners report, grouped by tool (docs/design/lam-lai-ai-2.md, mục 5,
 * luồng 3). A pair that already has an agent cannot be picked again; the rest are created enabled with the plugin's own
 * suggested description.
 */
export function AddAgentSheet({
  open,
  onClose,
  onCreated,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCreated: (agentId: string | null) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const models = useLoad<{ tool: string; rows: Row[] }[]>(
    'ai:available-models',
    async () => {
      const groups = await api.availableModelGroups();
      return Promise.all(
        groups.data.map(async (group) => ({
          tool: group.tool,
          rows: [...(await api.availableModelRows(group.tool)).data],
        })),
      );
    },
    open,
  );
  const keyOf = (row: Row) => `${row.tool}\u0000${row.model}`;
  const all = (models.data ?? []).flatMap((group) => group.rows);
  const create = async () => {
    setBusy(true);
    let last: string | null = null;
    try {
      for (const key of picked) {
        const row = all.find((item) => keyOf(item) === key);
        if (!row) continue;
        const suggestion = row.suggestion;
        const description =
          (i18n.language.startsWith('zh') ? suggestion?.zh : suggestion?.en) ??
          t('aiDesk.agents.defaultGoodAt', { model: row.displayModel });
        const agent = await api.createRunnerAgent({
          tool: row.tool,
          model: row.model,
          displayModel: row.displayModel,
          description,
        });
        last = agent.id;
      }
      toaster.show({
        type: 'success',
        title: t('aiDesk.agents.added', { count: picked.length }),
      });
      setPicked([]);
      onCreated(last);
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.agents.addFailed') });
    } finally {
      setBusy(false);
    }
  };
  return (
    <AiSheet open={open} onClose={onClose} testId='ai-add-agent'>
      <AiSheetFrame
        title={t('aiDesk.agents.addTitle')}
        onClose={onClose}
        footer={
          <>
            <Button variant='outline' onClick={onClose}>
              {t('aiDesk.cancel')}
            </Button>
            <PendingButton
              busy={busy}
              disabled={picked.length === 0}
              onClick={() => void create()}
            >
              {t('aiDesk.agents.addConfirm', { count: picked.length })}
            </PendingButton>
          </>
        }
      >
        <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 pb-6 text-sm'>
          {models.error ? (
            <LoadError error={models.error} retry={models.reload} />
          ) : !models.data ? (
            <Skeleton className='h-32' />
          ) : models.data.length === 0 || all.length === 0 ? (
            <PlainEmpty title={t('aiDesk.agents.addNone')}>
              <Link
                to='/settings/runtimes'
                className='text-primary underline-offset-4 hover:underline'
              >
                {t('aiDesk.agents.addNoneLink')}
              </Link>
            </PlainEmpty>
          ) : (
            models.data.map((group) => (
              <section key={group.tool} className='flex flex-col gap-2'>
                <h3 className='font-medium'>{toolTitle(group.tool)}</h3>
                {group.rows.map((row) => {
                  const taken = row.agentId !== null;
                  const usable = row.availability === 'available';
                  return (
                    <Label
                      key={keyOf(row)}
                      className='items-start gap-2 font-normal'
                    >
                      <Checkbox
                        disabled={taken || !usable}
                        checked={picked.includes(keyOf(row))}
                        onCheckedChange={(on) =>
                          setPicked((current) =>
                            on
                              ? [...current, keyOf(row)]
                              : current.filter((key) => key !== keyOf(row)),
                          )
                        }
                      />
                      <span className='flex min-w-0 flex-col'>
                        <span>{row.displayModel}</span>
                        <span className='text-xs text-muted-foreground'>
                          {taken
                            ? t('aiDesk.agents.addTaken')
                            : usable
                              ? t('aiDesk.agents.addRunners', {
                                  names: row.runners.names.join(', '),
                                })
                              : t(
                                  `aiDesk.agents.addUnavailable.${row.availability}`,
                                )}
                        </span>
                      </span>
                    </Label>
                  );
                })}
              </section>
            ))
          )}
        </div>
      </AiSheetFrame>
    </AiSheet>
  );
}
