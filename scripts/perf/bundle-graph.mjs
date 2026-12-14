// Why the entry chunk is as big as it is: rebuilds the static import graph of the entry chunk from its source map and lists
// the modules whose removal would take the most source bytes out ("dominated size": what only they bring in).
//   node scripts/perf/bundle-graph.mjs <dir>/assets [top=40] [minKB=20]
// Needs a build made with `APP_BUILD_SOURCEMAP=1`. Only static `import`/`export ... from` count (type-only imports are erased,
// `import()` loads on demand). A package is one node. Read the list from the top: cut the edge that leads into the first
// module (make the route's componentLoader lazy, or move the constant the route needs into a small file), build again.
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const TOP = Number(process.argv[3] ?? 40);
const MIN = Number(process.argv[4] ?? 20) * 1024;
const root = path.resolve(dir, '..', '..');
const entryName = /src="\.\/assets\/([^"]+\.js)"/u.exec(fs.readFileSync(path.join(dir, '..', 'index.html'), 'utf8'))[1];
const map = JSON.parse(fs.readFileSync(path.join(dir, `${entryName}.map`), 'utf8'));
const rel = (s) => s.replace(/^(\.\.\/)+/u, '').replace(/^.*?\/erp2\//u, '');
const pkgOf = (s) => /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)[^/]+|[^/]+)/u.exec(s)?.[1];
// EXPAND=@nocobase/app-plugin-agents lists packages shown file by file (to see which of their files bring in a heavy one).
const expand = new Set((process.env.EXPAND ?? '').split(',').filter(Boolean));
const nodeOf = (s) => {
  const pkg = pkgOf(s);
  if (!pkg) return rel(s);
  if (!expand.has(pkg)) return `pkg:${pkg}`;
  return `pkg:${pkg}:${s.replace(/^.*node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(?:@[^/]+\/)?[^/]+\//u, '')}`;
};
void root;

const size = new Map();
const files = new Map();
map.sources.forEach((s, i) => {
  const n = nodeOf(s);
  const content = map.sourcesContent?.[i] ?? '';
  size.set(n, (size.get(n) ?? 0) + content.length);
  files.set(n, [...(files.get(n) ?? []), { source: s, content }]);
});
// LIVE=1 reads the app's own files from the working tree instead of the map, so a change can be checked without a build (the
// packages still come from the map). Files the map does not know (new ones) are added; modules deleted are dropped.
if (process.env.LIVE === '1') {
  const repo = new URL('../../', import.meta.url).pathname;
  for (const n of [...files.keys()]) if (!n.startsWith('pkg:')) { files.delete(n); size.delete(n); }
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(repo, d), { withFileTypes: true })) {
      const rel2 = `${d}/${e.name}`;
      if (e.isDirectory()) { if (!['node_modules', 'dist'].includes(e.name)) walk(rel2); }
      else if (/\.(tsx?|jsx?)$/u.test(e.name) && !/\.d\.ts$/u.test(e.name)) {
        const content = fs.readFileSync(path.join(repo, rel2), 'utf8');
        files.set(rel2, [{ source: rel2, content }]);
        size.set(rel2, content.length);
      }
    }
  };
  walk('client');
  walk('packages/accounting-calc/src');
}
const appNodes = [...files.keys()].filter((n) => !n.startsWith('pkg:') || n.split(':').length > 2);
const byNoExt = new Map(appNodes.map((n) => [n.replace(/\.(tsx?|jsx?|mjs)$/u, ''), n]));
const aliases = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).imports ?? {};
const resolveApp = (from, spec) => {
  let base;
  if (spec.startsWith('.')) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  else if (spec.startsWith('#')) {
    const key = Object.keys(aliases).find((k) => (k.endsWith('*') ? spec.startsWith(k.slice(0, -1)) : spec === k));
    if (!key) return undefined;
    const target = typeof aliases[key] === 'string' ? aliases[key] : (aliases[key].default ?? Object.values(aliases[key])[0]);
    base = path.posix.normalize(key.endsWith('*') ? target.replace('*', spec.slice(key.length - 1)) : target);
  } else return undefined;
  base = base.replace(/^\.\//u, '').replace(/\.(js|jsx|mjs)$/u, '');
  return byNoExt.get(base) ?? byNoExt.get(`${base}/index`);
};
const edges = new Map();
const add = (a, b) => {
  if (!b || a === b) return;
  if (!edges.has(a)) edges.set(a, new Set());
  edges.get(a).add(b);
};
const staticImport = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^'"`;]*?\s+from\s+)?['"]([^'"]+)['"]/gu;
for (const [n, list] of files) {
  for (const { content } of list) {
    for (const m of content.matchAll(staticImport)) {
      const spec = m[1];
      if (n.startsWith('pkg:') && n.split(':').length > 2) {
        const [, pkg, sub] = n.split(':');
        const from = `${pkg}:${sub}`;
        let target;
        if (spec.startsWith('.')) {
          const base = path.posix.normalize(path.posix.join(path.posix.dirname(sub), spec)).replace(/\.(js|mjs)$/u, '');
          target = byNoExt.get(`pkg:${pkg}:${base}`) ?? byNoExt.get(`pkg:${pkg}:${base}/index`);
        } else if (spec.startsWith(`${pkg}/`)) {
          const base = `dist/${spec.slice(pkg.length + 1)}`;
          target = byNoExt.get(`pkg:${pkg}:${base}`) ?? byNoExt.get(`pkg:${pkg}:${base}/index`);
        }
        void from;
        if (target) add(n, target);
        else if (!spec.startsWith('.') && !spec.startsWith('node:')) {
          const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
          if (size.has(`pkg:${name}`)) add(n, `pkg:${name}`);
        }
        continue;
      }
      if (n.startsWith('pkg:')) {
        if (!spec.startsWith('.') && !spec.startsWith('node:')) {
          const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
          if (size.has(`pkg:${name}`)) add(n, `pkg:${name}`);
        }
        continue;
      }
      const target = resolveApp(n, spec);
      if (target) add(n, target);
      else if (!spec.startsWith('.') && !spec.startsWith('#')) {
        const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
        const sub = spec.slice(name.length + 1);
        const filed = expand.has(name) ? (byNoExt.get(`pkg:${name}:dist/${sub}`) ?? byNoExt.get(`pkg:${name}:dist/${sub}/index`)) : undefined;
        if (filed) add(n, filed);
        else if (size.has(`pkg:${name}`)) add(n, `pkg:${name}`);
        else for (const k of size.keys()) if (k.startsWith(`pkg:${name}:`)) add(n, k);
      }
    }
  }
}
// CUT='client/agents/agent-header-action.tsx>>chat,...' removes the static edges whose importer and imported names contain the
// two parts, to see what the entry would lose.
for (const cut of (process.env.CUT ?? '').split(',').filter(Boolean)) {
  const [a, b] = cut.split('>>');
  for (const [from, to] of edges) for (const t of [...to]) if (from.includes(a) && t.includes(b)) to.delete(t);
}
const entry = appNodes.find((n) => n === 'client/index.tsx') ?? appNodes[0];
const reach = (skip) => {
  const seen = new Set([entry]);
  const stack = [entry];
  while (stack.length) {
    const cur = stack.pop();
    for (const next of edges.get(cur) ?? []) if (next !== skip && !seen.has(next)) { seen.add(next); stack.push(next); }
  }
  return seen;
};
const all = reach();
const total = [...all].reduce((s, n) => s + (size.get(n) ?? 0), 0);
const parent = new Map();
{
  const queue = [entry];
  const seen = new Set([entry]);
  while (queue.length) {
    const cur = queue.shift();
    for (const next of edges.get(cur) ?? []) if (!seen.has(next)) { seen.add(next); parent.set(next, cur); queue.push(next); }
  }
}
const rows = [];
for (const n of all) {
  if (n === entry || (size.get(n) ?? 0) === 0) continue;
  const without = reach(n);
  const dominated = [...all].filter((x) => !without.has(x)).reduce((s, x) => s + (size.get(x) ?? 0), 0);
  if (dominated >= MIN) rows.push([n, dominated]);
}
rows.sort((a, b) => b[1] - a[1]);
console.log(`modules reachable statically from the entry: ${all.size}, ${(total / 1024).toFixed(0)} KB of source`);
console.log('dominated KB (what only this module brings in), module, then who imports it first');
for (const [n, d] of rows.slice(0, TOP)) console.log(`${String(Math.round(d / 1024)).padStart(6)}  ${n}\n          <- ${parent.get(n) ?? ''}`);
// EDGES=routes prints every static edge from a module whose name contains it to a module that alone brings in at least MIN KB.
if (process.env.EDGES) {
  const dom = new Map(rows);
  for (const [from, tos] of edges) {
    if (!from.includes(process.env.EDGES) || !all.has(from)) continue;
    for (const to of tos) if ((dom.get(to) ?? 0) >= MIN) console.log(`${String(Math.round((dom.get(to) ?? 0) / 1024)).padStart(6)}  ${from} -> ${to}`);
  }
}
// WHY=pkg:ai prints the chain of static imports from the entry to the first module whose name contains it.
if (process.env.WHY) {
  const target = [...all].find((n) => n.includes(process.env.WHY));
  const chain = [];
  for (let c = target; c; c = parent.get(c)) chain.push(c);
  console.log(`why ${process.env.WHY}:\n  ${chain.reverse().join('\n  -> ')}`);
}
