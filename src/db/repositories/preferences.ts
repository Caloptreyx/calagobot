import { eq } from 'drizzle-orm';
import { type DbDriver, normalizeOptionalPanelUrl } from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type {
  GraphTimeframe,
  UpsertUserPreferencesPatch,
  UserPreferencesRecord,
} from '../schema/types.js';

interface RawUserPreferencesRow {
  discordUserId: string;
  locale: string | null;
  defaultPanelUrl: string | null;
  graphTimeframe: string;
  compactMode: boolean;
  ephemeralDefault: boolean;
  updatedAt: number;
}

function mapPreferencesRow(row: RawUserPreferencesRow): UserPreferencesRecord {
  return {
    discordUserId: row.discordUserId,
    locale: row.locale,
    defaultPanelUrl: row.defaultPanelUrl,
    graphTimeframe: row.graphTimeframe as GraphTimeframe,
    compactMode: row.compactMode,
    ephemeralDefault: row.ephemeralDefault,
    updatedAt: row.updatedAt,
  };
}

export interface PreferencesRepository {
  get(discordUserId: string): Promise<UserPreferencesRecord | null>;
  upsert(discordUserId: string, patch: UpsertUserPreferencesPatch): Promise<UserPreferencesRecord>;
  setLocale(discordUserId: string, locale: string | null): Promise<UserPreferencesRecord>;
}

export function createPreferencesRepository(driver: DbDriver): PreferencesRepository {
  const repo: PreferencesRepository = {
    async get(discordUserId: string): Promise<UserPreferencesRecord | null> {
      if (driver.dialect === 'sqlite') {
        const row = driver.db
          .select()
          .from(sqliteSchema.userPreferences)
          .where(eq(sqliteSchema.userPreferences.discordUserId, discordUserId))
          .get();
        return row ? mapPreferencesRow(row) : null;
      }
      const rows = await driver.db
        .select()
        .from(pgSchema.userPreferences)
        .where(eq(pgSchema.userPreferences.discordUserId, discordUserId))
        .limit(1);
      const row = rows[0];
      return row ? mapPreferencesRow(row) : null;
    },

    async upsert(
      discordUserId: string,
      patch: UpsertUserPreferencesPatch,
    ): Promise<UserPreferencesRecord> {
      const now = Date.now();
      const normalizedPanel =
        patch.defaultPanelUrl !== undefined
          ? normalizeOptionalPanelUrl(patch.defaultPanelUrl)
          : undefined;

      const insertValues = {
        discordUserId,
        locale: patch.locale ?? null,
        defaultPanelUrl: normalizedPanel ?? null,
        graphTimeframe: patch.graphTimeframe ?? '1h',
        compactMode: patch.compactMode ?? false,
        ephemeralDefault: patch.ephemeralDefault ?? true,
        updatedAt: now,
      };

      const updateSet: Partial<Omit<typeof insertValues, 'discordUserId'>> = { updatedAt: now };
      if (patch.locale !== undefined) updateSet.locale = patch.locale;
      if (normalizedPanel !== undefined) updateSet.defaultPanelUrl = normalizedPanel;
      if (patch.graphTimeframe !== undefined) updateSet.graphTimeframe = patch.graphTimeframe;
      if (patch.compactMode !== undefined) updateSet.compactMode = patch.compactMode;
      if (patch.ephemeralDefault !== undefined) updateSet.ephemeralDefault = patch.ephemeralDefault;

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.userPreferences)
          .values(insertValues)
          .onConflictDoUpdate({
            target: sqliteSchema.userPreferences.discordUserId,
            set: updateSet,
          })
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error(`Failed to upsert preferences for ${discordUserId}`);
        return mapPreferencesRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.userPreferences)
        .values(insertValues)
        .onConflictDoUpdate({
          target: pgSchema.userPreferences.discordUserId,
          set: updateSet,
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error(`Failed to upsert preferences for ${discordUserId}`);
      return mapPreferencesRow(row);
    },

    async setLocale(discordUserId: string, locale: string | null): Promise<UserPreferencesRecord> {
      return repo.upsert(discordUserId, { locale });
    },
  };

  return repo;
}
