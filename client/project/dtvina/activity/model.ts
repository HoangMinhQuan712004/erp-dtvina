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
import { foldSearchText } from '#lib/search-text';

import {
  LEAST_MINUTES,
  MET,
  MOST_MINUTES,
  type Activity,
  type ActivityKind,
  type ActivityPaper,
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

/** A paper as it is chosen; `label` is what the field says of it. */
export interface PickedPaper {
  readonly id: string;
  readonly label: string;
}

/** What came of the work and what is next, as it is typed. */
export interface OutcomeDraft {
  readonly result: string;
  readonly nextStep: string;
  readonly nextDay: string;
  /** Makes the next appointment at once. */
  readonly follow: boolean;
}

/** A plan as it is typed. */
export interface PlanDraft extends OutcomeDraft {
  readonly customerId: string | null;
  readonly customerName: string;
  readonly salesUserId: string | null;
  readonly salesUserName: string;
  readonly kind: ActivityKind;
  readonly day: string;
  readonly time: string;
  readonly place: string;
  readonly content: string;
  /** Digits, or nothing. */
  readonly minutes: string;
  readonly status: 'planned' | 'done';
  readonly papers: Readonly<Record<ActivityPaper, PickedPaper | null>>;
}

/** The box that is open over the calendar or the customer. */
export type ActivityBox =
  | { readonly view: 'day'; readonly day: string }
  | { readonly view: 'detail'; readonly activity: Activity }
  | { readonly view: 'done'; readonly activity: Activity }
  | { readonly view: 'cancel'; readonly activity: Activity }
  | {
      /** The files chosen on a form are on their way to the saved work. */
      readonly view: 'files';
      readonly activity: Activity;
      readonly files: readonly File[];
      /** Opens the work again afterwards. */
      readonly back?: boolean;
    }
  | {
      readonly view: 'plan';
      readonly draft: PlanDraft;
      /** The plan being changed; a new one without it. */
      readonly id?: string;
      /** Of the plan being changed: the person in charge may not plan more with the customer. Whoever makes a new one may. */
      readonly canPlan?: boolean;
      /** The appointment after work that is done. */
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

/** The seven days of the week `day` is in, from Monday. */
export function weekDays(day: string): readonly string[] {
  const monday = addDays(day, -weekday(day));
  return Array.from({ length: 7 }, (_, at) => addDays(monday, at));
}

export const isMorning = (activity: Activity): boolean =>
  activity.time < '12:00';

/** The statuses a person asks for: a plan whose day went by without a result is no longer a plan to come. */
export const STANDINGS = ['planned', 'late', 'done', 'cancelled'] as const;
export type Standing = (typeof STANDINGS)[number];
export const standingOf = (
  activity: Activity,
  today = companyToday(),
): Standing => (isLate(activity, today) ? 'late' : activity.status);

/** The minutes of the work that takes place; what was cancelled took none. */
export const minutesIn = (activities: readonly Activity[]): number =>
  activities.reduce(
    (sum, one) => sum + (one.status === 'cancelled' ? 0 : (one.minutes ?? 0)),
    0,
  );

export interface ActivityFilter {
  readonly kind: string;
  readonly person: string;
  readonly standing: string;
  readonly q: string;
}

/** The work a person asked for; an empty value asks nothing. */
export function activitiesShown(
  activities: readonly Activity[],
  filter: ActivityFilter,
  today = companyToday(),
): readonly Activity[] {
  const words = foldSearchText(filter.q.trim());
  return activities.filter(
    (one) =>
      (!filter.kind || one.kind === filter.kind) &&
      (!filter.person || one.salesUserId === filter.person) &&
      (!filter.standing || standingOf(one, today) === filter.standing) &&
      (!words ||
        foldSearchText(
          [
            one.code,
            one.customerName,
            one.salesUserName,
            one.place,
            one.content,
            one.result,
            one.nextStep,
          ]
            .filter(Boolean)
            .join('\n'),
        ).includes(words)),
  );
}

export const byTime = (a: Activity, b: Activity): number =>
  `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`);

/** Planned for a day gone by, and nobody said what came of it. */
export const isLate = (activity: Activity, today = companyToday()): boolean =>
  activity.status === 'planned' && activity.day < today;

/** What is known of the outcome of a piece of work, for its form. */
export const outcomeOf = (activity?: Activity): OutcomeDraft => ({
  result: activity?.result ?? '',
  nextStep: activity?.nextStep ?? '',
  nextDay: activity?.nextDay ?? '',
  follow: true,
});

/** A week after today, and not on a Sunday. */
export function usualNextDay(today = companyToday()): string {
  const day = addDays(today, 7);
  return weekday(day) === 6 ? addDays(day, 1) : day;
}

const KIND_WORDS: readonly (readonly [RegExp, ActivityKind])[] = [
  [/^gọi|gọi (?:lại|điện)|điện thoại/u, 'call'],
  [/báo giá/u, 'quote'],
  [/bản vẽ/u, 'drawing'],
  [/khảo sát|nhà máy/u, 'survey'],
  [/bảo hành|khiếu nại|phản hồi|sau bán/u, 'aftercare'],
  [/gặp|họp|hợp đồng/u, 'meeting'],
  [/e-?mail|gửi/u, 'email'],
];

/** The kind of the next appointment from the words of the next step; else the same again, and a call after a quotation. */
export function nextKind(step: string, held: ActivityKind): ActivityKind {
  const words = step.trim().toLowerCase();
  return (
    KIND_WORDS.find(([word]) => word.test(words))?.[1] ??
    (held === 'quote' ? 'call' : held)
  );
}

/** The outcome as the server takes it. `next` only when the work is done, both the step and its day are there and it is wanted. */
export function outcomeInput(
  draft: OutcomeDraft,
  work: { readonly kind: ActivityKind; readonly time: string },
  canPlan: boolean,
): {
  readonly nextStep: string | null;
  readonly nextDay: string | null;
  readonly next: {
    readonly kind: ActivityKind;
    readonly day: string;
    readonly time: string;
  } | null;
} {
  const nextStep = draft.nextStep.trim() || null;
  const nextDay = draft.nextDay || null;
  return {
    nextStep,
    nextDay,
    next:
      canPlan && draft.follow && nextStep && nextDay
        ? { kind: nextKind(nextStep, work.kind), day: nextDay, time: work.time }
        : null,
  };
}

/** What stops the next appointment: a day without a step says nothing, and a day gone by is no appointment. */
export function outcomeProblem(
  draft: OutcomeDraft,
  canPlan: boolean,
  today = companyToday(),
): 'step' | 'past' | undefined {
  if (!canPlan || !draft.follow || !draft.nextDay) return undefined;
  if (!draft.nextStep.trim()) return 'step';
  return draft.nextDay < today ? 'past' : undefined;
}

/** Whole minutes from the field; nothing typed is null, and what is no length is undefined. */
export function minutesOf(typed: string): number | null | undefined {
  if (!typed.trim()) return null;
  const minutes = Number(typed);
  return Number.isInteger(minutes) &&
    minutes >= LEAST_MINUTES &&
    minutes <= MOST_MINUTES
    ? minutes
    : undefined;
}

const DAYS = 30;

export interface CustomerFigures {
  /** Pieces of work done in the last 30 days. */
  readonly times: number;
  /** The last day somebody met the customer face to face. */
  readonly met: string | null;
  /** Never met, or more than 30 days ago. */
  readonly longAgo: boolean;
  readonly next: Activity | null;
}

/** What the work with one customer comes to. */
export function customerFigures(
  activities: readonly Activity[],
  today = companyToday(),
): CustomerFigures {
  const since = addDays(today, -DAYS);
  const done = activities.filter(
    (one) => one.status === 'done' && one.day <= today,
  );
  const met =
    done
      .filter((one) => MET.includes(one.kind))
      .map((one) => one.day)
      .sort()
      .at(-1) ?? null;
  return {
    times: done.filter((one) => one.day >= since).length,
    met,
    longAgo: !met || met < since,
    next:
      activities
        .filter((one) => one.status === 'planned' && one.day >= today)
        .toSorted(byTime)[0] ?? null,
  };
}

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
  minutes: '30',
  // Of a day gone by there is only work done to write down.
  status: values.day && values.day < companyToday() ? 'done' : 'planned',
  papers: { quotation: null, salesOrder: null, contract: null },
  ...outcomeOf(),
  ...values,
});

const picked = (
  activity: Activity,
  paper: ActivityPaper,
): PickedPaper | null => {
  const held = activity.papers[paper];
  return held ? { id: held.id, label: held.number ?? '' } : null;
};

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
  minutes: activity.minutes ? String(activity.minutes) : '',
  status: activity.status === 'done' ? 'done' : 'planned',
  papers: {
    quotation: picked(activity, 'quotation'),
    salesOrder: picked(activity, 'salesOrder'),
    contract: picked(activity, 'contract'),
  },
  ...outcomeOf(activity),
});

/** The next appointment: the same customer and person, about the next step on its day, or a week after today. */
export const nextPlan = (activity: Activity): PlanDraft => {
  const kind = nextKind(activity.nextStep ?? '', activity.kind);
  return {
    ...planOf(activity),
    ...outcomeOf(),
    kind,
    day:
      activity.nextDay && activity.nextDay >= companyToday()
        ? activity.nextDay
        : usualNextDay(),
    place: kind === activity.kind ? (activity.place ?? '') : '',
    content: activity.nextStep ?? '',
    status: 'planned',
  };
};
