/**
 * The main layer: nobody, the unrestricted role included, holds a right over something switched off. Every context the
 * Authorization instance hands out (requests, jobs, API keys, AI tools) is wrapped, so id-only paths, pickers, search, Excel
 * and print are refused where they already ask. The stored grants are not touched. The hidden posting path does not ask.
 */
import type { Closed } from './closed.js';

interface Ref {
  readonly type: string;
  readonly id: string;
}
interface Check {
  readonly resource: Ref;
  readonly action: string;
}
interface Decision {
  readonly effect: string;
}
/** The context's members are closures, never methods reading `this`. */
interface Context {
  readonly authorize: (input: Check) => Promise<Decision>;
  readonly can: (input: Check) => Promise<boolean>;
  readonly require: (input: Check) => Promise<void>;
  readonly snapshot: () => Promise<{
    permissions: readonly { resource: Ref }[];
  }>;
}
interface Host {
  for: (this: unknown, identity: never) => unknown;
}

export function guardAuthorization(
  authz: object,
  closed: () => Promise<Closed>,
  typeOfComposite: (compositeId: string) => string | undefined,
): () => void {
  const host = authz as Host;
  const original = host.for;
  const refused = (off: Closed, resource: Ref): boolean =>
    resource.type === 'composite'
      ? typeOfComposite(resource.id) !== undefined &&
        off.types.has(typeOfComposite(resource.id) as string)
      : isResourceClosed(off, resource);
  const denial = {
    effect: 'deny',
    reasons: [{ code: 'FEATURE_OFF', message: 'This part is switched off.' }],
  };
  host.for = function guarded(this: unknown, identity: never) {
    const context = original.call(this, identity) as Context;
    const { authorize, can, require: demand, snapshot } = context;
    return {
      ...context,
      authorize: async (input: Check) =>
        refused(await closed(), input.resource)
          ? { ...denial }
          : authorize(input),
      can: async (input: Check) =>
        refused(await closed(), input.resource) ? false : can(input),
      require: async (input: Check) => {
        const off = await closed();
        if (refused(off, input.resource)) {
          const { AuthorizationDeniedError } =
            await import('@nocobase/authorization/core');
          throw new AuthorizationDeniedError(denial as never);
        }
        await demand(input);
      },
      snapshot: async () => {
        const held = await snapshot();
        const off = await closed();
        return {
          ...held,
          permissions: held.permissions.filter(
            (permission) => !refused(off, permission.resource),
          ),
        };
      },
    };
  };
  return () => {
    host.for = original;
  };
}

interface Listed {
  readonly type: string;
  readonly id: string;
}
interface Options {
  readonly sections: readonly {
    readonly subsections: readonly {
      readonly recordType?: unknown;
      readonly resources: readonly Listed[];
    }[];
  }[];
}

/** Whether an administration item or document resource of the role page is switched off. */
export function isResourceClosed(closed: Closed, resource: Listed): boolean {
  if (resource.type === 'settings') return closed.permissions.has(resource.id);
  return (
    resource.type === 'composite' &&
    resource.id.startsWith('doc.') &&
    closed.types.has(resource.id.slice(4))
  );
}

/** The role page's catalogue (the plugin's `authorizationOptions`) without what is switched off. */
export function visibleAdminOptions<T>(options: T, closed: Closed): T {
  if (!closed.keys.length) return options;
  const catalogue = options as unknown as Options;
  return {
    ...catalogue,
    sections: catalogue.sections.map((section) => ({
      ...section,
      subsections: section.subsections.flatMap((subsection) => {
        if (subsection.recordType) return [subsection];
        const resources = subsection.resources.filter(
          (resource) => !isResourceClosed(closed, resource),
        );
        return resources.length ? [{ ...subsection, resources }] : [];
      }),
    })),
  } as unknown as T;
}
