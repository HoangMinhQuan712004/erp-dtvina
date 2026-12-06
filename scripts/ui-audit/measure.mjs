// Runs the checks of checks/index.ts inside a page and returns [id, findings, error] for each.
import { CHECKS } from './checks/index.ts';
import { helpers } from './checks/helpers.ts';

const sourceOf = (list) =>
  `[${list.map((c) => `[${JSON.stringify(c.id)}, ${c.run.toString()}]`).join(',')}]`;
const helperSource = helpers.toString();

/** `only`: ids of the checks to run (a re-run of one measure); all of them when absent. */
export async function measure(page, ctx, only) {
  const checkSource = sourceOf(
    only ? CHECKS.filter((c) => only.includes(c.id)) : CHECKS,
  );
  const expression = `(() => {
    const h = (${helperSource})();
    const ctx = ${JSON.stringify(ctx)};
    const results = [];
    for (const [id, fn] of ${checkSource}) {
      try { results.push([id, fn(h, ctx), null]); } catch (error) { results.push([id, [], String(error && error.stack || error).slice(0, 300)]); }
    }
    return results;
  })()`;
  return page.evaluate(expression);
}
