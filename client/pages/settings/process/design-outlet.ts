import type { ProcessTypeDetail } from './data.js';
import type { FlowListItem } from './flow-model.js';

/** What the drawers over a type's design (the diagram, the parameters) read from it. */
export interface DefinitionOutlet {
  readonly detail: ProcessTypeDetail;
  /** The type's flows, in the order they are tried, the default last. */
  readonly flows: readonly FlowListItem[];
  readonly reload: () => void;
  readonly closeTo: { readonly pathname: string; readonly search: string };
}
