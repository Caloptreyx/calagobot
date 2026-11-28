import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Context, Hono } from 'hono';
import { BRANDING } from '../../config/branding.js';
import {
  HTML_SECURITY_HEADERS,
  type StatusPageDetail,
  renderLegalPage,
  renderStatusPage,
} from '../views/layout.js';

const TERMS_DIR = fileURLToPath(new URL('../../../terms/', import.meta.url));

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

  app.get('/', (c) => {
    const details: StatusPageDetail[] = [
      { label: 'Service', value: `${BRANDING.name} v${BRANDING.version}` },
      { label: 'Author', value: BRANDING.author },
      { label: 'Health Endpoint', value: `${baseUrl}/healthz` },
      { label: 'Auth Callback', value: `${baseUrl}/auth/callback` },
    ];

    if (oidcEnabled) {
      details.push({
        label: 'OIDC Discovery',
        value: `${baseUrl}/.well-known/openid-configuration`,
      });
      details.push({
        label: 'JWKS Endpoint',
        value: `${baseUrl}/.well-known/jwks.json`,
      });
    }

    const html = renderStatusPage({
      title: `${BRANDING.name} Gateway`,
      subtitle: `${BRANDING.tagline}. Auth callback and service endpoints are operational.`,
      status: 'info',
      details,
      actionNote: 'Run /account login inside Discord to connect your Calagopus panel account.',
    });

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
