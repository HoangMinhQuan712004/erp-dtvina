/**
 * Device type, operating system and browser read from a User-Agent at write time (docs/design/audit.md). A small
 * in-process parser for the browsers and systems an office uses; the raw string is kept beside the result, so a
 * better parser can re-read old rows later. The User-Agent can be forged: this is a trace, not evidence.
 */
export interface ParsedUserAgent {
  readonly deviceType: 'desktop' | 'mobile' | 'tablet' | 'bot' | 'other';
  readonly os?: string;
  readonly browser?: string;
}

const version = (
  match: RegExpMatchArray | null,
  index = 1,
): string | undefined =>
  match?.[index]?.replace(/_/gu, '.').split('.').slice(0, 2).join('.');

function osOf(agent: string): string | undefined {
  let match: RegExpMatchArray | null;
  if ((match = agent.match(/Windows NT (\d+\.\d+)/u))) {
    const names: Record<string, string> = {
      '10.0': '10/11',
      '6.3': '8.1',
      '6.2': '8',
      '6.1': '7',
    };
    const release = match[1] ?? '';
    return `Windows ${names[release] ?? release}`;
  }
  if ((match = agent.match(/(?:iPhone|iPad|iPod).*? OS (\d+[_.]\d+)/u)))
    return `iOS ${version(match)}`;
  if ((match = agent.match(/Android (\d+(?:\.\d+)?)/u)))
    return `Android ${match[1]}`;
  if ((match = agent.match(/Mac OS X (\d+[_.]\d+)/u)))
    return `macOS ${version(match)}`;
  if (/CrOS/u.test(agent)) return 'ChromeOS';
  if (/Linux/u.test(agent)) return 'Linux';
  return undefined;
}

function browserOf(agent: string): string | undefined {
  const rules: [RegExp, string][] = [
    [/Edg(?:e|A|iOS)?\/(\d+(?:\.\d+)?)/u, 'Edge'],
    [/OPR\/(\d+(?:\.\d+)?)/u, 'Opera'],
    [/coc_coc_browser\/(\d+(?:\.\d+)?)/u, 'Cốc Cốc'],
    [/Zalo\/?\s?(\d+(?:\.\d+)?)?/u, 'Zalo'],
    [/SamsungBrowser\/(\d+(?:\.\d+)?)/u, 'Samsung Internet'],
    [/(?:Firefox|FxiOS)\/(\d+(?:\.\d+)?)/u, 'Firefox'],
    [/(?:Chrome|CriOS)\/(\d+(?:\.\d+)?)/u, 'Chrome'],
    [/Version\/(\d+(?:\.\d+)?).*Safari/u, 'Safari'],
    [/curl\/(\d+(?:\.\d+)?)/u, 'curl'],
    [/node(?:-fetch)?\/?(\d+)?/iu, 'Node.js'],
  ];
  for (const [pattern, name] of rules) {
    const match = agent.match(pattern);
    if (match) return match[1] ? `${name} ${version(match)}` : name;
  }
  return undefined;
}

export function parseUserAgent(agent: string | undefined): ParsedUserAgent {
  if (!agent) return { deviceType: 'other' };
  const deviceType: ParsedUserAgent['deviceType'] =
    /bot|crawler|spider|curl|node/iu.test(agent)
      ? 'bot'
      : /iPad|Tablet|(Android(?!.*Mobile))/u.test(agent)
        ? 'tablet'
        : /Mobi|iPhone|iPod|Android/u.test(agent)
          ? 'mobile'
          : /Windows|Macintosh|X11|CrOS|Linux/u.test(agent)
            ? 'desktop'
            : 'other';
  return { deviceType, os: osOf(agent), browser: browserOf(agent) };
}
