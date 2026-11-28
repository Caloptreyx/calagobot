import type Database from 'better-sqlite3';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type postgres from 'postgres';
import type { PgSchema } from './schema/pg.js';
import type { SqliteSchema } from './schema/sqlite.js';

export type DbDialect = 'sqlite' | 'pg';

export type SqliteDrizzleDb = BetterSQLite3Database<SqliteSchema>;
export type PgDrizzleDb = PostgresJsDatabase<PgSchema>;

export type DbDriver =
  | {
      dialect: 'sqlite';
      db: SqliteDrizzleDb;
      client: Database.Database;
    }
  | {
      dialect: 'pg';
      db: PgDrizzleDb;
      client: postgres.Sql;
    };

export function normalizePanelUrl(panelUrl: string): string {
  return panelUrl.trim().replace(/\/+$/, '');
}

export function normalizeOptionalPanelUrl(panelUrl: string | null | undefined): string | null {
  if (panelUrl == null) return null;
  const trimmed = normalizePanelUrl(panelUrl);
  return trimmed.length > 0 ? trimmed : null;
}

export function parseJsonStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

export function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}
