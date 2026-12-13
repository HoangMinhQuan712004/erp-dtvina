import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Ellipsis, TriangleAlert } from 'lucide-react';
import { memo, useDeferredValue, type ReactElement } from 'react';

import { NearViewport } from '#components/near-viewport';
import { chunksOf } from '#lib/chunks-of';
import { Button } from '#components/ui/button';
import {
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '#components/ui/dropdown-menu';

import { EMPTY_ACCESS, type TypeAccess } from '../model.js';
import {
  isRisk,
  levelOf,
  PRESETS,
  summaryOf,
  type Draft,
  type MatrixModule,
  type Preset,
  type VisibleSection,
} from './modules.js';
import { LazyMenu, LevelBar, LevelSwatch, ScopeMeter } from './parts.js';

export interface OverviewProps {
  readonly sections: readonly VisibleSection[];
  readonly draft: Draft;
  readonly changed: ReadonlySet<string>;
  readonly editing: boolean;
  readonly selected: string | undefined;
  /** "⚠ Rủi ro" is on: each line names its high-risk actions. */
  readonly riskMode: boolean;
  readonly onOpen: (key: string) => void;
  readonly onSectionPreset?: (
    section: string,
    preset: Preset,
    modules: readonly MatrixModule[],
  ) => void;
  readonly onSectionDialog?: (section: string) => void;
}

/** Tổng quan (mục 6): one card per subsystem, one line per module with its level, ⚠N, +N and scope. */
export const Overview = memo(function Overview({
  sections,
  draft,
  changed,
  editing,
  selected,
  riskMode,
  onOpen,
  onSectionPreset,
  onSectionDialog,
}: OverviewProps): ReactElement {
  // A filter that brings in many more lines (Đã cấp to Tất cả: 21 to 113) draws the chip first and the lines in the
  // background; the page stays interruptible instead of spending 70 to 110 ms on one frame (performance.md, 16).
  const shown = useDeferredValue(sections);
  return (
    <div className='columns-[19rem] gap-4'>
      {shown.map((section) => (
        <SectionCard
          key={section.key}
          section={section}
          alone={shown.length === 1}
          draft={draft}
          changed={changed}
          editing={editing}
          selected={selected}
          riskMode={riskMode}
          onOpen={onOpen}
          onSectionPreset={onSectionPreset}
          onSectionDialog={onSectionDialog}
        />
      ))}
    </div>
  );
});

/** Lines built per step, and the height of one (`min-h-8`). */
const LINE_CHUNK = 12;
const LINE_PX = 32;

function SectionCard({
  section,
  draft,
  changed,
  editing,
  selected,
  riskMode,
  onOpen,
  onSectionPreset,
  onSectionDialog,
  alone,
}: Omit<OverviewProps, 'sections'> & {
  readonly section: VisibleSection;
  /** The only card: it spans the width and its lines flow in columns, instead of half the width and a blank half. */
  readonly alone: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const access = (module: MatrixModule) => draft[module.key] ?? EMPTY_ACCESS;
  const granted = section.modules.filter(
    (module) => access(module).actions.length,
  ).length;
  const documents = section.visible.filter(
    (module) => module.kind === 'document',
  );
  const catalogs = section.visible.filter(
    (module) => module.kind === 'catalog',
  );
  const admin = section.visible.filter((module) => module.kind === 'admin');
  const headings = new Set(admin.map((module) => module.heading));
  const line = (module: MatrixModule) => (
    <OverviewLine
      key={module.key}
      module={module}
      access={access(module)}
      selected={selected === module.key}
      changed={changed.has(module.key)}
      riskMode={riskMode}
      onOpen={onOpen}
    />
  );
  // Over a hundred lines are built in chunks as they near the scroll window; the first chunk of a card at once.
  const lines = (modules: readonly MatrixModule[]) =>
    chunksOf(modules, LINE_CHUNK).map((part, index) => (
      <NearViewport
        key={part.at(0)?.key}
        rows={part.length}
        rowHeight={LINE_PX}
        eager={index === 0}
      >
        {part.map(line)}
      </NearViewport>
    ));
  const sub = (title: string, modules: readonly MatrixModule[]) =>
    modules.length ? (
      <li key={title} className='break-inside-avoid'>
        <h3 className='px-3 pt-2 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase'>
          {title}
        </h3>
        <ul>{lines(modules)}</ul>
      </li>
    ) : null;
  return (
    <section
      aria-label={section.title}
      className={cn(
        'mb-4 break-inside-avoid rounded-xl border bg-card',
        alone && '[column-span:all]',
      )}
    >
      <header className='flex h-11 items-center gap-2 border-b pr-1.5 pl-3'>
        <h2 className='min-w-0 flex-1 truncate text-sm font-semibold'>
          {section.title}
        </h2>
        <LevelBar
          levels={section.modules.map((module) =>
            levelOf(module, access(module)),
          )}
        />
        <span
          className='text-xs text-muted-foreground tabular-nums'
          title={t('permissionMatrix.overview.sectionCount', {
            granted,
            total: section.modules.length,
          })}
        >
          {granted}/{section.modules.length}
        </span>
        {editing && onSectionPreset ? (
          <SectionMenu
            section={section}
            onPreset={(key, preset) =>
              onSectionPreset(key, preset, section.visible)
            }
            onDialog={onSectionDialog}
          />
        ) : (
          <span className='w-1.5' />
        )}
      </header>
      <ul className={cn('py-1', alone && 'columns-[18rem] gap-x-2')}>
        {documents.length && catalogs.length ? (
          <>
            {sub(t('permissionMatrix.overview.documents'), documents)}
            {sub(t('permissionMatrix.overview.catalogs'), catalogs)}
          </>
        ) : (
          lines([...documents, ...catalogs])
        )}
        {headings.size > 1
          ? [...headings].map((heading) =>
              sub(
                heading ?? '',
                admin.filter((module) => module.heading === heading),
              ),
            )
          : lines(admin)}
      </ul>
    </section>
  );
}

export function SectionMenu({
  section,
  onPreset,
  onDialog,
}: {
  readonly section: { readonly key: string; readonly title: string };
  readonly onPreset: (section: string, preset: Preset) => void;
  readonly onDialog?: (section: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <LazyMenu
      trigger={(props) => (
        <Button
          {...props}
          variant='ghost'
          size='icon-sm'
          className='pointer-coarse:size-10'
          aria-label={t('permissionMatrix.section.menu', {
            section: section.title,
          })}
        >
          <Ellipsis />
        </Button>
      )}
    >
      <DropdownMenuContent align='end' className='w-56'>
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {t('permissionMatrix.section.setLevel')}
          </DropdownMenuLabel>
          {PRESETS.map((preset) => (
            <DropdownMenuItem
              key={preset}
              onClick={() => onPreset(section.key, preset)}
            >
              {t(`permissionMatrix.presets.${preset}`)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {onDialog ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onDialog(section.key)}>
              {t('permissionMatrix.section.choose')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </LazyMenu>
  );
}

const OverviewLine = memo(function OverviewLine({
  module,
  access,
  selected,
  changed,
  riskMode,
  onOpen,
}: {
  readonly module: MatrixModule;
  readonly access: TypeAccess;
  readonly selected: boolean;
  readonly changed: boolean;
  readonly riskMode: boolean;
  readonly onOpen: (key: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const summary = summaryOf(module, access);
  const risky = access.actions.filter((name) => isRisk(module, name));
  return (
    <li className='break-inside-avoid'>
      <button
        type='button'
        aria-current={selected || undefined}
        onClick={() => onOpen(module.key)}
        data-module={module.key}
        className={cn(
          'flex min-h-8 w-full items-center gap-2 px-3 py-1 text-left text-sm outline-none hover:bg-(--hover) focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset pointer-coarse:min-h-11',
          selected && 'bg-accent',
          changed && !selected && 'bg-(--status-warning-background)',
        )}
      >
        <LevelSwatch level={summary.level} />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span
            className={cn(
              'truncate',
              summary.level === 'none' && 'text-muted-foreground',
            )}
          >
            {module.title}
          </span>
          {riskMode && risky.length ? (
            <span className='truncate text-xs text-(--status-warning)'>
              {risky
                .map(
                  (name) =>
                    module.actions.find((action) => action.name === name)
                      ?.title ?? name,
                )
                .join(', ')}
            </span>
          ) : null}
        </span>
        {changed ? (
          <span className='sr-only'>{t('permissionMatrix.changed')}</span>
        ) : null}
        {summary.risky && !riskMode ? (
          <span
            className='inline-flex items-center gap-0.5 text-xs text-(--status-warning) tabular-nums'
            title={t('permissionMatrix.overview.risky', {
              count: summary.risky,
            })}
          >
            <TriangleAlert aria-hidden className='size-3' />
            {summary.risky}
            <span className='sr-only'>
              {t('permissionMatrix.overview.risky', { count: summary.risky })}
            </span>
          </span>
        ) : null}
        {summary.own ? (
          <span
            className='text-xs text-muted-foreground tabular-nums'
            title={t('permissionMatrix.overview.own', { count: summary.own })}
          >
            +{summary.own}
            <span className='sr-only'>
              {t('permissionMatrix.overview.own', { count: summary.own })}
            </span>
          </span>
        ) : null}
        {module.scopes.length ? (
          <ScopeMeter scope={access.scope} className='w-3.5' />
        ) : null}
      </button>
    </li>
  );
});
