import { AccountingError } from './errors.js';
import {
  addDays,
  addMonths,
  dateDiff,
  lastDayOfMonth,
  monthDiff,
} from './date-math.js';
import { roundTo, type RoundMethod } from './posting-math.js';

/**
 * The pure part of the depreciation schedule (B20-2, docs/design/accounting-fields/gd3-tai-san.md 3.1 and 3.2): a line by line port of
 * ERPNext `assets/doctype/asset_depreciation_schedule/deppreciation_schedule_controller.py` (`DepreciationScheduleController`) and
 * `depreciation_methods.py` (`StraightLineMethod`, `WDVMethod`). Each method names the function it follows. Nothing here reads the
 * database or the clock: the book, the card, the fiscal years and the shift factors are handed in, so the same numbers come out in a test
 * and in the job. Dates are `YYYY-MM-DD` text, compared as text (Frappe's `getdate`).
 *
 * The state of the Python class (`self.pending_months`, `self.schedule_date`...) is kept as the fields of this one, in the same order of
 * assignment, because the methods read each other's leftovers (the declining methods remember the last year's amount, the first and the
 * last row change `depreciation_amount` after it is worked out).
 */

export type ScheduleMethod =
  'straightLine' | 'doubleDecliningBalance' | 'writtenDownValue' | 'manual';

/** A row of `asset_finance_book` as the schedule reads it (`self.fb_row`). */
export interface ScheduleBook {
  readonly depreciationMethod: ScheduleMethod;
  readonly totalNumberOfDepreciations: number;
  readonly frequencyOfDepreciation: number;
  readonly depreciationStartDate: string;
  readonly expectedValueAfterUsefulLife: number;
  /** The value now (`fb_row.value_after_depreciation`): the card's value less what the booked rows took. */
  readonly valueAfterDepreciation: number;
  readonly rateOfDepreciation: number;
  readonly dailyProrataBased: boolean;
  readonly shiftBased: boolean;
  readonly increaseInAssetLife: number;
}

/** What the schedule reads of the card (`self.asset_doc`). */
export interface ScheduleAsset {
  readonly availableForUseDate: string;
  readonly openingAccumulatedDepreciation: number;
  readonly openingNumberOfBookedDepreciations: number;
}

export interface FiscalYearSpan {
  readonly start: string;
  readonly end: string;
}

export interface ScheduleEnv {
  /** Accounts Settings `calculate_depr_using_total_days`. */
  readonly calculateDeprUsingTotalDays: boolean;
  /** `get_fiscal_year(date)`: the year the date falls in (the caller resolves the year that is missing the way ERPNext does). */
  readonly fiscalYear: (date: string) => FiscalYearSpan;
  /** `asset_shift_factor`: name to factor. */
  readonly shiftFactors: ReadonlyMap<string, number>;
  /** `get_default_shift_name`; null when none is marked. */
  readonly defaultShift: string | null;
  /** The decimals of the company currency (`precision("net_purchase_amount")`). */
  readonly precision: number;
  readonly rounding?: RoundMethod;
}

/** A row of `depreciation_schedule`. `id` is set on a row that is stored (a booked one keeps it). */
export interface ScheduleRow {
  id?: string;
  scheduleDate: string;
  depreciationAmount: number;
  accumulatedDepreciationAmount: number;
  journalEntry: string | null;
  shift: string | null;
}

const fail = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

const isLastDay = (date: string): boolean => lastDayOfMonth(date) === date;
/** Python's `a // b` for integers. */
const floorDiv = (a: number, b: number): number => Math.floor(a / b);
/** Python's `a % b`: never negative for a positive `b`. */
const mod = (a: number, b: number): number => ((a % b) + b) % b;

const monthsBetween = (from: string, to: string): number => {
  const [fy, fm] = from.split('-').map(Number) as [number, number];
  const [ty, tm] = to.split('-').map(Number) as [number, number];
  return (ty - fy) * 12 + tm - fm;
};

/**
 * `get_elapsed_months` (deppreciation_schedule_controller.py:530): the months from `from` to `to`, whole periods counted back from `to`
 * plus the first partial period as a fraction of its days, as the pro rata first row is worked out.
 */
export function elapsedMonths(
  from: string,
  to: string,
  frequency: number,
): number {
  const periodEnd = addDays(to, 1);
  let periods = 0;
  while (addMonths(periodEnd, -frequency * (periods + 1)) >= from) periods += 1;
  const partialEnd = addMonths(periodEnd, -frequency * periods);
  const partialDays = dateDiff(partialEnd, addMonths(partialEnd, -frequency));
  return (periods + dateDiff(partialEnd, from) / partialDays) * frequency;
}

/**
 * The fiscal year a date falls in when no year of the company holds it (`get_fiscal_year` of the controller, :547): counted from the
 * current year, a whole year at a time.
 */
export function fiscalYearAround(
  date: string,
  current: FiscalYearSpan,
): FiscalYearSpan {
  const months = monthDiff(date, current.start);
  const years = mod(months, 12)
    ? floorDiv(months, 12)
    : floorDiv(months, 12) - 1;
  const start = addMonths(current.start, 0, null, years);
  return { start, end: addDays(addMonths(start, 0, null, 1), -1) };
}

export class ScheduleBuilder {
  // The schedule's own (`fetch_asset_details`).
  private readonly openingAccumulated: number;
  private readonly openingNumber: number;
  private readonly frequency: number;

  // `clear`.
  private before: ScheduleRow[] = [];
  private rows: ScheduleRow[] = [];
  private firstNonDepreciatedRowIdx = 0;
  private bookedRowsAfterGap: ScheduleRow[] = [];

  // `initialize_variables`.
  private pendingDepreciationAmount = 0;
  private shouldGetLastDay = false;
  private skipRow = false;
  private depreciationAmount = 0;
  private prevDepreciationAmount = 0;
  private currentFiscalYearEnd: string | null = null;
  private pendingMonths = 0;
  private finalNumberOfDepreciations = 0;
  private finalScheduleDate = '';
  private hasProRata = false;
  private totalPendingDays = 0;
  private totalPendingYears = 0;

  // The leftovers of the declining methods and of the loop.
  private scheduleDate = '';
  private prevFyStartDate: string | null = null;
  private yearlyWdvDeprAmount = 0;
  private depreciableValue = 0;

  constructor(
    private readonly asset: ScheduleAsset,
    private readonly fb: ScheduleBook,
    private readonly env: ScheduleEnv,
    existing: readonly ScheduleRow[],
    private readonly disposalDate: string | null = null,
  ) {
    this.openingAccumulated = asset.openingAccumulatedDepreciation || 0;
    this.openingNumber = asset.openingNumberOfBookedDepreciations || 0;
    this.frequency = Math.trunc(fb.frequencyOfDepreciation);
    this.before = existing.map((row) => ({ ...row }));
  }

  private flt(value: number, precision = this.env.precision): number {
    return roundTo(value, precision, this.env.rounding);
  }

  /** `create_depreciation_schedule`: the rows of the new schedule, the booked ones kept. */
  build(): ScheduleRow[] {
    this.clear();
    this.create();
    this.setAccumulatedDepreciation();
    return this.rows;
  }

  // ------------------------------------------------------------------------------------------------------------------ clear, create

  /** `clear` (:38): keep every booked row, and plan the unbooked ones again. */
  private clear(): void {
    const rows = this.before;
    const gap = rows.findIndex((row) => !row.journalEntry);
    this.firstNonDepreciatedRowIdx = gap === -1 ? rows.length : gap;
    this.rows = gap === -1 ? [...rows] : rows.slice(0, gap);
    this.bookedRowsAfterGap =
      gap === -1 ? [] : rows.slice(gap).filter((row) => row.journalEntry);
  }

  /** `create` (:49). */
  private create(): void {
    this.initializeVariables();
    for (
      let rowIdx = this.firstNonDepreciatedRowIdx;
      rowIdx < this.finalNumberOfDepreciations;
      rowIdx += 1
    ) {
      // If depreciation is already completed (for double declining balance)
      if (this.skipRow) continue;

      const fiscalYearChanged = this.hasFiscalYearChanged(rowIdx);
      void fiscalYearChanged;
      this.getPrevDepreciationAmount(rowIdx);

      this.scheduleDate = this.getNextScheduleDate(rowIdx);
      if (this.addBookedRow(this.scheduleDate)) continue;

      this.depreciationAmount = this.getDepreciationAmount(rowIdx);

      // if asset is being sold or scrapped
      if (this.disposalDate && this.scheduleDate >= this.disposalDate) {
        this.setDepreciationAmountForDisposal(rowIdx);
        break;
      }

      if (rowIdx === 0) this.setDepreciationAmountForFirstRow();
      else if (
        this.hasProRata &&
        rowIdx === this.finalNumberOfDepreciations - 1
      )
        // for the last row
        this.setDepreciationAmountForLastRow(rowIdx);

      this.depreciationAmount = this.flt(this.depreciationAmount);
      if (!this.depreciationAmount) break;

      this.pendingDepreciationAmount = this.flt(
        this.pendingDepreciationAmount - this.depreciationAmount,
      );

      this.adjustDeprAmountForSalvageValue(rowIdx);

      if (this.flt(this.depreciationAmount) > 0)
        this.addDeprScheduleRow(rowIdx);
    }
    this.addRemainingBookedRows();
  }

  /** `add_booked_row` (:98): a row booked after an unbooked one stays where it was. */
  private addBookedRow(scheduleDate: string): boolean {
    const found = this.bookedRowsAfterGap.findIndex(
      (row) => row.scheduleDate === scheduleDate,
    );
    if (found === -1) return false;
    this.rows.push(this.bookedRowsAfterGap.splice(found, 1)[0]);
    return true;
  }

  /** `add_remaining_booked_rows` (:115). */
  private addRemainingBookedRows(): void {
    if (!this.bookedRowsAfterGap.length) return;
    const all = [...this.rows, ...this.bookedRowsAfterGap];
    this.bookedRowsAfterGap = [];
    this.rows = all.sort((a, b) =>
      a.scheduleDate < b.scheduleDate
        ? -1
        : a.scheduleDate > b.scheduleDate
          ? 1
          : 0,
    );
  }

  /** `initialize_variables` (:130). */
  private initializeVariables(): void {
    this.pendingDepreciationAmount = this.fb.valueAfterDepreciation;
    this.shouldGetLastDay = isLastDay(this.fb.depreciationStartDate);
    this.skipRow = false;
    this.depreciationAmount = 0;
    this.prevDepreciationAmount = 0;
    this.currentFiscalYearEnd = null;
    this.getNumberOfPendingMonths();
    this.getFinalNumberOfDepreciations();
    this.isWdvOrDdNonYearlyProRata();
    this.getTotalPendingDaysOrYears();
  }

  /** `get_final_number_of_depreciations` (:143). */
  private getFinalNumberOfDepreciations(): void {
    this.finalNumberOfDepreciations =
      Math.trunc(this.fb.totalNumberOfDepreciations) -
      Math.trunc(this.openingNumber);
    this.checkIsProRata();
    if (this.hasProRata) this.finalNumberOfDepreciations += 1;
    this.setFinalNumberOfDepreciationsConsideringIncreaseInAssetLife();
  }

  /** `set_final_number_of_depreciations_considering_increase_in_asset_life` (:153). */
  private setFinalNumberOfDepreciationsConsideringIncreaseInAssetLife(): void {
    this.finalScheduleDate = addMonths(
      this.asset.availableForUseDate,
      this.fb.totalNumberOfDepreciations * this.frequency +
        Math.trunc(this.fb.increaseInAssetLife || 0),
    );
    const pending =
      Math.trunc(this.fb.totalNumberOfDepreciations) -
      Math.trunc(this.asset.openingNumberOfBookedDepreciations || 0);
    const scheduleDate = addMonths(
      this.fb.depreciationStartDate,
      pending * this.frequency,
    );
    if (this.finalScheduleDate > scheduleDate) {
      const months = monthDiff(this.finalScheduleDate, scheduleDate);
      this.finalNumberOfDepreciations += floorDiv(months, this.frequency) + 1;
    }
  }

  /** `is_wdv_or_dd_non_yearly_pro_rata` (:174). */
  private isWdvOrDdNonYearlyProRata(): void {
    if (
      (this.fb.depreciationMethod === 'writtenDownValue' ||
        this.fb.depreciationMethod === 'doubleDecliningBalance') &&
      this.frequency !== 12
    )
      this.checkIsProRata();
  }

  /** `_check_is_pro_rata` (:177): whether the first period is shorter than a whole one. */
  private checkIsProRata(): void {
    this.hasProRata = false;
    let fromDate: string;
    let days: number;
    let totalDays: number;
    if (
      this.fb.depreciationMethod === 'straightLine' ||
      this.fb.depreciationMethod === 'manual'
    ) {
      const previousStart = lastDayOfMonth(
        addMonths(
          this.fb.depreciationStartDate,
          -this.frequency * this.asset.openingNumberOfBookedDepreciations,
        ),
      );
      fromDate = this.asset.availableForUseDate;
      days = dateDiff(previousStart, fromDate) + 1;
      totalDays = this.getTotalDays(previousStart);
    } else {
      fromDate = this.modifiedAvailableForUseDateForExistingAssets();
      days = dateDiff(this.fb.depreciationStartDate, fromDate) + 1;
      totalDays = this.getTotalDays(this.fb.depreciationStartDate);
    }
    if (days <= 0)
      fail(
        'ACCOUNTING_ASSET_SCHEDULE_START_TOO_EARLY',
        `Error: This asset already has ${this.asset.openingNumberOfBookedDepreciations} depreciation periods booked. The depreciation start date must be at least ${this.asset.openingNumberOfBookedDepreciations} periods after the available for use date. Please correct the dates accordingly.`,
        'depreciationStartDate',
        { booked: this.asset.openingNumberOfBookedDepreciations },
      );
    if (days < totalDays) this.hasProRata = true;
  }

  /** `_get_modified_available_for_use_date_for_existing_assets` (:222). */
  private modifiedAvailableForUseDateForExistingAssets(): string {
    if (this.asset.openingNumberOfBookedDepreciations > 0)
      return addDays(
        addMonths(this.fb.depreciationStartDate, -this.frequency),
        1,
      );
    return this.asset.availableForUseDate;
  }

  /** `get_total_days` (:236). */
  private getTotalDays(date: string): number {
    let periodStart = addMonths(date, -this.frequency);
    if (isLastDay(date)) periodStart = lastDayOfMonth(periodStart);
    return dateDiff(date, periodStart);
  }

  /** `_get_pro_rata_amt` (:242). */
  private proRataAmount(
    from: string,
    to: string,
    originalScheduleDate?: string,
  ): number {
    const days = dateDiff(to, from) + 1;
    const totalDays = this.getTotalDays(originalScheduleDate ?? to);
    return (this.depreciationAmount * days) / totalDays;
  }

  /** `get_number_of_pending_months` (:248). */
  private getNumberOfPendingMonths(): void {
    const totalMonths =
      Math.trunc(this.fb.totalNumberOfDepreciations) * this.frequency +
      Math.trunc(this.fb.increaseInAssetLife || 0);
    const last = this.getLastBookedDepreciationDate();
    const booked =
      this.getBookedDeprForMonthsCount(last) + this.getMonthsBookedAfterGap();
    this.pendingMonths = totalMonths - booked;
  }

  /** `get_months_booked_after_gap` (:259). */
  private getMonthsBookedAfterGap(): number {
    if (!this.bookedRowsAfterGap.length) return 0;
    const rows = this.before;
    let sum = 0;
    for (
      let idx = this.firstNonDepreciatedRowIdx + 1;
      idx < rows.length;
      idx += 1
    )
      if (rows[idx].journalEntry)
        sum += this.getMonthsCovered(
          rows[idx - 1].scheduleDate,
          rows[idx].scheduleDate,
        );
    return sum;
  }

  /** `get_months_covered` (:270). */
  private getMonthsCovered(previous: string, scheduleDate: string): number {
    if (this.isFullPeriod(previous, scheduleDate)) return this.frequency;
    return elapsedMonths(addDays(previous, 1), scheduleDate, this.frequency);
  }

  /** `is_full_period` (:277): both dates are consecutive dates of the regular schedule. */
  private isFullPeriod(previous: string, scheduleDate: string): boolean {
    const months = monthsBetween(this.fb.depreciationStartDate, scheduleDate);
    if (mod(months, this.frequency)) return false;
    const rowIdx = floorDiv(months, this.frequency);
    return (
      this.getNextScheduleDate(rowIdx) === scheduleDate &&
      this.getNextScheduleDate(rowIdx - 1) === previous
    );
  }

  /** `get_last_booked_depreciation_date` (:290). */
  private getLastBookedDepreciationDate(): string | null {
    let last: string | null = null;
    if (this.firstNonDepreciatedRowIdx > 0)
      last = this.rows[this.firstNonDepreciatedRowIdx - 1].scheduleDate;
    else if (this.asset.openingNumberOfBookedDepreciations > 0) {
      last = addMonths(this.fb.depreciationStartDate, -this.frequency);
      // Where this differs from ERPNext, which does this for complete opening periods only: a month end start counts the
      // opening periods up to a month end (31/08, not 30/08), or three of them count as less than three months.
      if (this.shouldGetLastDay) last = lastDayOfMonth(last);
    }
    return last;
  }

  /** `get_booked_depr_for_months_count` (:302). */
  private getBookedDeprForMonthsCount(last: string | null): number {
    if (last && this.hasCompleteOpeningPeriods()) {
      const firstPeriodEnd = this.getNextScheduleDate(
        -Math.trunc(this.openingNumber),
      );
      return monthDiff(last, firstPeriodEnd) - 1 + this.frequency;
    }
    let booked = 0;
    if (last) {
      const usedFor =
        this.frequency * (1 + this.asset.openingNumberOfBookedDepreciations);
      let periodBefore = addMonths(this.fb.depreciationStartDate, -usedFor);
      // Where this differs from ERPNext: a month end start steps back to a month end (30/09 to 31/08, not 30/08), so the
      // booked months are whole ones and a schedule planned again keeps its monthly amount.
      if (this.shouldGetLastDay) periodBefore = lastDayOfMonth(periodBefore);
      let computed = addDays(periodBefore, 1);
      if (computed < this.asset.availableForUseDate)
        computed = this.asset.availableForUseDate;
      booked = elapsedMonths(computed, last, this.frequency);
    }
    return booked;
  }

  /** `has_complete_opening_periods` (:322). */
  private hasCompleteOpeningPeriods(): boolean {
    if (
      (this.fb.depreciationMethod !== 'straightLine' &&
        this.fb.depreciationMethod !== 'manual') ||
      this.fb.dailyProrataBased ||
      this.fb.shiftBased ||
      !this.asset.openingNumberOfBookedDepreciations
    )
      return false;
    const firstPeriodStart = addDays(
      this.getNextScheduleDate(-Math.trunc(this.openingNumber) - 1),
      1,
    );
    return firstPeriodStart === this.asset.availableForUseDate;
  }

  /** `get_total_pending_days_or_years` (:337). */
  private getTotalPendingDaysOrYears(): void {
    if (this.env.calculateDeprUsingTotalDays) {
      const last = this.getLastBookedDepreciationDate();
      this.totalPendingDays = last
        ? dateDiff(this.finalScheduleDate, last) - 1
        : dateDiff(this.finalScheduleDate, this.asset.availableForUseDate);
    } else this.totalPendingYears = this.pendingMonths / 12;
  }

  /** `has_fiscal_year_changed` (:346). */
  private hasFiscalYearChanged(rowIdx: number): boolean {
    const scheduleDate = lastDayOfMonth(
      addMonths(this.fb.depreciationStartDate, rowIdx * this.frequency),
    );
    if (!this.currentFiscalYearEnd) {
      this.currentFiscalYearEnd = this.env.fiscalYear(
        this.fb.depreciationStartDate,
      ).end;
      return true;
    }
    if (scheduleDate > this.currentFiscalYearEnd) {
      this.currentFiscalYearEnd = addMonths(
        this.currentFiscalYearEnd,
        0,
        null,
        1,
      );
      return true;
    }
    return false;
  }

  /** `get_prev_depreciation_amount` (:361). */
  private getPrevDepreciationAmount(rowIdx: number): void {
    if (rowIdx > 1) {
      this.prevDepreciationAmount = 0;
      if (this.rows.length > rowIdx - 1)
        this.prevDepreciationAmount = this.rows[rowIdx - 1].depreciationAmount;
    }
  }

  /** `get_next_schedule_date` (:368). */
  private getNextScheduleDate(rowIdx: number): string {
    let date = addMonths(
      this.fb.depreciationStartDate,
      rowIdx * this.frequency,
    );
    if (this.shouldGetLastDay) date = lastDayOfMonth(date);
    return date;
  }

  /** `set_depreciation_amount_for_disposal` (:376). */
  private setDepreciationAmountForDisposal(rowIdx: number): void {
    let from: string;
    if (this.rows.length)
      from = addDays(this.rows[this.rows.length - 1].scheduleDate, 1);
    else {
      from = this.modifiedAvailableForUseDateForExistingAssets();
      if (isLastDay(this.asset.availableForUseDate))
        from = lastDayOfMonth(from);
    }
    this.depreciationAmount = this.proRataAmount(
      from,
      this.disposalDate!,
      this.scheduleDate,
    );
    this.depreciationAmount = this.flt(this.depreciationAmount);
    if (this.depreciationAmount > 0) {
      this.scheduleDate = this.disposalDate!;
      this.addDeprScheduleRow(rowIdx);
    }
  }

  /** `set_depreciation_amount_for_first_row` (:400): the first period of an asset that starts mid-period is a part of it. */
  private setDepreciationAmountForFirstRow(): void {
    let applicable = false;
    let from = '';
    if (this.hasProRata && !this.openingAccumulated) {
      // if not existing asset
      from = this.asset.availableForUseDate;
      applicable = true;
    } else if (this.hasProRata && this.openingAccumulated) {
      // if existing asset
      from = this.modifiedAvailableForUseDateForExistingAssets();
      applicable = true;
    }
    if (applicable) {
      this.depreciationAmount = this.proRataAmount(
        from,
        this.fb.depreciationStartDate,
      );
      this.validateDepreciationAmountForLowValueAssets();
    }
  }

  /** `set_depreciation_amount_for_last_row` (:424). */
  private setDepreciationAmountForLastRow(rowIdx: number): void {
    if (!this.fb.increaseInAssetLife) {
      this.finalScheduleDate = addMonths(
        this.asset.availableForUseDate,
        (rowIdx + this.openingNumber) * this.frequency,
      );
      if (isLastDay(this.asset.availableForUseDate))
        this.finalScheduleDate = lastDayOfMonth(this.finalScheduleDate);
    }
    let days: number;
    if (this.openingAccumulated) {
      this.depreciationAmount = this.proRataAmount(
        this.scheduleDate,
        this.finalScheduleDate,
      );
      days = dateDiff(this.finalScheduleDate, this.scheduleDate) + 1;
    } else {
      if (!this.fb.increaseInAssetLife)
        this.depreciationAmount -= this.rows[0].depreciationAmount;
      days = dateDiff(this.finalScheduleDate, this.scheduleDate) + 1;
    }
    this.scheduleDate = addDays(this.scheduleDate, days - 1);
  }

  /** `adjust_depr_amount_for_salvage_value` (:446): the last period brings the value to the salvage value. */
  private adjustDeprAmountForSalvageValue(rowIdx: number): void {
    const expected = this.fb.expectedValueAfterUsefulLife || 0;
    if (
      (rowIdx === this.finalNumberOfDepreciations - 1 &&
        this.pendingDepreciationAmount !== expected) ||
      this.pendingDepreciationAmount < expected
    ) {
      this.depreciationAmount += this.pendingDepreciationAmount - expected;
      this.depreciationAmount = this.flt(this.depreciationAmount);
      this.skipRow = true;
    }
  }

  /** `validate_depreciation_amount_for_low_value_assets` (:461). */
  private validateDepreciationAmountForLowValueAssets(): void {
    if (this.flt(this.depreciationAmount) <= 0)
      fail(
        'ACCOUNTING_ASSET_SCHEDULE_LOW_VALUE',
        `Net Purchase Amount cannot be depreciated over ${this.fb.totalNumberOfDepreciations} cycles.`,
        'totalNumberOfDepreciations',
        { cycles: this.fb.totalNumberOfDepreciations },
      );
  }

  /** `add_depr_schedule_row` (:473). */
  private addDeprScheduleRow(rowIdx: number): void {
    let shift: string | null = null;
    if (this.fb.shiftBased) {
      const old = this.before[rowIdx];
      if (this.before.length && old) shift = old.shift;
      else {
        if (!this.env.defaultShift)
          fail(
            'ACCOUNTING_ASSET_SCHEDULE_NO_DEFAULT_SHIFT',
            'Please set a default Asset Shift Factor to use shift based depreciation.',
            'shiftBased',
          );
        shift = this.env.defaultShift;
      }
    }
    this.rows.push({
      scheduleDate: this.scheduleDate,
      depreciationAmount: this.depreciationAmount,
      accumulatedDepreciationAmount: 0,
      journalEntry: null,
      shift,
    });
  }

  /** `set_accumulated_depreciation` (:490). */
  private setAccumulatedDepreciation(): void {
    let accumulated = this.openingAccumulated || 0;
    for (const row of this.rows) {
      accumulated += row.depreciationAmount;
      row.accumulatedDepreciationAmount = this.flt(accumulated);
    }
  }

  // ------------------------------------------------------------------------------------------------------------------ the methods

  /** `get_depreciation_amount` (:500). */
  private getDepreciationAmount(rowIdx: number): number {
    return this.fb.depreciationMethod === 'straightLine' ||
      this.fb.depreciationMethod === 'manual'
      ? this.getStraightLineDeprAmount(rowIdx)
      : this.getWdvOrDdDeprAmount(rowIdx);
  }

  /** `_get_total_days` (:507): the first day and the days of the period of the row. */
  private periodDays(rowIdx: number): number {
    const start = this.fb.depreciationStartDate;
    let from = addMonths(start, (rowIdx - 1) * this.frequency);
    let to = addMonths(from, this.frequency);
    if (isLastDay(start)) {
      to = lastDayOfMonth(to);
      from = addDays(lastDayOfMonth(from), 1);
    }
    return dateDiff(to, from) + 1;
  }

  /** `get_total_days_in_current_depr_year` (:516). */
  private daysInCurrentDeprYear(): number {
    const year = this.env.fiscalYear(this.scheduleDate);
    return dateDiff(year.end, year.start) + 1;
  }

  /** `get_straight_line_depr_amount` (depreciation_methods.py:16). */
  private getStraightLineDeprAmount(rowIdx: number): number {
    this.depreciableValue =
      this.fb.valueAfterDepreciation - this.fb.expectedValueAfterUsefulLife;
    if (this.fb.shiftBased) return this.getShiftDeprAmount(rowIdx);
    if (this.fb.dailyProrataBased)
      return this.getDailyProrataBasedDeprAmount(rowIdx);
    return this.getFixedDeprAmount();
  }

  /** `get_fixed_depr_amount` (:27). */
  private getFixedDeprAmount(): number {
    return this.depreciableValue / (this.pendingMonths / this.frequency);
  }

  /** `get_daily_prorata_based_depr_amount` (:31). */
  private getDailyProrataBasedDeprAmount(rowIdx: number): number {
    return this.getDailyDeprAmount() * this.periodDays(rowIdx);
  }

  /** `get_daily_depr_amount` (:37). */
  private getDailyDeprAmount(): number {
    if (this.env.calculateDeprUsingTotalDays)
      return this.depreciableValue / this.totalPendingDays;
    const yearly = this.depreciableValue / this.totalPendingYears;
    return yearly / this.daysInCurrentDeprYear();
  }

  /** `get_shift_depr_amount` (:45): the value over the factors of the rows still to book, times the factor of this row. */
  private getShiftDeprAmount(rowIdx: number): number {
    if (!this.before.length) return this.getFixedDeprAmount();
    const factors = this.env.shiftFactors;
    const shift =
      this.before.length > rowIdx ? this.before[rowIdx].shift : null;
    const factor = (shift ? factors.get(shift) : undefined) ?? 0;
    let sum = 0;
    for (const row of this.before)
      if (!row.journalEntry)
        sum += (row.shift ? factors.get(row.shift) : undefined) ?? 0;
    return (this.depreciableValue / sum) * factor;
  }

  /** `get_wdv_or_dd_depr_amount` (:67). */
  private getWdvOrDdDeprAmount(rowIdx: number): number {
    return this.fb.dailyProrataBased
      ? this.getDailyProrataBasedWdvDeprAmount(rowIdx)
      : this.getWdvDeprAmount();
  }

  /** `is_fiscal_year_changed` (:93). */
  private isFiscalYearChanged(): boolean {
    const year = this.env.fiscalYear(this.scheduleDate);
    if (year.start !== this.prevFyStartDate) {
      this.prevFyStartDate = year.start;
      return true;
    }
    return false;
  }

  /** `get_wdv_depr_amount` (:78): a year's amount is the value left times the rate; the periods of the year share it. */
  private getWdvDeprAmount(): number {
    if (this.isFiscalYearChanged()) {
      const yearly =
        (this.pendingDepreciationAmount * this.fb.rateOfDepreciation) / 100;
      const amount = (yearly * this.frequency) / 12;
      this.prevDepreciationAmount = amount;
      return amount;
    }
    return this.prevDepreciationAmount;
  }

  /** `get_daily_prorata_based_wdv_depr_amount` (:102). */
  private getDailyProrataBasedWdvDeprAmount(rowIdx: number): number {
    return this.getDailyWdvDeprAmount() * this.periodDays(rowIdx);
  }

  /** `get_daily_wdv_depr_amount` (:108). */
  private getDailyWdvDeprAmount(): number {
    if (this.isFiscalYearChanged())
      this.yearlyWdvDeprAmount =
        (this.pendingDepreciationAmount * this.fb.rateOfDepreciation) / 100;
    return this.yearlyWdvDeprAmount / this.daysInCurrentDeprYear();
  }
}

/** The schedule of one book (`create_depreciation_schedule`). */
export function buildSchedule(
  asset: ScheduleAsset,
  book: ScheduleBook,
  env: ScheduleEnv,
  existing: readonly ScheduleRow[] = [],
  disposalDate: string | null = null,
): ScheduleRow[] {
  return new ScheduleBuilder(asset, book, env, existing, disposalDate).build();
}
