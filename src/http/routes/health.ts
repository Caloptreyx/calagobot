import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Context, Hono } from 'hono';
import { BRANDING } from '../../config/branding.js';
import { LANDING_ORIGIN, renderLandingPage } from '../views/landing.js';
import { HTML_SECURITY_HEADERS, renderLegalPage } from '../views/layout.js';

const TERMS_DIR = fileURLToPath(new URL('../../../terms/', import.meta.url));
const LANDING_DIR = fileURLToPath(new URL('../../../assets/landing/', import.meta.url));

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
  oidcEnabled?: boolean;
  startedAt?: number;
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function registerHealthRoutes(app: Hono, options: HealthRoutesOptions): void {
  const startedAt = options.startedAt ?? Date.now();
  const baseUrl = normalizeBaseUrl(options.publicBaseUrl);
  const oidcEnabled = options.oidcEnabled ?? true;

  app.get('/healthz', (c) => {
    const uptimeSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    c.header('Cache-Control', 'no-store');
    return c.json({
      ok: true,
      name: BRANDING.name,
      author: BRANDING.author,
      version: BRANDING.version,
      uptimeSec,
    });
  });

  for (const name of ['control', 'history', 'console']) {
    app.get(`/landing/${name}.png`, serveStatic({ root: LANDING_DIR, path: `${name}.png` }));
  }

  app.get('/', (c) => {
    if (new URL(c.req.url).hostname !== new URL(LANDING_ORIGIN).hostname) {
      return c.redirect(`${LANDING_ORIGIN}/`, 302);
    }
    const html = renderLandingPage(baseUrl, options.discordClientId, oidcEnabled);
    for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
      c.header(header, value);
    }
    return c.html(html, 200);
  });

  const sendTerms = (c: Context) => {
    const md = readLegalDoc('TOS.md', 'Terms of Service for Calagobot by Caloptreyx.');
    const html = renderLegalPage({
      title: 'Terms of Service',
      subtitle: `${BRANDING.name} • ${BRANDING.author}`,
      markdown: md,
    });
    for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
      c.header(header, value);
    }
    return c.html(html, 200);
  };

  app.get('/terms', sendTerms);
  app.get('/tos', sendTerms);

  app.get('/privacy', (c) => {
    const md = readLegalDoc('PRIVACY.md', 'Privacy Policy for Calagobot by Caloptreyx.');
    const html = renderLegalPage({
      title: 'Privacy Policy',
      subtitle: `${BRANDING.name} • ${BRANDING.author}`,
      markdown: md,
    });
    for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
      c.header(header, value);
    }
    return c.html(html, 200);
  });
}
