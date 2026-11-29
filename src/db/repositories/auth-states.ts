import { and, desc, eq, gt, inArray, lte } from 'drizzle-orm';
import {
  type DbDriver,
  normalizeOptionalPanelUrl,
  parseJsonObject,
} from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type {
  AuthStateFlowType,
  AuthStateRecord,
  CreateAuthStateInput,
} from '../schema/types.js';

interface RawAuthStateRow {
  nonce: string;
  flowType: string;
  discordUserId: string | null;
  guildId: string | null;
  channelId: string | null;
  panelUrl: string | null;
  interactionToken: string | null;
  payloadJson: string;
  expiresAt: number;
  createdAt: number;
}

function mapAuthStateRow(row: RawAuthStateRow): AuthStateRecord {
  return {
    nonce: row.nonce,
    flowType: row.flowType as AuthStateFlowType,
    discordUserId: row.discordUserId,
    guildId: row.guildId,
    channelId: row.channelId,
    panelUrl: row.panelUrl,
    interactionToken: row.interactionToken,
    payload: parseJsonObject(row.payloadJson),
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

export interface AuthStatesRepository {
  create(input: CreateAuthStateInput): Promise<AuthStateRecord>;
  /**
   * Non-destructively reads an unexpired auth state by `nonce`.
   */
  get(nonce: string, now?: number): Promise<AuthStateRecord | null>;
  /**
   * Atomically fetches and deletes the auth state for `nonce`.
   * Returns `null` if missing or expired (expired rows are also cleaned up).
   */
  consume(nonce: string, now?: number): Promise<AuthStateRecord | null>;
  /**
   * Returns the newest unexpired auth state for a Discord user (optionally filtered by flowType).
   */
  findActiveByDiscordUser(
    discordUserId: string,
    flowTypes?: AuthStateFlowType[],
    now?: number,
  ): Promise<AuthStateRecord | null>;
  /**
   * Deletes all auth states for a Discord user (optionally filtered by flowType).
   */
  deleteByDiscordUser(discordUserId: string, flowTypes?: AuthStateFlowType[]): Promise<number>;
  pruneExpired(now?: number): Promise<number>;
}

export function createAuthStatesRepository(driver: DbDriver): AuthStatesRepository {
  return {
    async create(input: CreateAuthStateInput): Promise<AuthStateRecord> {
      const now = Date.now();
      const values = {
        nonce: input.nonce,
        flowType: input.flowType,
        discordUserId: input.discordUserId ?? null,
        guildId: input.guildId ?? null,
        channelId: input.channelId ?? null,
        panelUrl: normalizeOptionalPanelUrl(input.panelUrl),
        interactionToken: input.interactionToken ?? null,
        payloadJson: JSON.stringify(input.payload ?? {}),
        expiresAt: input.expiresAt,
        createdAt: now,
      };

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.authStates)
          .values(values)
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error('Failed to insert auth state');
        return mapAuthStateRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.authStates)
        .values(values)
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to insert auth state');
      return mapAuthStateRow(row);
    },

    async get(nonce: string, now = Date.now()): Promise<AuthStateRecord | null> {
      let row: RawAuthStateRow | undefined;
      if (driver.dialect === 'sqlite') {
        row = driver.db
          .select()
          .from(sqliteSchema.authStates)
          .where(eq(sqliteSchema.authStates.nonce, nonce))
          .get();
      } else {
        const rows = await driver.db
          .select()
          .from(pgSchema.authStates)
          .where(eq(pgSchema.authStates.nonce, nonce));
        row = rows[0];
      }
      if (!row || row.expiresAt <= now) {
        return null;
      }
      return mapAuthStateRow(row);
    },

    async consume(nonce: string, now = Date.now()): Promise<AuthStateRecord | null> {
      let deleted: RawAuthStateRow | undefined;
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.authStates)
          .where(eq(sqliteSchema.authStates.nonce, nonce))
          .returning()
          .all();
        deleted = rows[0];
      } else {
        const rows = await driver.db
          .delete(pgSchema.authStates)
          .where(eq(pgSchema.authStates.nonce, nonce))
          .returning();
        deleted = rows[0];
      }

      if (!deleted || deleted.expiresAt <= now) {
        return null;
      }
      return mapAuthStateRow(deleted);
    },

    async findActiveByDiscordUser(
      discordUserId: string,
      flowTypes?: AuthStateFlowType[],
      now = Date.now(),
    ): Promise<AuthStateRecord | null> {
      let row: RawAuthStateRow | undefined;
      if (driver.dialect === 'sqlite') {
        const cond = flowTypes?.length
          ? and(
              eq(sqliteSchema.authStates.discordUserId, discordUserId),
              gt(sqliteSchema.authStates.expiresAt, now),
              inArray(sqliteSchema.authStates.flowType, flowTypes),
            )
          : and(
              eq(sqliteSchema.authStates.discordUserId, discordUserId),
              gt(sqliteSchema.authStates.expiresAt, now),
            );
        row = driver.db
          .select()
          .from(sqliteSchema.authStates)
          .where(cond)
          .orderBy(desc(sqliteSchema.authStates.createdAt))
          .limit(1)
          .get();
      } else {
        const cond = flowTypes?.length
          ? and(
              eq(pgSchema.authStates.discordUserId, discordUserId),
              gt(pgSchema.authStates.expiresAt, now),
              inArray(pgSchema.authStates.flowType, flowTypes),
            )
          : and(
              eq(pgSchema.authStates.discordUserId, discordUserId),
              gt(pgSchema.authStates.expiresAt, now),
            );
        const rows = await driver.db
          .select()
          .from(pgSchema.authStates)
          .where(cond)
          .orderBy(desc(pgSchema.authStates.createdAt))
          .limit(1);
        row = rows[0];
      }
      return row ? mapAuthStateRow(row) : null;
    },

    async deleteByDiscordUser(
      discordUserId: string,
      flowTypes?: AuthStateFlowType[],
    ): Promise<number> {
      if (driver.dialect === 'sqlite') {
        const cond = flowTypes?.length
          ? and(
              eq(sqliteSchema.authStates.discordUserId, discordUserId),
              inArray(sqliteSchema.authStates.flowType, flowTypes),
            )
          : eq(sqliteSchema.authStates.discordUserId, discordUserId);
        const rows = driver.db
          .delete(sqliteSchema.authStates)
          .where(cond)
          .returning({ nonce: sqliteSchema.authStates.nonce })
          .all();
        return rows.length;
      }
      const cond = flowTypes?.length
        ? and(
            eq(pgSchema.authStates.discordUserId, discordUserId),
            inArray(pgSchema.authStates.flowType, flowTypes),
          )
        : eq(pgSchema.authStates.discordUserId, discordUserId);
      const rows = await driver.db
        .delete(pgSchema.authStates)
        .where(cond)
        .returning({ nonce: pgSchema.authStates.nonce });
      return rows.length;
    },

    async pruneExpired(now = Date.now()): Promise<number> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.authStates)
          .where(lte(sqliteSchema.authStates.expiresAt, now))
          .returning({ nonce: sqliteSchema.authStates.nonce })
          .all();
        return rows.length;
      }
      const rows = await driver.db
        .delete(pgSchema.authStates)
        .where(lte(pgSchema.authStates.expiresAt, now))
        .returning({ nonce: pgSchema.authStates.nonce });
      return rows.length;
    },
  };
}
