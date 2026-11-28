import type {
  AuditLogRecord,
  AuditLogStatus,
  CreateAuditLogInput,
  Repositories,
} from '../db/index.js';
import { Logger, redactValue, logger as rootLogger } from '../lib/logger.js';
import type { AccessRequest, AccessResult } from './engine.js';

export interface AuditEvent {
  guildId: string;
  auditChannelId: string;
  entry: AuditLogRecord;
}

export type AuditEmitHook = (
  guildId: string,
  auditChannelId: string,
  entry: AuditLogRecord,
) => Promise<void>;

export interface AuditServiceOptions {
  repos: Pick<Repositories, 'audit' | 'guilds'>;
  onAuditEmit?: AuditEmitHook;
  logger?: Logger;
}

function sanitizeDetails(details: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!details) return {};
  const redacted = redactValue(details);
  if (redacted && typeof redacted === 'object' && !Array.isArray(redacted)) {
    return redacted as Record<string, unknown>;
  }
  return {};
}

export class AuditService {
  private readonly repos: Pick<Repositories, 'audit' | 'guilds'>;
  private onAuditEmit?: AuditEmitHook;
  private readonly logger: Logger;

  constructor(options: AuditServiceOptions) {
    this.repos = options.repos;
    this.onAuditEmit = options.onAuditEmit;
    this.logger = (options.logger ?? rootLogger).child('audit');
  }

  setOnAuditEmit(hook: AuditEmitHook | undefined): void {
    this.onAuditEmit = hook;
  }

  /**
   * Persists a redacted audit entry to `audit_logs` and optionally dispatches it
   * to the guild's configured Discord audit channel.
   * Never throws into the caller's command execution path.
   */
  async log(input: CreateAuditLogInput): Promise<AuditLogRecord | null> {
    const safeInput: CreateAuditLogInput = {
      ...input,
      status: input.status ?? ('success' satisfies AuditLogStatus),
      details: sanitizeDetails(input.details),
    };

    let entry: AuditLogRecord;
    try {
      entry = await this.repos.audit.log(safeInput);
    } catch (err) {
      this.logger.error('Failed to persist audit log entry', {
        guildId: input.guildId ?? null,
        discordUserId: input.discordUserId,
        action: input.action,
        error: err,
      });
      return null;
    }

    if (this.onAuditEmit && entry.guildId) {
      try {
        const guild = await this.repos.guilds.get(entry.guildId);
        if (guild?.auditChannelId) {
          await this.onAuditEmit(entry.guildId, guild.auditChannelId, entry);
        }
      } catch (err) {
        this.logger.error('Failed to dispatch audit event to Discord channel', {
          auditId: entry.id,
          guildId: entry.guildId,
          action: entry.action,
          error: err,
        });
      }
    }

    return entry;
  }

  /**
   * Alias for `log()` for ergonomic structured recording.
   */
  async record(input: CreateAuditLogInput): Promise<AuditLogRecord | null> {
    return this.log(input);
  }

  /**
   * Convenience helper to record an ACL/authorization denial.
   */
  async logAccessDenied<TClient = unknown>(
    req: AccessRequest,
    denial: Extract<AccessResult<TClient>, { allowed: false }>,
  ): Promise<AuditLogRecord | null> {
    return this.log({
      guildId: req.subject.guildId,
      channelId: req.subject.channelId,
      discordUserId: req.subject.discordUserId,
      panelUrl: denial.panelUrl ?? req.panelUrlOverride ?? null,
      serverUuid: req.serverUuid ?? null,
      action: req.capability,
      status: 'denied',
      details: {
        reason: denial.reason,
        ...(denial.matchedRuleId ? { matchedRuleId: denial.matchedRuleId } : {}),
        ...(denial.missingPermissions ? { missingPermissions: denial.missingPermissions } : {}),
        ...(req.panelId ? { panelId: req.panelId } : {}),
      },
    });
  }

  async listByGuild(guildId: string, limit?: number): Promise<AuditLogRecord[]> {
    return this.repos.audit.listByGuild(guildId, limit);
  }

  async listByUser(discordUserId: string, limit?: number): Promise<AuditLogRecord[]> {
    return this.repos.audit.listByUser(discordUserId, limit);
  }

  async listByServer(serverUuid: string, limit?: number): Promise<AuditLogRecord[]> {
    return this.repos.audit.listByServer(serverUuid, limit);
  }
}
