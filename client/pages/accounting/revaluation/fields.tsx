import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ListRestart, Undo2, WandSparkles } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import {
  DocLines,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow } from '#components/record-frame/groups';
import { RecordRefLink } from '#components/record-ref-link';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useJournalsByRemark } from '#hooks/use-journals-by-remark';

import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { NumberCell } from '../invoices/number-cell.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import {
  journalRemarkOf,
  lineOf,
  REVALUATION_JOURNAL_TYPES,
  REVALUATION_KEY,
  REVALUATION_LINES,
  totalsOf,
  withNewRate,
  type EntryRow,
} from './model.js';

const JOURNAL_PATH = '/accounting/journal-entries';

/** The code of an error the API answered with, or nothing. */
function codeOf(error: unknown): string | undefined {
  return (error as { response?: { data?: { error?: { code?: string } } } })
    .response?.data?.error?.code;
}

/**
 * The form of an exchange rate revaluation (exchange_rate_revaluation.js): the date and the rounding loss allowed, "Lấy dòng"
 * (Get Entries) that fills the table with every foreign currency balance and its gain or loss at the rate of the day, the new rate
 * of a row that the person may correct, and the totals. An approved one makes its two draft journals with "Tạo phiếu kế toán" and
 * reverses them with "Đảo" (the coordinator's decision 2: the person presses it).
 */
export function RevaluationFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    record,
    recordId,
    refs,
    onReload,
  } = props;
  const editing = Boolean(onChange);
  const canUpdate = useDocumentCan(REVALUATION_KEY, 'update').can;
  const canJournal = useDocumentCan('journalEntry', 'create').can;
  const cells = useScreenCells({
    typeKey: REVALUATION_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const rows = draft.lines[REVALUATION_LINES] ?? [];
  const saved = Boolean(recordId);
  const documentStatus = textOf(record?.status, 'draft');
  const approved = documentStatus === 'approved';
  const number = textOf(record?.number);
  const [busy, setBusy] = useState<'entries' | 'journals' | 'reverse'>();
  const [failure, setFailure] = useState<string>();
  // Prepayments are left out unless the person is sure they will be given back.
  const [includeAdvances, setIncludeAdvances] = useState(false);
  const { journals, reload } = useJournalsByRemark(
    REVALUATION_JOURNAL_TYPES,
    journalRemarkOf(number),
    approved && Boolean(number),
  );

  const errorText = (error: unknown): string => {
    const code = codeOf(error);
    const key = code ? `docs.errors.${code}` : '';
    return key && t(key) !== key ? t(key) : t('accounting.revaluation.failed');
  };

  /** "Lấy dòng": the rows of the books replace the table (`get_accounts_data`). */
  async function getEntries(): Promise<void> {
    if (!onChange) return;
    setBusy('entries');
    setFailure(undefined);
    try {
      const answer = await api.request<{ data: readonly EntryRow[] }>({
        path: 'accounting/exchangeRateRevaluation/entries',
        query: {
          postingDate: values.postingDate ?? '',
          roundingLossAllowance: values.roundingLossAllowance || '0',
          includeAdvances: String(includeAdvances),
        },
      });
      onChange({
        ...draft,
        lines: {
          ...draft.lines,
          [REVALUATION_LINES]: answer.data.map((row, index) =>
            lineOf(row, `entry-${index}`),
          ),
        },
      });
    } catch (error) {
      setFailure(errorText(error));
    } finally {
      setBusy(undefined);
    }
  }

  async function makeJournals(): Promise<void> {
    if (!recordId) return;
    setBusy('journals');
    setFailure(undefined);
    try {
      await api.request({
        path: `accounting/exchangeRateRevaluation/${recordId}/journals`,
        method: 'POST',
      });
      await reload();
      onReload?.();
    } catch (error) {
      setFailure(errorText(error));
    } finally {
      setBusy(undefined);
    }
  }

  async function reverse(): Promise<void> {
    if (!recordId) return;
    setBusy('reverse');
    setFailure(undefined);
    try {
      await api.request({
        path: `accounting/exchangeRateRevaluation/${recordId}/reverse`,
        method: 'POST',
      });
      await reload();
      onReload?.();
    } catch (error) {
      setFailure(errorText(error));
    } finally {
      setBusy(undefined);
    }
  }

  const money = (value: string | undefined): string =>
    formatAmount(value || '0', i18n.language);
  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${
        cells.field(path)
          ? cells.label(path)
          : t('accounting.exchangeRateRevaluation.lines.accounts')
      }: ${message}`,
    }),
  );

  const accountName = (id: string): string => {
    const known = refs?.account?.[id];
    return known ? [known.number, known.name].filter(Boolean).join(' ') : '';
  };
  const partyName = (row: LineDraft): string =>
    row.values.party
      ? (refs?.[row.values.partyType ?? '']?.[row.values.party]?.name ?? '')
      : '';

  const columns: DocLineColumn[] = [
    {
      key: 'account',
      header: t('accounting.exchangeRateRevaluation.fields.account'),
      role: 'name',
      width: 'minmax(12rem,2fr)',
    },
    {
      key: 'balanceInAccountCurrency',
      header: t('accounting.revaluation.col.balance'),
      role: 'amount',
      width: '9.5rem',
    },
    {
      key: 'currentExchangeRate',
      header: t('accounting.revaluation.col.currentRate'),
      role: 'rate',
      width: '8rem',
    },
    {
      key: 'newExchangeRate',
      header: t('accounting.revaluation.col.newRate'),
      role: 'rate',
      width: '8.5rem',
    },
    // A provision is made on what customers owe: the column is there when such a row is.
    ...(rows.some(
      (row) =>
        row.values.partyType === 'customer' && row.values.isAdvance !== 'true',
    )
      ? [
          {
            key: 'provisionedAmount',
            header: t('accounting.revaluation.col.provisioned'),
            role: 'amount' as const,
            width: '9.5rem',
          },
        ]
      : []),
    {
      key: 'gainLoss',
      header: t('accounting.revaluation.col.gainLoss'),
      role: 'amount',
      width: '9.5rem',
    },
  ];

  const setRow = (key: string, patch: Record<string, string>): void => {
    if (!onChange) return;
    onChange({
      ...draft,
      lines: {
        ...draft.lines,
        [REVALUATION_LINES]: rows.map((row) =>
          row.key === key
            ? { ...row, values: withNewRate({ ...row.values, ...patch }) }
            : row,
        ),
      },
    });
  };

  const table = (
    <DocLines<LineDraft & { readonly id: string }>
      mode={editing ? 'edit' : 'view'}
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      onRemove={
        onChange
          ? (row) =>
              onChange({
                ...draft,
                lines: {
                  ...draft.lines,
                  [REVALUATION_LINES]: rows.filter(
                    (item) => item.key !== row.key,
                  ),
                },
              })
          : undefined
      }
      rowLabel={(row) => accountName(row.values.account ?? '')}
      renderCell={(row, column) => {
        const v = row.values;
        const code = v.accountCurrency || COMPANY_CURRENCY;
        switch (column.key) {
          case 'account':
            return (
              <span className='grid min-w-0 gap-0.5'>
                <span className='font-semibold break-words'>
                  {accountName(v.account ?? '') ||
                    t('accounting.exchangeRateRevaluation.fields.account')}
                </span>
                {partyName(row) ? (
                  <span className='text-[13px] break-words text-muted-foreground'>
                    {partyName(row)}
                  </span>
                ) : null}
                {v.isAdvance === 'true' ? (
                  <span className='text-[13px] text-muted-foreground'>
                    {t('accounting.revaluation.advance')}
                  </span>
                ) : null}
              </span>
            );
          case 'balanceInAccountCurrency':
            return (
              <span className='whitespace-nowrap tabular-nums'>
                {`${money(v.balanceInAccountCurrency)} ${code}`}
              </span>
            );
          case 'provisionedAmount':
            if (v.partyType !== 'customer' || v.isAdvance === 'true')
              return null;
            return editing ? (
              <NumberCell
                value={v.provisionedAmount ?? ''}
                onChange={(next) =>
                  setRow(row.key, { provisionedAmount: next })
                }
                unit='number'
                label={`${t('accounting.revaluation.col.provisioned')} ${accountName(v.account ?? '')}`}
                className='pointer-coarse:h-11'
              />
            ) : (
              <span className='tabular-nums'>{money(v.provisionedAmount)}</span>
            );
          case 'currentExchangeRate':
            return (
              <span className='tabular-nums'>
                {money(v.currentExchangeRate)}
              </span>
            );
          case 'newExchangeRate':
            return editing ? (
              <NumberCell
                value={v.newExchangeRate ?? ''}
                onChange={(next) => setRow(row.key, { newExchangeRate: next })}
                unit='number'
                label={`${t('accounting.revaluation.col.newRate')} ${accountName(v.account ?? '')}`}
                invalid={Boolean(
                  problems[
                    `lines.${REVALUATION_LINES}.${rows.indexOf(row)}.newExchangeRate`
                  ],
                )}
                className='pointer-coarse:h-11'
              />
            ) : (
              <span className='tabular-nums'>{money(v.newExchangeRate)}</span>
            );
          default:
            return (
              <span
                className={
                  Number(v.gainLoss) < 0
                    ? 'whitespace-nowrap text-destructive tabular-nums'
                    : 'whitespace-nowrap tabular-nums'
                }
              >
                {`${money(v.gainLoss)} ${COMPANY_CURRENCY}`}
              </span>
            );
        }
      }}
    />
  );

  const sums = totalsOf(rows);
  const total = saved ? Number(values.totalGainLoss || 0) : sums.total;
  const unbooked = saved ? Number(values.gainLossUnbooked || 0) : sums.unbooked;
  const booked = saved ? Number(values.gainLossBooked || 0) : sums.booked;
  const inCompany = (value: number): string =>
    `${formatAmount(String(value), i18n.language)} ${COMPANY_CURRENCY}`;

  const hasApprovedJournal = (journals ?? []).some(
    (journal) => journal.status === 'approved',
  );
  const strip = (
    <div className='grid min-w-0 gap-3'>
      {approved && canUpdate && canJournal ? (
        <div
          className='flex flex-wrap items-center gap-2'
          data-slot='revaluation-actions'
        >
          <Button
            size='sm'
            className='pointer-coarse:min-h-11'
            data-action='make-journals'
            disabled={busy !== undefined || (journals ?? []).length > 0}
            onClick={() => void makeJournals()}
          >
            <WandSparkles aria-hidden data-icon='inline-start' />
            {t('accounting.revaluation.makeJournals')}
          </Button>
          <Button
            size='sm'
            variant='outline'
            className='pointer-coarse:min-h-11'
            data-action='reverse'
            disabled={busy !== undefined || !hasApprovedJournal}
            onClick={() => void reverse()}
          >
            <Undo2 aria-hidden data-icon='inline-start' />
            {t('accounting.revaluation.reverse')}
          </Button>
        </div>
      ) : null}
      {approved && journals && journals.length ? (
        <p className='text-sm' data-slot='revaluation-journals'>
          <span className='text-muted-foreground'>
            {t('accounting.revaluation.journals')}{' '}
          </span>
          {journals.map((journal, index) => (
            <span key={journal.id}>
              {index ? ', ' : ''}
              <RecordRefLink
                to={`${JOURNAL_PATH}/${journal.id}`}
                number={journal.number}
                fallback={t('accountingDocument.journal.title')}
              />
            </span>
          ))}
        </p>
      ) : null}
      {failure ? (
        <Alert variant='destructive'>
          <AlertTitle>{failure}</AlertTitle>
        </Alert>
      ) : null}
    </div>
  );

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.revaluation.save')}
      bar={bar}
      strip={strip}
      band={[
        { name: 'postingDate', options: { readOnly: saved } },
        {
          name: 'roundingLossAllowance',
          options: { unit: 'rate', readOnly: saved },
        },
      ]}
      head={
        editing && !saved ? (
          <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11'
              data-action='get-entries'
              disabled={busy !== undefined || !values.postingDate}
              onClick={() => void getEntries()}
            >
              <ListRestart aria-hidden data-icon='inline-start' />
              {t('accounting.revaluation.getEntries')}
            </Button>
            <label className='flex items-center gap-2 text-sm pointer-coarse:min-h-11'>
              <Checkbox
                checked={includeAdvances}
                onCheckedChange={(next) => setIncludeAdvances(next === true)}
              />
              {t('accounting.revaluation.includeAdvances')}
            </label>
          </div>
        ) : undefined
      }
      groups={[
        {
          key: 'money',
          title: t('doc.screenGroups.money'),
          summary: true,
          filled: rows.length > 0,
          node: rows.length ? (
            <>
              <FigureRow
                big
                name='total'
                label={t(
                  'accounting.exchangeRateRevaluation.fields.totalGainLoss',
                )}
                value={inCompany(total)}
              />
              <FigureRow
                name='unbooked'
                label={t(
                  'accounting.exchangeRateRevaluation.fields.gainLossUnbooked',
                )}
                value={inCompany(unbooked)}
              />
              {booked ? (
                <FigureRow
                  name='booked'
                  label={t(
                    'accounting.exchangeRateRevaluation.fields.gainLossBooked',
                  )}
                  value={inCompany(booked)}
                />
              ) : null}
            </>
          ) : null,
        },
      ]}
      lines={rows.length ? table : undefined}
    />
  );
}
