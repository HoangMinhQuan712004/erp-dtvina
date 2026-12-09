import { useTranslation } from '@nocobase/i18n/client';

import { dayText } from '#lib/day-text';

import { textOf, type RunRow } from './model.js';
import { useFiscalYears } from './use-financial.js';

/** `2026-11-29T11:56:12.066Z` as "29/11/2026 18:56", in the company's clock (Vietnam). */
export function momentText(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${dayText(`${get('year')}-${get('month')}-${get('day')}`)} ${get('hour')}:${get('minute')}`;
}

/** What a run is of, in words: the report and, for a TT99 statement, its template. */
export function useRunTitle(): (row: RunRow) => string {
  const { t } = useTranslation();
  return (row) => {
    if (row.report === 'financialStatement') {
      const name = row.template ?? row.parameters.template ?? '';
      const second = /^TT133 B(01a|01b|02|03)-DNN/u.exec(name)?.[1];
      if (second)
        return (
          t(`financial.tt133.b${second}.title`) +
          (second === '03'
            ? ` (${t(name.includes('trực tiếp') ? 'financial.method.direct' : 'financial.method.indirect')})`
            : '')
        );
      const form = /B0([123])-DN/u.exec(name)?.[1];
      if (!form) return name;
      return (
        t(`financial.tt99.b0${form}.title`) +
        (form === '3'
          ? ` (${t(name.includes('trực tiếp') ? 'financial.method.direct' : 'financial.method.indirect')})`
          : '')
      );
    }
    return t(`financial.${row.report}.title`);
  };
}

/** The period of a run: the fiscal years it asked for by name, or its dates. */
export function useRunPeriod(): (row: RunRow) => string {
  const { years } = useFiscalYears();
  return (row) => {
    const filters = row.parameters.filters;
    const name = (id: unknown): string =>
      years.find((year) => year.id === id)?.name ?? '';
    if (filters.filterBasedOn === 'dateRange') {
      const from = textOf(filters.periodStartDate);
      const to = textOf(filters.periodEndDate);
      return from && to ? `${dayText(from)} - ${dayText(to)}` : '';
    }
    const from = name(filters.fromFiscalYear);
    const to = name(filters.toFiscalYear);
    if (from && to && from !== to) return `${from} - ${to}`;
    if (from || to) return from || to;
    const day = textOf(filters.asAtDate) || textOf(filters.periodEndDate);
    return day ? dayText(day) : '';
  };
}
