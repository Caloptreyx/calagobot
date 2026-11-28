import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { getTableConfig as getPgTableConfig } from 'drizzle-orm/pg-core';
import { getTableConfig as getSqliteTableConfig } from 'drizzle-orm/sqlite-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CalagobotDatabase, createDatabase } from '../src/db/index.js';
import { PG_DDL_STATEMENTS, runSqliteMigrations } from '../src/db/migrate.js';
import { pgSchema } from '../src/db/schema/pg.js';
import { sqliteSchema } from '../src/db/schema/sqlite.js';
import type { OidcKeyRecord } from '../src/db/schema/types.js';
import { encryptSecret, generateRsaOidcKeyPair, sha256Hex } from '../src/lib/crypto.js';

describe('Calagobot database layer', () => {
  let db: CalagobotDatabase;

  beforeEach(async () => {
    db = await createDatabase('sqlite::memory:');
  });

  afterEach(async () => {
    await db.close();
  });

  it('initializes SQLite file database with WAL mode, creates parent directories, and persists data', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'calagobot-db-test-'));
    const dbPath = join(tempDir, 'nested', 'dir', 'calagobot.db');
    try {
      const fileDb = await createDatabase(`sqlite:${dbPath}`);
      expect(fileDb.dialect).toBe('sqlite');

      const sqlite = fileDb.raw as Database.Database;
      const journalMode = sqlite.pragma('journal_mode', { simple: true });
      const foreignKeys = sqlite.pragma('foreign_keys', { simple: true });
      const busyTimeout = sqlite.pragma('busy_timeout', { simple: true });

      expect(String(journalMode).toLowerCase()).toBe('wal');
      expect(foreignKeys).toBe(1);
      expect(busyTimeout).toBe(5000);

      // Idempotent migrations can be re-run safely
      expect(() => runSqliteMigrations(sqlite)).not.toThrow();

      const createdPanel = await fileDb.repos.panels.create({
        panelType: 'server_control',
        guildId: 'guild-wal',
        channelId: 'chan-wal',
        messageId: 'msg-wal-1',
        ownerDiscordId: 'user-wal',
        panelUrl: 'https://panel.example.com/',
        serverUuid: 'srv-wal-1',
        config: { timeframe: '6h' },
      });
      await fileDb.close();

      // Reopen and verify persistence & recovery
      const reopened = await createDatabase(`sqlite:${dbPath}`);
      try {
        const activePanels = await reopened.repos.panels.listActive('server_control');
        expect(activePanels).toHaveLength(1);
        expect(activePanels[0]?.id).toBe(createdPanel.id);
        expect(activePanels[0]?.panelUrl).toBe('https://panel.example.com');
        expect(activePanels[0]?.config).toEqual({ timeframe: '6h' });
      } finally {
        await reopened.close();
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('guilds repository', () => {
    it('supports upsert with partial updates, listing, and deletion', async () => {
      expect(await db.repos.guilds.get('g-1')).toBeNull();

      const created = await db.repos.guilds.upsert({
        guildId: 'g-1',
        panelUrl: 'https://demo.calagopus.com///',
        authMode: 'consent_verify_oauth',
        oauthProviderUuid: 'prov-123',
        defaultLocale: 'fr',
        allowCustomPanels: true,
      });

      expect(created.guildId).toBe('g-1');
      expect(created.panelUrl).toBe('https://demo.calagopus.com');
      expect(created.authMode).toBe('consent_verify_oauth');
      expect(created.oauthProviderUuid).toBe('prov-123');
      expect(created.defaultLocale).toBe('fr');
      expect(created.allowCustomPanels).toBe(true);
      expect(created.allowThreadConsole).toBe(false);
      expect(typeof created.createdAt).toBe('number');
      expect(typeof created.updatedAt).toBe('number');

      // Partial update preserves untouched columns
      const updated = await db.repos.guilds.upsert({
        guildId: 'g-1',
        auditChannelId: 'chan-audit',
        allowThreadConsole: true,
      });
      expect(updated.panelUrl).toBe('https://demo.calagopus.com');
      expect(updated.authMode).toBe('consent_verify_oauth');
      expect(updated.auditChannelId).toBe('chan-audit');
      expect(updated.allowThreadConsole).toBe(true);
      expect(updated.createdAt).toBe(created.createdAt);

      // Explicit null clears field
      const cleared = await db.repos.guilds.upsert({
        guildId: 'g-1',
        auditChannelId: null,
      });
      expect(cleared.auditChannelId).toBeNull();

      await db.repos.guilds.upsert({ guildId: 'g-2' });
      const list = await db.repos.guilds.list();
      expect(list.map((g) => g.guildId)).toEqual(['g-1', 'g-2']);

      expect(await db.repos.guilds.delete('g-1')).toBe(true);
      expect(await db.repos.guilds.delete('g-1')).toBe(false);
      expect(await db.repos.guilds.get('g-1')).toBeNull();
    });
  });

  describe('userAccounts repository', () => {
    it('upserts by (discord_user_id, panel_url), updates metadata, and deletes cleanly', async () => {
      const acc1 = await db.repos.userAccounts.upsert({
        discordUserId: 'u-1',
        panelUrl: 'https://panel-a.example.com/',
        apiKeyEncrypted: 'v1:enc:key:1',
        apiKeyIdentifier: 'key-id-1',
        calagopusUserUuid: 'cala-user-1',
        calagopusUsername: 'alice',
        calagopusEmail: 'alice@example.com',
        isAdmin: false,
        userPermissions: ['user.read'],
        serverPermissions: ['control.console', 'control.start'],
        adminPermissions: [],
        defaultServerUuid: 'srv-1',
      });

      expect(acc1.panelUrl).toBe('https://panel-a.example.com');
      expect(acc1.serverPermissions).toEqual(['control.console', 'control.start']);
      expect(acc1.oauthVerified).toBe(false);

      // Upsert on same (discordUserId, panelUrl) preserves id & defaultServerUuid
      const acc1Updated = await db.repos.userAccounts.upsert({
        discordUserId: 'u-1',
        panelUrl: 'https://panel-a.example.com',
        apiKeyEncrypted: 'v1:enc:key:2',
      });
      expect(acc1Updated.id).toBe(acc1.id);
      expect(acc1Updated.apiKeyEncrypted).toBe('v1:enc:key:2');
      expect(acc1Updated.defaultServerUuid).toBe('srv-1');
      expect(acc1Updated.calagopusUsername).toBe('alice');

      // Second panel for same Discord user
      const acc2 = await db.repos.userAccounts.upsert({
        discordUserId: 'u-1',
        panelUrl: 'https://panel-b.example.com',
        apiKeyEncrypted: 'v1:enc:key:b',
      });
      expect(acc2.id).not.toBe(acc1.id);

      const byUser = await db.repos.userAccounts.listByDiscordUser('u-1');
      expect(byUser).toHaveLength(2);

      const byPanel = await db.repos.userAccounts.getByDiscordAndPanel(
        'u-1',
        'https://panel-a.example.com/',
      );
      expect(byPanel?.id).toBe(acc1.id);

      const byCala = await db.repos.userAccounts.getByCalagopusUuid(
        'cala-user-1',
        'https://panel-a.example.com',
      );
      expect(byCala?.id).toBe(acc1.id);

      const permsUpdated = await db.repos.userAccounts.updatePermissions(acc1.id, {
        serverPermissions: ['*'],
        adminPermissions: ['nodes.read'],
        isAdmin: true,
      });
      expect(permsUpdated?.serverPermissions).toEqual(['*']);
      expect(permsUpdated?.adminPermissions).toEqual(['nodes.read']);
      expect(permsUpdated?.userPermissions).toEqual(['user.read']);
      expect(permsUpdated?.isAdmin).toBe(true);

      const defaultSrvUpdated = await db.repos.userAccounts.updateDefaultServer(acc1.id, 'srv-99');
      expect(defaultSrvUpdated?.defaultServerUuid).toBe('srv-99');

      const verified = await db.repos.userAccounts.setOAuthVerified(acc1.id, true);
      expect(verified?.oauthVerified).toBe(true);
      expect(typeof verified?.lastVerifiedAt).toBe('number');

      // Enforces unique index at SQL level when inserting duplicate (discord_user_id, panel_url)
      const sqlite = db.raw as Database.Database;
      expect(() =>
        sqlite
          .prepare(
            `INSERT INTO user_accounts (id, discord_user_id, panel_url, api_key_encrypted, created_at, updated_at)
             VALUES ('dup-id', 'u-1', 'https://panel-a.example.com', 'enc', 1, 1)`,
          )
          .run(),
      ).toThrow(/UNIQUE/i);

      expect(await db.repos.userAccounts.delete('u-1', 'https://panel-a.example.com/')).toBe(true);
      expect(await db.repos.userAccounts.delete('u-1', 'https://panel-a.example.com')).toBe(false);
      expect(await db.repos.userAccounts.deleteById(acc2.id)).toBe(true);
      expect(await db.repos.userAccounts.listByDiscordUser('u-1')).toEqual([]);
    });
  });

  describe('preferences repository', () => {
    it('upserts user preferences and updates locale without clobbering other fields', async () => {
      expect(await db.repos.preferences.get('u-pref')).toBeNull();

      const p1 = await db.repos.preferences.upsert('u-pref', {
        defaultPanelUrl: 'https://panel.example.com/',
        graphTimeframe: '24h',
        compactMode: true,
      });
      expect(p1.defaultPanelUrl).toBe('https://panel.example.com');
      expect(p1.graphTimeframe).toBe('24h');
      expect(p1.compactMode).toBe(true);
      expect(p1.ephemeralDefault).toBe(true);
      expect(p1.locale).toBeNull();

      const p2 = await db.repos.preferences.setLocale('u-pref', 'de');
      expect(p2.locale).toBe('de');
      expect(p2.graphTimeframe).toBe('24h');
      expect(p2.compactMode).toBe(true);

      const fetched = await db.repos.preferences.get('u-pref');
      expect(fetched).toEqual(p2);
    });
  });

  describe('authStates repository', () => {
    it('consumes auth states atomically once and rejects/prunes expired states', async () => {
      const now = 1_700_000_000_000;

      await db.repos.authStates.create({
        nonce: 'nonce-valid',
        flowType: 'key_create',
        discordUserId: 'u-1',
        guildId: 'g-1',
        panelUrl: 'https://panel.example.com/',
        payload: { permissions: ['*'] },
        expiresAt: now + 60_000,
      });

      const first = await db.repos.authStates.consume('nonce-valid', now);
      expect(first).not.toBeNull();
      expect(first?.flowType).toBe('key_create');
      expect(first?.panelUrl).toBe('https://panel.example.com');
      expect(first?.payload).toEqual({ permissions: ['*'] });

      // Single-use: second consume returns null
      expect(await db.repos.authStates.consume('nonce-valid', now)).toBeNull();

      // Expired state returns null on consume and is deleted
      await db.repos.authStates.create({
        nonce: 'nonce-expired',
        flowType: 'oidc_discord',
        expiresAt: now - 1,
      });
      expect(await db.repos.authStates.consume('nonce-expired', now)).toBeNull();

      // pruneExpired removes only expired rows
      await db.repos.authStates.create({
        nonce: 'old-1',
        flowType: 'key_update',
        expiresAt: now - 5_000,
      });
      await db.repos.authStates.create({
        nonce: 'old-2',
        flowType: 'key_update',
        expiresAt: now,
      });
      await db.repos.authStates.create({
        nonce: 'fresh-1',
        flowType: 'key_update',
        expiresAt: now + 30_000,
      });

      expect(await db.repos.authStates.pruneExpired(now)).toBe(2);
      const remaining = await db.repos.authStates.consume('fresh-1', now);
      expect(remaining?.nonce).toBe('fresh-1');
    });
  });

  describe('oidc repository', () => {
    it('manages clients, single-use authorization codes, access tokens, and expiration pruning', async () => {
      const now = 1_700_000_000_000;

      const client = await db.repos.oidc.createClient({
        clientId: 'calagobot-oidc-1',
        clientSecretHash: sha256Hex('secret-value'),
        name: 'Calagopus Prod',
        guildId: 'g-1',
        panelUrl: 'https://prod.example.com/',
        redirectUris: ['https://prod.example.com/api/auth/oauth/callback'],
        createdByDiscordId: 'admin-1',
      });
      expect(client.panelUrl).toBe('https://prod.example.com');
      expect(client.allowedScopes).toEqual(['openid', 'profile', 'email']);

      await db.repos.oidc.createClient({
        clientId: 'calagobot-oidc-2',
        clientSecretHash: sha256Hex('secret-2'),
        name: 'Other Guild',
        guildId: 'g-2',
        redirectUris: ['https://other.example.com/callback'],
      });

      expect((await db.repos.oidc.getClient('calagobot-oidc-1'))?.name).toBe('Calagopus Prod');
      expect(await db.repos.oidc.listClients()).toHaveLength(2);
      expect(await db.repos.oidc.listClients('g-1')).toHaveLength(1);

      // Authorization code is single-use and atomic
      const codeHash = sha256Hex('auth-code-raw');
      await db.repos.oidc.createToken({
        tokenHash: codeHash,
        tokenType: 'authorization_code',
        clientId: client.clientId,
        discordUserId: 'u-42',
        discordUsername: 'caloptreyx',
        discordEmail: 'dev@example.com',
        discordEmailVerified: true,
        redirectUri: 'https://prod.example.com/api/auth/oauth/callback',
        nonce: 'oidc-nonce-1',
        codeChallenge: 'pkce-challenge',
        codeChallengeMethod: 'S256',
        expiresAt: now + 60_000,
      });

      // getAccessToken must ignore authorization_code
      expect(await db.repos.oidc.getAccessToken(codeHash, now)).toBeNull();

      const consumedCode = await db.repos.oidc.consumeCode(codeHash, now);
      expect(consumedCode?.discordUserId).toBe('u-42');
      expect(consumedCode?.discordEmailVerified).toBe(true);
      expect(consumedCode?.codeChallengeMethod).toBe('S256');
      // Replay fails
      expect(await db.repos.oidc.consumeCode(codeHash, now)).toBeNull();

      // Expired code returns null
      const expiredCodeHash = sha256Hex('expired-code');
      await db.repos.oidc.createToken({
        tokenHash: expiredCodeHash,
        tokenType: 'authorization_code',
        clientId: client.clientId,
        discordUserId: 'u-42',
        discordUsername: 'caloptreyx',
        expiresAt: now - 10,
      });
      expect(await db.repos.oidc.consumeCode(expiredCodeHash, now)).toBeNull();

      // Access token lookup & expiration
      const accessHash = sha256Hex('access-token-raw');
      await db.repos.oidc.createToken({
        tokenHash: accessHash,
        tokenType: 'access_token',
        clientId: client.clientId,
        discordUserId: 'u-42',
        discordUsername: 'caloptreyx',
        expiresAt: now + 3_600_000,
      });
      // consumeCode must NOT delete access tokens
      expect(await db.repos.oidc.consumeCode(accessHash, now)).toBeNull();
      expect((await db.repos.oidc.getAccessToken(accessHash, now))?.discordUsername).toBe(
        'caloptreyx',
      );
      expect(await db.repos.oidc.getAccessToken(accessHash, now + 3_600_001)).toBeNull();

      // Prune expired tokens
      const staleAccessHash = sha256Hex('stale-access');
      await db.repos.oidc.createToken({
        tokenHash: staleAccessHash,
        tokenType: 'access_token',
        clientId: client.clientId,
        discordUserId: 'u-42',
        discordUsername: 'caloptreyx',
        expiresAt: now - 100,
      });
      expect(await db.repos.oidc.pruneExpiredTokens(now)).toBe(1);
      expect(await db.repos.oidc.getAccessToken(accessHash, now)).not.toBeNull();

      expect(await db.repos.oidc.deleteClient('calagobot-oidc-1')).toBe(true);
      expect(await db.repos.oidc.deleteClient('calagobot-oidc-1')).toBe(false);
    });
  });

  describe('acl repository', () => {
    it('creates, filters, queries matching rules by scope/subject/priority, and isolates guilds', async () => {
      const rGuildRole = await db.repos.acl.createRule({
        guildId: 'g-1',
        scopeType: 'guild',
        scopeId: null,
        subjectType: 'role',
        subjectId: 'role-ops',
        actionPattern: 'server.power.*',
        effect: 'allow',
        priority: 10,
        createdByDiscordId: 'admin-1',
      });

      const rServerUserDeny = await db.repos.acl.createRule({
        guildId: 'g-1',
        scopeType: 'server',
        scopeId: 'srv-prod',
        subjectType: 'user',
        subjectId: 'user-bob',
        actionPattern: 'server.power.kill',
        effect: 'deny',
        priority: 100,
        createdByDiscordId: 'admin-1',
        note: 'No hard kills on prod',
      });

      const rPanelRole = await db.repos.acl.createRule({
        guildId: 'g-1',
        scopeType: 'panel',
        scopeId: 'https://panel.example.com/',
        subjectType: 'role',
        subjectId: 'role-ops',
        actionPattern: 'server.read',
        effect: 'allow',
        priority: 50,
        createdByDiscordId: 'admin-1',
      });

      await db.repos.acl.createRule({
        guildId: 'g-1',
        scopeType: 'channel',
        scopeId: 'chan-other',
        subjectType: 'role',
        subjectId: 'role-ops',
        actionPattern: '*',
        effect: 'deny',
        priority: 200,
        createdByDiscordId: 'admin-1',
      });

      // Rule in another guild must never bleed through
      await db.repos.acl.createRule({
        guildId: 'g-other',
        scopeType: 'guild',
        scopeId: null,
        subjectType: 'user',
        subjectId: 'user-bob',
        actionPattern: '*',
        effect: 'allow',
        priority: 999,
        createdByDiscordId: 'admin-2',
      });

      expect(await db.repos.acl.listRules('g-1')).toHaveLength(4);
      expect(await db.repos.acl.listRules('g-1', { effect: 'deny' })).toHaveLength(2);
      expect(
        await db.repos.acl.listRules('g-1', {
          scopeType: 'panel',
          scopeId: 'https://panel.example.com',
        }),
      ).toHaveLength(1);

      // Context-based matching with typed subject filter, ordered priority DESC
      const matched = await db.repos.acl.findMatchingRules(
        'g-1',
        {
          channelId: 'chan-ops',
          serverUuid: 'srv-prod',
          panelUrl: 'https://panel.example.com/',
        },
        { userId: 'user-bob', roleIds: ['role-ops', 'role-member'] },
      );
      expect(matched.map((r) => r.id)).toEqual([
        rServerUserDeny.id,
        rPanelRole.id,
        rGuildRole.id,
      ]);

      // Flat subjectIds array also supported
      const matchedFlat = await db.repos.acl.findMatchingRules(
        'g-1',
        [{ scopeType: 'guild', scopeId: null }],
        ['role-ops'],
      );
      expect(matchedFlat.map((r) => r.id)).toEqual([rGuildRole.id]);

      // Empty subjects short-circuit safely
      expect(await db.repos.acl.findMatchingRules('g-1', {}, [])).toEqual([]);

      // Wrong guild cannot delete rule
      expect(await db.repos.acl.deleteRule(rServerUserDeny.id, 'g-other')).toBe(false);
      expect(await db.repos.acl.deleteRule(rServerUserDeny.id, 'g-1')).toBe(true);
    });
  });

  describe('panels repository', () => {
    it('supports panel lifecycle, lookups by message/thread, owner filters, and deactivation', async () => {
      const p1 = await db.repos.panels.create({
        panelType: 'live_console',
        guildId: 'g-1',
        channelId: 'c-1',
        messageId: 'm-1',
        threadId: 't-1',
        ownerDiscordId: 'u-1',
        panelUrl: 'https://panel.example.com/',
        serverUuid: 'srv-1',
        config: { lines: 25 },
      });

      const p2 = await db.repos.panels.create({
        panelType: 'node_monitor',
        guildId: 'g-1',
        channelId: 'c-1',
        messageId: 'm-2',
        ownerDiscordId: 'u-1',
        panelUrl: 'https://panel.example.com',
        nodeUuid: 'node-1',
      });

      expect((await db.repos.panels.getById(p1.id))?.threadId).toBe('t-1');
      expect((await db.repos.panels.getByMessageId('m-1'))?.id).toBe(p1.id);
      expect((await db.repos.panels.getByThreadId('t-1'))?.id).toBe(p1.id);

      expect(await db.repos.panels.listActive()).toHaveLength(2);
      expect(await db.repos.panels.listActive('live_console')).toHaveLength(1);
      expect(await db.repos.panels.listActive('node_monitor')).toHaveLength(1);

      const updated = await db.repos.panels.update(p1.id, {
        refreshIntervalSeconds: 15,
        lastRefreshedAt: 1_700_000_000_500,
        config: { lines: 40, filter: 'ERROR' },
      });
      expect(updated?.refreshIntervalSeconds).toBe(15);
      expect(updated?.lastRefreshedAt).toBe(1_700_000_000_500);
      expect(updated?.config).toEqual({ lines: 40, filter: 'ERROR' });

      expect(await db.repos.panels.deactivate(p1.id)).toBe(true);
      expect(await db.repos.panels.listActive()).toHaveLength(1);
      expect(await db.repos.panels.listByOwner('u-1', false)).toHaveLength(2);
      expect(await db.repos.panels.listByOwner('u-1', true)).toHaveLength(1);

      // Unique message_id constraint enforced
      await expect(
        db.repos.panels.create({
          panelType: 'server_control',
          channelId: 'c-1',
          messageId: 'm-2',
          ownerDiscordId: 'u-2',
          panelUrl: 'https://panel.example.com',
        }),
      ).rejects.toThrow(/UNIQUE/i);

      expect(await db.repos.panels.delete(p2.id)).toBe(true);
      expect(await db.repos.panels.delete(p2.id)).toBe(false);
    });
  });

  describe('audit repository', () => {
    it('logs actions and queries by guild, user, and server in descending timestamp order', async () => {
      await db.repos.audit.log({
        guildId: 'g-1',
        channelId: 'c-1',
        discordUserId: 'u-1',
        panelUrl: 'https://panel.example.com/',
        serverUuid: 'srv-1',
        action: 'server.power.start',
        status: 'success',
        details: { signal: 'start' },
        createdAt: 1_000,
      });
      await db.repos.audit.log({
        guildId: 'g-1',
        channelId: 'c-1',
        discordUserId: 'u-1',
        panelUrl: 'https://panel.example.com',
        serverUuid: 'srv-1',
        action: 'server.power.kill',
        status: 'denied',
        details: { reason: 'acl' },
        createdAt: 2_000,
      });
      await db.repos.audit.log({
        guildId: 'g-2',
        discordUserId: 'u-2',
        serverUuid: 'srv-2',
        action: 'auth.link',
        createdAt: 3_000,
      });

      const byGuild = await db.repos.audit.listByGuild('g-1');
      expect(byGuild).toHaveLength(2);
      expect(byGuild[0]?.action).toBe('server.power.kill');
      expect(byGuild[0]?.status).toBe('denied');
      expect(byGuild[1]?.action).toBe('server.power.start');
      expect(byGuild[1]?.panelUrl).toBe('https://panel.example.com');

      const limited = await db.repos.audit.listByGuild('g-1', 1);
      expect(limited).toHaveLength(1);
      expect(limited[0]?.action).toBe('server.power.kill');

      expect(await db.repos.audit.listByUser('u-1')).toHaveLength(2);
      expect(await db.repos.audit.listByServer('srv-2')).toHaveLength(1);
    });
  });

  describe('systemKv repository', () => {
    it('persists and updates key-value records such as encrypted OIDC signing keypairs', async () => {
      expect(await db.repos.systemKv.get('oidc:signing_key:v1')).toBeNull();

      const kp = generateRsaOidcKeyPair();
      const record: OidcKeyRecord = {
        kid: kp.kid,
        privateKeyEncrypted: encryptSecret(kp.privateKeyPem, 'a'.repeat(64)),
        publicKeyPem: kp.publicKeyPem,
        createdAt: Date.now(),
      };

      const saved = await db.repos.systemKv.set('oidc:signing_key:v1', JSON.stringify(record));
      expect(saved.key).toBe('oidc:signing_key:v1');
      expect(JSON.parse(saved.value)).toEqual(record);

      const updated = await db.repos.systemKv.set('oidc:signing_key:v1', 'rotated-value');
      expect(updated.value).toBe('rotated-value');
      expect((await db.repos.systemKv.get('oidc:signing_key:v1'))?.value).toBe('rotated-value');

      expect(await db.repos.systemKv.delete('oidc:signing_key:v1')).toBe(true);
      expect(await db.repos.systemKv.delete('oidc:signing_key:v1')).toBe(false);
    });
  });

  describe('PostgreSQL schema parity', () => {
    it('exports all 10 PostgreSQL tables with exact table & column parity against SQLite schema', () => {
      const sqliteKeys = Object.keys(sqliteSchema).sort();
      const pgKeys = Object.keys(pgSchema).sort();
      expect(pgKeys).toEqual(sqliteKeys);
      expect(pgKeys).toHaveLength(10);

      const allPgDdl = PG_DDL_STATEMENTS.join('\n');

      for (const key of sqliteKeys as Array<keyof typeof sqliteSchema>) {
        const sCfg = getSqliteTableConfig(sqliteSchema[key]);
        const pCfg = getPgTableConfig(pgSchema[key]);

        expect(pCfg.name).toBe(sCfg.name);
        expect(pCfg.columns.map((c) => c.name)).toEqual(sCfg.columns.map((c) => c.name));
        expect(pCfg.indexes.map((i) => i.config.name).sort()).toEqual(
          sCfg.indexes.map((i) => i.config.name).sort(),
        );
        expect(allPgDdl).toContain(`CREATE TABLE IF NOT EXISTS ${pCfg.name}`);
      }
    });
  });
});
