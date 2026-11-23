import type { LocalizedText } from '@nocobase/app-plugin-authorization/client';

/**
 * An administration item a role can hold (a resource the authorization plugin offers, or the user accounts item).
 * Kept in a module of types alone so that node-side code (the Playwright fixtures under `tsconfig.node.json`) can name
 * it without pulling in `data.ts` and the page hooks it imports, which are JSX the node project does not compile.
 * `data.ts` re-exports it; import it from there in page code.
 */
export interface AdminItem {
  readonly section: LocalizedText;
  readonly resource: { readonly type: string; readonly id: string };
  readonly title: LocalizedText;
  readonly description?: LocalizedText;
  readonly actions: readonly {
    name: string;
    title: LocalizedText;
    /** Marked in the matrix (UX review F18): only the user accounts item says which actions are high risk. */
    highRisk?: boolean;
  }[];
}
