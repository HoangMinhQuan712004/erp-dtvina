import { useTranslation } from '@nocobase/i18n/client';
import { FileClock } from 'lucide-react';
import { Fragment, type ReactElement } from 'react';
import { Link } from 'react-router';

import { TRANSFER_KEY } from '../../../pages/manufacturing/paper/model.js';
import { usePaperDrafts } from './use-paper-drafts.js';

/** On a work order: material somebody wrote out and did not confirm, so the workshop has none of it. */
export function IssueDrafts({
  orderId,
  none,
}: {
  readonly orderId: string;
  /** Nothing was issued to the order before. */
  readonly none: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const { drafts } = usePaperDrafts(TRANSFER_KEY, orderId);
  if (!drafts.length) return null;
  const [newest, ...older] = drafts;
  const link = ({ number, path }: (typeof drafts)[number]): ReactElement => (
    <Link
      to={path}
      className='font-semibold text-primary underline-offset-4 hover:underline'
    >
      {number}
    </Link>
  );
  const [before, between = '', after = ''] = (
    older.length
      ? t('dtvOrder.work.issueDrafts', {
          count: drafts.length,
          newest: '§',
          older: '§',
        })
      : t(none ? 'dtvOrder.work.issueDraft' : 'dtvOrder.work.issueDraftMore', {
          papers: '§',
        })
  ).split('§');
  return (
    <p
      role='status'
      data-slot='dtv-issue-drafts'
      className='flex items-start gap-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2.5 text-sm'
    >
      <FileClock aria-hidden className='mt-0.5 size-4 shrink-0' />
      <span className='min-w-0 break-words'>
        {before}
        {link(newest)}
        {between}
        {older.map((draft, index) => (
          <Fragment key={draft.path}>
            {index ? ', ' : ''}
            {link(draft)}
          </Fragment>
        ))}
        {after}
      </span>
    </p>
  );
}
