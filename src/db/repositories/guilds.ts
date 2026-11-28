import { asc, eq } from 'drizzle-orm';
import { type DbDriver, normalizeOptionalPanelUrl } from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type { GuildAuthMode, GuildRecord, UpsertGuildInput } from '../schema/types.js';

interface RawGuildRow {
  guildId: string;
  panelUrl: string | null;
  authMode: string;
  oauthProviderUuid: string | null;
  adminApiKeyEncrypted: string | null;
  defaultLocale: string;
  auditChannelId: string | null;
  allowCustomPanels: boolean;
  allowThreadConsole: boolean;
  createdAt: number;
  updatedAt: number;
}

function mapGuildRow(row: RawGuildRow): GuildRecord {
  return {
    guildId: row.guildId,
    panelUrl: row.panelUrl,
    authMode: row.authMode as GuildAuthMode,
    oauthProviderUuid: row.oauthProviderUuid,
    adminApiKeyEncrypted: row.adminApiKeyEncrypted,
    defaultLocale: row.defaultLocale,
    auditChannelId: row.auditChannelId,
    allowCustomPanels: row.allowCustomPanels,
    allowThreadConsole: row.allowThreadConsole,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export interface GuildsRepository {
  get(guildId: string): Promise<GuildRecord | null>;
  upsert(input: UpsertGuildInput): Promise<GuildRecord>;
  delete(guildId: string): Promise<boolean>;
  list(): Promise<GuildRecord[]>;
}

export function createGuildsRepository(driver: DbDriver): GuildsRepository {
  return {
    async get(guildId: string): Promise<GuildRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.guilds)
          .where(eq(sqliteSchema.guilds.guildId, guildId))
          .get();
        return row ? mapGuildRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.guilds)
        .where(eq(pgSchema.guilds.guildId, guildId))
        .limit(1);
      const row = rows[0];
      return row ? mapGuildRow(row) : null;
    },

    async upsert(input: UpsertGuildInput): Promise<GuildRecord> {
      const now = Date.now();
      const normalizedPanelUrl =
        input.panelUrl !== undefined ? normalizeOptionalPanelUrl(input.panelUrl) : undefined;

      const insertValues = {
        guildId: input.guildId,
        panelUrl: normalizedPanelUrl ?? null,
        authMode: input.authMode ?? 'consent_only',
        oauthProviderUuid: input.oauthProviderUuid ?? null,
        adminApiKeyEncrypted: input.adminApiKeyEncrypted ?? null,
        defaultLocale: input.defaultLocale ?? 'en',
        auditChannelId: input.auditChannelId ?? null,
        allowCustomPanels: input.allowCustomPanels ?? false,
        allowThreadConsole: input.allowThreadConsole ?? false,
        createdAt: now,
        updatedAt: now,
      };

      const updateSet: Partial<typeof insertValues> = { updatedAt: now };
      if (normalizedPanelUrl !== undefined) updateSet.panelUrl = normalizedPanelUrl;
      if (input.authMode !== undefined) updateSet.authMode = input.authMode;
      if (input.oauthProviderUuid !== undefined) updateSet.oauthProviderUuid = input.oauthProviderUuid;
      if (input.adminApiKeyEncrypted !== undefined) {
        updateSet.adminApiKeyEncrypted = input.adminApiKeyEncrypted;
      }
      if (input.defaultLocale !== undefined) updateSet.defaultLocale = input.defaultLocale;
      if (input.auditChannelId !== undefined) updateSet.auditChannelId = input.auditChannelId;
      if (input.allowCustomPanels !== undefined) updateSet.allowCustomPanels = input.allowCustomPanels;
      if (input.allowThreadConsole !== undefined) {
        updateSet.allowThreadConsole = input.allowThreadConsole;
      }

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.guilds)
          .values(insertValues)
          .onConflictDoUpdate({
            target: sqliteSchema.guilds.guildId,
            set: updateSet,
          })
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error(`Failed to upsert guild ${input.guildId}`);
        return mapGuildRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.guilds)
        .values(insertValues)
        .onConflictDoUpdate({
          target: pgSchema.guilds.guildId,
          set: updateSet,
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error(`Failed to upsert guild ${input.guildId}`);
      return mapGuildRow(row);
    },

    async delete(guildId: string): Promise<boolean> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.guilds)
          .where(eq(sqliteSchema.guilds.guildId, guildId))
          .returning({ guildId: sqliteSchema.guilds.guildId })
          .all();
        return rows.length > 0;
      }
      const rows = await driver.db
        .delete(pgSchema.guilds)
        .where(eq(pgSchema.guilds.guildId, guildId))
        .returning({ guildId: pgSchema.guilds.guildId });
      return rows.length > 0;
    },

    async list(): Promise<GuildRecord[]> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .select()
          .from(sqliteSchema.guilds)
          .orderBy(asc(sqliteSchema.guilds.createdAt))
          .all();
        return rows.map(mapGuildRow);
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.guilds)
        .orderBy(asc(pgSchema.guilds.createdAt));
      return rows.map(mapGuildRow);
    },
  };
}
