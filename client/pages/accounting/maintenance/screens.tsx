import { changesOf, createBody } from '../../catalogs/form-model.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { LOG_STATIC } from './config.js';
import { LOG_COLUMNS_FOR_LIST } from './list-cells.js';
import { LogFields } from './log-fields.js';
import { LOG_WRITTEN } from './model.js';

type Body = { values?: Record<string, unknown> };

/** The body without the cells the server fetches (card, task name, due date, assignee, certificate). */
const written = (body: Body | undefined): Body | undefined => {
  if (!body?.values) return undefined;
  const values = Object.fromEntries(
    Object.entries(body.values).filter(([name]) =>
      (LOG_WRITTEN as readonly string[]).includes(name),
    ),
  );
  return Object.keys(values).length ? { values } : undefined;
};

/**
 * Nhật ký bảo trì (Asset Maintenance Log): a document that is approved and cancelled. A draft is made by the server from each task
 * (or by hand: the maintenance and the task); approving a Completed log moves the task's next due date. After approval only the
 * actions performed can change (`allow_on_submit`).
 */
export const LOG_SCREEN: ScreenConfig = {
  ...LOG_STATIC,
  approvable: true,
  Fields: LogFields,
  listCells: LOG_COLUMNS_FOR_LIST,
  body: (description, draft) =>
    written(createBody(description, draft)) as ReturnType<
      NonNullable<ScreenConfig['body']>
    >,
  changes: (description, base, draft) =>
    written(changesOf(description, base, draft)),
};
