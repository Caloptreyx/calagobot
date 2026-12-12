import { createPublicKey, createVerify } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFullUser, ApiUserApiKey, ApiUserOAuthLink, Paginated } from '../src/calagopus/types.js';
import { BRANDING } from '../src/config/branding.js';
import { type CalagobotDatabase, createDatabase } from '../src/db/index.js';
import {
  API_KEY_ENCRYPTION_CONTEXT,
  type AuthCompletedEvent,
  type CalagopusAuthVerifier,
  createDefaultCalagopusVerifier,
} from '../src/http/routes/auth-callback.js';
import {
  type DiscordOAuthAdapter,
  type MemberRolesAndGroups,
  OIDC_RSA_KEYPAIR_KV_KEY,
} from '../src/http/routes/oidc-provider.js';
import { createHttpApp } from '../src/http/server.js';
import { renderStatusPage } from '../src/http/views/layout.js';
import { renderLegalPage } from '../src/http/views/legal.js';
import {
  createSignedState,
  decryptSecret,
  encryptSecret,
  randomToken,
  sha256Base64Url,
  sha256Hex,
} from '../src/lib/crypto.js';
import { Logger } from '../src/lib/logger.js';

const ENCRYPTION_KEY = 'a'.repeat(64);
const PUBLIC_BASE_URL = 'https://bot.caloptreyx.test';
const PANEL_URL = 'https://panel.caloptreyx.test';
const VALID_API_KEY = `c7sp_${'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v'}`; // exact 48 chars
const VALID_KEY_PREFIX = VALID_API_KEY.slice(0, 16);

function makeSampleUser(overrides: Partial<ApiFullUser> = {}): ApiFullUser {
  return {
    uuid: 'user-uuid-1001',
    username: 'caloptreyx_ops',
    role: {
      uuid: 'role-uuid-1',
      name: 'Infrastructure Lead',
      description: 'Ops team',
      require_two_factor: false,
      admin_permissions: ['nodes.read'],
      server_permissions: ['*'],
      created: '2026-01-01T00:00:00Z',
    },
    avatar: null,
    email: 'ops@caloptreyx.test',
    name_first: 'Lumi',
    name_last: 'Ops',
    admin: true,
    frozen: false,
    suspended: false,
    totp_enabled: true,
    totp_last_used: null,
    email_two_factor_enabled: false,
    two_factor_methods: ['totp'],
    require_two_factor: false,
    two_factor_satisfied: true,
    email_verified: true,
    require_email_verification: false,
    password_login_disabled: false,
    language: 'en',
    has_password: true,
    created: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeSampleApiKeyInfo(overrides: Partial<ApiUserApiKey> = {}): ApiUserApiKey {
  return {
    uuid: 'apikey-uuid-2002',
    name: 'Calagobot by Caloptreyx',
    key_start: VALID_KEY_PREFIX,
    allowed_ips: [],
    enabled: true,
    user_permissions: ['user.read', 'user.api-keys.read'],
    server_permissions: ['control.console', 'control.start', 'control.stop', 'control.restart'],
    admin_permissions: ['nodes.read'],
    last_used: null,
    expires: null,
    created: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeSilentLogger(): Logger {
  return new Logger({ level: 'error', scope: 'test-http' });
}

describe('HTTP Gateway, Auth Callbacks & OIDC Provider', () => {
  let db: CalagobotDatabase;

  beforeEach(async () => {
    db = await createDatabase(':memory:');
  });

  afterEach(async () => {
    await db.close();
  });

  describe('Health, Landing Page & Layout XSS safety', () => {
    it('redirects gateway roots to the website with gateway URL (http/ports) without forwarding incoming query parameters', async () => {
      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
      });
      for (const host of ['localhost', 'gateway.example.org', 'bot.caloptreyx.com.example.org']) {
        const res = await app.request(`https://${host}/?state=private`);
        expect(res.status).toBe(302);
        expect(res.headers.get('location')).toBe(
          `https://bot.caloptreyx.com/?gateway=${encodeURIComponent(PUBLIC_BASE_URL)}`,
        );
      }

      const localApp = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: 'http://localhost:3001/',
      });
      const localRes = await localApp.request('http://127.0.0.1:3001/');
      expect(localRes.status).toBe(302);
      expect(localRes.headers.get('location')).toBe(
        `https://bot.caloptreyx.com/?gateway=${encodeURIComponent('http://localhost:3001')}`,
      );

      const canonicalApp = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: 'https://bot.caloptreyx.com',
      });
      const canonicalRedirect = await canonicalApp.request('https://localhost/?state=private');
      expect(canonicalRedirect.status).toBe(302);
      expect(canonicalRedirect.headers.get('location')).toBe('https://bot.caloptreyx.com/');
    });

    it('rewrites gateway endpoint links when ?gateway= is valid (http/ports) and ignores unsafe values', async () => {
      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
      });
      for (const target of ['http://localhost:3001', 'https://gw.example.org:8443']) {
        const homeRes = await app.request(
          `https://bot.caloptreyx.com/?gateway=${encodeURIComponent(`${target}/`)}`,
        );
        expect(homeRes.headers.get('content-security-policy')).toContain("connect-src 'self' https: http:");
        const homeHtml = await homeRes.text();
        expect(homeHtml).toContain(`href="${target}/.well-known/openid-configuration"`);
        expect(homeHtml).toContain(`href="${target}/healthz"`);
        expect(homeHtml).toContain(`data-gateway-label>${target}</code>`);
        expect(homeHtml).toContain('data-gateway-reset');
        expect(homeHtml).not.toMatch(/<div class="gateway-bar"[^>]*hidden/);
        expect(homeHtml).toContain('data-stat="ready"');

        const docsHtml = await (
          await app.request(`https://bot.caloptreyx.com/docs?gateway=${encodeURIComponent(target)}`)
        ).text();
        expect(docsHtml).toContain(`href="${target}/.well-known/openid-configuration"`);
        expect(docsHtml).toContain(`href="${target}/healthz"`);
        expect(docsHtml).toContain(`${target}/oauth/discord/callback`);
        expect(docsHtml).toContain(`data-gateway-label>${target}</code>`);
        expect(docsHtml).not.toMatch(/<div class="gateway-bar"[^>]*hidden/);
      }

      const unsafeHtml = await (
        await app.request('https://bot.caloptreyx.com/?gateway=javascript%3Aalert(1)')
      ).text();
      expect(unsafeHtml).not.toContain('javascript:alert');
      expect(unsafeHtml).toContain(`href="${PUBLIC_BASE_URL}/.well-known/openid-configuration"`);
      expect(unsafeHtml).toMatch(/<div class="gateway-bar"[^>]*hidden/);
    });

    it('serves only the three public command previews', async () => {
      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
      });
      for (const name of ['control', 'history', 'console']) {
        const res = await app.request(`/landing/${name}.png`);
        expect(res.headers.get('content-type')).toBe('image/png');
        expect(new Uint8Array(await res.arrayBuffer()).slice(0, 4)).toEqual(new Uint8Array([137, 80, 78, 71]));
      }
      expect((await app.request('/landing/profile.png')).status).toBe(404);
    });

    it('serves /healthz JSON and a branded landing page with OIDC discovery URL', async () => {
      const startedAt = Date.now() - 42_500;
      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: `${PUBLIC_BASE_URL}/`,
        discordClientId: '123456789012345678',
        discordOAuthClientId: '987654321098765432',
        logger: makeSilentLogger(),
        startedAt,
      });

      const healthRes = await app.request('/healthz');
      expect(healthRes.status).toBe(200);
      const healthJson = (await healthRes.json()) as {
        ok: boolean;
        name: string;
        author: string;
        version: string;
        uptimeSec: number;
      };
      expect(healthJson.ok).toBe(true);
      expect(healthJson.name).toBe(BRANDING.name);
      expect(healthJson.author).toBe(BRANDING.author);
      expect(healthJson.version).toBe(BRANDING.version);
      expect(healthJson.uptimeSec).toBeGreaterThanOrEqual(42);

      const rootRes = await app.request('https://bot.caloptreyx.com/');
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers.get('content-type')).toContain('text/html');
      expect(rootRes.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(rootRes.headers.get('x-frame-options')).toBe('DENY');

      const rootHtml = await rootRes.text();
      // Discord's default install link lets visitors choose a user or guild install.
      expect(rootHtml).toContain('href="https://discord.com/oauth2/authorize?client_id=123456789012345678"');
      expect(rootHtml).toContain('rel="canonical" href="https://bot.caloptreyx.com/"');
      expect(rootHtml).toContain('https://github.com/Caloptreyx/calagobot#quick-start');
      expect(rootHtml).toContain('href="/terms"');
      expect(rootHtml).toContain('href="/privacy"');
      expect(rootHtml).toContain(BRANDING.footer);
      expect(rootHtml).toContain('#0f6b63');
      expect(rootHtml).toContain(`${PUBLIC_BASE_URL}/.well-known/openid-configuration`);
      expect(rootHtml).toContain('src="/landing/site.js"');
      expect(rootHtml).toContain('.dh-hero-nav.is-overlay { position: fixed;');
      expect(rootRes.headers.get('content-security-policy')).toContain("script-src 'self'");
      for (const page of ['commands', 'docs', 'security']) {
        expect(rootHtml).toContain(`href="/${page}"`);
      }
      expect(rootHtml).toContain('What Calagobot manages');
      expect(rootHtml).toContain('Command categories');
      expect(rootHtml).toContain('Self-host Calagobot');
      expect(rootHtml).not.toContain('/playground');
      expect(rootHtml).not.toContain('dh-closing');

      // When OIDC is disabled, landing page hides OIDC discovery URL
      const noOidcApp = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
        oidcEnabled: false,
        discordOAuthClientId: '987654321098765432',
        logger: makeSilentLogger(),
      });
      const noOidcRes = await noOidcApp.request('http://bot.caloptreyx.com/');
      expect(noOidcRes.status).toBe(200);
      const noOidcHtml = await noOidcRes.text();
      expect(noOidcHtml).not.toContain('authorize?client_id=');
      expect(noOidcHtml).toContain('Self-host');
      expect(noOidcHtml).not.toContain('/.well-known/openid-configuration');
      expect((await noOidcApp.request('/.well-known/openid-configuration')).status).toBe(404);
    });

    it('serves the real command catalog and guides with local scripts only, and removes the playground', async () => {
      const app = createHttpApp({
        repos: db.repos, encryptionKey: ENCRYPTION_KEY, publicBaseUrl: PUBLIC_BASE_URL,
      });
      for (const [path, content] of [
        ['/commands', '/server control'],
        ['/docs', '/account login'], ['/security', '/account logout'],
      ] as const) {
        const res = await app.request(path);
        expect(res.status).toBe(200);
        expect(res.headers.get('content-security-policy')).toContain("script-src 'self'");
        const html = await res.text();
        expect(html).toContain(content);
        expect(html).not.toContain('/playground');
        expect(html).not.toMatch(/<script(?![^>]*src="\/landing\/)/);
        if (path === '/commands') {
          expect(html).toContain('/acl mapping-add');
          expect(html).toContain('/backups restore');
          expect(html).toContain('/about');
        }
      }
      expect((await app.request('/playground')).status).toBe(404);
      expect((await app.request('/landing/playground.js')).status).toBe(404);
      for (const name of ['site.js', 'commands.js', 'geist.woff2']) {
        const res = await app.request(`/landing/${name}`);
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toContain(name.endsWith('js') ? 'javascript' : 'font/woff2');
      }
      expect((await app.request('/auth/callback')).headers.get('content-security-policy')).not.toContain('script-src');
    });

    it('reports only aggregate Discord status and distinguishes an unavailable connection', async () => {
      const deps = { repos: db.repos, encryptionKey: ENCRYPTION_KEY, publicBaseUrl: PUBLIC_BASE_URL };
      const offline = await createHttpApp(deps).request('/status.json');
      expect(await offline.json()).toMatchObject({ guilds: null, ready: null, latencyMs: null });
      let ready = true;
      const app = createHttpApp({
        ...deps, startedAt: Date.now() - 45000,
        discordStatus: () => ({ ready, guilds: 2, latencyMs: 42, privateField: 'not public' }),
      });
      const response = await app.request('/status.json');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
      expect(await response.json()).toEqual({
        guilds: 2, ready: true, latencyMs: 42,
        uptimeSec: expect.any(Number), commands: expect.any(Number),
      });
      ready = false;
      expect(await (await app.request('/status.json')).json()).toMatchObject({
        guilds: null, ready: false, latencyMs: null,
      });
    });

    it('serves the standalone website entrypoint directly on any host and proxies remote bot status', async () => {
      const fetchMock = vi.fn(async () =>
        new Response(JSON.stringify({ ready: true, guilds: 4, latencyMs: 31, uptimeSec: 120, commands: 81 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
      vi.stubGlobal('fetch', fetchMock);
      try {
        process.env.PUBLIC_BASE_URL = 'https://bot.goon.codes';
        const { default: siteApp } = await import('../server.js');
        const res = await siteApp.request('https://calagobot.vercel.app/');
        expect(res.status).toBe(200);
        const html = await res.text();
        expect(html).toContain('Manage your Calagopus servers from Discord.');
        expect(html).toContain('href="https://bot.goon.codes/.well-known/openid-configuration"');
        expect(html).toContain('31 ms');
        expect(fetchMock).toHaveBeenCalledWith(
          'https://bot.goon.codes/status.json',
          expect.objectContaining({ headers: { Accept: 'application/json' } }),
        );
        expect(await (await siteApp.request('https://calagobot.vercel.app/status.json')).json()).toMatchObject({
          ready: true,
          guilds: 4,
          latencyMs: 31,
        });
        expect((await siteApp.request('https://calagobot.vercel.app/terms')).status).toBe(200);
      } finally {
        vi.unstubAllGlobals();
        delete process.env.PUBLIC_BASE_URL;
      }
    });

    it.each([
      ['/terms', '/terms', 'Terms of Service', 7],
      ['/tos', '/terms', 'Terms of Service', 7],
      ['/privacy', '/privacy', 'Privacy Policy', 6],
    ] as const)('renders %s with one title and linked sections', async (path, canonical, title, count) => {
      const app = createHttpApp({
        repos: db.repos, encryptionKey: ENCRYPTION_KEY, publicBaseUrl: PUBLIC_BASE_URL,
      });
      const response = await app.request(path);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
      const html = await response.text();
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toContain(title);
      expect(html).toContain(`rel="canonical" href="https://bot.caloptreyx.com${canonical}"`);
      expect(html).toContain('November 28, 2026');
      expect(html).toContain('href="/"');
      expect(html).toContain('href="/privacy"');
      expect(html).toContain('href="/terms"');
      expect(html).not.toContain('Try Calagobot in the playground.');
      const sections = [...html.matchAll(/<h2 id="(section-\d+)"/g)].map(match => match[1]);
      expect(new Set(sections).size).toBe(count);
      for (const id of sections) expect(html).toContain(`href="#${id}"`);
      if (path === '/privacy') {
        expect(html).toMatch(/user_accounts<\/code>\)<\/strong>\s*<ul>\s*<li>Your Discord User ID/);
        expect(html).toMatch(/<\/ul>\s*<\/li>\s*<li><strong>User Preferences/);
      }
    });

    it('escapes legal headings, body text and unsafe links', () => {
      const html = renderLegalPage({
        title: 'Privacy Policy', path: '/privacy',
        markdown: '## <script>alert(1)</script>\n<img src=x> [bad](javascript:alert)',
      });
      expect(html).toContain('&lt;script&gt;');
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img src=x>');
      expect(html).not.toContain('href="javascript:');
    });

    it('HTML-escapes all dynamic strings in renderStatusPage to prevent XSS', () => {
      const html = renderStatusPage({
        title: '<script>alert("xss")</script>',
        subtitle: 'Hello "user" & <b>friends</b>',
        status: 'error',
        details: [{ label: '<img src=x>', value: `'quoted' & <svg onload=1>` }],
        actionNote: '<a href="javascript:alert(1)">click</a>',
      });

      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img src=x>');
      expect(html).not.toContain('<svg onload=1>');
      expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      expect(html).toContain('&#39;quoted&#39; &amp; &lt;svg onload=1&gt;');
    });
  });

  describe('/auth/callback — key_create & key_update', () => {
    it('completes key_create, encrypts key in DB, logs audit, triggers callback, and rejects replay', async () => {
      const sampleUser = makeSampleUser();
      const sampleKeyInfo = makeSampleApiKeyInfo();
      const completedEvents: AuthCompletedEvent[] = [];

      const verifier: CalagopusAuthVerifier = {
        getAccount: vi.fn(async () => sampleUser),
        getApiKeyByIdentifier: vi.fn(async () => sampleKeyInfo),
        listOAuthLinks: vi.fn(async (): Promise<Paginated<ApiUserOAuthLink>> => ({
          total: 0,
          per_page: 100,
          page: 1,
          data: [],
        })),
      };

      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
        calagopusVerifier: verifier,
        onAuthCompleted: async (evt) => {
          completedEvents.push(evt);
        },
        logger: makeSilentLogger(),
      });

      const { nonce, signed } = createSignedState(ENCRYPTION_KEY);
      await db.repos.authStates.create({
        nonce,
        flowType: 'key_create',
        discordUserId: 'discord-user-42',
        guildId: 'guild-100',
        channelId: 'channel-200',
        panelUrl: `${PANEL_URL}/`,
        interactionToken: 'tok-interaction-1',
        payload: { targetUrl: `${PANEL_URL}/account/api-keys/create?name=Calagobot` },
        expiresAt: Date.now() + 300_000,
      });

      const startRes = await app.request(`/auth/start?state=${encodeURIComponent(signed)}`);
      expect(startRes.status).toBe(302);
      expect(startRes.headers.get('location')).toBe(
        `${PANEL_URL}/account/api-keys/create?name=Calagobot`,
      );

      const res = await app.request(
        `/auth/callback?state=${encodeURIComponent(signed)}&key=${encodeURIComponent(VALID_API_KEY)}`,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');

      const html = await res.text();
      expect(html).toContain('Calagopus Account Connected');
      expect(html).toContain(PANEL_URL);
      expect(html).toContain('caloptreyx_ops');
      expect(html).toContain('Infrastructure Lead');
      expect(html).toContain('4 server • 2 user • 1 admin');

      // Verify verifier calls
      expect(verifier.getAccount).toHaveBeenCalledWith(PANEL_URL, VALID_API_KEY);
      expect(verifier.getApiKeyByIdentifier).toHaveBeenCalledWith(
        PANEL_URL,
        VALID_API_KEY,
        VALID_KEY_PREFIX,
      );

      // Verify encrypted DB storage
      const stored = await db.repos.userAccounts.getByDiscordAndPanel('discord-user-42', PANEL_URL);
      expect(stored).not.toBeNull();
      expect(stored?.apiKeyEncrypted).not.toContain(VALID_API_KEY);
      expect(
        decryptSecret(stored!.apiKeyEncrypted, ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
      ).toBe(VALID_API_KEY);
      expect(stored?.apiKeyIdentifier).toBe(VALID_KEY_PREFIX);
      expect(stored?.calagopusUserUuid).toBe(sampleUser.uuid);
      expect(stored?.calagopusUsername).toBe(sampleUser.username);
      expect(stored?.isAdmin).toBe(true);
      expect(stored?.oauthVerified).toBe(false);
      expect(stored?.serverPermissions).toEqual(sampleKeyInfo.server_permissions);
      expect(stored?.userPermissions).toEqual(sampleKeyInfo.user_permissions);
      expect(stored?.adminPermissions).toEqual(sampleKeyInfo.admin_permissions);

      // Verify audit log
      const audits = await db.repos.audit.listByUser('discord-user-42');
      expect(audits).toHaveLength(1);
      expect(audits[0]?.action).toBe('account.login');
      expect(audits[0]?.status).toBe('success');

      // Verify onAuthCompleted hook fired
      expect(completedEvents).toHaveLength(1);
      expect(completedEvents[0]?.flowType).toBe('key_create');
      expect(completedEvents[0]?.account.id).toBe(stored?.id);
      expect(completedEvents[0]?.user?.uuid).toBe(sampleUser.uuid);

      // Replay on 2nd use must be rejected with 400
      const replayRes = await app.request(
        `/auth/callback?state=${encodeURIComponent(signed)}&key=${encodeURIComponent(VALID_API_KEY)}`,
      );
      expect(replayRes.status).toBe(400);
      expect(await replayRes.text()).toContain('Expired');
    });

    it('rejects invalid key format, missing state, and tampered state without storing anything', async () => {
      const verifier: CalagopusAuthVerifier = {
        getAccount: vi.fn(async () => makeSampleUser()),
        getApiKeyByIdentifier: vi.fn(async () => makeSampleApiKeyInfo()),
        listOAuthLinks: vi.fn(async () => ({ total: 0, per_page: 100, page: 1, data: [] })),
      };

      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
        calagopusVerifier: verifier,
        logger: makeSilentLogger(),
      });

      // Missing state
      expect((await app.request('/auth/callback')).status).toBe(400);

      // Tampered state
      expect((await app.request('/auth/callback?state=fake.signature')).status).toBe(400);

      // Valid state but malformed key (wrong prefix & length)
      const { nonce, signed } = createSignedState(ENCRYPTION_KEY);
      await db.repos.authStates.create({
        nonce,
        flowType: 'key_create',
        discordUserId: 'discord-bad-key',
        panelUrl: PANEL_URL,
        expiresAt: Date.now() + 60_000,
      });

      const badKeyRes = await app.request(
        `/auth/callback?state=${encodeURIComponent(signed)}&key=c7sp_too_short`,
      );
      expect(badKeyRes.status).toBe(400);
      expect(await badKeyRes.text()).toContain('Invalid Calagopus API Key');
      expect(verifier.getAccount).not.toHaveBeenCalled();
      expect(
        await db.repos.userAccounts.getByDiscordAndPanel('discord-bad-key', PANEL_URL),
      ).toBeNull();
    });

    it('enforces consent_verify_oauth mode — fails when Discord OAuth link is missing and passes when matched', async () => {
      const providerUuid = 'oauth-prov-discord-999';
      await db.repos.guilds.upsert({
        guildId: 'guild-strict',
        panelUrl: PANEL_URL,
        authMode: 'consent_verify_oauth',
        oauthProviderUuid: providerUuid,
      });

      let oauthLinksResponse: Paginated<ApiUserOAuthLink> = {
        total: 1,
        per_page: 100,
        page: 1,
        data: [
          {
            uuid: 'link-1',
            oauth_provider: {
              uuid: providerUuid,
              name: 'Discord',
              link_viewable: true,
              user_manageable: true,
            },
            identifier: 'someone-else-id',
            created: '2026-01-01T00:00:00Z',
          },
        ],
      };

      const verifier: CalagopusAuthVerifier = {
        getAccount: vi.fn(async () => makeSampleUser()),
        getApiKeyByIdentifier: vi.fn(async () => makeSampleApiKeyInfo()),
        listOAuthLinks: vi.fn(async () => oauthLinksResponse),
      };

      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
        calagopusVerifier: verifier,
        logger: makeSilentLogger(),
      });

      // 1. Fails when user's Discord ID is not linked
      const state1 = createSignedState(ENCRYPTION_KEY);
      await db.repos.authStates.create({
        nonce: state1.nonce,
        flowType: 'key_create',
        discordUserId: 'discord-user-strict',
        guildId: 'guild-strict',
        panelUrl: PANEL_URL,
        expiresAt: Date.now() + 60_000,
      });

      const failRes = await app.request(
        `/auth/callback?state=${encodeURIComponent(state1.signed)}&key=${encodeURIComponent(VALID_API_KEY)}`,
      );
      expect(failRes.status).toBe(403);
      const failHtml = await failRes.text();
      expect(failHtml).toContain('Discord Account Link Required');
      expect(failHtml).toContain('Link your Discord account');
      expect(
        await db.repos.userAccounts.getByDiscordAndPanel('discord-user-strict', PANEL_URL),
      ).toBeNull();

      // 2. Passes when Discord OAuth link matches provider UUID & Discord user ID
      oauthLinksResponse = {
        total: 1,
        per_page: 100,
        page: 1,
        data: [
          {
            uuid: 'link-2',
            oauth_provider: {
              uuid: providerUuid,
              name: 'Discord',
              link_viewable: true,
              user_manageable: true,
            },
            identifier: 'discord-user-strict',
            created: '2026-01-01T00:00:00Z',
          },
        ],
      };

      const state2 = createSignedState(ENCRYPTION_KEY);
      await db.repos.authStates.create({
        nonce: state2.nonce,
        flowType: 'key_create',
        discordUserId: 'discord-user-strict',
        guildId: 'guild-strict',
        panelUrl: PANEL_URL,
        expiresAt: Date.now() + 60_000,
      });

      const passRes = await app.request(
        `/auth/callback?state=${encodeURIComponent(state2.signed)}&key=${encodeURIComponent(VALID_API_KEY)}`,
      );
      expect(passRes.status).toBe(200);
      expect(await passRes.text()).toContain('Discord OAuth Verified');

      const saved = await db.repos.userAccounts.getByDiscordAndPanel(
        'discord-user-strict',
        PANEL_URL,
      );
      expect(saved?.oauthVerified).toBe(true);
    });

    it('handles key_update without requiring key query param and syncs permissions in DB', async () => {
      await db.repos.userAccounts.upsert({
        discordUserId: 'discord-updater',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret(VALID_API_KEY, ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        apiKeyIdentifier: VALID_KEY_PREFIX,
        calagopusUserUuid: 'user-uuid-1001',
        calagopusUsername: 'caloptreyx_ops',
        userPermissions: ['user.read'],
        serverPermissions: ['control.console'],
        adminPermissions: [],
      });

      const updatedKeyInfo = makeSampleApiKeyInfo({
        user_permissions: ['user.read', 'user.ssh-keys.read'],
        server_permissions: ['*'],
        admin_permissions: ['nodes.read', 'servers.read'],
      });
      const completedEvents: AuthCompletedEvent[] = [];

      const verifier: CalagopusAuthVerifier = {
        getAccount: vi.fn(async () => makeSampleUser()),
        getApiKeyByIdentifier: vi.fn(async () => updatedKeyInfo),
        listOAuthLinks: vi.fn(async () => ({ total: 0, per_page: 100, page: 1, data: [] })),
      };

      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
        calagopusVerifier: verifier,
        onAuthCompleted: async (evt) => {
          completedEvents.push(evt);
        },
        logger: makeSilentLogger(),
      });

      const { nonce, signed } = createSignedState(ENCRYPTION_KEY);
      await db.repos.authStates.create({
        nonce,
        flowType: 'key_update',
        discordUserId: 'discord-updater',
        guildId: 'guild-100',
        panelUrl: PANEL_URL,
        expiresAt: Date.now() + 60_000,
      });

      // Notice: NO `key` query param!
      const res = await app.request(`/auth/callback?state=${encodeURIComponent(signed)}`);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('API Key Permissions Synced');
      expect(html).toContain('1 server • 2 user • 2 admin');

      expect(verifier.getApiKeyByIdentifier).toHaveBeenCalledWith(
        PANEL_URL,
        VALID_API_KEY,
        VALID_KEY_PREFIX,
      );

      const synced = await db.repos.userAccounts.getByDiscordAndPanel(
        'discord-updater',
        PANEL_URL,
      );
      expect(synced?.userPermissions).toEqual(['user.read', 'user.ssh-keys.read']);
      expect(synced?.serverPermissions).toEqual(['*']);
      expect(synced?.adminPermissions).toEqual(['nodes.read', 'servers.read']);

      expect(completedEvents).toHaveLength(1);
      expect(completedEvents[0]?.flowType).toBe('key_update');
    });

    it('default fetch Calagopus verifier sends Bearer auth and unwraps Calagopus API envelopes', async () => {
      const sampleUser = makeSampleUser();
      const sampleKeyInfo = makeSampleApiKeyInfo();
      const requests: Array<{ url: string; auth: string | null }> = [];

      const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        requests.push({ url, auth: headers.get('authorization') });

        if (url.endsWith('/api/client/account')) {
          return new Response(JSON.stringify({ user: sampleUser }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/api/client/account/api-keys/identifier/')) {
          return new Response(JSON.stringify({ api_key: sampleKeyInfo }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/api/client/account/oauth-links')) {
          return new Response(
            JSON.stringify({
              oauth_links: { total: 0, per_page: 100, page: 1, data: [] },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ errors: ['Not found'] }), { status: 404 });
      }) as unknown as typeof fetch;

      const verifier = createDefaultCalagopusVerifier(mockFetch);
      const user = await verifier.getAccount(`${PANEL_URL}/`, VALID_API_KEY);
      const keyInfo = await verifier.getApiKeyByIdentifier(PANEL_URL, VALID_API_KEY, VALID_KEY_PREFIX);
      const links = await verifier.listOAuthLinks(PANEL_URL, VALID_API_KEY, 1, 100);

      expect(user.uuid).toBe(sampleUser.uuid);
      expect(keyInfo.key_start).toBe(VALID_KEY_PREFIX);
      expect(links.total).toBe(0);
      expect(requests).toEqual([
        { url: `${PANEL_URL}/api/client/account`, auth: `Bearer ${VALID_API_KEY}` },
        {
          url: `${PANEL_URL}/api/client/account/api-keys/identifier/${VALID_KEY_PREFIX}`,
          auth: `Bearer ${VALID_API_KEY}`,
        },
        {
          url: `${PANEL_URL}/api/client/account/oauth-links?page=1&per_page=100`,
          auth: `Bearer ${VALID_API_KEY}`,
        },
      ]);
    });
  });

  describe('OIDC / OAuth2 Provider E2E Flow', () => {
    const CLIENT_ID = 'calagopus-panel-prod';
    const CLIENT_SECRET = 'super-secret-oidc-client-value-987654';
    const REDIRECT_URI = `${PANEL_URL}/api/auth/oauth/callback`;

    const mockDiscordUser = {
      id: '987654321098765432',
      username: 'caloptreyx_dev',
      globalName: 'Caloptreyx Dev',
      email: 'dev@caloptreyx.test',
      verified: true,
      avatar: 'a_deadbeef1234',
    };

    const mockRolesAndGroups: MemberRolesAndGroups = {
      discordGuilds: ['guild-100', 'guild-200'],
      discordRoles: ['role-ops', 'role-admin'],
      calagobotAclGroups: ['ops-team', 'prod-console'],
    };

    it('runs complete discovery → JWKS persistence → authorize (PKCE) → Discord callback → token (bad PKCE rejected + RS256 verified) → userinfo', async () => {
      await db.repos.oidc.createClient({
        clientId: CLIENT_ID,
        clientSecretHash: sha256Hex(CLIENT_SECRET),
        name: 'Calagopus Prod Panel',
        guildId: 'guild-100',
        panelUrl: PANEL_URL,
        redirectUris: [REDIRECT_URI],
        allowedScopes: ['openid', 'profile', 'email', 'discord.roles'],
        createdByDiscordId: 'admin-1',
      });

      const discordAdapter: DiscordOAuthAdapter = {
        exchangeCodeForUser: vi.fn(async () => mockDiscordUser),
      };

      const app = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
        discordOAuthClientId: 'discord-app-client-123',
        discordOAuthClientSecret: 'discord-app-secret-456',
        discordOAuthAdapter: discordAdapter,
        getMemberRolesAndGroups: vi.fn(async () => mockRolesAndGroups),
        logger: makeSilentLogger(),
      });

      // 1. OIDC Discovery
      const discoveryRes = await app.request('/.well-known/openid-configuration');
      expect(discoveryRes.status).toBe(200);
      const discovery = (await discoveryRes.json()) as Record<string, unknown>;
      expect(discovery.issuer).toBe(PUBLIC_BASE_URL);
      expect(discovery.authorization_endpoint).toBe(`${PUBLIC_BASE_URL}/oauth/authorize`);
      expect(discovery.token_endpoint).toBe(`${PUBLIC_BASE_URL}/oauth/token`);
      expect(discovery.userinfo_endpoint).toBe(`${PUBLIC_BASE_URL}/oauth/userinfo`);
      expect(discovery.jwks_uri).toBe(`${PUBLIC_BASE_URL}/.well-known/jwks.json`);
      expect(discovery.response_types_supported).toEqual(['code']);
      expect(discovery.subject_types_supported).toEqual(['public']);
      expect(discovery.id_token_signing_alg_values_supported).toEqual(['RS256']);
      expect(discovery.scopes_supported).toEqual(['openid', 'profile', 'email', 'discord.roles']);
      expect(discovery.token_endpoint_auth_methods_supported).toEqual([
        'client_secret_post',
        'client_secret_basic',
        'none',
      ]);
      expect(discovery.code_challenge_methods_supported).toEqual(['S256']);
      expect(discovery.claims_supported).toEqual([
        'sub',
        'preferred_username',
        'name',
        'email',
        'email_verified',
        'picture',
        'discord_guilds',
        'discord_roles',
        'calagobot_acl_groups',
      ]);

      // 2. JWKS endpoint & persistence across app restarts
      const jwksRes = await app.request('/.well-known/jwks.json');
      expect(jwksRes.status).toBe(200);
      const jwks = (await jwksRes.json()) as {
        keys: Array<JsonWebKey & { kid: string; alg: string; use: string }>;
      };
      expect(jwks.keys).toHaveLength(1);
      const jwk = jwks.keys[0]!;
      expect(jwk.kty).toBe('RSA');
      expect(jwk.alg).toBe('RS256');
      expect(jwk.use).toBe('sig');
      expect(jwk.d).toBeUndefined(); // private material never exposed

      const storedKv = await db.repos.systemKv.get(OIDC_RSA_KEYPAIR_KV_KEY);
      expect(storedKv).not.toBeNull();
      expect(storedKv?.value).not.toContain('BEGIN PRIVATE KEY');

      // Fresh app instance reusing same DB must serve identical kid
      const restartedApp = createHttpApp({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        publicBaseUrl: PUBLIC_BASE_URL,
        logger: makeSilentLogger(),
      });
      const restartedJwks = (await (await restartedApp.request('/.well-known/jwks.json')).json()) as {
        keys: Array<{ kid: string }>;
      };
      expect(restartedJwks.keys[0]?.kid).toBe(jwk.kid);

      // 3. Authorize rejects unregistered redirect_uri (no open redirect!)
      const badRedirectRes = await app.request(
        `/oauth/authorize?response_type=code&client_id=${encodeURIComponent(CLIENT_ID)}&redirect_uri=${encodeURIComponent('https://evil.example/steal')}&scope=openid`,
      );
      expect(badRedirectRes.status).toBe(400);
      expect(badRedirectRes.headers.get('location')).toBeNull();

      // Helper to run authorize -> discord callback and extract minted authorization code
      async function obtainAuthorizationCode(params: {
        clientId: string;
        redirectUri: string;
        codeChallenge: string;
        nonce: string;
        state: string;
      }): Promise<string> {
        const authorizeUrl = new URL(`${PUBLIC_BASE_URL}/oauth/authorize`);
        authorizeUrl.searchParams.set('response_type', 'code');
        authorizeUrl.searchParams.set('client_id', params.clientId);
        authorizeUrl.searchParams.set('redirect_uri', params.redirectUri);
        authorizeUrl.searchParams.set('scope', 'openid profile email discord.roles');
        authorizeUrl.searchParams.set('state', params.state);
        authorizeUrl.searchParams.set('nonce', params.nonce);
        authorizeUrl.searchParams.set('code_challenge', params.codeChallenge);
        authorizeUrl.searchParams.set('code_challenge_method', 'S256');

        const authRes = await app.request(authorizeUrl.pathname + authorizeUrl.search);
        expect(authRes.status).toBe(302);
        const discordLocation = authRes.headers.get('location');
        expect(discordLocation).toBeTruthy();

        const discordUrl = new URL(discordLocation!);
        expect(discordUrl.origin + discordUrl.pathname).toBe('https://discord.com/oauth2/authorize');
        expect(discordUrl.searchParams.get('client_id')).toBe('discord-app-client-123');
        expect(discordUrl.searchParams.get('redirect_uri')).toBe(
          `${PUBLIC_BASE_URL}/oauth/discord/callback`,
        );
        const internalState = discordUrl.searchParams.get('state');
        expect(internalState).toBeTruthy();

        const cbRes = await app.request(
          `/oauth/discord/callback?code=discord-temp-code&state=${encodeURIComponent(internalState!)}`,
        );
        expect(cbRes.status).toBe(302);
        const panelRedirect = new URL(cbRes.headers.get('location')!);
        expect(panelRedirect.origin + panelRedirect.pathname).toBe(params.redirectUri);
        expect(panelRedirect.searchParams.get('state')).toBe(params.state);

        const code = panelRedirect.searchParams.get('code');
        expect(code).toBeTruthy();
        return code!;
      }

      // 4a. PKCE verification rejects wrong code_verifier (and code is atomically consumed)
      const verifier1 = randomToken(48);
      const challenge1 = sha256Base64Url(verifier1);
      const code1 = await obtainAuthorizationCode({
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        codeChallenge: challenge1,
        nonce: 'oidc-nonce-bad-pkce',
        state: 'panel-state-1',
      });

      const basicAuth = `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')}`;
      const badPkceRes = await app.request('/oauth/token', {
        method: 'POST',
        headers: {
          Authorization: basicAuth,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: code1,
          redirect_uri: REDIRECT_URI,
          code_verifier: 'wrong-verifier-that-is-at-least-43-characters-long-12345',
        }).toString(),
      });
      expect(badPkceRes.status).toBe(400);
      expect(((await badPkceRes.json()) as { error: string }).error).toBe('invalid_grant');

      // Replaying the same code even with the real verifier fails because consumeCode deleted it
      const replayAfterFail = await app.request('/oauth/token', {
        method: 'POST',
        headers: {
          Authorization: basicAuth,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: code1,
          redirect_uri: REDIRECT_URI,
          code_verifier: verifier1,
        }).toString(),
      });
      expect(replayAfterFail.status).toBe(400);

      // 4b. Valid token exchange with client_secret_basic + valid PKCE S256
      const verifier2 = randomToken(48);
      const challenge2 = sha256Base64Url(verifier2);
      const oidcNonce = 'oidc-nonce-valid-777';
      const code2 = await obtainAuthorizationCode({
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        codeChallenge: challenge2,
        nonce: oidcNonce,
        state: 'panel-state-2',
      });

      const tokenRes = await app.request('/oauth/token', {
        method: 'POST',
        headers: {
          Authorization: basicAuth,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: code2,
          redirect_uri: REDIRECT_URI,
          code_verifier: verifier2,
        }).toString(),
      });
      expect(tokenRes.status).toBe(200);
      expect(tokenRes.headers.get('cache-control')).toBe('no-store');

      const tokenJson = (await tokenRes.json()) as {
        access_token: string;
        token_type: string;
        expires_in: number;
        scope: string;
        id_token: string;
      };
      expect(tokenJson.token_type).toBe('Bearer');
      expect(tokenJson.expires_in).toBe(3600);
      expect(tokenJson.access_token.length).toBeGreaterThan(20);
      expect(tokenJson.id_token).toBeTruthy();

      // 5. Verify RS256 id_token signature against published JWKS
      const segments = tokenJson.id_token.split('.');
      expect(segments).toHaveLength(3);
      const [encHeader, encPayload, encSig] = segments as [string, string, string];

      const jwtHeader = JSON.parse(Buffer.from(encHeader, 'base64url').toString('utf8')) as {
        alg: string;
        typ: string;
        kid: string;
      };
      expect(jwtHeader).toEqual({ alg: 'RS256', typ: 'JWT', kid: jwk.kid });

      const pubKeyFromJwks = createPublicKey({ key: { ...jwk }, format: 'jwk' });
      const sigVerifier = createVerify('RSA-SHA256');
      sigVerifier.update(`${encHeader}.${encPayload}`);
      sigVerifier.end();
      expect(sigVerifier.verify(pubKeyFromJwks, Buffer.from(encSig, 'base64url'))).toBe(true);

      const jwtPayload = JSON.parse(
        Buffer.from(encPayload, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
      expect(jwtPayload.iss).toBe(PUBLIC_BASE_URL);
      expect(jwtPayload.sub).toBe(mockDiscordUser.id);
      expect(jwtPayload.aud).toBe(CLIENT_ID);
      expect(jwtPayload.nonce).toBe(oidcNonce);
      expect(jwtPayload.preferred_username).toBe(mockDiscordUser.username);
      expect(jwtPayload.email).toBe(mockDiscordUser.email);
      expect(jwtPayload.email_verified).toBe(true);
      expect(jwtPayload.picture).toBe(
        `https://cdn.discordapp.com/avatars/${mockDiscordUser.id}/${mockDiscordUser.avatar}.gif?size=256`,
      );
      expect(typeof jwtPayload.iat).toBe('number');
      expect(typeof jwtPayload.exp).toBe('number');
      expect((jwtPayload.exp as number) - (jwtPayload.iat as number)).toBe(3600);

      // 6. UserInfo endpoint: rejects unauthenticated, returns rich claims with valid Bearer token
      const unauthUserInfo = await app.request('/oauth/userinfo');
      expect(unauthUserInfo.status).toBe(401);

      const userInfoRes = await app.request('/oauth/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      expect(userInfoRes.status).toBe(200);
      const userInfo = (await userInfoRes.json()) as Record<string, unknown>;
      expect(userInfo).toEqual({
        sub: mockDiscordUser.id,
        preferred_username: mockDiscordUser.username,
        name: mockDiscordUser.globalName,
        email: mockDiscordUser.email,
        email_verified: true,
        picture: `https://cdn.discordapp.com/avatars/${mockDiscordUser.id}/${mockDiscordUser.avatar}.gif?size=256`,
        discord_guilds: mockRolesAndGroups.discordGuilds,
        discord_roles: mockRolesAndGroups.discordRoles,
        calagobot_acl_groups: mockRolesAndGroups.calagobotAclGroups,
      });

      // 7. Also verify client_secret_post (JSON) and PKCE public client (`none`)
      const verifier3 = randomToken(48);
      const code3 = await obtainAuthorizationCode({
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        codeChallenge: sha256Base64Url(verifier3),
        nonce: 'nonce-post-json',
        state: 'state-3',
      });
      const postJsonTokenRes = await app.request('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: code3,
          redirect_uri: REDIRECT_URI,
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          code_verifier: verifier3,
        }),
      });
      expect(postJsonTokenRes.status).toBe(200);

      // Public PKCE client (empty clientSecretHash)
      await db.repos.oidc.createClient({
        clientId: 'public-pkce-client',
        clientSecretHash: '',
        name: 'Public SPA Client',
        redirectUris: [REDIRECT_URI],
        allowedScopes: ['openid', 'profile', 'email', 'discord.roles'],
      });
      const verifier4 = randomToken(48);
      const code4 = await obtainAuthorizationCode({
        clientId: 'public-pkce-client',
        redirectUri: REDIRECT_URI,
        codeChallenge: sha256Base64Url(verifier4),
        nonce: 'nonce-public',
        state: 'state-4',
      });
      const publicTokenRes = await app.request('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: code4,
          redirect_uri: REDIRECT_URI,
          client_id: 'public-pkce-client',
          code_verifier: verifier4,
        }).toString(),
      });
      expect(publicTokenRes.status).toBe(200);
    });
  });
});
