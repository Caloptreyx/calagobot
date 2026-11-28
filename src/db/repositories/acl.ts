import { randomUUID } from 'node:crypto';
import { type SQL, and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { type DbDriver, normalizeOptionalPanelUrl } from '../driver.js';
import * as pgSchema from '../schema/pg.js';
import * as sqliteSchema from '../schema/sqlite.js';
import type {
  AclEffect,
  AclExplicitScopeTarget,
  AclRuleListFilters,
  AclRuleRecord,
  AclScopeContext,
  AclScopeFilter,
  AclScopeType,
  AclSubjectFilter,
  AclSubjectType,
  CreateAclRuleInput,
} from '../schema/types.js';

interface RawAclRuleRow {
  id: string;
  guildId: string;
  scopeType: string;
  scopeId: string | null;
  subjectType: string;
  subjectId: string;
  actionPattern: string;
  effect: string;
  priority: number;
  createdByDiscordId: string;
  note: string | null;
  createdAt: number;
}

function mapAclRuleRow(row: RawAclRuleRow): AclRuleRecord {
  return {
    id: row.id,
    guildId: row.guildId,
    scopeType: row.scopeType as AclScopeType,
    scopeId: row.scopeId,
    subjectType: row.subjectType as AclSubjectType,
    subjectId: row.subjectId,
    actionPattern: row.actionPattern,
    effect: row.effect as AclEffect,
    priority: row.priority,
    createdByDiscordId: row.createdByDiscordId,
    note: row.note,
    createdAt: row.createdAt,
  };
}

function normalizeScopeId(scopeType: AclScopeType, scopeId: string | null | undefined): string | null {
  if (scopeId == null) return null;
  return scopeType === 'panel' ? normalizeOptionalPanelUrl(scopeId) : scopeId;
}

interface NormalizedScopeTarget {
  scopeType: AclScopeType;
  scopeId: string | null;
  includeNullScopeId: boolean;
}

function isExplicitScopeArray(
  filter: AclScopeFilter,
): filter is ReadonlyArray<AclExplicitScopeTarget> {
  return Array.isArray(filter);
}

function isStringArray(filter: AclSubjectFilter): filter is readonly string[] {
  return Array.isArray(filter);
}

function normalizeScopeTargets(guildId: string, scopeFilters: AclScopeFilter): NormalizedScopeTarget[] {
  if (isExplicitScopeArray(scopeFilters)) {
    return scopeFilters.map((target) => ({
      scopeType: target.scopeType,
      scopeId: normalizeScopeId(target.scopeType, target.scopeId),
      includeNullScopeId: true,
    }));
  }

  const ctx: AclScopeContext = scopeFilters;
  const targets: NormalizedScopeTarget[] = [
    { scopeType: 'guild', scopeId: guildId, includeNullScopeId: true },
  ];
  if (ctx.channelId) {
    targets.push({ scopeType: 'channel', scopeId: ctx.channelId, includeNullScopeId: true });
  }
  if (ctx.serverUuid) {
    targets.push({ scopeType: 'server', scopeId: ctx.serverUuid, includeNullScopeId: true });
  }
  if (ctx.panelUrl) {
    const normalized = normalizeOptionalPanelUrl(ctx.panelUrl);
    if (normalized) {
      targets.push({ scopeType: 'panel', scopeId: normalized, includeNullScopeId: true });
    }
  }
  return targets;
}

function buildSqlScopeCondition(
  table: typeof sqliteSchema.aclRules | typeof pgSchema.aclRules,
  targets: readonly NormalizedScopeTarget[],
): SQL | null {
  const parts: SQL[] = [];
  for (const target of targets) {
    if (target.scopeId === null) {
      const cond = and(eq(table.scopeType, target.scopeType), isNull(table.scopeId));
      if (cond) parts.push(cond);
    } else if (target.includeNullScopeId) {
      const idOrNull = or(eq(table.scopeId, target.scopeId), isNull(table.scopeId));
      const cond = and(eq(table.scopeType, target.scopeType), idOrNull);
      if (cond) parts.push(cond);
    } else {
      const cond = and(eq(table.scopeType, target.scopeType), eq(table.scopeId, target.scopeId));
      if (cond) parts.push(cond);
    }
  }
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0] ?? null;
  return or(...parts) ?? null;
}

function buildSqlSubjectCondition(
  table: typeof sqliteSchema.aclRules | typeof pgSchema.aclRules,
  subjectIds: AclSubjectFilter,
): SQL | null {
  if (isStringArray(subjectIds)) {
    const uniqueIds = [...new Set(subjectIds.filter((s) => s.length > 0))];
    if (uniqueIds.length === 0) return null;
    return inArray(table.subjectId, uniqueIds);
  }

  const parts: SQL[] = [];
  if (subjectIds.userId) {
    const cond = and(eq(table.subjectType, 'user'), eq(table.subjectId, subjectIds.userId));
    if (cond) parts.push(cond);
  }
  if (subjectIds.roleIds && subjectIds.roleIds.length > 0) {
    const uniqueRoles = [...new Set(subjectIds.roleIds.filter((r) => r.length > 0))];
    if (uniqueRoles.length > 0) {
      const cond = and(eq(table.subjectType, 'role'), inArray(table.subjectId, uniqueRoles));
      if (cond) parts.push(cond);
    }
  }

  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0] ?? null;
  return or(...parts) ?? null;
}

export interface AclRepository {
  createRule(input: CreateAclRuleInput): Promise<AclRuleRecord>;
  deleteRule(id: string, guildId: string): Promise<boolean>;
  listRules(guildId: string, filters?: AclRuleListFilters): Promise<AclRuleRecord[]>;
  findMatchingRules(
    guildId: string,
    scopeFilters: AclScopeFilter,
    subjectIds: AclSubjectFilter,
  ): Promise<AclRuleRecord[]>;
}

export function createAclRepository(driver: DbDriver): AclRepository {
  return {
    async createRule(input: CreateAclRuleInput): Promise<AclRuleRecord> {
      const now = Date.now();
      const values = {
        id: input.id ?? randomUUID(),
        guildId: input.guildId,
        scopeType: input.scopeType,
        scopeId: normalizeScopeId(input.scopeType, input.scopeId),
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        actionPattern: input.actionPattern,
        effect: input.effect,
        priority: input.priority ?? 0,
        createdByDiscordId: input.createdByDiscordId,
        note: input.note ?? null,
        createdAt: now,
      };

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .insert(sqliteSchema.aclRules)
          .values(values)
          .returning()
          .all();
        const row = rows[0];
        if (!row) throw new Error('Failed to create ACL rule');
        return mapAclRuleRow(row);
      }

      const rows = await driver.db
        .insert(pgSchema.aclRules)
        .values(values)
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to create ACL rule');
      return mapAclRuleRow(row);
    },

    async deleteRule(id: string, guildId: string): Promise<boolean> {
      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .delete(sqliteSchema.aclRules)
          .where(
            and(
              eq(sqliteSchema.aclRules.id, id),
              eq(sqliteSchema.aclRules.guildId, guildId),
            ),
          )
          .returning({ id: sqliteSchema.aclRules.id })
          .all();
        return rows.length > 0;
      }

      const rows = await driver.db
        .delete(pgSchema.aclRules)
        .where(
          and(
            eq(pgSchema.aclRules.id, id),
            eq(pgSchema.aclRules.guildId, guildId),
          ),
        )
        .returning({ id: pgSchema.aclRules.id });
      return rows.length > 0;
    },

    async listRules(guildId: string, filters?: AclRuleListFilters): Promise<AclRuleRecord[]> {
      const table = driver.dialect === 'sqlite' ? sqliteSchema.aclRules : pgSchema.aclRules;
      const conditions: SQL[] = [eq(table.guildId, guildId)];

      if (filters?.scopeType !== undefined) {
        conditions.push(eq(table.scopeType, filters.scopeType));
      }
      if (filters?.scopeId !== undefined) {
        if (filters.scopeId === null) {
          conditions.push(isNull(table.scopeId));
        } else {
          const normalized =
            filters.scopeType === 'panel'
              ? (normalizeOptionalPanelUrl(filters.scopeId) ?? filters.scopeId)
              : filters.scopeId;
          conditions.push(eq(table.scopeId, normalized));
        }
      }
      if (filters?.subjectType !== undefined) {
        conditions.push(eq(table.subjectType, filters.subjectType));
      }
      if (filters?.subjectId !== undefined) {
        conditions.push(eq(table.subjectId, filters.subjectId));
      }
      if (filters?.effect !== undefined) {
        conditions.push(eq(table.effect, filters.effect));
      }

      const whereClause = and(...conditions);

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .select()
          .from(sqliteSchema.aclRules)
          .where(whereClause)
          .orderBy(desc(sqliteSchema.aclRules.priority), asc(sqliteSchema.aclRules.createdAt))
          .all();
        return rows.map(mapAclRuleRow);
      }

      const rows = await driver.db
        .select()
        .from(pgSchema.aclRules)
        .where(whereClause)
        .orderBy(desc(pgSchema.aclRules.priority), asc(pgSchema.aclRules.createdAt));
      return rows.map(mapAclRuleRow);
    },

    async findMatchingRules(
      guildId: string,
      scopeFilters: AclScopeFilter,
      subjectIds: AclSubjectFilter,
    ): Promise<AclRuleRecord[]> {
      const targets = normalizeScopeTargets(guildId, scopeFilters);
      const table = driver.dialect === 'sqlite' ? sqliteSchema.aclRules : pgSchema.aclRules;

      const scopeCondition = buildSqlScopeCondition(table, targets);
      const subjectCondition = buildSqlSubjectCondition(table, subjectIds);
      if (!scopeCondition || !subjectCondition) {
        return [];
      }

      const whereClause = and(eq(table.guildId, guildId), scopeCondition, subjectCondition);

      if (driver.dialect === 'sqlite') {
        const rows = driver.db
          .select()
          .from(sqliteSchema.aclRules)
          .where(whereClause)
          .orderBy(desc(sqliteSchema.aclRules.priority), asc(sqliteSchema.aclRules.createdAt))
          .all();
        return rows.map(mapAclRuleRow);
      }

      const rows = await driver.db
        .select()
        .from(pgSchema.aclRules)
        .where(whereClause)
        .orderBy(desc(pgSchema.aclRules.priority), asc(pgSchema.aclRules.createdAt));
      return rows.map(mapAclRuleRow);
    },
  };
}
