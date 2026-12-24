/**
 * Route `/work`, "Công việc" (docs/design and .agents/rules/assignment.md, "Trang Công việc"): my work, the documents
 * to decide, and one tab for each department whose work I divide or take. `?tab=`, `?view=`, `?workItem=`.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { ScrollTabs, type ScrollTab } from '#components/scroll-tabs';
import { Skeleton } from '#components/ui/skeleton';
import { Tabs } from '#components/ui/tabs';
import { useWorkBadge } from '#hooks/use-work-badge';
import { DeferredApprovalsProvider } from '#extensions/nocobase-inbox/deferred-decisions';

import { ApprovalsTab, type ApprovalView } from './approvals-tab.js';
import { useWorkTabs } from './data.js';
import { ItemDrawer } from './item-drawer.js';
import { MineTable } from './mine-table.js';
import type { WorkTab } from './model.js';
import { UnitTable } from './unit-table.js';

const APPROVAL_VIEWS: readonly ApprovalView[] = ['waiting', 'sent', 'handled'];

/** "Việc phòng Kho": the unit's own name inside the sentence. */
const inSentence = (title: string) =>
  /^(Phòng|Tổ|Ban|Bộ phận|Xưởng|Nhóm) /u.test(title)
    ? title.charAt(0).toLocaleLowerCase('vi') + title.slice(1)
    : title;

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export default function WorkPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const units = useWorkTabs();
  const badge = useWorkBadge();
  const now = useNow();
  const [split, setSplit] = useState<string | null>(null);

  // Where to start without `?tab=`: decided once, when the numbers first arrive, so the page never jumps later.
  const [start, setStart] = useState<string | null>(null);
  if (start === null && badge && units)
    setStart(
      badge.mine
        ? 'mine'
        : badge.approvals
          ? 'approvals'
          : units.some((unit) => unit.queued)
            ? `unit:${units.find((unit) => unit.queued)!.id}`
            : 'mine',
    );

  // `?tab=queue` (the home page) is the first department with work nobody has.
  const wanted = params.get('tab') ?? start;
  const queued = units?.find((entry) => entry.queued);
  const asked =
    wanted === 'queue' && units
      ? queued
        ? `unit:${queued.id}`
        : 'mine'
      : wanted;
  const unit: WorkTab | undefined = units?.find(
    (entry) => `unit:${entry.id}` === asked,
  );
  const tab = unit ? `unit:${unit.id}` : asked === 'approvals' ? asked : 'mine';
  const rawView = params.get('view');
  const view = rawView === 'done' ? 'done' : 'open';
  const approvalView = APPROVAL_VIEWS.includes(rawView as ApprovalView)
    ? (rawView as ApprovalView)
    : 'waiting';
  const itemId = params.get('workItem');

  const change = (
    values: Record<string, string | null>,
    replace: boolean = true,
  ) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [key, value] of Object.entries(values))
          if (value === null) next.delete(key);
          else next.set(key, value);
        return next;
      },
      { replace },
    );
  const openItem = (id: string) => change({ workItem: id }, false);

  const tabs: ScrollTab[] = [
    {
      value: 'mine',
      label: t('workPage.tabs.mine'),
      ...(badge?.mine ? { count: badge.mine } : {}),
    },
    {
      value: 'approvals',
      label: t('workPage.tabs.approvals'),
      ...(badge?.approvals ? { count: badge.approvals } : {}),
    },
    ...(units ?? []).map((entry) => ({
      value: `unit:${entry.id}`,
      label: t('workPage.tabs.unit', { name: inSentence(entry.title) }),
      // The same number as "Đang mở" under it.
      ...(entry.open ? { count: entry.open } : {}),
    })),
  ];
  // The tab asked for is not known until the departments are.
  const waiting =
    asked === null ||
    asked === 'queue' ||
    (asked.startsWith('unit:') && !units);

  return (
    <section
      data-slot='work-page'
      className='laptop-zoom flex min-h-full w-full flex-col bg-background'
    >
      {/* The mockup's strip: white across the whole width, the line under it, the chosen tab in the primary colour. */}
      <div className='border-b px-4 pt-1.5 sm:px-6 [&_.border-b]:border-b-0 [&_[data-slot=tabs-trigger]]:after:!bg-primary [&_[data-slot=tabs-trigger][data-active]>span]:!bg-primary/10 [&_[data-slot=tabs-trigger][data-active]>span]:!text-primary [&_[data-slot=tabs-list]]:!border-b-0 [&_[data-slot=tabs-list]]:h-10 [&_[data-slot=tabs-list]]:gap-3 [&_[data-slot=tabs-trigger]]:text-[0.9375rem] [&_[data-slot=tabs-trigger]]:font-semibold'>
        <Tabs
          value={tab}
          onValueChange={(next) =>
            change({ tab: String(next), view: null, workItem: null })
          }
        >
          <ScrollTabs value={tab} label={t('workPage.tabs.label')} tabs={tabs} />
        </Tabs>
      </div>
      <div className='flex-1 space-y-4 bg-muted/50 px-4 py-3.5 sm:px-6 md:py-[1.125rem]'>
        {waiting ? (
          <Skeleton className='h-72 w-full' />
        ) : unit ? (
          <UnitTable
            key={unit.id}
            tab={unit}
            view={view}
            onView={(next) =>
              change({ view: next === 'open' ? null : next, tab })
            }
            onOpen={openItem}
            splitRequest={split}
            now={now}
          />
        ) : tab === 'approvals' ? (
          <DeferredApprovalsProvider>
            <ApprovalsTab
              view={approvalView}
              onView={(next) =>
                change({ view: next === 'waiting' ? null : next, tab })
              }
              counts={{ waiting: badge?.approvals }}
              now={now}
            />
          </DeferredApprovalsProvider>
        ) : (
          <MineTable
            view={view}
            onView={(next) =>
              change({ view: next === 'open' ? null : next, tab })
            }
            onOpen={openItem}
            count={badge?.mine}
            now={now}
          />
        )}
      </div>
      <ItemDrawer
        itemId={itemId}
        onClose={() => change({ workItem: null })}
        onSplit={(id, unitId) => {
          setSplit(id);
          change({ tab: `unit:${unitId}`, view: null, workItem: null });
        }}
        now={now}
      />
    </section>
  );
}
