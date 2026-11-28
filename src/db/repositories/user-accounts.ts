import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import {
  type DbDriver,
  normalizePanelUrl,
  parseJsonStringArray,
} from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type {
  UpsertUserAccountInput,
  UserAccountPermissionsUpdate,
  UserAccountRecord,
} from '../schema/types.js';

interface RawUserAccountRow {
  id: string;
  discordUserId: string;
  panelUrl: string;
  apiKeyEncrypted: string;
  apiKeyIdentifier: string | null;
  calagopusUserUuid: string | null;
  calagopusUsername: string | null;
  calagopusEmail: string | null;
  isAdmin: boolean;
  oauthVerified: boolean;
  userPermissionsJson: string;
  serverPermissionsJson: string;
  adminPermissionsJson: string;
  defaultServerUuid: string | null;
  lastVerifiedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

function mapUserAccountRow(row: RawUserAccountRow): UserAccountRecord {
  return {
    id: row.id,
    discordUserId: row.discordUserId,
    panelUrl: row.panelUrl,
    apiKeyEncrypted: row.apiKeyEncrypted,
    apiKeyIdentifier: row.apiKeyIdentifier,
    calagopusUserUuid: row.calagopusUserUuid,
    calagopusUsername: row.calagopusUsername,
    calagopusEmail: row.calagopusEmail,
    isAdmin: row.isAdmin,
    oauthVerified: row.oauthVerified,
    userPermissions: parseJsonStringArray(row.userPermissionsJson),
    serverPermissions: parseJsonStringArray(row.serverPermissionsJson),
    adminPermissions: parseJsonStringArray(row.adminPermissionsJson),
    defaultServerUuid: row.defaultServerUuid,
    lastVerifiedAt: row.lastVerifiedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export interface UserAccountsRepository {
  getByDiscordAndPanel(discordUserId: string, panelUrl: string): Promise<UserAccountRecord | null>;
  listByDiscordUser(discordUserId: string): Promise<UserAccountRecord[]>;
  getByCalagopusUuid(calagopusUserUuid: string, panelUrl: string): Promise<UserAccountRecord | null>;
  upsert(input: UpsertUserAccountInput): Promise<UserAccountRecord>;
  updatePermissions(
    id: string,
    perms: UserAccountPermissionsUpdate,
  ): Promise<UserAccountRecord | null>;
  updateDefaultServer(id: string, serverUuid: string | null): Promise<UserAccountRecord | null>;
  setOAuthVerified(id: string, verified: boolean): Promise<UserAccountRecord | null>;
  delete(discordUserId: string, panelUrl: string): Promise<boolean>;
  deleteById(id: string): Promise<boolean>;
}

export function createUserAccountsRepository(driver: DbDriver): UserAccountsRepository {
  return {
    async getByDiscordAndPanel(
      discordUserId: string,
      panelUrl: string,
    ): Promise<UserAccountRecord | null> {
      const normalizedPanel = normalizePanelUrl(panelUrl);
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.userAccounts)
          .where(
            and(
              eq(sqliteSchema.userAccounts.discordUserId, discordUserId),
              eq(sqliteSchema.userAccounts.panelUrl, normalizedPanel),
            ),
          )
          .get();
        return row ? mapUserAccountRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.userAccounts)
        .where(
          and(
            eq(pgSchema.userAccounts.discordUserId, discordUserId),
            eq(pgSchema.userAccounts.panelUrl, normalizedPanel),
          ),
        )
        .limit(1);
      const row = rows[0];
      return row ? mapUserAccountRow(row) : null;
    },

    async listByDiscordUser(discordUserId: string): Promise<UserAccountRecord[]> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .select()
          .from(sqliteSchema.userAccounts)
          .where(eq(sqliteSchema.userAccounts.discordUserId, discordUserId))
          .orderBy(asc(sqliteSchema.userAccounts.createdAt))
          .all();
        return rows.map(mapUserAccountRow);
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.userAccounts)
        .where(eq(pgSchema.userAccounts.discordUserId, discordUserId))
        .orderBy(asc(pgSchema.userAccounts.createdAt));
      return rows.map(mapUserAccountRow);
    },

    async getByCalagopusUuid(
      calagopusUserUuid: string,
      panelUrl: string,
    ): Promise<UserAccountRecord | null> {
      const normalizedPanel = normalizePanelUrl(panelUrl);
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.userAccounts)
          .where(
            and(
              eq(sqliteSchema.userAccounts.calagopusUserUuid, calagopusUserUuid),
              eq(sqliteSchema.userAccounts.panelUrl, normalizedPanel),
            ),
          )
          .get();
        return row ? mapUserAccountRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.userAccounts)
        .where(
          and(
            eq(pgSchema.userAccounts.calagopusUserUuid, calagopusUserUuid),
            eq(pgSchema.userAccounts.panelUrl, normalizedPanel),
          ),
        )
        .limit(1);
      const row = rows[0];
      return row ? mapUserAccountRow(row) : null;
    },

    async upsert(input: UpsertUserAccountInput): Promise<UserAccountRecord> {
      const now = Date.now();
      const normalizedPanel = normalizePanelUrl(input.panelUrl);
      const id = input.id ?? randomUUID();

      const insertValues = {
        id,
        discordUserId: input.discordUserId,
        panelUrl: normalizedPanel,
        apiKeyEncrypted: input.apiKeyEncrypted,
        apiKeyIdentifier: input.apiKeyIdentifier ?? null,
        calagopusUserUuid: input.calagopusUserUuid ?? null,
        calagopusUsername: input.calagopusUsername ?? null,
        calagopusEmail: input.calagopusEmail ?? null,
        isAdmin: input.isAdmin ?? false,
        oauthVerified: input.oauthVerified ?? false,
        userPermissionsJson: JSON.stringify(input.userPermissions ?? []),
        serverPermissionsJson: JSON.stringify(input.serverPermissions ?? []),
        adminPermissionsJson: JSON.stringify(input.adminPermissions ?? []),
        defaultServerUuid: input.defaultServerUuid ?? null,
        lastVerifiedAt: input.lastVerifiedAt ?? null,
        createdAt: now,
        updatedAt: now,
      };

      const updateSet: Partial<Omit<typeof insertValues, 'id' | 'createdAt'>> = {
        apiKeyEncrypted: input.apiKeyEncrypted,
        updatedAt: now,
      };
      if (input.apiKeyIdentifier !== undefined) updateSet.apiKeyIdentifier = input.apiKeyIdentifier;
      if (input.calagopusUserUuid !== undefined) {
        updateSet.calagopusUserUuid = input.calagopusUserUuid;
      }
      if (input.calagopusUsername !== undefined) {
        updateSet.calagopusUsername = input.calagopusUsername;
      }
      if (input.calagopusEmail !== undefined) updateSet.calagopusEmail = input.calagopusEmail;
      if (input.isAdmin !== undefined) updateSet.isAdmin = input.isAdmin;
      if (input.oauthVerified !== undefined) updateSet.oauthVerified = input.oauthVerified;
      if (input.userPermissions !== undefined) {
        updateSet.userPermissionsJson = JSON.stringify(input.userPermissions);
      }
      if (input.serverPermissions !== undefined) {
        updateSet.serverPermissionsJson = JSON.stringify(input.serverPermissions);
      }
      if (input.adminPermissions !== undefined) {
        updateSet.adminPermissionsJson = JSON.stringify(input.adminPermissions);
      }
      if (input.defaultServerUuid !== undefined) {
        updateSet.defaultServerUuid = input.defaultServerUuid;
      }
      if (input.lastVerifiedAt !== undefined) updateSet.lastVerifiedAt = input.lastVerifiedAt;

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.userAccounts)
          .values(insertValues)
          .onConflictDoUpdate({
            target: [sqliteSchema.userAccounts.discordUserId, sqliteSchema.userAccounts.panelUrl],
            set: updateSet,
          })
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error('Failed to upsert user account');
        return mapUserAccountRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.userAccounts)
        .values(insertValues)
        .onConflictDoUpdate({
          target: [pgSchema.userAccounts.discordUserId, pgSchema.userAccounts.panelUrl],
          set: updateSet,
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to upsert user account');
      return mapUserAccountRow(row);
    },

    async updatePermissions(
      id: string,
      perms: UserAccountPermissionsUpdate,
    ): Promise<UserAccountRecord | null> {
      const now = Date.now();
      const setPatch: {
        userPermissionsJson?: string;
        serverPermissionsJson?: string;
        adminPermissionsJson?: string;
        isAdmin?: boolean;
        lastVerifiedAt?: number | null;
        updatedAt: number;
      } = { updatedAt: now };

      if (perms.userPermissions !== undefined) {
        setPatch.userPermissionsJson = JSON.stringify(perms.userPermissions);
      }
      if (perms.serverPermissions !== undefined) {
        setPatch.serverPermissionsJson = JSON.stringify(perms.serverPermissions);
      }
      if (perms.adminPermissions !== undefined) {
        setPatch.adminPermissionsJson = JSON.stringify(perms.adminPermissions);
      }
      if (perms.isAdmin !== undefined) {
        setPatch.isAdmin = perms.isAdmin;
      }
      if (perms.lastVerifiedAt !== undefined) {
        setPatch.lastVerifiedAt = perms.lastVerifiedAt;
      }

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .update(sqliteSchema.userAccounts)
          .set(setPatch)
          .where(eq(sqliteSchema.userAccounts.id, id))
          .returning()
          .all();
        const row = rows[0];
        return row ? mapUserAccountRow(row) : null;
      }

      const rows = await driver.db
        .update(pgSchema.userAccounts)
        .set(setPatch)
        .where(eq(pgSchema.userAccounts.id, id))
        .returning();
      const row = rows[0];
      return row ? mapUserAccountRow(row) : null;
    },

    async updateDefaultServer(
      id: string,
      serverUuid: string | null,
    ): Promise<UserAccountRecord | null> {
      const now = Date.now();
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .update(sqliteSchema.userAccounts)
          .set({ defaultServerUuid: serverUuid, updatedAt: now })
          .where(eq(sqliteSchema.userAccounts.id, id))
          .returning()
          .all();
        const row = rows[0];
        return row ? mapUserAccountRow(row) : null;
      }
      const rows = await driver.db
        .update(pgSchema.userAccounts)
        .set({ defaultServerUuid: serverUuid, updatedAt: now })
        .where(eq(pgSchema.userAccounts.id, id))
        .returning();
      const row = rows[0];
      return row ? mapUserAccountRow(row) : null;
    },

    async setOAuthVerified(id: string, verified: boolean): Promise<UserAccountRecord | null> {
      const now = Date.now();
      const patch = verified
        ? { oauthVerified: true, lastVerifiedAt: now, updatedAt: now }
        : { oauthVerified: false, updatedAt: now };

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .update(sqliteSchema.userAccounts)
          .set(patch)
          .where(eq(sqliteSchema.userAccounts.id, id))
          .returning()
          .all();
        const row = rows[0];
        return row ? mapUserAccountRow(row) : null;
      }
      const rows = await driver.db
        .update(pgSchema.userAccounts)
        .set(patch)
        .where(eq(pgSchema.userAccounts.id, id))
        .returning();
      const row = rows[0];
      return row ? mapUserAccountRow(row) : null;
    },

    async delete(discordUserId: string, panelUrl: string): Promise<boolean> {
      const normalizedPanel = normalizePanelUrl(panelUrl);
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.userAccounts)
          .where(
            and(
              eq(sqliteSchema.userAccounts.discordUserId, discordUserId),
              eq(sqliteSchema.userAccounts.panelUrl, normalizedPanel),
            ),
          )
          .returning({ id: sqliteSchema.userAccounts.id })
          .all();
        return rows.length > 0;
      }
      const rows = await driver.db
        .delete(pgSchema.userAccounts)
        .where(
          and(
            eq(pgSchema.userAccounts.discordUserId, discordUserId),
            eq(pgSchema.userAccounts.panelUrl, normalizedPanel),
          ),
        )
        .returning({ id: pgSchema.userAccounts.id });
      return rows.length > 0;
    },

    async deleteById(id: string): Promise<boolean> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.userAccounts)
          .where(eq(sqliteSchema.userAccounts.id, id))
          .returning({ id: sqliteSchema.userAccounts.id })
          .all();
        return rows.length > 0;
      }
      const rows = await driver.db
        .delete(pgSchema.userAccounts)
        .where(eq(pgSchema.userAccounts.id, id))
        .returning({ id: pgSchema.userAccounts.id });
      return rows.length > 0;
    },
  };
}
