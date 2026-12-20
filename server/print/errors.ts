/** Why a print or a template change was refused (`.agents/rules/print.md`). Each reason is translated on the client. */
export type PrintErrorReason =
  | 'PRINT_DENIED'
  | 'MANAGE_DENIED'
  | 'TEMPLATE_NOT_FOUND'
  | 'TEMPLATE_INACTIVE'
  | 'TEMPLATE_NAME_TAKEN'
  | 'TEMPLATE_IN_USE_AS_DEFAULT'
  | 'TEMPLATE_BUILTIN'
  | 'TARGET_UNKNOWN'
  | 'TARGET_MISMATCH'
  | 'FORMAT_MISMATCH'
  | 'FILE_REQUIRED'
  | 'FILE_TOO_LARGE'
  | 'FILE_NOT_OFFICE'
  | 'FILE_CORRUPT'
  | 'FILE_UNSAFE'
  | 'FILE_FORMAT_UNSUPPORTED'
  | 'TAG_BROKEN'
  | 'TAG_UNKNOWN'
  | 'TEMPLATE_RENDER_FAILED'
  | 'RECORD_NOT_FOUND'
  | 'TOO_MANY_RECORDS'
  | 'TOO_MANY_LINES'
  | 'NOTHING_TO_PRINT'
  | 'CONVERTER_MISSING'
  | 'CONVERTER_TIMEOUT'
  | 'CONVERTER_FAILED'
  | 'MERGE_MISSING'
  | 'RUN_NOT_FOUND'
  | 'RUN_NOT_READY'
  | 'REPORT_TOO_LARGE'
  | 'PRICE_GROUP_REQUIRED';

export class PrintError extends Error {
  constructor(
    readonly reason: PrintErrorReason,
    message: string,
    readonly metadata?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = 'PrintError';
  }
}
