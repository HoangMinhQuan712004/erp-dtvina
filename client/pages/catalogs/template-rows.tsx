import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheckIcon, EyeIcon, ListChecksIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { ConfirmDialog, TileLead } from '#components/overlay';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';

import { failureOf } from '../accounting/reports/use-report.js';
import type { CatalogLinesProps } from './parts.js';
import { REPORT_ROWS_SPEC, linesFor } from './line-specs.js';

const Rows = linesFor('financialReportTemplate', { rows: REPORT_ROWS_SPEC });

interface Problem {
  readonly reason: string;
  readonly message: string;
  readonly row?: number;
}

interface PreviewRow {
  readonly label: string;
  readonly indicator?: string | null;
  readonly values: Readonly<Record<string, number | null>>;
  readonly bold?: boolean;
  readonly indent?: number;
  readonly kind?: string;
}

const flag = (value: string | undefined): boolean => value === 'true';

/**
 * The rows of a report template with two buttons over them. "Kiểm trước" sends the rows as they are on screen to
 * `POST /api/accounting/financial/templates/validate` (the checks the save makes: codes, formulas, circles, filters, sources)
 * and says which row each problem is on without saving. "Xem trước" runs the saved template for the current year and shows
 * its lines and first column, so a template can be tried before a report is made from it.
 */
export function TemplateRowLines(props: CatalogLinesProps): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const [problems, setProblems] = useState<readonly Problem[] | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [preview, setPreview] = useState<readonly PreviewRow[] | undefined>();
  const [previewing, setPreviewing] = useState(false);
  const rows = props.rows.filter((row) => row.values.dataSource);
  const editable = Boolean(props.onChange);
  const name = props.parent?.name;
  const number = new Intl.NumberFormat(i18n.language);

  async function check(): Promise<void> {
    setBusy(true);
    setError(undefined);
    try {
      const { data } = await api.request<{ data: { problems: Problem[] } }>({
        path: 'accounting/financial/templates/validate',
        method: 'POST',
        json: {
          rows: props.rows.map((row) => ({
            referenceCode: row.values.referenceCode ?? '',
            displayName: row.values.displayName ?? '',
            indentationLevel: Number(row.values.indentationLevel || 0),
            dataSource: row.values.dataSource ?? '',
            ...(row.values.balanceType
              ? { balanceType: row.values.balanceType }
              : {}),
            boldText: flag(row.values.boldText),
            italicText: flag(row.values.italicText),
            hiddenCalculation: flag(row.values.hiddenCalculation),
            hideWhenEmpty: flag(row.values.hideWhenEmpty),
            reverseSign: flag(row.values.reverseSign),
            ...(row.values.calculationFormula
              ? { calculationFormula: row.values.calculationFormula }
              : {}),
          })),
        },
      });
      setProblems(data.problems);
    } catch (failure) {
      setProblems(undefined);
      setError(failureOf(failure).message || t('financial.template.checkFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function show(): Promise<void> {
    if (!name) return;
    setPreviewing(true);
    setError(undefined);
    try {
      const { data } = await api.request<{
        data: { rows: PreviewRow[]; columns: { key: string }[] };
      }>({
        path: 'accounting/financial/statement',
        method: 'POST',
        json: { template: name, filters: {} },
      });
      const first = data.columns[0]?.key ?? '';
      setPreview(
        data.rows
          .filter((row) => row.kind !== 'blank' && row.kind !== 'columnBreak')
          .map((row) => ({ ...row, values: { value: row.values[first] ?? null } })),
      );
    } catch (failure) {
      const known = failureOf(failure);
      setError(
        t(`accounting.errors.${known.reason}`, {
          defaultValue: known.message || t('financial.template.previewFailed'),
        }),
      );
    } finally {
      setPreviewing(false);
    }
  }

  return (
    <div data-slot='template-rows' className='flex min-w-0 flex-col gap-3'>
      <div className='flex flex-wrap items-center gap-2'>
        {editable ? (
          <Button
            type='button'
            variant='secondary'
            disabled={busy || rows.length === 0}
            className='pointer-coarse:min-h-11'
            onClick={() => void check()}
          >
            <ListChecksIcon data-icon='inline-start' aria-hidden />
            {t('financial.template.check')}
          </Button>
        ) : null}
        {name ? (
          <Button
            type='button'
            variant='secondary'
            disabled={previewing}
            className='pointer-coarse:min-h-11'
            onClick={() => void show()}
          >
            <EyeIcon data-icon='inline-start' aria-hidden />
            {t('financial.template.preview')}
          </Button>
        ) : null}
      </div>
      {error ? (
        <Alert variant='destructive'>
          <AlertTitle>{t('financial.template.errorTitle')}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {problems && problems.length === 0 ? (
        <p
          data-slot='template-valid'
          className='flex items-center gap-2 text-sm text-muted-foreground'
        >
          <CircleCheckIcon className='size-4 text-primary' aria-hidden />
          {t('financial.template.valid')}
        </p>
      ) : null}
      {problems && problems.length > 0 ? (
        <Alert variant='destructive' data-slot='template-problems'>
          <AlertTitle>
            {t('financial.template.problems', { count: problems.length })}
          </AlertTitle>
          <AlertDescription>
            <ul className='grid gap-1'>
              {problems.map((problem, index) => (
                <li key={`${problem.row ?? 0}-${problem.reason}-${index}`}>
                  {problem.row
                    ? `${t('financial.template.row', { row: problem.row })}: `
                    : ''}
                  {t(`accounting.errors.${problem.reason}`, {
                    defaultValue: problem.message,
                  })}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      <Rows {...props} />
      <ConfirmDialog
        open={preview !== undefined}
        informational
        size='lg'
        onClose={() => setPreview(undefined)}
        lead={<TileLead icon={EyeIcon} tone='green' />}
        title={t('financial.template.previewTitle')}
        description={t('financial.template.previewText')}
        confirmLabel={t('financial.runs.close')}
        onConfirm={() => setPreview(undefined)}
      >
        <div className='max-h-[55vh] overflow-auto rounded-md border'>
          <table className='w-full border-collapse text-sm'>
            <tbody>
              {(preview ?? []).map((row, index) => (
                <tr key={`${row.indicator ?? ''}-${index}`} className='border-t first:border-t-0'>
                  <td
                    className={row.bold ? 'border-r p-2 font-semibold' : 'border-r p-2'}
                    style={{ paddingLeft: `${0.5 + (row.indent ?? 0) * 1}rem` }}
                  >
                    {row.label}
                  </td>
                  <td className='p-2 text-right whitespace-nowrap tabular-nums'>
                    {row.values.value === null || row.values.value === undefined
                      ? ''
                      : number.format(row.values.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ConfirmDialog>
    </div>
  );
}
