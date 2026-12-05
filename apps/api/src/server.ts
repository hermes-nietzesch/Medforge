/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {serve} from '@hono/node-server';
import {createApp} from './app.js';
import {loadServerConfig} from './config.js';

const config = loadServerConfig();
const app = createApp(config);

serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: '127.0.0.1',
  },
  (info) => {
    console.log(
      `[@medforge/api] listening on http://127.0.0.1:${info.port} (mode=prototype, liveAi=${config.providerConfig.enableLiveAi})`,
    );
  },
);
