import { serve } from '@hono/node-server';
import app from './website.js';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer from 1 to 65535');
}

serve({ fetch: app.fetch, hostname: '0.0.0.0', port });
