import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import {
  type DbDriver,
  normalizePanelUrl,
  parseJsonObject,
} from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type {
  CreatePersistentPanelInput,
  PersistentPanelRecord,
  PersistentPanelType,
  UpdatePersistentPanelPatch,
} from '../schema/types.js';

interface RawPersistentPanelRow {
  id: string;
  panelType: string;
  guildId: string | null;
  channelId: string;
  messageId: string;
  threadId: string | null;
  ownerDiscordId: string;
  panelUrl: string;
  serverUuid: string | null;
  nodeUuid: string | null;
  refreshIntervalSeconds: number;
  active: boolean;
  configJson: string;
  lastRefreshedAt: number | null;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

function mapPanelRow(row: RawPersistentPanelRow): PersistentPanelRecord {
  return {
    id: row.id,
    panelType: row.panelType as PersistentPanelType,
    guildId: row.guildId,
    channelId: row.channelId,
    messageId: row.messageId,
    threadId: row.threadId,
    ownerDiscordId: row.ownerDiscordId,
    panelUrl: row.panelUrl,
    serverUuid: row.serverUuid,
    nodeUuid: row.nodeUuid,
    refreshIntervalSeconds: row.refreshIntervalSeconds,
    active: row.active,
    config: parseJsonObject(row.configJson),
    lastRefreshedAt: row.lastRefreshedAt,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export interface PanelsRepository {
  create(input: CreatePersistentPanelInput): Promise<PersistentPanelRecord>;
  getById(id: string): Promise<PersistentPanelRecord | null>;
  getByMessageId(messageId: string): Promise<PersistentPanelRecord | null>;
  getByThreadId(threadId: string): Promise<PersistentPanelRecord | null>;
  listActive(panelType?: PersistentPanelType): Promise<PersistentPanelRecord[]>;
  listByOwner(ownerDiscordId: string, activeOnly?: boolean): Promise<PersistentPanelRecord[]>;
  update(id: string, patch: UpdatePersistentPanelPatch): Promise<PersistentPanelRecord | null>;
  deactivate(id: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
}

export function createPanelsRepository(driver: DbDriver): PanelsRepository {
  return {
    async create(input: CreatePersistentPanelInput): Promise<PersistentPanelRecord> {
      const now = Date.now();
      const values = {
        id: input.id ?? randomUUID(),
        panelType: input.panelType,
        guildId: input.guildId ?? null,
        channelId: input.channelId,
        messageId: input.messageId,
        threadId: input.threadId ?? null,
        ownerDiscordId: input.ownerDiscordId,
        panelUrl: normalizePanelUrl(input.panelUrl),
        serverUuid: input.serverUuid ?? null,
        nodeUuid: input.nodeUuid ?? null,
        refreshIntervalSeconds: input.refreshIntervalSeconds ?? 30,
        active: input.active ?? true,
        configJson: JSON.stringify(input.config ?? {}),
        lastRefreshedAt: input.lastRefreshedAt ?? null,
        expiresAt: input.expiresAt ?? null,
        createdAt: now,
        updatedAt: now,
      };

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.persistentPanels)
          .values(values)
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error('Failed to create persistent panel');
        return mapPanelRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.persistentPanels)
        .values(values)
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to create persistent panel');
      return mapPanelRow(row);
    },

    async getById(id: string): Promise<PersistentPanelRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.persistentPanels)
          .where(eq(sqliteSchema.persistentPanels.id, id))
          .get();
        return row ? mapPanelRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.persistentPanels)
        .where(eq(pgSchema.persistentPanels.id, id))
        .limit(1);
      const row = rows[0];
      return row ? mapPanelRow(row) : null;
    },

    async getByMessageId(messageId: string): Promise<PersistentPanelRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.persistentPanels)
          .where(eq(sqliteSchema.persistentPanels.messageId, messageId))
          .get();
        return row ? mapPanelRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.persistentPanels)
        .where(eq(pgSchema.persistentPanels.messageId, messageId))
        .limit(1);
      const row = rows[0];
      return row ? mapPanelRow(row) : null;
    },

    async getByThreadId(threadId: string): Promise<PersistentPanelRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.persistentPanels)
          .where(eq(sqliteSchema.persistentPanels.threadId, threadId))
          .get();
        return row ? mapPanelRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.persistentPanels)
        .where(eq(pgSchema.persistentPanels.threadId, threadId))
        .limit(1);
      const row = rows[0];
      return row ? mapPanelRow(row) : null;
    },

    async listActive(panelType?: PersistentPanelType): Promise<PersistentPanelRecord[]> {
      if (driver.dialect === 'sqlite') {
        const whereClause = panelType
          ? and(
              eq(sqliteSchema.persistentPanels.active, true),
              eq(sqliteSchema.persistentPanels.panelType, panelType),
            )
          : eq(sqliteSchema.persistentPanels.active, true);
        const rows = driver.db
          .select()
          .from(sqliteSchema.persistentPanels)
          .where(whereClause)
          .orderBy(asc(sqliteSchema.persistentPanels.createdAt))
          .all();
        return rows.map(mapPanelRow);
      }

      const whereClause = panelType
        ? and(
            eq(pgSchema.persistentPanels.active, true),
            eq(pgSchema.persistentPanels.panelType, panelType),
          )
        : eq(pgSchema.persistentPanels.active, true);
      const rows = await driver.db
        .select()
        .from(pgSchema.persistentPanels)
        .where(whereClause)
        .orderBy(asc(pgSchema.persistentPanels.createdAt));
      return rows.map(mapPanelRow);
    },

    async listByOwner(
      ownerDiscordId: string,
      activeOnly = false,
    ): Promise<PersistentPanelRecord[]> {
      if (driver.dialect === 'sqlite') {
        const whereClause = activeOnly
          ? and(
              eq(sqliteSchema.persistentPanels.ownerDiscordId, ownerDiscordId),
              eq(sqliteSchema.persistentPanels.active, true),
            )
          : eq(sqliteSchema.persistentPanels.ownerDiscordId, ownerDiscordId);
        const rows = driver.db
          .select()
          .from(sqliteSchema.persistentPanels)
          .where(whereClause)
          .orderBy(asc(sqliteSchema.persistentPanels.createdAt))
          .all();
        return rows.map(mapPanelRow);
      }

      const whereClause = activeOnly
        ? and(
            eq(pgSchema.persistentPanels.ownerDiscordId, ownerDiscordId),
            eq(pgSchema.persistentPanels.active, true),
          )
        : eq(pgSchema.persistentPanels.ownerDiscordId, ownerDiscordId);
      const rows = await driver.db
        .select()
        .from(pgSchema.persistentPanels)
        .where(whereClause)
        .orderBy(asc(pgSchema.persistentPanels.createdAt));
      return rows.map(mapPanelRow);
    },

    async update(
      id: string,
      patch: UpdatePersistentPanelPatch,
    ): Promise<PersistentPanelRecord | null> {
      const now = Date.now();
      const setPatch: {
        messageId?: string;
        threadId?: string | null;
        serverUuid?: string | null;
        nodeUuid?: string | null;
        refreshIntervalSeconds?: number;
        active?: boolean;
        configJson?: string;
        lastRefreshedAt?: number | null;
        expiresAt?: number | null;
        updatedAt: number;
      } = { updatedAt: now };

      if (patch.messageId !== undefined) setPatch.messageId = patch.messageId;
      if (patch.threadId !== undefined) setPatch.threadId = patch.threadId;
      if (patch.serverUuid !== undefined) setPatch.serverUuid = patch.serverUuid;
      if (patch.nodeUuid !== undefined) setPatch.nodeUuid = patch.nodeUuid;
      if (patch.refreshIntervalSeconds !== undefined) {
        setPatch.refreshIntervalSeconds = patch.refreshIntervalSeconds;
      }
      if (patch.active !== undefined) setPatch.active = patch.active;
      if (patch.config !== undefined) setPatch.configJson = JSON.stringify(patch.config);
      if (patch.lastRefreshedAt !== undefined) setPatch.lastRefreshedAt = patch.lastRefreshedAt;
      if (patch.expiresAt !== undefined) setPatch.expiresAt = patch.expiresAt;

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .update(sqliteSchema.persistentPanels)
          .set(setPatch)
          .where(eq(sqliteSchema.persistentPanels.id, id))
          .returning()
          .all();
        const row = rows[0];
        return row ? mapPanelRow(row) : null;
      }

      const rows = await driver.db
        .update(pgSchema.persistentPanels)
        .set(setPatch)
        .where(eq(pgSchema.persistentPanels.id, id))
        .returning();
      const row = rows[0];
      return row ? mapPanelRow(row) : null;
    },

    async deactivate(id: string): Promise<boolean> {
      const now = Date.now();
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .update(sqliteSchema.persistentPanels)
          .set({ active: false, updatedAt: now })
          .where(eq(sqliteSchema.persistentPanels.id, id))
          .returning({ id: sqliteSchema.persistentPanels.id })
          .all();
        return rows.length > 0;
      }

      const rows = await driver.db
        .update(pgSchema.persistentPanels)
        .set({ active: false, updatedAt: now })
        .where(eq(pgSchema.persistentPanels.id, id))
        .returning({ id: pgSchema.persistentPanels.id });
      return rows.length > 0;
    },

    async delete(id: string): Promise<boolean> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.persistentPanels)
          .where(eq(sqliteSchema.persistentPanels.id, id))
          .returning({ id: sqliteSchema.persistentPanels.id })
          .all();
        return rows.length > 0;
      }

      const rows = await driver.db
        .delete(pgSchema.persistentPanels)
        .where(eq(pgSchema.persistentPanels.id, id))
        .returning({ id: pgSchema.persistentPanels.id });
      return rows.length > 0;
    },
  };
}
