import { createApp } from './app.js';
import {
  AppClientRoot,
  resolveAppBase,
  type ClientApplication,
} from '@nocobase/app-client';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { createRoot } from 'react-dom/client';

import { startBrand } from './lib/brand-theme';
import { shareDictionaries } from './lib/shared-dictionaries';
import { revealScrollbarsWhileScrolling } from './lib/scrollbar';
import { installDomMarkers } from './lib/dom-markers';
import { installRightRefusal } from './lib/right-refusal';
import { installServerClock } from './lib/server-clock';
import { focusPanelsOpenedByTouch } from './lib/touch-dialog-focus';
import appRuntime from './runtime';
import { AppStartupError } from './startup';
import './styles.css';
import { initializeTheme } from './theme/theme-preferences';
import { themePresets } from './theme/theme-presets';

const container = document.getElementById('root');

if (!container) {
  throw new Error('Missing application root element.');
}

// Before the first API call: operation keys follow the server's clock (client/lib/server-clock.ts).
installServerClock();
// A refused right is said in the reader's words (client/lib/right-refusal.ts).
installRightRefusal();
// Scrollbars show only while their element scrolls (client/styles.css).
revealScrollbarsWhileScrolling();
// A dialog or sheet opened by a finger focuses its panel, not its first control (client/lib/touch-dialog-focus.ts).
focusPanelsOpenedByTouch();
installDomMarkers();
// The dictionaries go into i18next without a copy, and the language list is built once (client/lib/shared-dictionaries.ts).
shareDictionaries();
// The customer's accent colour and logo, before the first render (client/lib/brand-theme.ts).
startBrand();

const root = createRoot(container);
let app: ClientApplication | undefined;
let applicationStarted = false;

async function start(): Promise<void> {
  try {
    // Restore preferences at normal client startup; first-paint theme matching is deferred.
    initializeTheme(
      resolveAppBase(),
      themePresets.map((preset) => preset.id),
    );

    const runtime = await resolveAppRuntime(appRuntime);

    app = createApp(runtime);
    await app.start();
    applicationStarted = true;

    root.render(<AppClientRoot app={app} />);
  } catch (startupError) {
    let error: unknown = startupError;

    if (app && applicationStarted) {
      try {
        await app.shutdown();
      } catch (shutdownError) {
        error = new AggregateError(
          [startupError, shutdownError],
          'Client Application startup and shutdown both failed.',
          { cause: startupError },
        );
      }
    }

    root.render(<AppStartupError error={error} />);
  }
}

void start();
