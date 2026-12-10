import { useTranslation } from '@nocobase/i18n/client';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { Fragment, type ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';

import type { useProcess } from './use-process.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Sơ đồ từng phân hệ"): the steps of a subsystem as links, left
 * to right with arrows, top to bottom where the block is narrow. Plain HTML, nothing to load and nothing that moves.
 */
export function ProcessDiagram({
  lanes,
  tone,
}: {
  readonly lanes: ReturnType<typeof useProcess>;
  readonly tone: Tone;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='@container flex min-w-0 flex-col gap-4'>
      {lanes.map((stages) => (
        <ol
          key={stages
            .flat()
            .map(({ page }) => page.to)
            .join()}
          data-slot='process-lane'
          className='flex min-w-0 flex-col items-stretch gap-1.5 @[540px]:flex-row @[540px]:items-center'
        >
          {stages.map((stage, index) => (
            <Fragment key={stage[0].page.to}>
              {index > 0 ? (
                <li
                  aria-hidden
                  className='flex shrink-0 justify-center text-muted-foreground'
                >
                  <ArrowDown className='size-4 @[540px]:hidden' />
                  <ArrowRight className='hidden size-4 @[540px]:block' />
                </li>
              ) : null}
              <li className='flex min-w-0 flex-col gap-1.5 @[540px]:flex-1'>
                {stage.map(({ node, page }) => {
                  const { route } = page;
                  const title = route.navigation?.title ?? '';
                  const label = node.label
                    ? t(node.label)
                    : t(title, { ns: route.packageName, defaultValue: title });
                  const Icon = route.navigation?.icon;
                  return (
                    <Link
                      key={page.to}
                      to={page.to}
                      className='flex min-h-11 min-w-0 items-center gap-2 rounded-lg border bg-card px-2 py-1.5 text-sm leading-5 outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
                    >
                      {Icon ? (
                        <IconTile icon={Icon} tone={tone} size={24} />
                      ) : null}
                      <span className='min-w-0 flex-1'>{label}</span>
                    </Link>
                  );
                })}
              </li>
            </Fragment>
          ))}
        </ol>
      ))}
    </div>
  );
}
