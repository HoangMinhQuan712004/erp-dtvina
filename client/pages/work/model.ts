/** What the "Công việc" page shares (.agents/rules/assignment.md, "Trang Công việc"). */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Download,
  FileText,
  Hammer,
  PackagePlus,
  Send,
  ShoppingBasket,
  Truck,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';

import {
  workRefusal,
  useRefreshWork,
  type IntakeMode,
  type WorkItem,
} from '#components/assignment/model';
import type { Tone } from '#components/tone';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  useSubmissions,
} from '#hooks/use-submissions';

export type Translate = (
  key: string,
  options?: Record<string, unknown>,
) => string;

export interface WorkTab {
  readonly id: string;
  readonly title: string;
  readonly role: 'dispatch' | 'pool';
  readonly mode: IntakeMode;
  readonly queued: number;
  readonly open: number;
}

/** The work tables' rows as the mockups draw them: a 40px head, two-line rows of 57px. */
export const TABLE_CLASS = [
  // Unlayered rules in styles.css set the head's and the cells' box, so these need `!`.
  '[&_[data-slot=table]]:bg-card',
  '[&_[data-slot=table-head]]:!h-10 [&_[data-slot=data-table-filler]]:!h-10',
  '[&_[data-slot=table-head]]:!px-3.5 [&_[data-slot=table-cell]]:!px-3.5',
  '[&_[data-slot=table-head]]:!text-[0.8125rem] [&_[data-slot=table-head]]:!font-semibold',
  '[&_[data-slot=table-cell]]:!text-sm [&_tbody_tr_td]:h-[57px]',
  // The "Người làm" button fills its cell, 6px from the column lines.
  '[&_tbody_td:has([data-slot=work-assignee])]:!px-1.5',
].join(' ');

/** The given name, as people call each other ("Bùi Văn Long" → "Long"). */
export const shortName = (name: string): string =>
  name.trim().split(/\s+/u).at(-1) ?? name;

export interface Look {
  readonly icon: LucideIcon;
  readonly tone: Tone;
}

const STEP_LOOK: Record<string, Look> = {
  'salesOrder.deliver': { icon: Truck, tone: 'orange' },
  'salesOrder.produce': { icon: Hammer, tone: 'amber' },
  'deliveryNote.invoice': { icon: FileText, tone: 'orange' },
  'materialRequest.buy': { icon: ShoppingBasket, tone: 'blue' },
  'materialRequest.supply': { icon: Warehouse, tone: 'amber' },
  'purchaseOrder.receive': { icon: Download, tone: 'blue' },
  'purchaseReceipt.invoice': { icon: FileText, tone: 'blue' },
  'workOrder.issue': { icon: Warehouse, tone: 'amber' },
  'workOrder.produced': { icon: PackagePlus, tone: 'teal' },
};

export const MANUAL_LOOK: Look = { icon: Send, tone: 'slate' };

export const lookOf = (stepId: string): Look =>
  STEP_LOOK[stepId] ?? { icon: FileText, tone: 'blue' };

/** "Giao hàng": the step's name, or the type to create when a step has none. */
export function stepName(
  item: WorkItem,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  return item.title
    ? t(item.title, { defaultValue: item.title })
    : t(item.target.typeTitle, { defaultValue: item.target.type });
}

/** The button that makes the document of an item: by target, "Giao tiếp" once some is delivered. */
export function makeLabel(item: WorkItem, t: Translate): string {
  const done = item.summary?.done ?? 0;
  if (item.summary?.drafts.length) return t('workPage.actions.continue');
  if (item.summary?.card) return t('workPage.actions.work');
  switch (item.target.type) {
    case 'deliveryNote':
      return t(
        done > 0
          ? 'workPage.actions.continueDelivery'
          : 'workPage.actions.makeDelivery',
      );
    case 'purchaseReceipt':
      return t('workPage.actions.receive');
    case 'manufactureTransfer':
      return t('workPage.actions.issue');
    case 'manufactureEntry':
      return t('workPage.actions.produced');
    case 'salesInvoice':
    case 'purchaseInvoice':
      return t('workPage.actions.invoice');
    case 'workOrder':
      return t('workPage.actions.produce');
    case 'purchaseOrder':
      return t('workPage.actions.buy');
    case 'stockEntry':
      return t('workPage.actions.supply');
    default:
      return t('workPage.actions.create');
  }
}

const dayNumber = (date: Date): number =>
  Math.floor(
    (date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000,
  );

const pad = (value: number) => String(value).padStart(2, '0');

export const shortDate = (iso: string): string => {
  const date = new Date(iso);
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
};

export const clock = (iso: string): string => {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** "Trễ 1 ngày", "Hôm nay", "24/12". `day` is a date without time (a ToDo's due date): late only after that day. */
export function dueLabel(
  due: string | null,
  t: Translate,
  now: number,
  day = false,
): { readonly text: string; readonly late: boolean } | null {
  if (!due) return null;
  const date = new Date(day ? `${due.slice(0, 10)}T23:59:59` : due);
  const late = date.getTime() < now;
  const days = dayNumber(new Date(now)) - dayNumber(date);
  if (late) {
    if (days > 0)
      return { text: t('workPage.due.late', { count: days }), late };
    const minutes = Math.max(1, Math.round((now - date.getTime()) / 60_000));
    return {
      text:
        minutes >= 60
          ? t('workPage.due.lateHours', { count: Math.floor(minutes / 60) })
          : t('workPage.due.lateMinutes', { count: minutes }),
      late,
    };
  }
  if (days === 0) return { text: t('workPage.due.today'), late };
  return { text: shortDate(date.toISOString()), late };
}

/**
 * When an item is wanted: the source's own date (a whole day) or the item's deadline, whichever comes first. `at` is the
 * moment it is late from.
 */
function wanted(
  item: WorkItem,
): { readonly iso: string; readonly day: boolean; readonly at: number } | null {
  const date = item.summary?.due
    ? {
        iso: item.summary.due,
        day: true,
        at: new Date(`${item.summary.due}T23:59:59`).getTime(),
      }
    : null;
  const own = item.dueAt
    ? { iso: item.dueAt, day: false, at: new Date(item.dueAt).getTime() }
    : null;
  if (!date || !own) return date ?? own;
  return own.at < date.at ? own : date;
}

/** For sorting: what is wanted soonest first, what has no date last. */
export const dueTime = (item: WorkItem): number =>
  wanted(item)?.at ?? Number.MAX_SAFE_INTEGER;

export function workDue(item: WorkItem, t: Translate, now: number) {
  const due = wanted(item);
  return due ? dueLabel(due.iso, t, now, due.day) : null;
}

/** When something happened: the time today, "hôm qua", else the day. */
export function whenLabel(iso: string, t: Translate, now: number): string {
  const days = dayNumber(new Date(now)) - dayNumber(new Date(iso));
  if (days === 0) return clock(iso);
  if (days === 1) return t('workPage.when.yesterday');
  return shortDate(iso);
}

export const numberText = (value: number, language: string): string =>
  value.toLocaleString(language, { maximumFractionDigits: 3 });

/** The goods of an item: the first line with something left, how much, and the progress when part is done. */
export function goodsText(
  item: WorkItem,
  t: Translate,
  language: string,
): { readonly main: string; readonly progress: string | null } {
  const summary = item.summary;
  if (!summary?.goods) return { main: '', progress: null };
  const { name, more } = summary.goods;
  const total = (summary.done ?? 0) + (summary.left ?? 0);
  const main =
    more > 0
      ? t('workPage.goods.more', { name, count: more })
      : summary.uom && total > 0
        ? t('workPage.goods.qty', {
            name,
            qty: numberText(total, language),
            uom: summary.uom,
          })
        : name;
  // Lines in different units (no one `uom`) do not add up: then words only, never a sum of pieces, kilos and sets (#218).
  const adds = more === 0 || Boolean(summary.uom);
  const progress =
    summary.done && summary.left
      ? t(
          `workPage.goods.${
            item.stepId === 'salesOrder.deliver'
              ? 'progress'
              : item.stepId === 'purchaseOrder.receive'
                ? 'progressReceived'
                : 'progressOther'
          }${adds ? '' : 'Some'}`,
          {
            done: numberText(summary.done, language),
            left: numberText(summary.left, language),
          },
        )
      : null;
  const supply = summary.supply;
  const there = !supply
    ? null
    : supply.kind === 'issue'
      ? supply.short
        ? t('workPage.goods.materialsShort', { count: supply.short })
        : t('workPage.goods.materialsReady')
      : !supply.ready
        ? t('workPage.goods.waiting')
        : supply.can < supply.left
          ? t(`workPage.goods.${adds ? 'partReady' : 'partReadyMany'}`, {
              can: numberText(supply.can, language),
              left: numberText(supply.left, language),
            })
          : t('workPage.goods.ready');
  return {
    main,
    progress: [progress, there].filter(Boolean).join(', ') || null,
  };
}

// The legal form says nothing on a task row: "Công ty TNHH Nhựa Đại Phát" reads "Nhựa Đại Phát", as in the mockup.
const LEGAL_FORM =
  /^(công ty( trách nhiệm hữu hạn| tnhh| cổ phần| cp)?( một thành viên| mtv)?)\s+/iu;

export function shortParty(name: string): string {
  return name.replace(LEGAL_FORM, '');
}

export function partyText(item: WorkItem, t: Translate): string {
  const party = shortParty(item.summary?.party ?? '');
  if (!party) return '';
  if (item.stepId === 'workOrder.issue')
    return t('workPage.party.for', { name: party });
  if (item.stepId === 'workOrder.produced')
    return t('workPage.party.from', { name: party });
  return party;
}

export type Post = (
  target: string,
  stamp: string,
  path: string,
  json: Record<string, unknown>,
) => Promise<unknown>;

function takenName(error: unknown): string | undefined {
  const payload = (error as { payload?: { error?: { metadata?: unknown } } })
    ?.payload?.error?.metadata as { takenByName?: string } | undefined;
  return payload?.takenByName;
}

/**
 * The writes of the page: an operation key per click (assignment.md, "Submission keys"), a toast for what happened, the
 * lists read again. `run` puts several writes under one button.
 */
export function useWorkAction(): {
  readonly busy: boolean;
  readonly send: (
    target: string,
    stamp: string,
    path: string,
    json: Record<string, unknown>,
    done?: string,
  ) => Promise<boolean>;
  readonly run: (work: (post: Post) => Promise<unknown>) => Promise<boolean>;
} {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  const refresh = useRefreshWork();
  const submissions = useSubmissions();
  const [busy, setBusy] = useState(false);
  const post: Post = (target, stamp, path, json) =>
    submissions.run(target, stamp, { path, json }, (key, signal) =>
      api
        .request<{ data: unknown }>({
          path,
          method: 'POST',
          json,
          headers: { 'Idempotency-Key': key },
          signal,
        })
        .then((response) => response?.data ?? true),
    );
  const run = async (
    work: (send: Post) => Promise<unknown>,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      await work(post);
      refresh();
      return true;
    } catch (error) {
      const refusal = workRefusal(error);
      const name = takenName(error);
      toaster.show({
        type: 'error',
        title:
          refusal.reason === 'ITEM_TAKEN' && name
            ? t('workPage.toast.takenBy', { name })
            : t(
                isPendingSubmission(error)
                  ? PENDING_SUBMISSION_MESSAGE
                  : refusal.key,
              ),
      });
      refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };
  return {
    busy,
    run,
    send: async (target, stamp, path, json, done) => {
      const ok = await run((send) => send(target, stamp, path, json));
      if (ok && done) toaster.show({ type: 'success', title: done });
      return ok;
    },
  };
}
