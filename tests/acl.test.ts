import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  API_KEY_ENCRYPTION_CONTEXT,
  type AccessSubject,
  AclEngine,
  AuditService,
  BOT_CAPABILITIES,
  CAPABILITY_REQUIREMENTS,
  type CalagopusClientFactoryParams,
  inspectEffectiveAccess,
  isBotCapability,
  matchesActionPattern,
  requiresCalagopusAuth,
} from '../src/acl/index.js';
import {
  PERMISSION_PRESETS,
  isAdminPermission,
  isServerPermission,
  isUserPermission,
} from '../src/calagopus/permissions.js';
import type { AdminApiUser } from '../src/calagopus/types.js';
import { type CalagobotDatabase, createDatabase } from '../src/db/index.js';
import { encryptSecret } from '../src/lib/crypto.js';
import { Logger } from '../src/lib/logger.js';

const ENCRYPTION_KEY = 'a'.repeat(64);
const PANEL_URL = 'https://panel.caloptreyx.test';
const OAUTH_PROVIDER_UUID = '11111111-1111-4111-8111-111111111111';

interface MockClient {
  params: CalagopusClientFactoryParams;
}

function createMockFactory() {
  const calls: CalagopusClientFactoryParams[] = [];
  return {
    calls,
    createClient(params: CalagopusClientFactoryParams): MockClient {
      calls.push(params);
      return { params };
    },
  };
}

function makeSubject(overrides: Partial<AccessSubject> = {}): AccessSubject {
  return {
    discordUserId: 'user-1',
    guildId: 'guild-1',
    channelId: 'channel-1',
    roleIds: ['role-member'],
    isDiscordGuildAdmin: false,
    ...overrides,
  };
}

function makeAdminApiUser(overrides: Partial<AdminApiUser> = {}): AdminApiUser {
  return {
    uuid: 'calagopus-user-uuid-1',
    username: 'calagopus_alice',
    email: 'alice@example.com',
    admin: false,
    frozen: false,
    suspended: false,
    totp_enabled: false,
    email_two_factor_enabled: false,
    two_factor_methods: [],
    require_two_factor: false,
    two_factor_satisfied: true,
    email_verified: true,
    require_email_verification: false,
    password_login_disabled: false,
    language: 'en',
    has_password: true,
    created: '2026-01-01T00:00:00Z',
    role: null,
    ...overrides,
  };
}

describe('ACL capabilities & pattern matching', () => {
  it('maps every BotCapability to verified Calagopus permission keys', () => {
    expect(BOT_CAPABILITIES.length).toBe(23);

    for (const cap of BOT_CAPABILITIES) {
      expect(isBotCapability(cap)).toBe(true);
      const reqs = CAPABILITY_REQUIREMENTS[cap];
      expect(reqs).toBeDefined();

      for (const perm of reqs.user ?? []) {
        expect(isUserPermission(perm), `Invalid user permission "${perm}" in ${cap}`).toBe(true);
      }
      for (const perm of reqs.server ?? []) {
        expect(isServerPermission(perm), `Invalid server permission "${perm}" in ${cap}`).toBe(
          true,
        );
      }
      for (const perm of reqs.admin ?? []) {
        expect(isAdminPermission(perm), `Invalid admin permission "${perm}" in ${cap}`).toBe(true);
      }
    }

    expect(isBotCapability('nonexistent.cap')).toBe(false);
    expect(requiresCalagopusAuth('acl.manage')).toBe(false);
    expect(requiresCalagopusAuth('config.manage')).toBe(false);
    expect(requiresCalagopusAuth('server.power')).toBe(true);
    expect(requiresCalagopusAuth('admin.oauth')).toBe(true);
  });

  it('matches exact, global wildcard, namespace wildcard, and comma-separated action patterns', () => {
    // Global wildcard
    expect(matchesActionPattern('*', 'server.power')).toBe(true);
    expect(matchesActionPattern('*', 'admin.oauth')).toBe(true);
    expect(matchesActionPattern('*', 'config.manage')).toBe(true);

    // Exact match
    expect(matchesActionPattern('server.power', 'server.power')).toBe(true);
    expect(matchesActionPattern('server.power', 'server.view')).toBe(false);
    expect(matchesActionPattern('SERVER.POWER', 'server.power')).toBe(true);

    // Namespace wildcards
    expect(matchesActionPattern('server.*', 'server.view')).toBe(true);
    expect(matchesActionPattern('server.*', 'server.power')).toBe(true);
    expect(matchesActionPattern('server.*', 'admin.servers')).toBe(false);
    expect(matchesActionPattern('files.*', 'files.read')).toBe(true);
    expect(matchesActionPattern('files.*', 'files.write')).toBe(true);
    expect(matchesActionPattern('files.*', 'backups.read')).toBe(false);
    expect(matchesActionPattern('admin.*', 'admin.nodes')).toBe(true);
    expect(matchesActionPattern('admin.*', 'admin.oauth')).toBe(true);
    expect(matchesActionPattern('admin.*', 'acl.manage')).toBe(false);

    // Comma-separated combinations
    expect(matchesActionPattern('server.power,console.read', 'server.power')).toBe(true);
    expect(matchesActionPattern('server.power, console.read', 'console.read')).toBe(true);
    expect(matchesActionPattern('server.power, console.read', 'console.write')).toBe(false);
    expect(matchesActionPattern('files.*, admin.nodes', 'files.write')).toBe(true);
    expect(matchesActionPattern('files.*, admin.nodes', 'admin.nodes')).toBe(true);
    expect(matchesActionPattern('files.*, admin.nodes', 'admin.users')).toBe(false);

    // Edge / invalid patterns
    expect(matchesActionPattern('', 'server.view')).toBe(false);
    expect(matchesActionPattern('   ,  ', 'server.view')).toBe(false);
    expect(matchesActionPattern('.*', 'server.view')).toBe(false);
  });
});

describe('AclEngine', () => {
  let db: CalagobotDatabase;
  let silentLogger: Logger;

  beforeEach(async () => {
    db = await createDatabase(':memory:');
    silentLogger = new Logger({ level: 'error', scope: 'test' });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('consent_only mode', () => {
    it('returns panel_not_configured when no guild panel URL, override, or default exists', async () => {
      const factory = createMockFactory();
      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: factory,
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.view',
      });

      expect(res).toEqual({
        allowed: false,
        reason: 'panel_not_configured',
      });
      expect(factory.calls).toHaveLength(0);
    });

    it('returns not_linked when caller has no stored Calagopus account', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_only',
      });

      const factory = createMockFactory();
      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: factory,
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.power',
      });

      expect(res).toEqual({
        allowed: false,
        reason: 'not_linked',
        panelUrl: PANEL_URL,
      });
      expect(factory.calls).toHaveLength(0);
    });

    it('authorizes linked user with valid scopes, decrypts API key, and builds client', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: `${PANEL_URL}/`,
        authMode: 'consent_only',
      });

      const plainApiKey = 'c7sp_secret_user_api_key_12345';
      await db.repos.userAccounts.upsert({
        discordUserId: 'user-1',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret(plainApiKey, ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        apiKeyIdentifier: 'c7sp_secret_',
        calagopusUserUuid: 'u-uuid-1',
        calagopusUsername: 'alice',
        userPermissions: PERMISSION_PRESETS.standard.userPermissions,
        serverPermissions: PERMISSION_PRESETS.standard.serverPermissions,
        adminPermissions: [],
      });

      const factory = createMockFactory();
      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: factory,
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.power',
        serverUuid: 'srv-1',
      });

      expect(res.allowed).toBe(true);
      if (!res.allowed) return;

      expect(res.panelUrl).toBe(PANEL_URL);
      expect(res.authMode).toBe('consent_only');
      expect(res.calagopusUserUuid).toBe('u-uuid-1');
      expect(res.calagopusUsername).toBe('alice');
      expect(res.isDelegatedPanelAccess).toBe(false);
      expect(res.impersonated).toBe(false);
      expect(res.account?.discordUserId).toBe('user-1');
      expect(res.client.params).toEqual({
        baseUrl: PANEL_URL,
        apiKey: plainApiKey,
      });
      expect(res.grantedPermissions.server).toContain('control.start');
    });

    it('returns missing_panel_scopes with exact missing permissions and keyStart for upgrade CTA', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_only',
      });

      await db.repos.userAccounts.upsert({
        discordUserId: 'user-1',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret('c7sp_limited_key', ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        apiKeyIdentifier: 'c7sp_limit',
        calagopusUserUuid: 'u-uuid-1',
        calagopusUsername: 'alice',
        userPermissions: ['servers.read'],
        serverPermissions: ['control.start', 'files.read'],
        adminPermissions: [],
      });

      const factory = createMockFactory();
      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: factory,
        logger: silentLogger,
      });

      const powerRes = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.power',
      });

      expect(powerRes).toEqual({
        allowed: false,
        reason: 'missing_panel_scopes',
        panelUrl: PANEL_URL,
        missingPermissions: {
          user: [],
          server: ['control.stop', 'control.restart'],
          admin: [],
        },
        keyStart: 'c7sp_limit',
      });

      const adminRes = await engine.authorize({
        subject: makeSubject(),
        capability: 'admin.nodes',
      });

      expect(adminRes).toEqual({
        allowed: false,
        reason: 'missing_panel_scopes',
        panelUrl: PANEL_URL,
        missingPermissions: {
          user: [],
          server: [],
          admin: ['stats.read', 'nodes.read', 'nodes.update', 'nodes.power'],
        },
        keyStart: 'c7sp_limit',
      });
    });

    it('enforces Layer 3 per-server permissions when serverPermissions are provided', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_only',
      });

      await db.repos.userAccounts.upsert({
        discordUserId: 'user-1',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret('c7sp_full_key', ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        apiKeyIdentifier: 'c7sp_full_',
        calagopusUserUuid: 'u-uuid-1',
        calagopusUsername: 'subuser_bob',
        userPermissions: PERMISSION_PRESETS.operator.userPermissions,
        serverPermissions: PERMISSION_PRESETS.operator.serverPermissions,
        adminPermissions: [],
      });

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.power',
        serverUuid: 'srv-1',
        serverPermissions: ['control.read-console', 'control.start'],
      });

      expect(res).toEqual({
        allowed: false,
        reason: 'missing_server_permissions',
        panelUrl: PANEL_URL,
        missingPermissions: {
          user: [],
          server: ['control.stop', 'control.restart'],
          admin: [],
        },
      });
    });
  });

  describe('consent_verify_oauth mode', () => {
    it('fails with oauth_link_required when live checker returns false', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_verify_oauth',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });

      await db.repos.userAccounts.upsert({
        discordUserId: 'user-1',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret('c7sp_user_key', ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        calagopusUserUuid: 'u-uuid-1',
        calagopusUsername: 'alice',
        oauthVerified: false,
        userPermissions: PERMISSION_PRESETS.standard.userPermissions,
        serverPermissions: PERMISSION_PRESETS.standard.serverPermissions,
      });

      const oauthLinkChecker = vi.fn(async () => false);
      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        oauthLinkChecker,
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.view',
      });

      expect(res).toEqual({
        allowed: false,
        reason: 'oauth_link_required',
        panelUrl: PANEL_URL,
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });
      expect(oauthLinkChecker).toHaveBeenCalledTimes(1);
    });

    it('passes via live OAuth verification, caches for 5 minutes, and re-verifies after TTL', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_verify_oauth',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });

      await db.repos.userAccounts.upsert({
        discordUserId: 'user-1',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret('c7sp_user_key', ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        calagopusUserUuid: 'u-uuid-1',
        calagopusUsername: 'alice',
        oauthVerified: false,
        userPermissions: PERMISSION_PRESETS.standard.userPermissions,
        serverPermissions: PERMISSION_PRESETS.standard.serverPermissions,
      });

      let fakeNow = Date.now();
      let isLinkedOnPanel = true;
      const oauthLinkChecker = vi.fn(async () => isLinkedOnPanel);

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        oauthLinkChecker,
        now: () => fakeNow,
        logger: silentLogger,
      });

      // 1st call: triggers live check -> succeeds and persists oauthVerified=true
      const res1 = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.view',
      });
      expect(res1.allowed).toBe(true);
      expect(oauthLinkChecker).toHaveBeenCalledTimes(1);

      const storedAfter1 = await db.repos.userAccounts.getByDiscordAndPanel('user-1', PANEL_URL);
      expect(storedAfter1?.oauthVerified).toBe(true);

      // 2nd call at +4 minutes: cache hit, NO live check!
      fakeNow += 4 * 60 * 1000;
      const res2 = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.view',
      });
      expect(res2.allowed).toBe(true);
      expect(oauthLinkChecker).toHaveBeenCalledTimes(1);

      // 3rd call at +6 minutes (past 5 min TTL): user unlinked on panel -> live check re-runs & fails!
      fakeNow += 2 * 60 * 1000;
      isLinkedOnPanel = false;
      const res3 = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.view',
      });
      expect(res3).toEqual({
        allowed: false,
        reason: 'oauth_link_required',
        panelUrl: PANEL_URL,
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });
      expect(oauthLinkChecker).toHaveBeenCalledTimes(2);

      const storedAfter3 = await db.repos.userAccounts.getByDiscordAndPanel('user-1', PANEL_URL);
      expect(storedAfter3?.oauthVerified).toBe(false);
    });
  });

  describe('oauth_impersonate mode', () => {
    it('returns admin_key_not_configured when guild admin key or OAuth provider is missing', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'oauth_impersonate',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
        adminApiKeyEncrypted: null,
      });

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        lookupOAuthUser: async () => makeAdminApiUser(),
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.view',
      });

      expect(res).toEqual({
        allowed: false,
        reason: 'admin_key_not_configured',
        panelUrl: PANEL_URL,
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });
    });

    it('impersonates matched OAuth user with impersonateUserUuid and caches lookup for 60s', async () => {
      const adminKey = 'c7sp_guild_admin_secret_key';
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'oauth_impersonate',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
        adminApiKeyEncrypted: encryptSecret(adminKey, ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
      });

      let fakeNow = Date.now();
      const lookupOAuthUser = vi.fn(async () =>
        makeAdminApiUser({ uuid: 'cal-u-42', username: 'neo' }),
      );
      const factory = createMockFactory();

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: factory,
        lookupOAuthUser,
        now: () => fakeNow,
        logger: silentLogger,
      });

      const res1 = await engine.authorize({
        subject: makeSubject({ discordUserId: 'discord-neo' }),
        capability: 'server.power',
      });

      expect(res1.allowed).toBe(true);
      if (!res1.allowed) return;
      expect(res1.impersonated).toBe(true);
      expect(res1.account).toBeNull();
      expect(res1.calagopusUserUuid).toBe('cal-u-42');
      expect(res1.calagopusUsername).toBe('neo');
      expect(res1.client.params).toEqual({
        baseUrl: PANEL_URL,
        apiKey: adminKey,
        impersonateUserUuid: 'cal-u-42',
      });
      expect(lookupOAuthUser).toHaveBeenCalledTimes(1);

      // 30s later -> cached
      fakeNow += 30_000;
      const res2 = await engine.authorize({
        subject: makeSubject({ discordUserId: 'discord-neo' }),
        capability: 'server.view',
      });
      expect(res2.allowed).toBe(true);
      expect(lookupOAuthUser).toHaveBeenCalledTimes(1);

      // 31s later (61s total) -> cache expired, re-fetches
      fakeNow += 31_000;
      const res3 = await engine.authorize({
        subject: makeSubject({ discordUserId: 'discord-neo' }),
        capability: 'server.view',
      });
      expect(res3.allowed).toBe(true);
      expect(lookupOAuthUser).toHaveBeenCalledTimes(2);
    });

    it('returns oauth_user_not_found when Discord user has no OAuth link on panel', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'oauth_impersonate',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
        adminApiKeyEncrypted: encryptSecret(
          'c7sp_guild_admin_key',
          ENCRYPTION_KEY,
          API_KEY_ENCRYPTION_CONTEXT,
        ),
      });

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        lookupOAuthUser: async () => null,
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject(),
        capability: 'server.view',
      });

      expect(res).toEqual({
        allowed: false,
        reason: 'oauth_user_not_found',
        panelUrl: PANEL_URL,
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });
    });

    it('rejects frozen or suspended Calagopus users with account_suspended_or_frozen', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'oauth_impersonate',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
        adminApiKeyEncrypted: encryptSecret(
          'c7sp_guild_admin_key',
          ENCRYPTION_KEY,
          API_KEY_ENCRYPTION_CONTEXT,
        ),
      });

      const engineFrozen = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        lookupOAuthUser: async () => makeAdminApiUser({ frozen: true }),
        logger: silentLogger,
      });

      expect(
        await engineFrozen.authorize({
          subject: makeSubject(),
          capability: 'server.view',
        }),
      ).toEqual({
        allowed: false,
        reason: 'account_suspended_or_frozen',
        panelUrl: PANEL_URL,
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });

      const engineSuspended = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        lookupOAuthUser: async () => makeAdminApiUser({ suspended: true }),
        logger: silentLogger,
      });

      expect(
        await engineSuspended.authorize({
          subject: makeSubject(),
          capability: 'server.view',
        }),
      ).toEqual({
        allowed: false,
        reason: 'account_suspended_or_frozen',
        panelUrl: PANEL_URL,
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
      });
    });

    it('enforces admin/role permissions for admin capabilities in oauth_impersonate mode', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'oauth_impersonate',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
        adminApiKeyEncrypted: encryptSecret(
          'c7sp_guild_admin_key',
          ENCRYPTION_KEY,
          API_KEY_ENCRYPTION_CONTEXT,
        ),
      });

      const usersByDiscordId: Record<string, AdminApiUser> = {
        'regular-user': makeAdminApiUser({ uuid: 'u-reg', username: 'reg', admin: false, role: null }),
        'node-ops': makeAdminApiUser({
          uuid: 'u-ops',
          username: 'ops',
          admin: false,
          role: {
            uuid: 'role-ops',
            name: 'Node Ops',
            require_two_factor: false,
            admin_permissions: ['stats.read', 'nodes.read', 'nodes.update', 'nodes.power'],
            server_permissions: [],
            created: '2026-01-01T00:00:00Z',
          },
        }),
        'super-admin': makeAdminApiUser({ uuid: 'u-root', username: 'root', admin: true }),
      };

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        lookupOAuthUser: async ({ discordUserId }) => usersByDiscordId[discordUserId] ?? null,
        logger: silentLogger,
      });

      const regularDenied = await engine.authorize({
        subject: makeSubject({ discordUserId: 'regular-user' }),
        capability: 'admin.nodes',
      });
      expect(regularDenied.allowed).toBe(false);
      if (!regularDenied.allowed) {
        expect(regularDenied.reason).toBe('missing_panel_scopes');
        expect(regularDenied.missingPermissions?.admin).toEqual([
          'stats.read',
          'nodes.read',
          'nodes.update',
          'nodes.power',
        ]);
      }

      const opsAllowed = await engine.authorize({
        subject: makeSubject({ discordUserId: 'node-ops' }),
        capability: 'admin.nodes',
      });
      expect(opsAllowed.allowed).toBe(true);

      const opsDeniedOauth = await engine.authorize({
        subject: makeSubject({ discordUserId: 'node-ops' }),
        capability: 'admin.oauth',
      });
      expect(opsDeniedOauth.allowed).toBe(false);

      const rootAllowed = await engine.authorize({
        subject: makeSubject({ discordUserId: 'super-admin' }),
        capability: 'admin.oauth',
      });
      expect(rootAllowed.allowed).toBe(true);
    });
  });

  describe('Discord ACL rules, priority, and local admin capabilities', () => {
    it('evaluates config.manage and acl.manage locally before panel URL or login exist', async () => {
      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        logger: silentLogger,
      });

      // Guild admin allowed before panel setup
      const adminEval = await engine.authorizeLocal({
        subject: makeSubject({ isDiscordGuildAdmin: true }),
        capability: 'config.manage',
      });
      expect(adminEval).toEqual({
        allowed: true,
        effect: 'neutral',
        panelUrl: null,
      });

      // Regular member denied with discord_admin_required
      const memberEval = await engine.authorizeLocal({
        subject: makeSubject({ isDiscordGuildAdmin: false }),
        capability: 'acl.manage',
      });
      expect(memberEval).toEqual({
        allowed: false,
        reason: 'discord_admin_required',
        panelUrl: null,
      });

      // Explicit allow rule grants non-admin access to acl.manage
      const grantRule = await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'guild',
        scopeId: 'guild-1',
        subjectType: 'role',
        subjectId: 'role-acl-delegate',
        actionPattern: 'acl.manage',
        effect: 'allow',
        priority: 10,
        createdByDiscordId: 'admin-1',
      });

      const delegatedEval = await engine.authorizeLocal({
        subject: makeSubject({
          isDiscordGuildAdmin: false,
          roleIds: ['role-acl-delegate'],
        }),
        capability: 'acl.manage',
      });
      expect(delegatedEval).toEqual({
        allowed: true,
        effect: 'allow',
        matchedRuleId: grantRule.id,
        panelUrl: null,
      });
    });

    it('enforces deny-overrides-allow on equal priority and respects higher priority overrides', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_only',
      });
      await db.repos.userAccounts.upsert({
        discordUserId: 'user-1',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret('c7sp_user_key', ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        calagopusUserUuid: 'u-1',
        calagopusUsername: 'alice',
        userPermissions: PERMISSION_PRESETS.operator.userPermissions,
        serverPermissions: PERMISSION_PRESETS.operator.serverPermissions,
      });

      // Equal priority: allow + deny -> deny wins!
      await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'guild',
        scopeId: 'guild-1',
        subjectType: 'role',
        subjectId: 'role-ops',
        actionPattern: 'files.*',
        effect: 'allow',
        priority: 10,
        createdByDiscordId: 'admin-1',
      });
      const denyRule = await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'guild',
        scopeId: 'guild-1',
        subjectType: 'user',
        subjectId: 'user-1',
        actionPattern: 'files.write,backups.manage',
        effect: 'deny',
        priority: 10,
        createdByDiscordId: 'admin-1',
      });

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        logger: silentLogger,
      });

      const subject = makeSubject({
        discordUserId: 'user-1',
        roleIds: ['role-ops'],
      });

      // files.write denied by tie-breaking deny rule
      const writeRes = await engine.authorize({
        subject,
        capability: 'files.write',
      });
      expect(writeRes).toEqual({
        allowed: false,
        reason: 'acl_denied',
        panelUrl: PANEL_URL,
        matchedRuleId: denyRule.id,
      });

      // files.read still allowed by role-ops wildcard rule
      const readRes = await engine.authorize({
        subject,
        capability: 'files.read',
      });
      expect(readRes.allowed).toBe(true);

      // Higher priority allow overrides lower priority deny
      await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'server',
        scopeId: 'srv-special',
        subjectType: 'user',
        subjectId: 'user-1',
        actionPattern: 'files.write',
        effect: 'allow',
        priority: 50,
        createdByDiscordId: 'admin-1',
      });

      const specialServerRes = await engine.authorize({
        subject,
        capability: 'files.write',
        serverUuid: 'srv-special',
      });
      expect(specialServerRes.allowed).toBe(true);

      // Different server still hits the priority-10 deny rule
      const otherServerRes = await engine.authorize({
        subject,
        capability: 'files.write',
        serverUuid: 'srv-other',
      });
      expect(otherServerRes.allowed).toBe(false);
      if (!otherServerRes.allowed) {
        expect(otherServerRes.reason).toBe('acl_denied');
      }
    });
  });

  describe('Shared persistent panel delegation', () => {
    it('allows unlinked role member to run granted panel capability, blocks ungranted ones, and never escalates past owner permissions', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_only',
      });

      const ownerApiKey = 'c7sp_owner_api_key_999';
      await db.repos.userAccounts.upsert({
        discordUserId: 'owner-alice',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret(ownerApiKey, ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        apiKeyIdentifier: 'c7sp_owner',
        calagopusUserUuid: 'cal-alice',
        calagopusUsername: 'alice_owner',
        // Owner has server.power and files.read, but NOT files.delete (so NOT full files.write)
        userPermissions: ['servers.read'],
        serverPermissions: [
          'control.start',
          'control.stop',
          'control.restart',
          'files.read',
          'files.read-content',
          'files.create',
          'files.update',
        ],
        adminPermissions: [],
      });

      // Grant role-helper server.power on panel-1
      await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'panel',
        scopeId: 'panel-1',
        subjectType: 'role',
        subjectId: 'role-helper',
        actionPattern: 'server.power',
        effect: 'allow',
        priority: 10,
        createdByDiscordId: 'owner-alice',
      });

      const factory = createMockFactory();
      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: factory,
        logger: silentLogger,
      });

      const unlinkedHelper = makeSubject({
        discordUserId: 'helper-bob',
        roleIds: ['role-helper'],
      });

      // 1. Bob presses Start/Stop on Alice's shared panel -> ALLOWED via delegation, strictly capped!
      const powerRes = await engine.authorize({
        subject: unlinkedHelper,
        capability: 'server.power',
        serverUuid: 'srv-1',
        panelId: 'panel-1',
        panelOwnerDiscordId: 'owner-alice',
      });

      expect(powerRes.allowed).toBe(true);
      if (!powerRes.allowed) return;
      expect(powerRes.isDelegatedPanelAccess).toBe(true);
      expect(powerRes.impersonated).toBe(false);
      expect(powerRes.calagopusUserUuid).toBe('cal-alice');
      expect(powerRes.client.params).toEqual({
        baseUrl: PANEL_URL,
        apiKey: ownerApiKey,
      });
      // Strictly capped to only server.power permissions (does NOT expose owner's files.read/files.create!)
      expect(powerRes.grantedPermissions).toEqual({
        user: ['servers.read'],
        server: ['control.start', 'control.stop', 'control.restart'],
        admin: [],
      });

      // 2. Bob tries ungranted capability (files.write) on same panel -> DENIED (not_linked)
      const ungrantedRes = await engine.authorize({
        subject: unlinkedHelper,
        capability: 'files.write',
        serverUuid: 'srv-1',
        panelId: 'panel-1',
        panelOwnerDiscordId: 'owner-alice',
      });
      expect(ungrantedRes).toEqual({
        allowed: false,
        reason: 'not_linked',
        panelUrl: PANEL_URL,
      });

      // 3. Even if an ACL rule explicitly allows files.write on panel-1, Bob NEVER escalates past Alice's Calagopus key!
      await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'panel',
        scopeId: 'panel-1',
        subjectType: 'role',
        subjectId: 'role-helper',
        actionPattern: 'files.write',
        effect: 'allow',
        priority: 10,
        createdByDiscordId: 'owner-alice',
      });

      const escalationRes = await engine.authorize({
        subject: unlinkedHelper,
        capability: 'files.write',
        serverUuid: 'srv-1',
        panelId: 'panel-1',
        panelOwnerDiscordId: 'owner-alice',
      });
      expect(escalationRes).toEqual({
        allowed: false,
        reason: 'missing_panel_scopes',
        panelUrl: PANEL_URL,
        missingPermissions: {
          user: [],
          server: ['files.delete', 'files.archive'],
          admin: [],
        },
        keyStart: 'c7sp_owner',
      });

      // 4. Non-panel slash command NEVER delegates even when an allow rule exists at guild scope
      await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'guild',
        scopeId: 'guild-1',
        subjectType: 'role',
        subjectId: 'role-helper',
        actionPattern: 'server.power',
        effect: 'allow',
        priority: 10,
        createdByDiscordId: 'owner-alice',
      });

      const slashRes = await engine.authorize({
        subject: unlinkedHelper,
        capability: 'server.power',
        serverUuid: 'srv-1',
      });
      expect(slashRes).toEqual({
        allowed: false,
        reason: 'not_linked',
        panelUrl: PANEL_URL,
      });
    });

    it('supports delegated panel access in oauth_impersonate mode when caller is unlinked', async () => {
      const adminKey = 'c7sp_guild_admin_key';
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'oauth_impersonate',
        oauthProviderUuid: OAUTH_PROVIDER_UUID,
        adminApiKeyEncrypted: encryptSecret(adminKey, ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
      });

      await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'panel',
        scopeId: 'panel-impersonate-1',
        subjectType: 'role',
        subjectId: 'role-helper',
        actionPattern: 'server.power',
        effect: 'allow',
        priority: 10,
        createdByDiscordId: 'owner-alice',
      });

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        lookupOAuthUser: async ({ discordUserId }) =>
          discordUserId === 'owner-alice'
            ? makeAdminApiUser({ uuid: 'cal-alice', username: 'alice' })
            : null,
        logger: silentLogger,
      });

      const res = await engine.authorize({
        subject: makeSubject({ discordUserId: 'unlinked-bob', roleIds: ['role-helper'] }),
        capability: 'server.power',
        serverUuid: 'srv-1',
        panelId: 'panel-impersonate-1',
        panelOwnerDiscordId: 'owner-alice',
      });

      expect(res.allowed).toBe(true);
      if (!res.allowed) return;
      expect(res.isDelegatedPanelAccess).toBe(true);
      expect(res.impersonated).toBe(true);
      expect(res.client.params.impersonateUserUuid).toBe('cal-alice');
      expect(res.grantedPermissions).toEqual({
        user: ['servers.read'],
        server: ['control.start', 'control.stop', 'control.restart'],
        admin: [],
      });
    });
  });

  describe('inspectEffectiveAccess (/acl check)', () => {
    it('summarizes all 23 capabilities across Discord ACL rules, admin status, and Calagopus scopes', async () => {
      await db.repos.guilds.upsert({
        guildId: 'guild-1',
        panelUrl: PANEL_URL,
        authMode: 'consent_only',
      });
      await db.repos.userAccounts.upsert({
        discordUserId: 'user-1',
        panelUrl: PANEL_URL,
        apiKeyEncrypted: encryptSecret('c7sp_user_key', ENCRYPTION_KEY, API_KEY_ENCRYPTION_CONTEXT),
        calagopusUserUuid: 'cal-u-1',
        calagopusUsername: 'alice',
        userPermissions: PERMISSION_PRESETS.standard.userPermissions,
        serverPermissions: PERMISSION_PRESETS.standard.serverPermissions,
        adminPermissions: [],
      });
      await db.repos.acl.createRule({
        guildId: 'guild-1',
        scopeType: 'server',
        scopeId: 'srv-1',
        subjectType: 'user',
        subjectId: 'user-1',
        actionPattern: 'files.write',
        effect: 'deny',
        priority: 20,
        createdByDiscordId: 'admin-1',
      });

      const engine = new AclEngine<MockClient>({
        repos: db.repos,
        encryptionKey: ENCRYPTION_KEY,
        clientFactory: createMockFactory(),
        logger: silentLogger,
      });

      const report = await inspectEffectiveAccess(
        engine,
        makeSubject({ discordUserId: 'user-1', isDiscordGuildAdmin: true }),
        'guild-1',
        'srv-1',
      );

      expect(report.accountLinked).toBe(true);
      expect(report.calagopusUsername).toBe('alice');
      expect(report.capabilities['server.power'].allowed).toBe(true);
      expect(report.capabilities['config.manage'].allowed).toBe(true);
      expect(report.capabilities['acl.manage'].allowed).toBe(true);
      expect(report.capabilities['files.write'].allowed).toBe(false);
      expect(report.capabilities['files.write'].reason).toBe('acl_denied');
      expect(report.capabilities['admin.nodes'].allowed).toBe(false);
      expect(report.capabilities['admin.nodes'].reason).toBe('missing_panel_scopes');
      expect(report.allowedCapabilities.length + report.deniedCapabilities.length).toBe(
        BOT_CAPABILITIES.length,
      );
    });
  });
});

describe('AuditService', () => {
  let db: CalagobotDatabase;
  let silentLogger: Logger;

  beforeEach(async () => {
    db = await createDatabase(':memory:');
    silentLogger = new Logger({ level: 'error', scope: 'audit-test' });
  });

  afterEach(async () => {
    await db.close();
  });

  it('persists redacted audit entries to SQLite and dispatches to guild audit channel', async () => {
    await db.repos.guilds.upsert({
      guildId: 'guild-1',
      panelUrl: PANEL_URL,
      auditChannelId: 'audit-chan-99',
    });

    const emitted: Array<{ guildId: string; auditChannelId: string; action: string }> = [];
    const audit = new AuditService({
      repos: db.repos,
      logger: silentLogger,
      onAuditEmit: async (guildId, auditChannelId, entry) => {
        emitted.push({ guildId, auditChannelId, action: entry.action });
      },
    });

    const entry = await audit.log({
      guildId: 'guild-1',
      channelId: 'chan-1',
      discordUserId: 'user-1',
      panelUrl: PANEL_URL,
      serverUuid: 'srv-1',
      action: 'server.power',
      status: 'success',
      details: {
        signal: 'restart',
        api_key: 'c7sp_SecretKeyValue1234567890',
        note: 'token c7sp_AlsoRedacted9876543210 here',
      },
    });

    expect(entry).not.toBeNull();
    expect(entry?.action).toBe('server.power');
    expect(entry?.details.api_key).toBe('[REDACTED]');
    expect(entry?.details.note).toBe('token c7sp_[REDACTED] here');

    const stored = await audit.listByGuild('guild-1');
    expect(stored).toHaveLength(1);
    expect(stored[0]?.id).toBe(entry?.id);
    expect(stored[0]?.details.api_key).toBe('[REDACTED]');

    expect(emitted).toEqual([
      {
        guildId: 'guild-1',
        auditChannelId: 'audit-chan-99',
        action: 'server.power',
      },
    ]);
  });

  it('does not throw into caller path when onAuditEmit rejects, and still returns persisted entry', async () => {
    await db.repos.guilds.upsert({
      guildId: 'guild-1',
      panelUrl: PANEL_URL,
      auditChannelId: 'audit-chan-broken',
    });

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const audit = new AuditService({
        repos: db.repos,
        logger: silentLogger,
        onAuditEmit: async () => {
          throw new Error('Discord Missing Permissions (50013)');
        },
      });

      const entry = await audit.logAccessDenied(
        {
          subject: makeSubject({ guildId: 'guild-1', discordUserId: 'user-bad' }),
          capability: 'files.write',
          serverUuid: 'srv-1',
        },
        {
          allowed: false,
          reason: 'acl_denied',
          panelUrl: PANEL_URL,
          matchedRuleId: 'rule-123',
        },
      );

      expect(entry).not.toBeNull();
      expect(entry?.status).toBe('denied');
      expect(entry?.action).toBe('files.write');
      expect(entry?.details).toMatchObject({
        reason: 'acl_denied',
        matchedRuleId: 'rule-123',
      });

      const byUser = await audit.listByUser('user-bad');
      expect(byUser).toHaveLength(1);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
