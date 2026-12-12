import {
  Building2Icon,
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  ListIcon,
  ScrollTextIcon,
  TagsIcon,
  type LucideIcon,
} from 'lucide-react';
import { copyText } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { ChoiceSelect } from '#components/approval/choice-select';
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
import { useTags, useTargets, type TagRow } from './admin.js';

/**
 * System settings > Mau in > The du lieu: the tags a template of one document type or report may use, each with an
 * example, so a person writing a Word or Excel template knows what to put in braces. The target is in the address.
 */
/** `{d.company.taxCode}` as "company tax code": the plain name of a field whose tag has no title of its own. */
const plainName = (tag: string): string =>
  (tag.replace(/[{}]/gu, '').split('.').at(-1) ?? tag)
    .replace(/([a-z])([A-Z])/gu, '$1 $2')
    .toLowerCase();

/** The icon and colour each group of tags wears. */
const GROUP_LOOK: Record<string, { icon: LucideIcon; tone: Tone }> = {
  company: { icon: Building2Icon, tone: 'blue' },
  document: { icon: FileTextIcon, tone: 'violet' },
  lines: { icon: ListIcon, tone: 'amber' },
  extras: { icon: ScrollTextIcon, tone: 'rose' },
};

export default function PrintTagsPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = usePageSearchParams();
  const targets = useTargets();
  const wanted = params.get('target') ?? '';
  const [copied, setCopied] = useState<string>();
  // The first choice is the receipt/payment type (the one most templates are for), else the first in the list.
  const first =
    targets?.find((item) => item.key === 'paymentEntry') ?? targets?.[0];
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
  // Company, the document itself, its lines, then the letter head and terms (docs/design/lam-lai-chung-tu.md, 4.4).
  const sections = useMemo(() => {
    const order = ['company', 'document', 'lines', 'extras'] as const;
    const groupOf = (row: TagRow): (typeof order)[number] =>
      row.line
        ? 'lines'
        : row.tag.startsWith('{d.company.')
          ? 'company'
          : /letterhead|termsText|\{d\.terms\}|selectPrintHeading/iu.test(
                row.tag,
              )
            ? 'extras'
            : 'document';
    return order
      .map((group) => ({
        group,
        rows: (tags.data?.tags ?? []).filter((row) => groupOf(row) === group),
      }))
      .filter((section) => section.rows.length > 0);
  }, [tags.data]);
  const copy = async (tag: string) => {
    // The clipboard may be refused: the tag stays on the screen to be typed.
    if (await copyText(tag)) {
      setCopied(tag);
      window.setTimeout(() => setCopied(undefined), 1500);
    }
  };
  return (
    <SettingsModulePage title={t('chungTu.printTitles.tags')} icon={TagsIcon}>
      <div className='mb-3 flex flex-wrap items-center gap-3'>
        <ChoiceSelect
          searchable
          searchLabel={t('print.admin.tags.searchType')}
          className='sm:w-80'
          ariaLabel={t('print.admin.upload.target')}
          value={value}
          options={items}
          onChange={(next) =>
            setParams(
              (current) => {
                const out = new URLSearchParams(current);
                out.set('target', next);
                return out;
              },
              { replace: true },
            )
          }
        />
      </div>
      <SettingsError error={tags.error} retry={() => void tags.refetch()} />
      {tags.isPending && value ? <Loading /> : null}
      {tags.data ? (
        <div className='border-border hidden overflow-x-auto rounded-lg border md:block'>
          <Table className='[&_td]:border-border [&_th]:border-border [&_td]:border-r [&_th]:border-r [&_td:last-child]:border-r-0 [&_th:last-child]:border-r-0'>
            <TableHeader>
              <TableRow>
                <TableHead>{t('print.admin.tags.tag')}</TableHead>
                <TableHead>{t('print.admin.tags.meaning')}</TableHead>
                <TableHead>{t('print.admin.tags.example')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sections.flatMap((section) => [
                <TableRow key={`group-${section.group}`} className='bg-muted'>
                  <TableHead colSpan={3} className='font-semibold'>
                    <span className='flex items-center gap-2'>
                      <IconTile
                        icon={GROUP_LOOK[section.group].icon}
                        tone={GROUP_LOOK[section.group].tone}
                        size={24}
                      />
                      {t(`print.admin.tags.groups.${section.group}`)}
                    </span>
                  </TableHead>
                </TableRow>,
                ...section.rows.map((row) => (
                  <TableRow key={row.tag}>
                    <TableCell className='min-w-56 font-mono text-xs'>
                      <Button
                        variant='ghost'
                        size='sm'
                        className='h-auto max-w-72 px-1 text-left font-mono text-xs break-words whitespace-normal pointer-coarse:min-h-11'
                        onClick={() => void copy(row.tag)}
                        aria-label={t('print.admin.tags.copy', {
                          tag: row.tag,
                        })}
                      >
                        {row.tag}
                      </Button>
                      {copied === row.tag ? (
                        <CheckIcon
                          className='ml-1 inline size-4 text-tone-green-foreground'
                          aria-label={t('print.admin.tags.copied')}
                        />
                      ) : (
                        <CopyIcon
                          className='text-muted-foreground ml-1 inline size-3.5'
                          aria-hidden
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      {row.titleKey
                        ? t(row.titleKey, { defaultValue: plainName(row.tag) })
                        : t(
                            `printRedo.tags.${row.tag.replace(/[{}]/gu, '').replace(/\./gu, '_')}`,
                            { defaultValue: plainName(row.tag) },
                          )}
                      {row.line ? (
                        <span className='text-muted-foreground block text-xs'>
                          {t('print.admin.tags.repeats')}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className='text-muted-foreground'>
                      {row.example}
                    </TableCell>
                  </TableRow>
                )),
              ])}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {tags.data ? (
        <div
          className='flex flex-col gap-4 md:hidden'
          data-testid='print-tags-cards'
        >
          {sections.map((section) => (
            <section key={section.group} className='flex flex-col gap-2'>
              <h2 className='flex items-center gap-2 text-sm font-semibold'>
                <IconTile
                  icon={GROUP_LOOK[section.group].icon}
                  tone={GROUP_LOOK[section.group].tone}
                  size={24}
                />
                {t(`print.admin.tags.groups.${section.group}`)}
              </h2>
              <ul className='divide-y rounded-lg border'>
                {section.rows.map((row) => (
                  <li key={row.tag}>
                    <button
                      type='button'
                      className='flex min-h-11 w-full flex-col items-start gap-0.5 px-3 py-2 text-left'
                      onClick={() => void copy(row.tag)}
                      aria-label={t('print.admin.tags.copy', { tag: row.tag })}
                    >
                      <span className='flex w-full items-center justify-between gap-2 font-mono text-xs break-all'>
                        {row.tag}
                        {copied === row.tag ? (
                          <CheckIcon className='size-4 shrink-0 text-tone-green-foreground' />
                        ) : (
                          <CopyIcon className='size-3.5 shrink-0 text-muted-foreground' />
                        )}
                      </span>
                      <span className='text-sm'>
                        {row.titleKey
                          ? t(row.titleKey, {
                              defaultValue: plainName(row.tag),
                            })
                          : t(
                              `printRedo.tags.${row.tag.replace(/[{}]/gu, '').replace(/\./gu, '_')}`,
                              { defaultValue: plainName(row.tag) },
                            )}
                      </span>
                      <span className='text-xs text-muted-foreground'>
                        {row.example}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}
    </SettingsModulePage>
  );
}
