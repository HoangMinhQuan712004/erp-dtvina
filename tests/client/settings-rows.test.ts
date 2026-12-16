// docs/design/cai-dat-gon.md, mục 1, "Luật chống phình": the System settings column holds at most twelve rows, and every
// settings page of the application and its plugins belongs to one of them or to a subsystem's column.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { describe, expect, it } from 'vitest';

import { MODULE_MAP, MODULE_OF_ROUTE } from '../../client/lib/module-map.js';
import { PAGE_TABS } from '../../client/lib/page-tabs.js';
import {
  listedSettingsPages,
  MAX_SETTINGS_ROWS,
  SETTINGS_ROWS,
} from '../../client/lib/settings-arrangement.js';
import appRuntime from '../../client/runtime.js';
import { buildSettingsCatalog } from '../../client/routing/route-navigation.js';
import { withSettingsShell } from '../../client/routing/settings-shell.js';

const { routes } = await resolveAppRuntime(appRuntime);
const flatten = (
  nodes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  nodes.flatMap((route) => [route, ...flatten(route.children ?? [])]);
const all = flatten(withSettingsShell(routes));
const names = new Set(all.map((route) => route.name));

describe('the System settings rows', () => {
  it(`are at most ${MAX_SETTINGS_ROWS}, and every one names pages that exist`, () => {
    expect(SETTINGS_ROWS.length).toBeLessThanOrEqual(MAX_SETTINGS_ROWS);
    expect(SETTINGS_ROWS).toHaveLength(12);
    const missing = SETTINGS_ROWS.flatMap((row) =>
      [...row.pages, ...(row.hidden ?? [])]
        .filter((name) => !names.has(name))
        .map((name) => `${row.key}: ${name}`),
    );
    expect(missing).toEqual([]);
  });

  it('list every settings page, or the page belongs to a subsystem’s column', () => {
    const listed = listedSettingsPages();
    const unlisted = buildSettingsCatalog(routes, new Set())
      .flatMap((category) => category.modules)
      .filter(
        (module) =>
          !listed.has(module.route.name) &&
          !MODULE_OF_ROUTE.has(module.target.name) &&
          !MODULE_MAP.some((owner) => owner.home === module.route.name),
      )
      .map((module) => module.route.name);
    // The message tells whoever added a settings page what to do.
    if (unlisted.length)
      throw new Error(
        `Trang cài đặt chưa khai vào dòng nào của cột Cài đặt hệ thống: ${unlisted.join(', ')}. ` +
          'Thiết lập của phân hệ thuộc cột phân hệ (client/lib/module-map.ts); thiết lập của cả công ty thì ghi tên route vào ' +
          '`pages` của một dòng trong SETTINGS_ROWS (client/lib/settings-arrangement.ts), không thêm dòng thứ 13.',
      );
    expect(unlisted).toEqual([]);
  });

  it('give each strip of a row tabs that are pages or children of the pages the row lists', () => {
    const listed = listedSettingsPages();
    for (const key of ['print', 'audit', 'ai']) {
      const strip = PAGE_TABS.find((candidate) => candidate.key === key)!;
      const rows = strip.tabs.map((tab) => {
        const parent = all.find((route) =>
          route.children?.some((child) => child.name === tab.page),
        )?.name;
        const owner = [tab.page, parent ?? ''].find((name) => listed.has(name));
        return SETTINGS_ROWS.find((row) =>
          [...row.pages, ...(row.hidden ?? [])].includes(owner ?? ''),
        )?.key;
      });
      // Every tab is in a row, and all of one strip are in the same row.
      expect(rows.includes(undefined)).toBe(false);
      expect(new Set(rows).size).toBe(1);
    }
  });
});
