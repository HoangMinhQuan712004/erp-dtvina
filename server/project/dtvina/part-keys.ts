/** What the list of switches has to know of a part. Pure data: the browser reads it too. */
export interface PartKeys {
  /** The document types the part registers. A type named here before it is registered makes a test of the core fail. */
  readonly types: readonly string[];
  /** After `/api/`, with everything below. */
  readonly apiPaths: readonly string[];
  /** The names of the part's pages. */
  readonly routes: readonly string[];
  /** `ACCOUNTING_DTV_…` and the category the API answers with; the words are in the part's `locales/`, under `docs.errors`. */
  readonly errors: Readonly<
    Record<string, 'FAILED_PRECONDITION' | 'INVALID_ARGUMENT'>
  >;
}
