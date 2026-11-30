import type { ScreenConfig } from '../doc-screen/types.js';
import { UNRECONCILE_STATIC } from './config.js';
import { UnreconcileFields } from './fields.js';

/** Gỡ đối trừ: a document that is approved and cancelled; made from the voucher's menu, so the list has no "Thêm". */
export const UNRECONCILE_SCREEN: ScreenConfig = {
  ...UNRECONCILE_STATIC,
  approvable: true,
  noCreateButton: true,
  Fields: UnreconcileFields,
  editable: () => false,
};
