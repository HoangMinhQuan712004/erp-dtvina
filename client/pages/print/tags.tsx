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
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState, type ReactElement } from 'react';

import {
  DataTable,
  DataTableColumnHeader,
  DataTableSearch,
} from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { ChoiceSelect } from '#components/approval/choice-select';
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
  const [query, setQuery] = useState('');
  const meaningOf = (row: TagRow): string =>
    row.titleKey
      ? t(row.titleKey, { defaultValue: plainName(row.tag) })
      : t(
          `printRedo.tags.${row.tag.replace(/[{}]/gu, '').replace(/\./gu, '_')}`,
          { defaultValue: plainName(row.tag) },
        );
  // Sections in order, their rows one after the other; a search narrows the rows and keeps the section order.
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sections.flatMap((section) =>
      section.rows
        .filter(
          (row) =>
            !needle ||
            `${row.tag} ${meaningOf(row)} ${row.example}`
              .toLowerCase()
              .includes(needle),
        )
        .map((row) => ({ ...row, group: section.group })),
    );
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- `meaningOf` reads only `t`.
  }, [sections, query, t]);
  const columns = useMemo<ColumnDef<TagRow & { group: string }>[]>(
    () => [
      {
        id: 'tag',
        accessorFn: (row) => row.tag,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('print.admin.tags.tag')}
          />
        ),
        meta: { label: t('print.admin.tags.tag'), wrap: true, minWidth: 220 },
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <span className='flex items-center gap-1 whitespace-normal'>
            <Button
              variant='ghost'
              size='sm'
              className='h-auto max-w-full min-w-0 px-1 text-left font-mono text-xs break-all whitespace-normal pointer-coarse:min-h-11'
              onClick={() => void copy(row.original.tag)}
              aria-label={t('print.admin.tags.copy', { tag: row.original.tag })}
            >
              {row.original.tag}
            </Button>
            {copied === row.original.tag ? (
              <CheckIcon
                className='size-4 shrink-0 text-tone-green-foreground'
                aria-label={t('print.admin.tags.copied')}
              />
            ) : (
              <CopyIcon
                className='text-muted-foreground size-3.5 shrink-0'
                aria-hidden
              />
            )}
          </span>
        ),
      },
      {
        id: 'meaning',
        accessorFn: (row) => row.titleKey ?? row.tag,
        header: t('print.admin.tags.meaning'),
        meta: {
          label: t('print.admin.tags.meaning'),
          wrap: true,
          minWidth: 200,
        },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='flex flex-col whitespace-normal'>
            <span className='wrap-anywhere'>{meaningOf(row.original)}</span>
            {row.original.line ? (
              <span className='text-muted-foreground text-xs'>
                {t('print.admin.tags.repeats')}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'example',
        accessorFn: (row) => row.example,
        header: t('print.admin.tags.example'),
        meta: {
          label: t('print.admin.tags.example'),
          wrap: true,
          minWidth: 160,
        },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='text-muted-foreground whitespace-normal wrap-anywhere'>
            {row.original.example}
          </span>
        ),
      },
    ],
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- `copy` and `meaningOf` read only `copied` and `t`.
    [t, copied],
  );
  return (
    <SettingsModulePage title={t('chungTu.printTitles.tags')} icon={TagsIcon}>
      <SettingsError error={tags.error} retry={() => void tags.refetch()} />
      <DataTable<TagRow & { group: string }>
        tableId='print.tags'
        columns={columns}
        data={rows}
        getRowId={(row) => row.tag}
        pagination={false}
        loading={tags.isPending && Boolean(value)}
        data-testid='print-tags-table'
        sortableColumns={[]}
        search={
          <div className='w-full sm:w-72'>
            <DataTableSearch
              value={query}
              onSearch={setQuery}
              label={t('print.admin.tags.search')}
              placeholder={t('print.admin.tags.search')}
            />
          </div>
        }
        toolbar={() => (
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
        )}
        groups={{
          by: (row) => row.group,
          head: (key) => {
            const look = GROUP_LOOK[key];
            const label = (
              <span className='flex items-center gap-2'>
                <IconTile icon={look.icon} tone={look.tone} size={24} />
                {t(`print.admin.tags.groups.${key}`)}
              </span>
            );
            return [
              {
                key: `group-${key}`,
                tone: 'group',
                label,
                card: (
                  <span className='flex items-center gap-2 px-1 pt-2 text-sm font-semibold'>
                    {label}
                  </span>
                ),
              },
            ];
          },
        }}
        renderCard={(row) => (
          <button
            type='button'
            className='bg-card flex min-h-11 w-full flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left'
            onClick={() => void copy(row.original.tag)}
            aria-label={t('print.admin.tags.copy', { tag: row.original.tag })}
          >
            <span className='flex w-full items-center justify-between gap-2 font-mono text-xs break-all'>
              {row.original.tag}
              {copied === row.original.tag ? (
                <CheckIcon className='size-4 shrink-0 text-tone-green-foreground' />
              ) : (
                <CopyIcon className='size-3.5 shrink-0 text-muted-foreground' />
              )}
            </span>
            <span className='text-[13px]'>{meaningOf(row.original)}</span>
            <span className='text-muted-foreground text-xs'>
              {row.original.example}
            </span>
          </button>
        )}
      />
    </SettingsModulePage>
  );
}
