import {
  defineAppConfig,
  envString,
  envStrings,
  type AppConfigFactory,
} from '@nocobase/app-server/config';

import {
  typeFromPreset,
  type CompanyTypePreset,
} from '../company-type/preset-config.js';
import { FEATURE_KEYS } from '../features/manifest.js';
import { activeCeiling } from '../features/project.js';

/**
 * The ceiling of one project (docs/design/tat-phan-he.md): what this installation does not have at all. The administrator
 * can switch more off on screen, never one of these back on. Set under `features:` in config.yml.
 */
export interface FeaturesConfig {
  /** Keys of server/features/manifest.ts. An unknown one stops the application from starting. */
  readonly disabled: readonly string[];
  /** The regime the hidden ledger follows when Kế toán is off. */
  readonly accountingRegime: 'TT99' | 'TT133';
  /**
   * The answers of the three setup steps, set in advance by a project that is its own product: the person then never sees them and
   * the type is stored with `source = 'preset'` (docs/design/loai-cong-ty-plan.md, đợt 2). Null leaves the steps to the person.
   * `accountingRegime` above stays the value a project sets for the hidden ledger; the stored type wins once there is one.
   */
  readonly preset: CompanyTypePreset | null;
}

const features: AppConfigFactory<FeaturesConfig> = defineAppConfig({
  // Project edition: the ceiling of this repository is the default (features/project.ts; empty in the core's tests).
  defaults: { disabled: [...activeCeiling()], accountingRegime: 'TT133', preset: null },
  env: {
    FEATURES_DISABLED: envStrings('disabled', ',', {
      description: `Parts this project does not have, comma separated: ${FEATURE_KEYS.join(', ')}.`,
    }),
    FEATURES_ACCOUNTING_REGIME: envString('accountingRegime', {
      description:
        'Accounting regime of the hidden ledger when accounting is off: TT99 or TT133.',
    }),
  },
  validate: (config, context) => {
    const known = FEATURE_KEYS as readonly string[];
    if (!Array.isArray(config.disabled))
      context.error('disabled', 'Must be a list of keys.');
    else
      for (const key of config.disabled)
        if (!known.includes(key))
          context.error(
            'disabled',
            `Unknown key "${String(key)}". The keys are ${known.join(', ')}.`,
          );
    // Project edition: a configuration or FEATURES_DISABLED may add keys, never drop one of the project's.
    if (Array.isArray(config.disabled))
      for (const key of activeCeiling())
        if (!config.disabled.includes(key))
          context.error(
            'disabled',
            `This project does not have "${key}": it must stay in the list (features/project.ts).`,
          );
    if (!['TT99', 'TT133'].includes(config.accountingRegime))
      context.error('accountingRegime', 'Must be TT99 or TT133.');
    if (config.preset) {
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(new Date());
      const checked = typeFromPreset(config.preset, today);
      for (const issue of checked.issues)
        context.error('preset', `The preset is not valid: ${issue}.`);
    }
  },
});

export default features;
