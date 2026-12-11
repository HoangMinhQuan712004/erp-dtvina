/** Why a read of an accounting report was refused; the routes turn it into the standard API error and the tools into a message to the model. */
export class AiReportError extends Error {
  constructor(
    readonly reason:
      | 'ACCOUNTING_REPORTS_FORBIDDEN'
      | 'ACCOUNTING_REPORT_FRAMEWORK_MISMATCH'
      | 'ACCOUNTING_REPORT_BASIS_MISMATCH'
      | 'AI_REPORT_UNKNOWN'
      | 'AI_REPORT_NOTE_MISSING'
      | 'AI_REPORT_INPUT_INVALID'
      | 'AI_REPORT_RANGE_TOO_LONG',
    message: string,
    readonly status: 400 | 403 | 404,
  ) {
    super(message);
    this.name = 'AiReportError';
  }
}
