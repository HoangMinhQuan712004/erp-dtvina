import {
  defineAppConfig,
  envString,
  envStrings,
  type AppConfigFactory,
} from '@nocobase/app-server/config';

import { FEATURE_KEYS } from '../features/manifest.js';

/**
 * The ceiling of one project (docs/design/tat-phan-he.md): what this installation does not have at all. The administrator
 * can switch more off on screen, never one of these back on. Set under `features:` in config.yml.
 */
export interface FeaturesConfig {
  /** Keys of server/features/manifest.ts. An unknown one stops the application from starting. */
  readonly disabled: readonly string[];
  /** The regime the hidden ledger follows when Kế toán is off. */
  readonly accountingRegime: 'TT99' | 'TT133';
}

const features: AppConfigFactory<FeaturesConfig> = defineAppConfig({
  defaults: { disabled: [], accountingRegime: 'TT133' },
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
    if (!['TT99', 'TT133'].includes(config.accountingRegime))
      context.error('accountingRegime', 'Must be TT99 or TT133.');
  },
});

export default features;
