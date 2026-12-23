#!/usr/bin/env node
/* global document, requestAnimationFrame, window */
// The rule-checking audit (docs/design/record-layout.md section 10c). Opens every screen of the list in `screens.ts` on staging,
// measures the rules inside the page and writes `storage/ui-workflow/ui-audit/<date>/report.{json,md}` and annotated images.
//
//   flock /tmp/erp2-heavy.lock node scripts/ui-audit/run.mjs [--screens a,b] [--widths 1440,390] [--modes view,edit]
//        [--themes light,dark] [--budget 22] [--date YYYY-MM-DD] [--base https://erpc.superbai.io/main] [--fresh] [--report-only]
//
// Credentials: E2E_EMAIL and E2E_PASSWORD from /root/.config/erp2-e2e.env (`set -a; . /root/.config/erp2-e2e.env; set +a`), never printed.
// The run is split in units (one pass × one screen) saved one by one; stop when `--budget` minutes are used and run the same
// command again to continue (the lock is held at most 25 minutes per chunk). Nothing is ever saved, confirmed or deleted.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

import { createApi, DEFAULT_BASE } from './api.mjs';
import { measure } from './measure.mjs';
import { committedImages, renderReport } from './report.ts';
import { scrollCheck, scrollStats } from './scroll.ts';
import {
  hasShortFrame,
  shortFormCheck,
  shortStats,
  unequalColumns,
} from './shortform.ts';
import { tallBodyCheck, tallBodyStats } from './tallbody.ts';
import { columnStats, dialogCheck, gearCheck } from './columns.ts';
import { buildScreens, NOT_MEASURED } from './screens.ts';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const flag = (name) => argv.includes(`--${name}`);
const list = (value) =>
  value
    ? value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

const base = opt('base', DEFAULT_BASE).replace(/\/$/u, '');
const date = opt('date', new Date().toLocaleDateString('sv'));
const budgetMs = Number(opt('budget', '22')) * 60_000;
const onlyScreens = list(opt('screens'));
const onlyWidths = list(opt('widths'))?.map(Number);
const onlyModes = list(opt('modes'));
const onlyThemes = list(opt('themes'));
// `--drawer-width 480`: before measuring a record opened in a drawer, drag the drawer's left edge to this width in px
// (the drawer shrinks to 30rem at least; drawer.md "Co giãn" 3). Nothing else about the measures changes. A drawer at
// full size (1780) has no edge and is left alone.
const drawerWidth = opt('drawer-width')
  ? Number(opt('drawer-width'))
  : undefined;
// `--checks fontSizes,keepList`: measure only these checks and merge the result into the saved units (a re-run of one measure).
const onlyChecks = list(opt('checks'));
// The `check` names the findings of a check carry, where they differ from its id.
const FINDING_CHECKS = { fontSizes: ['font'], columns: ['columns'] };
const outDir = path.resolve(
  import.meta.dirname,
  `../../storage/ui-workflow/ui-audit/${date}`,
);
const unitDir = path.join(outDir, 'units');
const shotDir = path.join(outDir, 'shots');
fs.mkdirSync(unitDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });
const startedAt = Date.now();
// Where the image of each font-size group is kept, across screens and chunks.
const fontGroupFile = path.join(outDir, 'font-groups.json');
const fontGroups = fs.existsSync(fontGroupFile)
  ? JSON.parse(fs.readFileSync(fontGroupFile, 'utf8'))
  : {};

// ---------------------------------------------------------------------------------------------------------------------------
/** Drags the open drawer's left edge until the drawer is `target` px wide (kept in its limits by the drawer itself). */
async function dragDrawerTo(page, target) {
  const handle = page.locator('[data-slot=drawer-resize-handle]').last();
  if (!(await handle.count()) || !(await handle.isVisible())) return;
  const panel = page.locator('[data-slot=route-overlay-content]').last();
  const [edge, box] = [await handle.boundingBox(), await panel.boundingBox()];
  if (!edge || !box || Math.abs(box.width - target) <= 2) return;
  const x = edge.x + edge.width / 2;
  await page.mouse.move(x, 300);
  await page.mouse.down();
  await page.mouse.move(x + (box.width - target), 300, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}

/** A double click on the drawer's edge returns it to its default width (and clears the kept width). */
async function resetDrawer(page) {
  const handle = page.locator('[data-slot=drawer-resize-handle]').last();
  if ((await handle.count()) && (await handle.isVisible())) {
    await handle.dblclick();
    await page.waitForTimeout(300);
  }
}

// The passes. A touch context cannot change touch on the same page, so touch widths are their own passes; the dark theme only runs
// the main tab at 1440 and 390 (the brief), the other tabs only at 1440 and 390 as well.
const PASSES = [
  {
    id: 'light-desktop',
    theme: 'light',
    touch: false,
    widths: [1780, 1440, 1024],
    wide: [1440],
  },
  {
    id: 'light-touch',
    theme: 'light',
    touch: true,
    widths: [768, 390],
    wide: [390],
  },
  {
    id: 'dark-desktop',
    theme: 'dark',
    touch: false,
    widths: [1440],
    wide: [1440],
    mainTabOnly: true,
  },
  {
    id: 'dark-touch',
    theme: 'dark',
    touch: true,
    widths: [390],
    wide: [390],
    mainTabOnly: true,
  },
].filter((p) => !onlyThemes || onlyThemes.includes(p.theme));

const heightOf = (width) =>
  width >= 1440 ? 900 : width >= 1024 ? 800 : width >= 768 ? 1024 : 844;

// ---------------------------------------------------------------------------------------------------------------------------
async function settle(page) {
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  await page
    .waitForFunction(
      () =>
        !document.querySelector(
          '[data-slot=skeleton], [aria-busy=true], [data-loading=true]',
        ),
      null,
      { timeout: 7000 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(450);
}

async function annotate(page, findings, file) {
  // Showing a finding scrolls it into view: put every scroller back where it was afterwards, so the next measure sees the screen as opened.
  await page.evaluate(() => {
    window.__auditScroll = Array.from(document.querySelectorAll('*'))
      .filter(
        (e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight,
      )
      .map((e) => [e, e.scrollLeft, e.scrollTop]);
  });
  await page.evaluate(
    ({ list }) => {
      document
        .querySelectorAll('[data-ui-audit-overlay]')
        .forEach((n) => n.remove());
      list.forEach((f, i) => {
        let el = null;
        try {
          el = document.querySelector(f.path);
        } catch (error) {
          void error;
        }
        if (!el) return;
        if (i === 0) el.scrollIntoView({ block: 'center', inline: 'center' });
      });
      list.forEach((f) => {
        let el = null;
        try {
          el = document.querySelector(f.path);
        } catch (error) {
          void error;
        }
        const r = el
          ? el.getBoundingClientRect()
          : { x: f.rect.x, y: f.rect.y, width: f.rect.w, height: f.rect.h };
        const box = document.createElement('div');
        box.setAttribute('data-ui-audit-overlay', '');
        box.setAttribute('data-ui-audit-skip', '');
        Object.assign(box.style, {
          position: 'fixed',
          left: `${r.x - 2}px`,
          top: `${r.y - 2}px`,
          width: `${Math.max(r.width, 8) + 4}px`,
          height: `${Math.max(r.height, 8) + 4}px`,
          border: '3px solid #ef0000',
          borderRadius: '4px',
          zIndex: '2147483647',
          pointerEvents: 'none',
          boxSizing: 'border-box',
        });
        document.body.appendChild(box);
      });
    },
    { list: findings.slice(0, 4) },
  );
  await page.screenshot({ path: file });
  await page.evaluate(() => {
    document
      .querySelectorAll('[data-ui-audit-overlay]')
      .forEach((n) => n.remove());
    for (const [e, left, top] of window.__auditScroll ?? []) {
      e.scrollLeft = left;
      e.scrollTop = top;
    }
  });
}

const slug = (s) =>
  s
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60);

// ---------------------------------------------------------------------------------------------------------------------------
/** The application answers on its front page (staging restarts while an image is deployed, and a full disk makes it 502). */
async function healthy() {
  try {
    const response = await fetch(`${base}/`, { redirect: 'follow' });
    return response.status === 200;
  } catch {
    return false;
  }
}
/** Waits up to about two minutes for `/main/` to return 200 before a screen is opened. */
async function waitHealthy() {
  for (let i = 0; i < 12; i += 1) {
    if (await healthy()) return true;
    await new Promise((r) => setTimeout(r, 10_000));
  }
  return false;
}

async function main() {
  const api = createApi(base);
  await api.signIn();
  // `--paths id=/route,id=/route` audits exactly these screens: the list of every screen is not built (it reads staging and
  // is the heavy part). `--fixture runs` answers the run endpoints from `fixtures/runs.mjs` where the database has no such rows.
  const screens = opt('paths')
    ? opt('paths')
        .split(',')
        .map((entry) => {
          const [id, ...rest] = entry.split('=');
          const route = rest.join('=');
          return {
            id,
            title: route,
            group: 'doc',
            // `--mode edit`: every path is a form or a draft; `--mode view`: a record being read.
            kind: opt('mode') ? 'record' : 'other',
            mode: opt('mode'),
            path: route,
            full: true,
            dark: true,
          };
        })
    : (
        await buildScreens(api, {
          cacheFile: path.join(outDir, 'screens.json'),
          fresh: flag('fresh') || flag('rebuild-screens'),
          base,
        })
      ).filter((s) => !onlyScreens || onlyScreens.includes(s.id));
  const fixture = opt('fixture')
    ? await import(`./fixtures/${opt('fixture')}.mjs`)
    : null;
  // `--path /sales/sales-invoices/<id> --mode edit --id name`: one screen by address (the trial on a known record).
  if (opt('path')) {
    screens.length = 0;
    screens.push({
      id: opt('id', 'custom'),
      title: opt('path'),
      group: 'doc',
      kind: opt('mode') ? 'record' : 'list',
      path: opt('path'),
      mode: opt('mode'),
      full: true,
      dark: true,
    });
  }
  if (flag('list-screens')) {
    for (const s of screens)
      console.log(`${s.id}\t${s.kind}\t${s.mode ?? ''}\t${s.path}`);
    return;
  }
  const modes = onlyModes ?? ['view', 'edit'];
  const created = [
    ...new Set(screens.flatMap((s) => (s.created ? [s.created] : []))),
  ];

  if (!flag('report-only')) {
    const browser = await chromium.launch({
      ignoreDefaultArgs: ['--hide-scrollbars'],
    });
    try {
      for (const pass of PASSES) {
        const passWidths = pass.widths.filter(
          (w) => !onlyWidths || onlyWidths.includes(w),
        );
        if (passWidths.length === 0) continue;
        const context = await browser.newContext({
          viewport: { width: passWidths[0], height: heightOf(passWidths[0]) },
          hasTouch: pass.touch,
          isMobile: false,
          colorScheme: pass.theme,
          deviceScaleFactor: 1,
          ignoreHTTPSErrors: true,
        });
        await context.addCookies(api.cookies());
        // A screen with `signedOut` (the sign-in page) is opened in a context with no session, made when the first such screen comes.
        let anonContext = null;
        const contextFor = async (screen) => {
          if (!screen.signedOut) return context;
          anonContext ??= await browser.newContext({
            viewport: { width: passWidths[0], height: heightOf(passWidths[0]) },
            hasTouch: pass.touch,
            isMobile: false,
            colorScheme: pass.theme,
            deviceScaleFactor: 1,
            ignoreHTTPSErrors: true,
          });
          return anonContext;
        };
        // A drag of the drawer's edge can land on a column's resize handle, and the table then keeps that width for this account
        // (`PUT /api/me/tableSettings/:id`), which spoils every later measure. Every id saved in this pass is cleared at its end.
        const savedTables = new Set();
        context.on('request', (request) => {
          const match = /\/api\/me\/tableSettings\/([^/?]+)/u.exec(
            request.url(),
          );
          if (match && request.method() === 'PUT') savedTables.add(match[1]);
        });
        // Dark theme is chosen by the app's own preference key as well as the colour scheme: set it before any page script runs.
        await context.addInitScript(({ theme, preset }) => {
          try {
            for (const k of Object.keys(localStorage))
              if (k.endsWith(':theme:color-scheme')) localStorage.removeItem(k);
            localStorage.setItem('nocobase:main:theme:color-scheme', theme);
            // `--preset compact|default`: which density preset the page opens with (the server's defaultTheme otherwise).
            if (preset)
              localStorage.setItem('nocobase:main:theme:preset', preset);
          } catch (error) {
            void error;
          }
        }, { theme: pass.theme, preset: opt('preset') ?? '' });
        // AUDIT_EXTRA_CSS: CSS added to every page before measuring. The density "before" figures were taken this way
        // (`:root:root { --text-base: 1.0625rem }` puts back the old 17px body text) on the already changed app.
        if (process.env.AUDIT_EXTRA_CSS)
          await context.addInitScript((css) => {
            document.addEventListener('DOMContentLoaded', () => {
              const el = document.createElement('style');
              el.textContent = css;
              document.head.appendChild(el);
            });
          }, process.env.AUDIT_EXTRA_CSS);
        let timedOut = false;
        for (const screen of screens) {
          if (Date.now() - startedAt > budgetMs) {
            timedOut = true;
            break;
          }
          if (!screen.path) {
            const unitFile = path.join(
              unitDir,
              `${pass.id}__${screen.id}__view.json`,
            );
            if (!fs.existsSync(unitFile) && pass.id === 'light-desktop')
              fs.writeFileSync(
                unitFile,
                JSON.stringify({
                  log: {
                    screen: screen.id,
                    pass: pass.id,
                    mode: 'view',
                    ok: false,
                    note: screen.title,
                    tabs: [],
                    measured: 0,
                    ms: 0,
                  },
                  rows: [],
                }),
              );
            continue;
          }
          // A screen that does not share the common frame runs at every width; the shared frames only at the two that matter.
          if (
            pass.mainTabOnly &&
            !screen.dark &&
            process.env.AUDIT_ALL_DARK !== '1'
          )
            continue;
          const widths = screen.full
            ? passWidths
            : passWidths.filter((w) => pass.wide.includes(w));
          if (widths.length === 0) continue;
          for (const mode of [screen.mode ?? 'view']) {
            if (!modes.includes(mode)) continue;
            const unitFile = path.join(
              unitDir,
              `${pass.id}__${screen.id}__${mode}.json`,
            );
            const saved = fs.existsSync(unitFile)
              ? JSON.parse(fs.readFileSync(unitFile, 'utf8'))
              : null;
            // A unit that stopped because staging was down is measured again; a partial re-run only touches units that were measured.
            if (saved && !flag('fresh') && !saved.log.staging && !onlyChecks)
              continue;
            if (onlyChecks && !flag('fresh') && (!saved || !saved.log.ok))
              continue;
            // A unit the re-run of these checks already went through is not measured twice (a resumed chunk).
            // `--redo <tag>`: measure again even if the checks ran before, once per tag (a resumed chunk skips what carries the tag).
            const redoTag = opt('redo', '');
            if (
              onlyChecks &&
              !flag('fresh') &&
              (redoTag
                ? saved.log.redoTag === redoTag
                : onlyChecks.every((id) =>
                    (saved.log.rerun ?? []).includes(id),
                  ))
            )
              continue;
            let attemptNo = 0;
            for (;;) {
              attemptNo += 1;
              await waitHealthy();
              const t0 = Date.now();
              const page = await (await contextFor(screen)).newPage();
              page.on('dialog', (d) => d.accept().catch(() => undefined));
              if (fixture) await fixture.installRunsMocks(page);
              const consoleErrors = [];
              const badResponses = [];
              page.on(
                'console',
                (m) =>
                  m.type() === 'error' &&
                  consoleErrors.push(m.text().slice(0, 200)),
              );
              page.on('pageerror', (e) =>
                consoleErrors.push(
                  `pageerror: ${String(e.message).slice(0, 200)}`,
                ),
              );
              page.on(
                'response',
                (r) =>
                  r.status() >= 500 &&
                  badResponses.push(
                    `${r.status()} ${r.url().replace(base, '').slice(0, 120)}`,
                  ),
              );
              const rows = [];
              const log = {
                screen: screen.id,
                pass: pass.id,
                mode,
                ok: true,
                tabs: [],
                measured: 0,
                ms: 0,
              };
              const shotDone = new Set();
              try {
                await page.setViewportSize({
                  width: widths[0],
                  height: heightOf(widths[0]),
                });
                await page.goto(`${base}${screen.path}`, {
                  waitUntil: 'domcontentloaded',
                  timeout: 45_000,
                });
                await page
                  .waitForLoadState('networkidle', { timeout: 9000 })
                  .catch(() => undefined);
                await settle(page);
                if (!screen.signedOut && /\/login/.test(page.url()))
                  throw new Error('bị đưa về trang đăng nhập');
                const opened = await openScreen(page, screen, mode);
                if (!opened.ok) {
                  log.ok = false;
                  log.note = opened.note;
                } else {
                  const tabs = pass.mainTabOnly
                    ? opened.tabs.slice(0, 1)
                    : opened.tabs;
                  log.tabs = tabs.map((t) => t.name);
                  for (let ti = 0; ti < tabs.length; ti += 1) {
                    const tab = tabs[ti];
                    for (const width of widths) {
                      // Other tabs only at the two widths that matter (1440 and 390); the main tab at every width.
                      if (ti > 0 && !pass.wide.includes(width)) continue;
                      await page.setViewportSize({
                        width,
                        height: heightOf(width),
                      });
                      if (drawerWidth) await dragDrawerTo(page, drawerWidth);
                      if (tab.index >= 0) await selectTab(page, tab);
                      await settle(page);
                      const ctx = {
                        kind:
                          screen.kind === 'record'
                            ? 'record'
                            : screen.kind === 'list'
                              ? 'list'
                              : 'other',
                        mode,
                        tab: tab.name,
                        width,
                        touch: pass.touch,
                        theme: pass.theme,
                        paneRem: 0,
                        screen: screen.id,
                      };
                      const results = await measure(page, ctx, onlyChecks);
                      // The drawer remembers a dragged width per person: put the default back, so a run never leaves
                      // the test account's drawers narrow for the next run or another session.
                      if (drawerWidth) await resetDrawer(page);
                      log.measured += 1;
                      const found = [];
                      for (const [id, findings, error] of results) {
                        if (error) {
                          rows.push(
                            makeRow(screen, ctx, {
                              rule: 'page',
                              check: id,
                              msg: `Phép đo ${id} lỗi: ${error}`,
                              selector: '-',
                              path: '-',
                              rect: { x: 0, y: 0, w: 0, h: 0 },
                              suspect: true,
                            }),
                          );
                        }
                        for (const f of findings) found.push(f);
                      }
                      // One annotated image per kind of defect per screen: the first place it shows.
                      const byCheck = new Map();
                      for (const f of found) {
                        const l = byCheck.get(f.check) ?? [];
                        l.push(f);
                        byCheck.set(f.check, l);
                      }
                      const images = new Map();
                      for (const [check, fs2] of byCheck) {
                        if (check === 'font') {
                          // One image per (size × kind of element) for the whole audit, so the table of groups can be decided from them.
                          for (const f of fs2) {
                            if (fontGroups[f.group]) continue;
                            const rel = `shots/_font/${slug(f.group)}.png`;
                            fs.mkdirSync(path.dirname(path.join(outDir, rel)), {
                              recursive: true,
                            });
                            try {
                              await annotate(page, [f], path.join(outDir, rel));
                              fontGroups[f.group] = {
                                image: rel,
                                screen: screen.id,
                                tab: tab.name,
                                width,
                              };
                              fs.writeFileSync(
                                fontGroupFile,
                                JSON.stringify(fontGroups, null, 1),
                              );
                            } catch (e) {
                              console.warn(`ảnh lỗi ${rel}: ${e.message}`);
                            }
                          }
                          for (const f of fs2)
                            images.set(
                              `font|${f.group}`,
                              fontGroups[f.group]?.image,
                            );
                          continue;
                        }
                        if (check === 'names') continue;
                        if (shotDone.has(check)) continue;
                        shotDone.add(check);
                        const rel = `shots/${slug(screen.id)}/${slug(`${mode}-${tab.name}-${width}-${pass.theme}-${check}`)}.png`;
                        fs.mkdirSync(path.dirname(path.join(outDir, rel)), {
                          recursive: true,
                        });
                        try {
                          await annotate(page, fs2, path.join(outDir, rel));
                          images.set(check, rel);
                        } catch (e) {
                          console.warn(`ảnh lỗi ${rel}: ${e.message}`);
                        }
                      }
                      for (const f of found)
                        rows.push(
                          makeRow(screen, ctx, {
                            ...f,
                            image:
                              f.check === 'font'
                                ? images.get(`font|${f.group}`)
                                : images.get(f.check),
                          }),
                        );
                    }
                  }
                  // The two columns' wheel check, once per record on a desktop pass: at 1440 on the main tab, with the first line's panel open
                  // (a toggle of the view; nothing is typed). A narrower pane has one scroll, which is right.
                  if (
                    !onlyChecks &&
                    screen.kind === 'record' &&
                    !pass.touch &&
                    widths.includes(1440)
                  ) {
                    await page.setViewportSize({
                      width: 1440,
                      height: heightOf(1440),
                    });
                    if (tabs[0] && tabs[0].index >= 0)
                      await selectTab(page, tabs[0]);
                    await settle(page);
                    const expander = page
                      .locator('[role=dialog] [data-doc-expander]')
                      .first();
                    if (await expander.count()) {
                      await expander
                        .click({ timeout: 2000 })
                        .catch(() => undefined);
                      await page.waitForTimeout(300);
                    }
                    // A short frame stands still and scrolls inside its table: its own check replaces the two-column wheel and rule 38.
                    const short = await hasShortFrame(page);
                    for (const f of await (short
                      ? shortFormCheck(page)
                      : scrollCheck(page)))
                      rows.push(
                        makeRow(
                          screen,
                          {
                            tab: log.tabs[0] ?? 'chính',
                            width: 1440,
                            theme: pass.theme,
                            mode,
                          },
                          f,
                        ),
                      );
                    // Rule 38 (tall body): three window sizes, the body's share of the height at rest and after a 200px scroll.
                    if (screen.kind === 'record' && !short)
                      for (const f of await tallBodyCheck(page, screen.id))
                        rows.push(
                          makeRow(
                            screen,
                            {
                              tab: log.tabs[0] ?? 'chính',
                              width: 1440,
                              theme: pass.theme,
                              mode,
                            },
                            f,
                          ),
                        );
                  }
                  // Column settings (owner 2026-12-06): the gear stays inside a sideways-scrolling table, and the "Cấu hình cột" dialog opens clean.
                  // Desktop at 1440 and phone at 390, main tab, light theme; the dialog is only opened and closed with Esc.
                  if (
                    (!onlyChecks || onlyChecks.includes('columns')) &&
                    screen.kind !== 'none'
                  ) {
                    const cw = pass.touch ? 390 : 1440;
                    if (widths.includes(cw)) {
                      await page.setViewportSize({
                        width: cw,
                        height: heightOf(cw),
                      });
                      if (tabs[0] && tabs[0].index >= 0)
                        await selectTab(page, tabs[0]);
                      await settle(page);
                      const found = [
                        ...(await gearCheck(page)),
                        ...(await dialogCheck(page)),
                      ];
                      for (const f of found)
                        rows.push(
                          makeRow(
                            screen,
                            {
                              tab: log.tabs[0] ?? 'chính',
                              width: cw,
                              theme: pass.theme,
                              mode,
                            },
                            f,
                          ),
                        );
                    }
                  }
                  for (const text of onlyChecks
                    ? []
                    : [...new Set(consoleErrors)].slice(0, 6))
                    rows.push(
                      makeRow(
                        screen,
                        {
                          tab: log.tabs[0] ?? '-',
                          width: widths[0],
                          theme: pass.theme,
                          mode,
                        },
                        {
                          rule: 'page',
                          check: 'console',
                          msg: `Lỗi console: ${text}`,
                          selector: '-',
                          path: '-',
                          rect: { x: 0, y: 0, w: 0, h: 0 },
                        },
                      ),
                    );
                  for (const text of onlyChecks
                    ? []
                    : [...new Set(badResponses)].slice(0, 6))
                    rows.push(
                      makeRow(
                        screen,
                        {
                          tab: log.tabs[0] ?? '-',
                          width: widths[0],
                          theme: pass.theme,
                          mode,
                        },
                        {
                          // 502 and 503 are staging restarting (a deploy, a full disk), not a defect of the screen.
                          rule: /^50[23] /.test(text) ? 'staging' : 'page',
                          check: 'http5xx',
                          msg: `Phản hồi 5xx: ${text}`,
                          selector: '-',
                          path: '-',
                          rect: { x: 0, y: 0, w: 0, h: 0 },
                        },
                      ),
                    );
                }
              } catch (error) {
                log.ok = false;
                log.note = String(error.message ?? error).slice(0, 300);
              }
              log.ms = Date.now() - t0;
              log.scroll = { ...scrollStats };
              log.tallBody = tallBodyStats.rows.splice(0);
              log.columns = { ...columnStats };
              log.short = {
                probes: shortStats.probes,
                columns: shortStats.columns.splice(0),
              };
              await page.close();
              // Staging down (502/503, or the page did not load and the health check fails now): wait and try the unit again, three times.
              const down =
                rows.some((r) => r.rule === 'staging') ||
                (!log.ok &&
                  /ERR_|Timeout|timeout/.test(log.note ?? '') &&
                  !(await healthy()));
              if (down && attemptNo < 3) {
                console.log(
                  `${pass.id} ${screen.id}: staging chưa sẵn sàng, thử lại lần ${attemptNo + 1}`,
                );
                await new Promise((r) => setTimeout(r, 10_000 * attemptNo));
                continue;
              }
              if (down) {
                log.ok = false;
                log.staging = true;
                log.note =
                  'staging không sẵn sàng (502/503 hoặc không tải được sau 3 lần thử)';
              }
              if (onlyChecks) {
                // Merge: keep the saved rows of the other checks, replace the rows of the re-run ones.
                const ids = new Set(
                  onlyChecks.flatMap((id) => [
                    id,
                    ...(FINDING_CHECKS[id] ?? []),
                  ]),
                );
                const kept = saved.rows.filter((r) => !ids.has(r.check));
                fs.writeFileSync(
                  unitFile,
                  JSON.stringify({
                    log: {
                      ...saved.log,
                      redoTag: opt('redo', '') || saved.log.redoTag,
                      rerun: [
                        ...new Set([...(saved.log.rerun ?? []), ...onlyChecks]),
                      ],
                    },
                    rows: [...kept, ...rows],
                  }),
                );
              } else {
                fs.writeFileSync(unitFile, JSON.stringify({ log, rows }));
              }
              console.log(
                `${pass.id} ${screen.id} ${mode}: ${log.ok ? `${log.measured} phép, ${rows.length} lỗi` : `KHÔNG ĐO ĐƯỢC: ${log.note}`} (${Math.round(log.ms / 1000)}s)`,
              );
              break;
            }
          }
        }
        for (const id of savedTables)
          await api.json(`/me/tableSettings/${id}`, { method: 'DELETE' });
        await anonContext?.close();
        await context.close();
        if (timedOut) {
          console.log(
            'Hết thời gian của khúc này. Chạy lại đúng lệnh này để làm tiếp phần còn dở.',
          );
          break;
        }
      }
    } finally {
      await browser.close();
    }
  }

  // ---- report from every saved unit (also after a resumed run) -----------------------------------------------------------------
  const rows = [];
  const units = [];
  let ms = 0;
  for (const file of fs.readdirSync(unitDir)) {
    const unit = JSON.parse(fs.readFileSync(path.join(unitDir, file), 'utf8'));
    units.push({ ...unit.log, screen: unit.log.screen });
    ms += unit.log.ms;
    rows.push(...unit.rows);
  }
  const done = units.filter((u) => screens.some((s) => s.id === u.screen));
  for (const { screen, finding } of unequalColumns(
    done
      .filter((u) => u.short?.columns?.length)
      .map((u) => ({ screen: u.screen, columns: u.short.columns })),
  ))
    rows.push(
      makeRow(
        { id: screen },
        { tab: '-', width: 1440, theme: 'light', mode: 'edit' },
        finding,
      ),
    );
  const filtered = rows.filter((r) => screens.some((s) => s.id === r.screen));
  const combos = done.reduce((a, u) => a + u.measured, 0);
  const inGit = committedImages(filtered, fontGroups);
  fs.writeFileSync(
    path.join(outDir, 'report.json'),
    JSON.stringify(
      {
        date,
        base,
        screens: screens.length,
        combos,
        seconds: ms / 1000,
        units: done,
        rows: filtered,
        created,
        notMeasured: NOT_MEASURED,
      },
      null,
      1,
    ),
  );
  fs.writeFileSync(
    path.join(outDir, 'report.md'),
    renderReport({
      date,
      base,
      rows: filtered,
      units: done,
      screens: new Set(done.map((u) => u.screen)).size,
      combos,
      seconds: ms / 1000,
      created,
      notMeasured: NOT_MEASURED,
      fontGroups,
      inGit,
    }),
  );
  fs.writeFileSync(
    path.join(outDir, 'committed-images.txt'),
    [...inGit].sort().join('\n') + '\n',
  );
  console.log(
    `Báo cáo: ${path.join(outDir, 'report.md')} (${filtered.length} dòng lỗi thô, ${combos} tổ hợp)`,
  );
}

function makeRow(screen, ctx, f) {
  return {
    ...f,
    screen: screen.id,
    tab: ctx.tab,
    width: ctx.width,
    theme: ctx.theme,
    mode: ctx.mode,
  };
}

/** Opens the record in the right mode (a draft opens being edited, an approved record is read) and lists its tabs. */
async function openScreen(page, screen, mode) {
  if (screen.kind !== 'record')
    return { ok: true, tabs: [{ name: 'chính', index: -1 }] };
  const editing = await page.evaluate(() =>
    // Editing shows the save bar (`doc-bar`). The "Sửa" bar at a narrow pane's foot (`catalog-edit-bar`) belongs to reading.
    // A short entry frame is a form whatever its foot holds, and a short catalog record is typed in where it stands (no "Sửa").
    Boolean(
      document.querySelector(
        '[role=dialog] [data-slot=doc-bar], [role=dialog] [data-short-form]:not([data-short-form=view])',
      ),
    ),
  );
  const liveView = await page.evaluate(() =>
    Boolean(document.querySelector('[role=dialog] [data-short-form=view]')),
  );
  if (mode === 'edit' && !editing && !liveView) {
    // A catalog record opens being read; its "Sửa" button turns it into the form. Nothing is typed and nothing is saved.
    // On a narrow head the button is not drawn; the bar at the pane's foot holds it.
    const edit = page.locator(
      '[role=dialog] [data-slot=catalog-edit], [role=dialog] [data-slot=catalog-edit-bar] button',
    );
    if (await edit.count()) {
      // A button under a tooltip or off the screen at 390: click by script when the pointer cannot reach it.
      await edit
        .first()
        .click({ timeout: 3000 })
        .catch(() => edit.first().evaluate((el) => el.click()));
      await settle(page);
    } else
      return {
        ok: false,
        note: 'không mở được chế độ soạn (không phải nháp và không có nút Sửa)',
      };
  }
  if (mode === 'view' && editing)
    return { ok: false, note: 'bản ghi mở thẳng ở chế độ soạn' };
  // Open every closed fold of the body so the fields inside are measured too (a toggle of the view, nothing is typed or saved).
  for (let round = 0; round < 3; round += 1) {
    const closed = page.locator(
      '[role=dialog] [data-slot=record-main] [data-slot=doc-fold][data-closed] > [data-slot=collapsible-trigger], [role=dialog] [data-slot=record-main] [data-slot=collapsible-trigger][aria-expanded=false]',
    );
    const n = await closed.count();
    if (n === 0) break;
    for (let i = 0; i < n; i += 1)
      await closed
        .nth(i)
        .click({ timeout: 1500 })
        .catch(() => undefined);
    await page.waitForTimeout(250);
  }
  const present = await page.evaluate(() =>
    Boolean(
      document.querySelector(
        '[role=dialog] [data-slot=record-page], [role=dialog] [data-short-form]',
      ),
    ),
  );
  if (!present)
    return { ok: false, note: 'không thấy khung bản ghi sau khi mở' };
  const tabs = await page.evaluate(() => {
    const list = document.querySelector(
      '[role=dialog] [data-slot=tabs-list], [role=dialog] [role=tablist]:not([data-slot=quick-tabs])',
    );
    // The choice tabs of a short money form ("Hoá đơn", "Thu trước") change the form: they are not pressed.
    if (list?.closest('[data-short-toolbar]')) return [];
    return list
      ? Array.from(list.querySelectorAll('[role=tab]')).map((t, i) => ({
          name: (t.textContent || '').replace(/\s+/g, ' ').trim(),
          index: i,
        }))
      : [];
  });
  return {
    ok: true,
    tabs: tabs.length ? tabs : [{ name: 'chính', index: -1 }],
  };
}

async function selectTab(page, tab) {
  const handle = page
    .locator(
      '[role=dialog] [data-slot=tabs-list] [role=tab], [role=dialog] [role=tablist]:not([data-slot=quick-tabs]) [role=tab]',
    )
    .nth(tab.index);
  if (
    (await handle.count()) &&
    (await handle.getAttribute('aria-selected')) !== 'true'
  ) {
    await handle.click({ timeout: 4000 }).catch(() => undefined);
    await page.waitForTimeout(250);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
