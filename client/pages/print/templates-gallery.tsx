import { resolveAppUrl } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChartColumnIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { Badge } from '#components/ui/badge';
import { Skeleton } from '#components/ui/skeleton';

/** One thing that prints (a document type or a report) as a card: the first page of the template it prints with. */
export interface GalleryItem {
  readonly id: string;
  /** The template the card opens. */
  readonly templateId: string;
  readonly revisionId: string | null;
  readonly kind: 'document' | 'report';
  readonly title: string;
  readonly count: number;
  readonly format: 'docx' | 'xlsx';
  /** The name of a template the company made; empty for the one the application shipped. */
  readonly ownName: string;
}

/**
 * The first page of a template. The picture comes from the server (`GET print/templates/:id/thumbnail`, made once per
 * revision with sample data); the address carries the revision so a new file shows a new picture. It loads only when the
 * card nears the screen. While it is made the card shows a pulse, and when it cannot be made the file's icon.
 */
function Thumb({ item }: { readonly item: GalleryItem }): ReactElement {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const excel = item.format === 'xlsx';
  return (
    <div className='bg-muted/40 relative aspect-[4/5] w-full overflow-hidden rounded-md border'>
      {state === 'ready' ? null : (
        <div className='absolute inset-0 flex items-center justify-center'>
          {state === 'failed' ? (
            <IconTile
              icon={excel ? FileSpreadsheetIcon : FileTextIcon}
              tone={excel ? 'green' : 'blue'}
              size={48}
            />
          ) : (
            <Skeleton className='size-full rounded-none' />
          )}
        </div>
      )}
      <img
        src={resolveAppUrl(
          `/api/print/templates/${encodeURIComponent(item.templateId)}/thumbnail?v=${encodeURIComponent(item.revisionId ?? '')}`,
        )}
        alt=''
        loading='lazy'
        decoding='async'
        onLoad={() => setState('ready')}
        onError={() => setState('failed')}
        className={
          state === 'ready'
            ? 'size-full bg-white object-contain object-top'
            : 'invisible size-full'
        }
      />
    </div>
  );
}

/**
 * System settings → In ấn → Mẫu in as a gallery (docs/design/vong-2-in-an-ai.md, "Mẫu in"): what a person comes here to
 * do is see how a document prints, put the company's own file in its place and choose which one is the default, so the
 * page shows the print, not a name. Groups keep their coloured heads (documents, reports); a card opens the template's
 * drawer, where the preview, the replacement and the default are.
 */
export function TemplatesGallery({
  items,
  onOpen,
}: {
  readonly items: readonly GalleryItem[];
  readonly onOpen: (templateId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const kinds = (['document', 'report'] as const).filter((kind) =>
    items.some((item) => item.kind === kind),
  );
  return (
    <div className='flex flex-col gap-5' data-testid='print-gallery'>
      {kinds.map((kind) => (
        <section key={kind} className='flex flex-col gap-3'>
          <h2 className='flex items-center gap-2 text-sm font-semibold'>
            <IconTile
              icon={kind === 'report' ? ChartColumnIcon : FileTextIcon}
              tone={kind === 'report' ? 'violet' : 'blue'}
              size={24}
            />
            {t(`printRedo.groups.${kind}`)}
          </h2>
          <ul className='grid grid-cols-[repeat(auto-fill,minmax(min(11rem,45%),1fr))] gap-3'>
            {items
              .filter((item) => item.kind === kind)
              .map((item) => {
                const excel = item.format === 'xlsx';
                return (
                  <li key={item.id} className='min-w-0'>
                    <button
                      type='button'
                      onClick={() => onOpen(item.templateId)}
                      className='bg-card hover:border-primary/60 focus-visible:ring-ring flex h-full w-full flex-col gap-2 rounded-lg border p-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none'
                    >
                      <Thumb item={item} />
                      <span className='flex min-w-0 items-start gap-2 px-0.5 pb-0.5'>
                        <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                          <span className='text-[13px] leading-snug font-medium wrap-anywhere'>
                            {item.title}
                          </span>
                          {item.count > 1 || item.ownName ? (
                            <span className='text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs'>
                              {item.count > 1
                                ? t('printRedo.templateCount', {
                                    count: item.count,
                                  })
                                : null}
                              {item.ownName ? (
                                <Badge
                                  variant='outline'
                                  className='rounded-md font-normal'
                                >
                                  {t('printRedo.own')}
                                </Badge>
                              ) : null}
                            </span>
                          ) : null}
                        </span>
                        <IconTile
                          icon={excel ? FileSpreadsheetIcon : FileTextIcon}
                          tone={excel ? 'green' : 'blue'}
                          size={24}
                          label={t(
                            excel
                              ? 'print.admin.formatExcel'
                              : 'print.admin.formatWord',
                          )}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}
