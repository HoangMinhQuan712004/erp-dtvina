import { useTranslation } from '@nocobase/i18n/client';
import { DownloadIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { TouchSwitch } from '#components/touch-switch';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

/** What the export dialog asks, as ERPNext's `export_report()` does. */
export interface ExportChoices {
  readonly format: 'xlsx' | 'csv';
  readonly background: boolean;
  readonly delimiter: string;
  /** `csv.QUOTE_*`: 0 minimal, 1 all, 2 non-numeric, 3 none. */
  readonly quoting: 0 | 1 | 2 | 3;
  readonly decimalSep: string;
  readonly includeIndentation: boolean;
  readonly includeFilters: boolean;
}

const QUOTING = [0, 1, 2, 3] as const;

/**
 * "Xuất báo cáo" (ERPNext's Export Report dialog): the file format (Excel or CSV), "Xuất ở chế độ nền", the three CSV
 * settings shown for CSV (delimiter, quoting, decimal separator; the decimal separator is hidden for non-numeric quoting
 * as in ERPNext), then "Gồm thụt lề" for a tree report and "Gồm bộ lọc". The button is "Tải xuống".
 */
export function ReportExportDialog({
  open,
  title,
  tree,
  onClose,
  onRun,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly tree: boolean;
  readonly onClose: () => void;
  readonly onRun: (choices: ExportChoices) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [background, setBackground] = useState(false);
  const [delimiter, setDelimiter] = useState(',');
  const [quoting, setQuoting] = useState<0 | 1 | 2 | 3>(2);
  const [decimalSep, setDecimalSep] = useState('.');
  const [includeIndentation, setIncludeIndentation] = useState(false);
  const [includeFilters, setIncludeFilters] = useState(false);
  const formats = [
    { value: 'xlsx', label: t('accountingReports.output.excel') },
    { value: 'csv', label: t('accountingReports.output.csv') },
  ];
  const quotings = QUOTING.map((value) => ({
    value: String(value),
    label: t(`accountingReports.output.quoting.${value}`),
  }));
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        data-slot='report-export-dialog'
        className='max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-md'
      >
        <DialogHeader>
          <DialogTitle>
            {t('accountingReports.output.exportTitle', { name: title })}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            {t('accountingReports.output.exportDescription')}
          </DialogDescription>
        </DialogHeader>
        <div className='flex flex-col gap-1.5'>
          <span className='text-sm font-medium'>
            {t('accountingReports.output.fileFormat')}
          </span>
          <Select
            items={formats}
            value={format}
            onValueChange={(value) =>
              setFormat(value === 'csv' ? 'csv' : 'xlsx')
            }
          >
            <SelectTrigger
              aria-label={t('accountingReports.output.fileFormat')}
              data-slot='export-format'
              className='w-full pointer-coarse:min-h-11'
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {formats.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <TouchSwitch
          id='export-background'
          checked={background}
          onCheckedChange={setBackground}
          label={t('accountingReports.output.background')}
        />
        {format === 'csv' ? (
          <fieldset
            data-slot='export-csv'
            className='flex flex-col gap-3 rounded-lg border p-3'
          >
            <legend className='px-1 text-sm font-medium'>
              {t('accountingReports.output.csvSettings')}
            </legend>
            <label className='flex flex-col gap-1.5 text-sm'>
              {t('accountingReports.output.delimiter')}
              <Input
                value={delimiter}
                maxLength={1}
                data-slot='export-delimiter'
                className='pointer-coarse:min-h-11'
                onChange={(event) => setDelimiter(event.target.value)}
                onBlur={() => setDelimiter((value) => value || ',')}
              />
            </label>
            <div className='flex flex-col gap-1.5'>
              <span className='text-sm'>
                {t('accountingReports.output.quotingLabel')}
              </span>
              <Select
                items={quotings}
                value={String(quoting)}
                onValueChange={(value) =>
                  setQuoting(
                    QUOTING.find((item) => String(item) === value) ?? 2,
                  )
                }
              >
                <SelectTrigger
                  aria-label={t('accountingReports.output.quotingLabel')}
                  data-slot='export-quoting'
                  className='w-full pointer-coarse:min-h-11'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {quotings.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {quoting !== 2 ? (
              <label className='flex flex-col gap-1.5 text-sm'>
                {t('accountingReports.output.decimalSep')}
                <Input
                  value={decimalSep}
                  maxLength={1}
                  data-slot='export-decimal'
                  className='pointer-coarse:min-h-11'
                  onChange={(event) => setDecimalSep(event.target.value)}
                  onBlur={() => setDecimalSep((value) => value || '.')}
                />
              </label>
            ) : null}
          </fieldset>
        ) : null}
        <div className='flex flex-col gap-1'>
          {tree ? (
            <TouchSwitch
              id='export-indentation'
              checked={includeIndentation}
              onCheckedChange={setIncludeIndentation}
              label={t('accountingReports.output.includeIndentation')}
            />
          ) : null}
          <TouchSwitch
            id='export-filters'
            checked={includeFilters}
            onCheckedChange={setIncludeFilters}
            label={t('accountingReports.output.includeFilters')}
          />
        </div>
        <DialogFooter>
          <Button
            type='button'
            data-slot='export-run'
            className='pointer-coarse:min-h-11'
            onClick={() =>
              onRun({
                format,
                background,
                delimiter,
                quoting,
                decimalSep,
                includeIndentation,
                includeFilters,
              })
            }
          >
            <DownloadIcon aria-hidden />
            {t('accountingReports.output.download')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
