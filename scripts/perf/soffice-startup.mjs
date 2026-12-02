// Times `soffice --convert-to pdf` for one template with a fresh profile each time vs one reused profile.
//   node scripts/perf/soffice-startup.mjs <template.docx|xlsx> [runs]
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const template = process.argv[2];
const runs = Number(process.argv[3] ?? 3);
const ext = path.extname(template);
const work = mkdtempSync(path.join(tmpdir(), 'erp2-soffice-bench-'));
copyFileSync(template, path.join(work, `in${ext}`));

function convert(profile) {
  const out = path.join(work, 'out');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  const started = performance.now();
  const result = spawnSync(
    'soffice',
    ['--headless', '--norestore', '--nologo', '--nodefault', '--nolockcheck', `-env:UserInstallation=file://${profile}`, '--convert-to', 'pdf', '--outdir', out, path.join(work, `in${ext}`)],
    { env: { ...process.env, HOME: work }, stdio: 'ignore' },
  );
  return { ms: Math.round(performance.now() - started), status: result.status };
}

for (let i = 0; i < runs; i += 1) {
  const profile = path.join(work, `fresh-${i}`);
  console.log('fresh profile ', JSON.stringify(convert(profile)));
}
const reused = path.join(work, 'reused');
for (let i = 0; i < runs; i += 1) console.log('reused profile', JSON.stringify(convert(reused)));
rmSync(work, { recursive: true, force: true });
