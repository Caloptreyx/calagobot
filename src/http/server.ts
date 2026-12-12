import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import type { Repositories } from '../db/index.js';
import { type Logger, logger as rootLogger } from '../lib/logger.js';
import {
  type CalagopusAuthVerifier,
  type OnAuthCompletedCallback,
  registerAuthCallbackRoutes,
} from './routes/auth-callback.js';
import { registerHealthRoutes } from './routes/health.js';
import {
  type DiscordOAuthAdapter,
  type GetMemberRolesAndGroupsHook,
  registerOidcProviderRoutes,
} from './routes/oidc-provider.js';
import { HTML_SECURITY_HEADERS, renderStatusPage } from './views/layout.js';

export interface HttpServerDeps {
  repos: Repositories;
  encryptionKey: string;
  publicBaseUrl: string;
  logger?: Logger;
  calagopusVerifier?: CalagopusAuthVerifier;
  onAuthCompleted?: OnAuthCompletedCallback;
  oidcEnabled?: boolean;
  discordClientId?: string;
  discordOAuthClientId?: string;
  discordOAuthClientSecret?: string;
  discordOAuthAdapter?: DiscordOAuthAdapter;
  getMemberRolesAndGroups?: GetMemberRolesAndGroupsHook;
  startedAt?: number;
}

export interface StartedHttpServer {
  app: Hono;
  close(): Promise<void>;
}

function isJsonPath(path: string): boolean {
  return (
    path === '/healthz' ||
    path.startsWith('/.well-known/') ||
    path === '/oauth/token' ||
    path === '/oauth/userinfo'
  );
}

export function createHttpApp(deps: HttpServerDeps): Hono {
  const app = new Hono();
  const log = (deps.logger ?? rootLogger).child('http');
  const oidcEnabled = deps.oidcEnabled ?? true;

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
    publicBaseUrl: deps.publicBaseUrl,
    discordClientId: deps.discordClientId,
    oidcEnabled,
    startedAt: deps.startedAt,
  });

  registerAuthCallbackRoutes(app, {
    repos: deps.repos,
    encryptionKey: deps.encryptionKey,
    calagopusVerifier: deps.calagopusVerifier,
    onAuthCompleted: deps.onAuthCompleted,
    logger: log,
  });

  if (oidcEnabled) {
    registerOidcProviderRoutes(app, {
      repos: deps.repos,
      encryptionKey: deps.encryptionKey,
      publicBaseUrl: deps.publicBaseUrl,
      discordOAuthClientId: deps.discordOAuthClientId,
      discordOAuthClientSecret: deps.discordOAuthClientSecret,
      discordOAuthAdapter: deps.discordOAuthAdapter,
      getMemberRolesAndGroups: deps.getMemberRolesAndGroups,
      logger: log,
    });
  }

  app.notFound((c) => {
    if (isJsonPath(c.req.path)) {
      return c.json({ error: 'not_found', error_description: 'Endpoint not found' }, 404);
    }
    for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
      c.header(header, value);
    }
    return c.html(
      renderStatusPage({
        title: 'Endpoint Not Found',
        subtitle: 'The requested page does not exist on this Calagobot gateway.',
        status: 'error',
        details: [{ label: 'Path', value: c.req.path }],
      }),
      404,
    );
  });

  app.onError((err, c) => {
    log.error('Unhandled HTTP request error', {
      method: c.req.method,
      path: c.req.path,
      err,
    });

    if (isJsonPath(c.req.path)) {
      return c.json(
        { error: 'server_error', error_description: 'Internal server error' },
        500,
      );
    }

    for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
      c.header(header, value);
    }
    return c.html(
      renderStatusPage({
        title: 'Internal Gateway Error',
        subtitle: 'An unexpected error occurred while processing your request.',
        status: 'error',
        actionNote: 'Please try again from Discord. If the problem persists, check bot logs.',
      }),
      500,
    );
  });

  return app;
}

export async function startHttpServer(
  deps: HttpServerDeps & { host: string; port: number },
): Promise<StartedHttpServer> {
  const app = createHttpApp(deps);
  const log = (deps.logger ?? rootLogger).child('http');

  const server = await new Promise<ReturnType<typeof serve>>((resolve, reject) => {
    const instance = serve(
      {
        fetch: app.fetch,
        hostname: deps.host,
        port: deps.port,
      },
      (info) => {
        log.info('HTTP gateway listening', {
          host: info.address,
          port: info.port,
          publicBaseUrl: deps.publicBaseUrl,
        });
        resolve(instance);
      },
    );

    instance.once('error', (err) => {
      reject(err);
    });
  });

  return {
    app,
    close(): Promise<void> {
      return new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    },
  };
}
