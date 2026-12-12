import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Context, Hono } from 'hono';
import { BRANDING } from '../../config/branding.js';
import { siteCommands, type SiteStats } from '../site-data.js';
import { renderDocs, renderSecurity } from '../views/guides.js';
import { renderCommands } from '../views/interactive.js';
import { LANDING_ORIGIN, renderLandingPage } from '../views/landing.js';
import { HTML_SECURITY_HEADERS } from '../views/layout.js';
import { renderLegalPage } from '../views/legal.js';

const TERMS_DIR = fileURLToPath(new URL('../../../terms/', import.meta.url));
const LANDING_DIR = fileURLToPath(new URL('../../../assets/landing/', import.meta.url));

// Keep auth callbacks and OIDC pages script-free.
function website(c: Context, html: string) {
  for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
    c.header(header, header === 'Content-Security-Policy'
      ? `${value}; script-src 'self'; font-src 'self'; connect-src 'self' https: http:`
      : value);
  }
  return c.html(html, 200);
}

function readLegalDoc(filename: string, fallback: string): string {
  const path = `${TERMS_DIR}${filename}`;
  if (!existsSync(path)) return fallback;
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return fallback;
  }
}

export interface HealthRoutesOptions {
  publicBaseUrl: string;
  discordClientId?: string;
  discordStatus?: () => { ready: boolean; guilds: number; latencyMs: number };
  oidcEnabled?: boolean;
  startedAt?: number;
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function parseGatewayUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    if (!parsed.hostname || parsed.username || parsed.password) return undefined;
    const pathname = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${pathname === '/' ? '' : pathname}`;
  } catch {
    return undefined;
  }
}

export function registerHealthRoutes(app: Hono, options: HealthRoutesOptions): void {
  const startedAt = options.startedAt ?? Date.now();
  const baseUrl = normalizeBaseUrl(options.publicBaseUrl);
  const oidcEnabled = options.oidcEnabled ?? true;
  const uptime = () => Math.max(0, Math.floor((Date.now() - startedAt) / 1000));

  function stats(): SiteStats {
    const discord = options.discordStatus?.();
    return {
      ready: discord?.ready ?? null,
      guilds: discord?.ready ? discord.guilds : null,
      latencyMs: discord?.ready && discord.latencyMs >= 0 ? Math.round(discord.latencyMs) : null,
      uptimeSec: uptime(),
      commands: siteCommands.length,
    };
  }

  app.get('/status.json', (c) => {
    c.header('Cache-Control', 'no-store');
    c.header('Access-Control-Allow-Origin', '*');
    return c.json(stats());
  });

  app.get('/healthz', (c) => {
    c.header('Cache-Control', 'no-store');
    c.header('Access-Control-Allow-Origin', '*');
    return c.json({
      ok: true,
      name: BRANDING.name,
      author: BRANDING.author,
      version: BRANDING.version,
      uptimeSec: uptime(),
    });
  });

  for (const file of [
    'control.png', 'history.png', 'console.png', 'geist.woff2',
    'site.js', 'commands.js',
  ]) {
    app.get(`/landing/${file}`, serveStatic({ root: LANDING_DIR, path: file }));
  }

  app.get('/', (c) => {
    const landingHost = new URL(LANDING_ORIGIN).hostname;
    if (new URL(c.req.url).hostname !== landingHost) {
      const configuredGateway = parseGatewayUrl(baseUrl);
      const target =
        configuredGateway && new URL(configuredGateway).hostname !== landingHost
          ? `${LANDING_ORIGIN}/?gateway=${encodeURIComponent(configuredGateway)}`
          : `${LANDING_ORIGIN}/`;
      return c.redirect(target, 302);
    }
    const queryGateway = parseGatewayUrl(c.req.query('gateway'));
    const gateway = queryGateway ?? baseUrl;
    return website(c, renderLandingPage(gateway, options.discordClientId, oidcEnabled, stats(), queryGateway));
  });

  const directory = renderCommands(siteCommands);
  app.get('/commands', (c) => website(c, directory));
  app.get('/docs', (c) => {
    const queryGateway = parseGatewayUrl(c.req.query('gateway'));
    const gateway = queryGateway ?? baseUrl;
    return website(c, renderDocs(gateway, oidcEnabled, queryGateway));
  });
  app.get('/security', (c) => website(c, renderSecurity()));

  const sendTerms = (c: Context) => {
    const md = readLegalDoc('TOS.md', 'Terms of Service for Calagobot by Caloptreyx.');
    const html = renderLegalPage({
      title: 'Terms of Service',
      path: '/terms',
      markdown: md,
    });
    return website(c, html);
  };

  app.get('/terms', sendTerms);
  app.get('/tos', sendTerms);

  app.get('/privacy', (c) => {
    const md = readLegalDoc('PRIVACY.md', 'Privacy Policy for Calagobot by Caloptreyx.');
    const html = renderLegalPage({
      title: 'Privacy Policy',
      path: '/privacy',
      markdown: md,
    });
    return website(c, html);
  });
}
