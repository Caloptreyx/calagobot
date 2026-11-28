import { eq } from 'drizzle-orm';
import type { DbDriver } from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type { SystemKvRecord } from '../schema/types.js';

export interface SystemKvRepository {
  get(key: string): Promise<SystemKvRecord | null>;
  set(key: string, value: string): Promise<SystemKvRecord>;
  delete(key: string): Promise<boolean>;
}

export function createSystemKvRepository(driver: DbDriver): SystemKvRepository {
  return {
    async get(key: string): Promise<SystemKvRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.systemKv)
          .where(eq(sqliteSchema.systemKv.key, key))
          .get();
        return row ?? null;
      }

      const rows = await driver.db
        .select()
        .from(pgSchema.systemKv)
        .where(eq(pgSchema.systemKv.key, key))
        .limit(1);
      return rows[0] ?? null;
    },

    async set(key: string, value: string): Promise<SystemKvRecord> {
      const updatedAt = Date.now();
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.systemKv)
          .values({ key, value, updatedAt })
          .onConflictDoUpdate({
            target: sqliteSchema.systemKv.key,
            set: { value, updatedAt },
          })
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error(`Failed to set system_kv key "${key}"`);
        return row;
      }

      const rows = await driver.db
        .insert(pgSchema.systemKv)
        .values({ key, value, updatedAt })
        .onConflictDoUpdate({
          target: pgSchema.systemKv.key,
          set: { value, updatedAt },
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error(`Failed to set system_kv key "${key}"`);
      return row;
    },

    async delete(key: string): Promise<boolean> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.systemKv)
          .where(eq(sqliteSchema.systemKv.key, key))
          .returning({ key: sqliteSchema.systemKv.key })
          .all();
        return rows.length > 0;
      }

      const rows = await driver.db
        .delete(pgSchema.systemKv)
        .where(eq(pgSchema.systemKv.key, key))
        .returning({ key: pgSchema.systemKv.key });
      return rows.length > 0;
    },
  };
}
