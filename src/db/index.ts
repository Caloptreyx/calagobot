import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { DbDialect, DbDriver } from './driver.js';
import { runMigrations } from './migrate.js';
import { type Repositories, createRepositories } from './repositories/index.js';
import { pgSchema } from './schema/pg.js';
import { sqliteSchema } from './schema/sqlite.js';

export type { DbDialect } from './driver.js';
export type {
  AclRepository,
  AuditRepository,
  AuthStatesRepository,
  GuildsRepository,
  OidcRepository,
  PanelsRepository,
  PreferencesRepository,
  Repositories,
  SystemKvRepository,
  UserAccountsRepository,
} from './repositories/index.js';
export * from './schema/types.js';

export interface CalagobotDatabase {
  dialect: DbDialect;
  repos: Repositories;
  close(): Promise<void>;
  raw: unknown;
}

function isPostgresUrl(databaseUrl: string): boolean {
  return databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://');
}

function resolveSqlitePath(databaseUrl: string): string {
  const trimmed = databaseUrl.trim();
  const stripped = trimmed.startsWith('sqlite:') ? trimmed.slice('sqlite:'.length) : trimmed;
  return stripped.length > 0 ? stripped : ':memory:';
}

export async function createDatabase(databaseUrl: string): Promise<CalagobotDatabase> {
  if (isPostgresUrl(databaseUrl)) {
    const client = postgres(databaseUrl, {
      onnotice: false,
    });
    try {
      await runMigrations({ dialect: 'pg', client });
    } catch (err) {
      await client.end({ timeout: 5 });
      throw err;
    }

    const db = drizzlePg(client, { schema: pgSchema });
    const driver: DbDriver = { dialect: 'pg', db, client };
    const repos = createRepositories(driver);

    return {
      dialect: 'pg',
      repos,
      async close(): Promise<void> {
        await client.end({ timeout: 5 });
      },
      raw: client,
    };
  }

  const sqlitePath = resolveSqlitePath(databaseUrl);
  const isMemory = sqlitePath === ':memory:' || sqlitePath.startsWith('file::memory:');
  if (!isMemory && !sqlitePath.startsWith('file:')) {
    mkdirSync(dirname(sqlitePath), { recursive: true });
  }

  const client = new Database(sqlitePath);
  try {
    if (!isMemory) {
      client.pragma('journal_mode = WAL');
    }
    client.pragma('foreign_keys = ON');
    client.pragma('busy_timeout = 5000');

    await runMigrations({ dialect: 'sqlite', client });
  } catch (err) {
    client.close();
    throw err;
  }

  const db = drizzleSqlite(client, { schema: sqliteSchema });
  const driver: DbDriver = { dialect: 'sqlite', db, client };
  const repos = createRepositories(driver);

  return {
    dialect: 'sqlite',
    repos,
    async close(): Promise<void> {
      client.close();
    },
    raw: client,
  };
}
