import { TagsIcon } from 'lucide-react';
import { copyText } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { usePageSearchParams } from '#hooks/use-page-search';

import { SettingsModulePage } from '../settings/settings-module-page.js';
import { SettingsError } from '../settings/shared.js';
import { useTags, useTargets } from './admin.js';

/**
 * System settings > Mau in > The du lieu: the tags a template of one document type or report may use, each with an
 * example, so a person writing a Word or Excel template knows what to put in braces. The target is in the address.
 */
export default function PrintTagsPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = usePageSearchParams();
  const targets = useTargets();
  const wanted = params.get('target') ?? '';
  const [copied, setCopied] = useState<string>();
  // The first choice is the receipt/payment type (the one most templates are for), else the first in the list.
  const first = targets?.find((item) => item.key === 'paymentEntry') ?? targets?.[0];
  const value = wanted || (first ? `${first.kind}:${first.key}` : '');
  const [kind, key] = value.split(':') as [
    'document' | 'report' | undefined,
    string | undefined,
  ];
  const tags = useTags(kind, key);
  const items = useMemo(
    () =>
      (targets ?? []).map((item) => ({
        value: `${item.kind}:${item.key}`,
        label: item.title,
      })),
    [targets],
  );
  const copy = async (tag: string) => {
    // The clipboard may be refused: the tag stays on the screen to be typed.
    if (await copyText(tag)) {
      setCopied(tag);
      window.setTimeout(() => setCopied(undefined), 1500);
    }
  };
  return (
    <SettingsModulePage
      title={t('chungTu.printTitles.tags')}
      icon={TagsIcon}
      description={t('print.admin.tagsDescription')}
    >
      <div className='mb-3 flex flex-wrap items-center gap-3'>
        <Select
          items={items}
          value={value}
          onValueChange={(next) =>
            setParams(
              (current) => {
                const out = new URLSearchParams(current);
                out.set('target', String(next ?? ''));
                return out;
              },
              { replace: true },
            )
          }
        >
          <SelectTrigger
            aria-label={t('print.admin.upload.target')}
            className='w-full sm:w-80'
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <SettingsError error={tags.error} retry={() => void tags.refetch()} />
      {tags.isPending && value ? <Loading /> : null}
      {tags.data ? (
        <div className='border-border overflow-x-auto rounded-lg border'>
          <Table className='[&_td]:border-border [&_th]:border-border [&_td]:border-r [&_th]:border-r [&_td:last-child]:border-r-0 [&_th:last-child]:border-r-0'>
            <TableHeader>
              <TableRow>
                <TableHead>{t('print.admin.tags.tag')}</TableHead>
                <TableHead>{t('print.admin.tags.meaning')}</TableHead>
                <TableHead>{t('print.admin.tags.example')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tags.data.tags.map((row) => (
                <TableRow key={row.tag}>
                  <TableCell className='min-w-56 font-mono text-xs'>
                    <Button
                      variant='ghost'
                      size='sm'
                      className='h-auto max-w-72 px-1 text-left font-mono text-xs break-words whitespace-normal pointer-coarse:min-h-11'
                      onClick={() => void copy(row.tag)}
                      aria-label={t('print.admin.tags.copy', { tag: row.tag })}
                    >
                      {row.tag}
                    </Button>
                    {copied === row.tag ? (
                      <span className='text-muted-foreground ml-2 text-xs'>
                        {t('print.admin.tags.copied')}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {row.titleKey
                      ? t(row.titleKey, { defaultValue: row.tag })
                      : t(`print.admin.tags.kinds.${row.kind}`, { defaultValue: row.kind })}
                    {row.line ? (
                      <span className='text-muted-foreground block text-xs'>
                        {t('print.admin.tags.repeats')}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className='text-muted-foreground'>{row.example}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </SettingsModulePage>
  );
}
