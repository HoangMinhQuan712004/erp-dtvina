import type { ComponentType, ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import { today } from '../invoices/draft.js';
import type { ScreenConfig, ScreenFieldsProps } from '../doc-screen/types.js';
import {
  REPOST_ACCOUNTING,
  REPOST_PAYMENT,
  type RepostKind,
} from './config.js';
import { RepostFields } from './lazy-fields.js';
import { filledRows } from './model.js';

function fieldsOf(kind: RepostKind): ComponentType<ScreenFieldsProps> {
  const Fields = (props: ScreenFieldsProps): ReactElement => (
    <RepostFields {...props} kind={kind} />
  );
  Fields.displayName = `RepostFields(${kind.kind})`;
  return Fields;
}

/** The request body: only what a person types (the status cells and the voucher's number are the server's). */
function bodyOf(
  kind: RepostKind,
  _description: DocumentTypeDescription,
  draft: CatalogDraft,
): Record<string, unknown> {
  const manual = kind.kind === 'accounting' || draft.values.addManually === 'true';
  const values: Record<string, unknown> =
    kind.kind === 'accounting'
      ? { deleteCancelledEntries: draft.values.deleteCancelledEntries === 'true' }
      : {
          postingDate: draft.values.postingDate || null,
          voucherType: draft.values.voucherType || null,
          addManually: draft.values.addManually === 'true',
        };
  return {
    values,
    ...(manual
      ? {
          lines: {
            [kind.lines]: filledRows(draft.lines[kind.lines] ?? []).map(
              (row) => ({
                values: {
                  voucherType: row.values.voucherType ?? '',
                  voucherNo: row.values.voucherNo ?? '',
                },
              }),
            ),
          },
        }
      : {}),
  };
}

function configOf(kind: RepostKind): ScreenConfig {
  return {
    key: kind.key,
    icon: kind.icon,
    path: kind.path,
    routeName: kind.routeName,
    titleKey: `accounting.${kind.key}.title`,
    approvable: true,
    text: {
      new: 'accounting.repostScreen.new',
      newTitle: 'accounting.repostScreen.newTitle',
      created: 'accounting.repostScreen.created',
      createFailed: 'accounting.repostScreen.createFailed',
      infoTab: 'accounting.repostScreen.infoTab',
    },
    mainCount: (draft) => (draft.lines[kind.lines] ?? []).length,
    Fields: fieldsOf(kind),
    initial: (): Record<string, string> => kind.kind === 'payment' ? { postingDate: today() } : {},
    body: (description, draft) => bodyOf(kind, description, draft),
  };
}

export const REPOST_ACCOUNTING_SCREEN: ScreenConfig = configOf(REPOST_ACCOUNTING);
export const REPOST_PAYMENT_SCREEN: ScreenConfig = configOf(REPOST_PAYMENT);
