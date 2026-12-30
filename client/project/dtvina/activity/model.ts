import {
  DraftingCompass,
  Ellipsis,
  Factory,
  Mail,
  Phone,
  Receipt,
  Star,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { companyToday } from '#lib/company-day';
import { dayKey, dayOf } from '#lib/day-format';

import type {
  Activity,
  ActivityKind,
} from '../../../../server/project/dtvina/activity/kinds.js';

/** What every view of the calendar reads and every write of it tells. */
export const ACTIVITIES = 'dtv/activities';

export const KIND_ICONS: Readonly<Record<ActivityKind, LucideIcon>> = {
  call: Phone,
  meeting: Users,
  email: Mail,
  quote: Receipt,
  drawing: DraftingCompass,
  survey: Factory,
  aftercare: Star,
  other: Ellipsis,
};

/** A plan as it is typed. */
export interface PlanDraft {
  readonly customerId: string | null;
  readonly customerName: string;
  readonly salesUserId: string | null;
  readonly salesUserName: string;
  readonly kind: ActivityKind;
  readonly day: string;
  readonly time: string;
  readonly place: string;
  readonly content: string;
}

/** The box that is open over the calendar or the customer. */
export type ActivityBox =
  | { readonly view: 'day'; readonly day: string }
  | { readonly view: 'detail'; readonly activity: Activity }
  | { readonly view: 'done'; readonly activity: Activity }
  | { readonly view: 'cancel'; readonly activity: Activity }
  | {
      readonly view: 'plan';
      readonly draft: PlanDraft;
      /** The plan being changed; a new one without it. */
      readonly id?: string;
      /** Opened by itself after a result was written. */
      readonly next?: boolean;
    };

export function addDays(day: string, count: number): string {
  const date = dayOf(day);
  if (!date) return day;
  date.setDate(date.getDate() + count);
  return dayKey(date);
}

/** `yyyy-mm` some months away. */
export function addMonths(month: string, count: number): string {
  const [year, at] = month.split('-').map(Number);
  return dayKey(new Date(year, at - 1 + count, 1)).slice(0, 7);
}

/** Monday first: 0 is Monday, 6 is Sunday. */
export const weekday = (day: string): number =>
  ((dayOf(day)?.getDay() ?? 1) + 6) % 7;

/** The days the page of a month shows: whole weeks from Monday. */
export function monthDays(month: string): readonly string[] {
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const days: string[] = [];
  const end = addDays(last, 6 - weekday(last));
  for (
    let day = addDays(first, -weekday(first));
    day <= end;
    day = addDays(day, 1)
  )
    days.push(day);
  return days;
}

export const byTime = (a: Activity, b: Activity): number =>
  `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`);

/** Planned for a day gone by, and nobody said what came of it. */
export const isLate = (activity: Activity, today = companyToday()): boolean =>
  activity.status === 'planned' && activity.day < today;

export const newPlan = (values: Partial<PlanDraft> = {}): PlanDraft => ({
  customerId: null,
  customerName: '',
  salesUserId: null,
  salesUserName: '',
  kind: 'meeting',
  day: companyToday(),
  time: '09:00',
  place: '',
  content: '',
  ...values,
});

export const planOf = (activity: Activity): PlanDraft => ({
  customerId: activity.customerId,
  customerName: activity.customerName,
  salesUserId: activity.salesUserId,
  salesUserName: activity.salesUserName,
  kind: activity.kind,
  day: activity.day,
  time: activity.time,
  place: activity.place ?? '',
  content: activity.content,
});

/** The next appointment: the same customer and person, a week after today. */
export const nextPlan = (activity: Activity): PlanDraft => ({
  ...planOf(activity),
  day: addDays(companyToday(), 7),
  content: '',
});
