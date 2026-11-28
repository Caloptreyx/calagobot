import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import {
  type DbDriver,
  normalizeOptionalPanelUrl,
  parseJsonObject,
} from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type {
  AuditLogRecord,
  AuditLogStatus,
  CreateAuditLogInput,
} from '../schema/types.js';

interface RawAuditLogRow {
  id: string;
  guildId: string | null;
  channelId: string | null;
  discordUserId: string;
  panelUrl: string | null;
  serverUuid: string | null;
  action: string;
  status: string;
  detailsJson: string;
  createdAt: number;
}

function mapAuditLogRow(row: RawAuditLogRow): AuditLogRecord {
  return {
    id: row.id,
    guildId: row.guildId,
    channelId: row.channelId,
    discordUserId: row.discordUserId,
    panelUrl: row.panelUrl,
    serverUuid: row.serverUuid,
    action: row.action,
    status: row.status as AuditLogStatus,
    details: parseJsonObject(row.detailsJson),
    createdAt: row.createdAt,
  };
}

export interface AuditRepository {
  log(input: CreateAuditLogInput): Promise<AuditLogRecord>;
  listByGuild(guildId: string, limit?: number): Promise<AuditLogRecord[]>;
  listByUser(discordUserId: string, limit?: number): Promise<AuditLogRecord[]>;
  listByServer(serverUuid: string, limit?: number): Promise<AuditLogRecord[]>;
}

export function createAuditRepository(driver: DbDriver): AuditRepository {
  return {
    async log(input: CreateAuditLogInput): Promise<AuditLogRecord> {
      const values = {
        id: input.id ?? randomUUID(),
        guildId: input.guildId ?? null,
        channelId: input.channelId ?? null,
        discordUserId: input.discordUserId,
        panelUrl: normalizeOptionalPanelUrl(input.panelUrl),
        serverUuid: input.serverUuid ?? null,
        action: input.action,
        status: input.status ?? 'success',
        detailsJson: JSON.stringify(input.details ?? {}),
        createdAt: input.createdAt ?? Date.now(),
      };

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.auditLogs)
          .values(values)
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error('Failed to write audit log');
        return mapAuditLogRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.auditLogs)
        .values(values)
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to write audit log');
      return mapAuditLogRow(row);
    },

    async listByGuild(guildId: string, limit = 50): Promise<AuditLogRecord[]> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .select()
          .from(sqliteSchema.auditLogs)
          .where(eq(sqliteSchema.auditLogs.guildId, guildId))
          .orderBy(desc(sqliteSchema.auditLogs.createdAt))
          .limit(limit)
          .all();
        return rows.map(mapAuditLogRow);
      }

      const rows = await driver.db
        .select()
        .from(pgSchema.auditLogs)
        .where(eq(pgSchema.auditLogs.guildId, guildId))
        .orderBy(desc(pgSchema.auditLogs.createdAt))
        .limit(limit);
      return rows.map(mapAuditLogRow);
    },

    async listByUser(discordUserId: string, limit = 50): Promise<AuditLogRecord[]> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .select()
          .from(sqliteSchema.auditLogs)
          .where(eq(sqliteSchema.auditLogs.discordUserId, discordUserId))
          .orderBy(desc(sqliteSchema.auditLogs.createdAt))
          .limit(limit)
          .all();
        return rows.map(mapAuditLogRow);
      }

      const rows = await driver.db
        .select()
        .from(pgSchema.auditLogs)
        .where(eq(pgSchema.auditLogs.discordUserId, discordUserId))
        .orderBy(desc(pgSchema.auditLogs.createdAt))
        .limit(limit);
      return rows.map(mapAuditLogRow);
    },

    async listByServer(serverUuid: string, limit = 50): Promise<AuditLogRecord[]> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .select()
          .from(sqliteSchema.auditLogs)
          .where(eq(sqliteSchema.auditLogs.serverUuid, serverUuid))
          .orderBy(desc(sqliteSchema.auditLogs.createdAt))
          .limit(limit)
          .all();
        return rows.map(mapAuditLogRow);
      }

      const rows = await driver.db
        .select()
        .from(pgSchema.auditLogs)
        .where(eq(pgSchema.auditLogs.serverUuid, serverUuid))
        .orderBy(desc(pgSchema.auditLogs.createdAt))
        .limit(limit);
      return rows.map(mapAuditLogRow);
    },
  };
}
