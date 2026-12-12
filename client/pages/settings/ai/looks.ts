import {
  BotIcon,
  BrainCircuitIcon,
  CloudIcon,
  CodeXmlIcon,
  GemIcon,
  HardDriveIcon,
  LaptopIcon,
  MonitorIcon,
  PlugIcon,
  ServerIcon,
  SparklesIcon,
  TerminalIcon,
  type LucideIcon,
} from 'lucide-react';

import { toneOf, type Tone } from '#components/tone';

/**
 * The icon and tone each kind of thing wears in the AI screens (docs/design/lam-lai-5-module.md, principle 8): the icon
 * says what it is, the tone is its own and the same on every screen. Tones are the theme's identity tones.
 */
export interface Look {
  readonly icon: LucideIcon;
  readonly tone: Tone;
}

const TOOLS: Readonly<Record<string, Look>> = {
  claude: { icon: SparklesIcon, tone: 'orange' },
  codex: { icon: TerminalIcon, tone: 'green' },
  gemini: { icon: GemIcon, tone: 'blue' },
  antigravity: { icon: GemIcon, tone: 'cyan' },
  opencode: { icon: CodeXmlIcon, tone: 'violet' },
  online: { icon: BrainCircuitIcon, tone: 'teal' },
};

/** A coding tool, or the application's own agent when `tool` is null. */
export function toolLook(tool: string | null | undefined): Look {
  if (!tool) return { icon: BrainCircuitIcon, tone: 'teal' };
  return TOOLS[tool] ?? { icon: BotIcon, tone: toneOf(tool) };
}

/** A runner by the machine it runs on. */
export function machineLook(os: string): Look {
  if (os === 'darwin') return { icon: LaptopIcon, tone: 'violet' };
  if (os === 'win32') return { icon: MonitorIcon, tone: 'blue' };
  return { icon: ServerIcon, tone: 'teal' };
}

/** A model service by what it is: a hosted provider, a local one, or any compatible address. */
export function serviceLook(provider: string): Look {
  if (provider === 'ollama') return { icon: HardDriveIcon, tone: 'amber' };
  if (provider === 'openai-compatible')
    return { icon: PlugIcon, tone: 'magenta' };
  return { icon: CloudIcon, tone: toneOf(provider) };
}
