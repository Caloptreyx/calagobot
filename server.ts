import { Hono } from 'hono';
import { parseGatewayUrl, registerHealthRoutes } from './src/http/routes/health.js';
import { LANDING_ORIGIN } from './src/http/views/site.js';

const app = new Hono();
const gatewayUrl = parseGatewayUrl(process.env.BOT_GATEWAY_URL ?? process.env.PUBLIC_BASE_URL);

app.use('*', async (c, next) => {
  await next();
  if (!c.res.headers.has('X-Content-Type-Options')) {
    c.header('X-Content-Type-Options', 'nosniff');
  }
  if (!c.res.headers.has('Referrer-Policy')) {
    c.header('Referrer-Policy', 'no-referrer');
  }
});

registerHealthRoutes(app, {
  publicBaseUrl: gatewayUrl ?? LANDING_ORIGIN,
  discordClientId: process.env.DISCORD_CLIENT_ID?.trim(),
  oidcEnabled: true,
  canonicalRedirect: false,
  remoteStatusUrl: gatewayUrl,
});

export default app;
