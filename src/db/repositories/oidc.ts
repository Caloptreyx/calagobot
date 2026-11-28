import { and, desc, eq, gt, lte } from 'drizzle-orm';
import {
  type DbDriver,
  normalizeOptionalPanelUrl,
  parseJsonStringArray,
} from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type {
  CreateOidcClientInput,
  CreateOidcTokenInput,
  OidcClientRecord,
  OidcTokenRecord,
  OidcTokenType,
} from '../schema/types.js';

const DEFAULT_OIDC_SCOPES = ['openid', 'profile', 'email'];

interface RawOidcClientRow {
  clientId: string;
  clientSecretHash: string;
  name: string;
  guildId: string | null;
  panelUrl: string | null;
  redirectUrisJson: string;
  allowedScopesJson: string;
  createdByDiscordId: string | null;
  createdAt: number;
  updatedAt: number;
}

interface RawOidcTokenRow {
  tokenHash: string;
  tokenType: string;
  clientId: string;
  discordUserId: string;
  discordUsername: string;
  discordGlobalName: string | null;
  discordEmail: string | null;
  discordEmailVerified: boolean;
  discordAvatarUrl: string | null;
  scope: string;
  redirectUri: string | null;
  nonce: string | null;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
  expiresAt: number;
  createdAt: number;
}

function mapOidcClientRow(row: RawOidcClientRow): OidcClientRecord {
  return {
    clientId: row.clientId,
    clientSecretHash: row.clientSecretHash,
    name: row.name,
    guildId: row.guildId,
    panelUrl: row.panelUrl,
    redirectUris: parseJsonStringArray(row.redirectUrisJson),
    allowedScopes: parseJsonStringArray(row.allowedScopesJson),
    createdByDiscordId: row.createdByDiscordId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapOidcTokenRow(row: RawOidcTokenRow): OidcTokenRecord {
  return {
    tokenHash: row.tokenHash,
    tokenType: row.tokenType as OidcTokenType,
    clientId: row.clientId,
    discordUserId: row.discordUserId,
    discordUsername: row.discordUsername,
    discordGlobalName: row.discordGlobalName,
    discordEmail: row.discordEmail,
    discordEmailVerified: row.discordEmailVerified,
    discordAvatarUrl: row.discordAvatarUrl,
    scope: row.scope,
    redirectUri: row.redirectUri,
    nonce: row.nonce,
    codeChallenge: row.codeChallenge,
    codeChallengeMethod: row.codeChallengeMethod,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

export interface OidcRepository {
  createClient(input: CreateOidcClientInput): Promise<OidcClientRecord>;
  getClient(clientId: string): Promise<OidcClientRecord | null>;
  listClients(guildId?: string): Promise<OidcClientRecord[]>;
  deleteClient(clientId: string): Promise<boolean>;
  createToken(input: CreateOidcTokenInput): Promise<OidcTokenRecord>;
  /**
   * Atomically fetches and deletes an authorization code by hash (single-use).
   * Returns `null` if not found, wrong token type, or expired.
   */
  consumeCode(codeHash: string, now?: number): Promise<OidcTokenRecord | null>;
  getAccessToken(tokenHash: string, now?: number): Promise<OidcTokenRecord | null>;
  pruneExpiredTokens(now?: number): Promise<number>;
}

export function createOidcRepository(driver: DbDriver): OidcRepository {
  return {
    async createClient(input: CreateOidcClientInput): Promise<OidcClientRecord> {
      const now = Date.now();
      const values = {
        clientId: input.clientId,
        clientSecretHash: input.clientSecretHash,
        name: input.name,
        guildId: input.guildId ?? null,
        panelUrl: normalizeOptionalPanelUrl(input.panelUrl),
        redirectUrisJson: JSON.stringify(input.redirectUris),
        allowedScopesJson: JSON.stringify(input.allowedScopes ?? DEFAULT_OIDC_SCOPES),
        createdByDiscordId: input.createdByDiscordId ?? null,
        createdAt: now,
        updatedAt: now,
      };

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.oidcClients)
          .values(values)
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error('Failed to insert OIDC client');
        return mapOidcClientRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.oidcClients)
        .values(values)
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to insert OIDC client');
      return mapOidcClientRow(row);
    },

    async getClient(clientId: string): Promise<OidcClientRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.oidcClients)
          .where(eq(sqliteSchema.oidcClients.clientId, clientId))
          .get();
        return row ? mapOidcClientRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.oidcClients)
        .where(eq(pgSchema.oidcClients.clientId, clientId))
        .limit(1);
      const row = rows[0];
      return row ? mapOidcClientRow(row) : null;
    },

    async listClients(guildId?: string): Promise<OidcClientRecord[]> {
      if (driver.dialect === 'sqlite') {
        const query = driver.db.select().from(sqliteSchema.oidcClients);
        const rows = guildId
          ? query
              .where(eq(sqliteSchema.oidcClients.guildId, guildId))
              .orderBy(desc(sqliteSchema.oidcClients.createdAt))
              .all()
          : query.orderBy(desc(sqliteSchema.oidcClients.createdAt)).all();
        return rows.map(mapOidcClientRow);
      }
      const query = driver.db.select().from(pgSchema.oidcClients);
      const rows = guildId
        ? await query
            .where(eq(pgSchema.oidcClients.guildId, guildId))
            .orderBy(desc(pgSchema.oidcClients.createdAt))
        : await query.orderBy(desc(pgSchema.oidcClients.createdAt));
      return rows.map(mapOidcClientRow);
    },

    async deleteClient(clientId: string): Promise<boolean> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.oidcClients)
          .where(eq(sqliteSchema.oidcClients.clientId, clientId))
          .returning({ clientId: sqliteSchema.oidcClients.clientId })
          .all();
        return rows.length > 0;
      }
      const rows = await driver.db
        .delete(pgSchema.oidcClients)
        .where(eq(pgSchema.oidcClients.clientId, clientId))
        .returning({ clientId: pgSchema.oidcClients.clientId });
      return rows.length > 0;
    },

    async createToken(input: CreateOidcTokenInput): Promise<OidcTokenRecord> {
      const now = Date.now();
      const values = {
        tokenHash: input.tokenHash,
        tokenType: input.tokenType,
        clientId: input.clientId,
        discordUserId: input.discordUserId,
        discordUsername: input.discordUsername,
        discordGlobalName: input.discordGlobalName ?? null,
        discordEmail: input.discordEmail ?? null,
        discordEmailVerified: input.discordEmailVerified ?? false,
        discordAvatarUrl: input.discordAvatarUrl ?? null,
        scope: input.scope ?? 'openid profile email',
        redirectUri: input.redirectUri ?? null,
        nonce: input.nonce ?? null,
        codeChallenge: input.codeChallenge ?? null,
        codeChallengeMethod: input.codeChallengeMethod ?? null,
        expiresAt: input.expiresAt,
        createdAt: now,
      };

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.oidcTokens)
          .values(values)
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error('Failed to insert OIDC token');
        return mapOidcTokenRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.oidcTokens)
        .values(values)
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to insert OIDC token');
      return mapOidcTokenRow(row);
    },

    async consumeCode(codeHash: string, now = Date.now()): Promise<OidcTokenRecord | null> {
      let deleted: RawOidcTokenRow | undefined;
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.oidcTokens)
          .where(
            and(
              eq(sqliteSchema.oidcTokens.tokenHash, codeHash),
              eq(sqliteSchema.oidcTokens.tokenType, 'authorization_code'),
            ),
          )
          .returning()
          .all();
        deleted = rows[0];
      } else {
        const rows = await driver.db
          .delete(pgSchema.oidcTokens)
          .where(
            and(
              eq(pgSchema.oidcTokens.tokenHash, codeHash),
              eq(pgSchema.oidcTokens.tokenType, 'authorization_code'),
            ),
          )
          .returning();
        deleted = rows[0];
      }

      if (!deleted || deleted.expiresAt <= now) {
        return null;
      }
      return mapOidcTokenRow(deleted);
    },

    async getAccessToken(tokenHash: string, now = Date.now()): Promise<OidcTokenRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.oidcTokens)
          .where(
            and(
              eq(sqliteSchema.oidcTokens.tokenHash, tokenHash),
              eq(sqliteSchema.oidcTokens.tokenType, 'access_token'),
              gt(sqliteSchema.oidcTokens.expiresAt, now),
            ),
          )
          .get();
        return row ? mapOidcTokenRow(row) : null;
      }

      const rows = await driver.db
        .select()
        .from(pgSchema.oidcTokens)
        .where(
          and(
            eq(pgSchema.oidcTokens.tokenHash, tokenHash),
            eq(pgSchema.oidcTokens.tokenType, 'access_token'),
            gt(pgSchema.oidcTokens.expiresAt, now),
          ),
        )
        .limit(1);
      const row = rows[0];
      return row ? mapOidcTokenRow(row) : null;
    },

    async pruneExpiredTokens(now = Date.now()): Promise<number> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.oidcTokens)
          .where(lte(sqliteSchema.oidcTokens.expiresAt, now))
          .returning({ tokenHash: sqliteSchema.oidcTokens.tokenHash })
          .all();
        return rows.length;
      }

      const rows = await driver.db
        .delete(pgSchema.oidcTokens)
        .where(lte(pgSchema.oidcTokens.expiresAt, now))
        .returning({ tokenHash: pgSchema.oidcTokens.tokenHash });
      return rows.length;
    },
  };
}
