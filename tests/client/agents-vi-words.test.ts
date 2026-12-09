// The agents plugin's Vietnamese (client/locales/agents-vi-plugin.ts, agents-vi.ts): the owner's kept words (agent, runner, Skill,
// API key; .agents/rules/i18n-vi.md) and none of the machine translation's wrong senses ("runner" read "vận động viên chạy bộ").
// The "Trò chuyện với" picker (.agents/rules/agents.md, "Agent picker") needs short tags and one short hint line.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import viVN from '../../client/locales/vi-VN.ts';

type Tree = { [key: string]: Tree | string };

const overrides = (viVN as unknown as { overrides: Record<string, Tree> })
  .overrides['@nocobase/app-plugin-agents'] as Tree;

const WRONG =
  /vận động viên|Á hậu|Á quân|Trình chạy|[Mm]ôi trường (?:chạy|thực thi)|[Tt]hời gian chạy|Runtimes|[Tt]ác tử|[Tt]ác nhân|[Đđ]ại lý|Lead Agent|Agents|Kỹ năng|kỹ năng|[Pp]hím API|người mẫu|dịch vụ (?:kiểu )?mẫu|[Gg]iá mẫu|[Cc]ông cụ mã hóa/u;

const flat = (node: Tree, path = '', out: Record<string, string> = {}) => {
  for (const [key, value] of Object.entries(node)) {
    const next = path ? `${path}.${key}` : key;
    if (typeof value === 'string') out[next] = value;
    else flat(value, next, out);
  }
  return out;
};

const read = (path: string, tree: Tree): string | undefined =>
  path
    .split('.')
    .reduce<Tree | string | undefined>(
      (node, key) => (node && typeof node === 'object' ? node[key] : undefined),
      tree,
    ) as string | undefined;

describe('the agents plugin words in Vietnamese', () => {
  it('no override carries a wrong sense or a translated kept word', () => {
    const bad = Object.entries(flat(overrides))
      .filter(([, value]) => WRONG.test(value))
      .map(([key, value]) => `${key}: ${value.slice(0, 80)}`);
    expect(bad).toEqual([]);
  });

  it('every string of the plugin that has one is rewritten', async () => {
    const plugin = (
      await import('../../node_modules/@nocobase/app-plugin-agents/dist/client/locales/vi-VN.js')
    ).default as Tree;
    const left = Object.entries(flat(plugin))
      .filter(([key, value]) => WRONG.test(value) && !read(key, overrides))
      .map(([key]) => key);
    expect(left).toEqual([]);
  });

  it('the picker has a short tag and a one-line-ish hint, so a name keeps its room', () => {
    for (const key of ['chat.agents.personal', 'chat.agents.personalOnly']) {
      const tag = read(key, overrides);
      expect(tag).toBe('Cá nhân');
    }
    for (const key of [
      'chat.agents.chatHint',
      'chat.agents.mixedHint',
      'chat.agents.modelHint',
    ]) {
      const hint = read(key, overrides) ?? '';
      expect(hint.length).toBeGreaterThan(0);
      expect(hint.length).toBeLessThanOrEqual(80);
    }
    expect(read('chat.availability.noRunner', overrides)).toBe(
      'Chưa có runner trực tuyến',
    );
  });

  it('says runner, never "vận động viên", where the picker shows who has an agent', () => {
    expect(read('chat.availability.othersPersonal', overrides)).toContain(
      'runner cá nhân',
    );
    expect(read('runWait.reasons.noSharedRunner', overrides)).toContain(
      'runner cá nhân',
    );
    expect(read('runWait.reasons.runnersBusy', overrides)).toContain('runner');
  });
});

describe('the picker rows (client/styles.css)', () => {
  const css = readFileSync(
    new URL('../../client/styles.css', import.meta.url),
    'utf8',
  );

  it('a tag never shrinks, a description wraps to two lines, a row is 44px on a finger', () => {
    expect(css).toMatch(
      /\[data-agent\] \[data-slot='badge'\]\[data-tone\] \{[^}]*flex-shrink: 0/u,
    );
    expect(css).toMatch(/-webkit-line-clamp: 2/u);
    expect(css).toMatch(
      /@media \(pointer: coarse\) \{\s*\[data-slot='dropdown-menu-item'\]\[data-agent\] \{\s*min-height: 2\.75rem/u,
    );
  });

  it('colours come from the app tokens, never a hard-coded colour', () => {
    const block = css.slice(css.indexOf("the agents plugin's picker"));
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/iu);
  });
});
