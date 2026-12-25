import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useTranslation } from '@nocobase/i18n/client';
import { Laptop } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';

interface Runner {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly version?: string | null;
  readonly lastSeenAt?: string | null;
  readonly ownerUserId: string | null;
  readonly trust: string;
}

/** The machines the person connected themselves, as rows of one card under the agents; nothing at all when they connected none. */
export function MyMachines({
  userId,
}: {
  readonly userId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const [mine, setMine] = useState<readonly Runner[]>([]);
  useEffect(() => {
    let active = true;
    (api.runners() as Promise<readonly Runner[]>).then(
      (runners) => {
        if (active)
          setMine(
            runners.filter(
              (runner) =>
                runner.ownerUserId === userId && runner.trust !== 'team',
            ),
          );
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [api, userId]);
  if (!mine.length) return null;
  return (
    <div className='bg-card mt-2.5 divide-y overflow-hidden rounded-[14px] border'>
      {mine.map((runner) => (
        <div
          key={runner.id}
          data-testid='me-runtime'
          className='flex min-h-14 items-center gap-3 px-4 py-3'
        >
          <IconTile icon={Laptop} tone='green' size={32} />
          <div className='min-w-0 flex-1'>
            <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
              <span className='text-14 min-w-0 font-semibold break-words'>
                {runner.name}
              </span>
              <StatusBadge
                tone={runner.status === 'online' ? 'success' : 'neutral'}
                size='sm'
              >
                {t(`personal.agent.status.${runner.status}`, {
                  defaultValue: runner.status,
                })}
              </StatusBadge>
            </div>
            <p className='text-13 text-muted-foreground'>
              {runner.lastSeenAt
                ? t('personal.me.agent.machineSeen', {
                    time: new Date(runner.lastSeenAt).toLocaleTimeString(
                      i18n.language,
                      { hour: '2-digit', minute: '2-digit' },
                    ),
                  })
                : t('personal.me.agent.machine')}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
