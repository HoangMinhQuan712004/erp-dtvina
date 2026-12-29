import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import type { TabKey } from '../../../pages/home/factory/model.js';
import { WorkTabs } from '../../../pages/home/factory/panel.js';
import type { useWork } from './use-work.js';

export function WorkList({
  work: { tabs, late, approvals, open, currency, failed, retry },
}: {
  readonly work: ReturnType<typeof useWork>;
}): ReactElement {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<TabKey>();
  const [expanded, setExpanded] = useState(false);
  const counts: Record<TabKey, number | undefined> = {
    late: late?.count,
    approval: approvals?.count,
    open: open?.count,
  };
  const settled = tabs.every((key) => counts[key] !== undefined);
  const busy = tabs.find((key) => counts[key]);
  return (
    <section
      aria-label={t('dtvHome.work')}
      className='overflow-hidden rounded-xl border bg-card'
    >
      <div className='flex items-center justify-between gap-3 px-4 pt-3 pb-1'>
        <h2 className='font-heading text-16 font-semibold'>
          {t('dtvHome.work')}
        </h2>
        <Link
          to='/work'
          className='inline-flex items-center rounded-sm text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
        >
          {t('dtvHome.all')}
        </Link>
      </div>
      {settled && !busy && !failed ? (
        <p className='px-4 pt-1 pb-4 text-sm text-muted-foreground'>
          {t('homeFactory.nothing')}
        </p>
      ) : (
        <WorkTabs
          tab={chosen ?? (settled ? busy : undefined) ?? tabs[0]}
          tabs={tabs}
          onTab={(next) => {
            setChosen(next);
            setExpanded(false);
          }}
          expanded={expanded}
          onExpand={setExpanded}
          late={late}
          currency={currency}
          approvals={approvals}
          open={open}
          failed={failed}
          onRetry={retry}
        />
      )}
    </section>
  );
}
