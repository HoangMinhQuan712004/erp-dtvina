/** The shapes and constants of the Auto Email Report screens (`auto-email-dialog.tsx`, System settings › Kế toán › Email báo cáo). */

export const AUTO_EMAIL_ROOT = 'accounting/autoEmailReports';
export const AUTO_EMAIL_FREQUENCIES = [
  'daily',
  'weekdays',
  'weekly',
  'monthly',
] as const;
export const AUTO_EMAIL_FORMATS = ['html', 'xlsx', 'csv', 'pdf'] as const;
export const AUTO_EMAIL_PERIODS = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'halfYearly',
  'yearly',
] as const;
export const AUTO_EMAIL_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

/** An Auto Email Report as the server answers (`server/accounting/auto-email-report.ts`, `AutoEmailReportView`). */
export interface AutoEmailRow {
  readonly id: string;
  readonly name: string;
  readonly report: string;
  readonly userId: string;
  readonly enabled: boolean;
  readonly sendIfData: boolean;
  readonly filters: Record<string, unknown>;
  readonly fromDateField: string | null;
  readonly toDateField: string | null;
  readonly dynamicDatePeriod: string | null;
  readonly useFirstDayOfPeriod: boolean;
  readonly emailTo: string;
  readonly frequency: string;
  readonly dayOfWeek: string;
  readonly format: string;
  readonly description: string | null;
  readonly lastSentOn: string | null;
}
