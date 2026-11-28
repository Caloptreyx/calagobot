import { findMissingPermissions } from '../calagopus/permissions.js';
import type { AdminApiUser } from '../calagopus/types.js';
import type {
  AclExplicitScopeTarget,
  AclRuleRecord,
  GuildAuthMode,
  GuildRecord,
  Repositories,
  UserAccountRecord,
} from '../db/index.js';
import { decryptSecret } from '../lib/crypto.js';
import { Logger, logger as rootLogger } from '../lib/logger.js';
import {
  BOT_CAPABILITIES,
  type BotCapability,
  CAPABILITY_REQUIREMENTS,
  matchesActionPattern,
  requiresCalagopusAuth,
} from './capabilities.js';

export const API_KEY_ENCRYPTION_CONTEXT = 'calagobot:api-key:v1';
export const ADMIN_API_KEY_ENCRYPTION_CONTEXT = 'calagobot:admin-api-key:v1';

const DEFAULT_OAUTH_VERIFY_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_OAUTH_USER_CACHE_TTL_MS = 60 * 1000;
const MAX_OAUTH_USER_CACHE_ENTRIES = 2000;

export interface CalagopusClientFactoryParams {
  baseUrl: string;
  apiKey: string;
  impersonateUserUuid?: string;
}

export interface CalagopusClientFactory<TClient = unknown> {
  createClient(params: CalagopusClientFactoryParams): TClient;
}

export interface OAuthLinkCheckContext<TClient = unknown> {
  panelUrl: string;
  oauthProviderUuid: string;
  discordUserId: string;
  account: UserAccountRecord;
  client: TClient;
  adminClient?: TClient;
}

export type OAuthLinkChecker<TClient = unknown> = (
  ctx: OAuthLinkCheckContext<TClient>,
) => Promise<boolean>;

export interface OAuthUserLookupContext<TClient = unknown> {
  panelUrl: string;
  oauthProviderUuid: string;
  discordUserId: string;
  adminClient: TClient;
}

export type OAuthUserLookup<TClient = unknown> = (
  ctx: OAuthUserLookupContext<TClient>,
) => Promise<AdminApiUser | null>;

export interface AccessSubject {
  discordUserId: string;
  guildId: string | null;
  channelId: string | null;
  roleIds: readonly string[];
  isDiscordGuildAdmin: boolean;
}

export interface AccessRequest {
  subject: AccessSubject;
  capability: BotCapability;
  panelUrlOverride?: string;
  serverUuid?: string;
  panelId?: string;
  panelOwnerDiscordId?: string;
  /** Optional per-server permission list (e.g. `server.is_owner ? ['*'] : server.permissions`) for Layer 3 verification. */
  serverPermissions?: readonly string[];
}

export type AccessDenialReason =
  | 'panel_not_configured'
  | 'not_linked'
  | 'oauth_link_required'
  | 'oauth_user_not_found'
  | 'account_suspended_or_frozen'
  | 'missing_panel_scopes'
  | 'missing_server_permissions'
  | 'acl_denied'
  | 'discord_admin_required'
  | 'admin_key_not_configured';

export interface PermissionScopeSet {
  user: string[];
  server: string[];
  admin: string[];
}

export type AccessResult<TClient = unknown> =
  | {
      allowed: true;
      panelUrl: string;
      authMode: GuildAuthMode;
      client: TClient;
      account: UserAccountRecord | null;
      calagopusUserUuid: string;
      calagopusUsername: string;
      isDelegatedPanelAccess: boolean;
      impersonated: boolean;
      grantedPermissions: PermissionScopeSet;
    }
  | {
      allowed: false;
      reason: AccessDenialReason;
      panelUrl?: string;
      oauthProviderUuid?: string | null;
      missingPermissions?: PermissionScopeSet;
      keyStart?: string;
      matchedRuleId?: string;
    };

export interface DiscordRuleScope {
  panelUrl?: string | null;
  serverUuid?: string | null;
  panelId?: string | null;
  panelOwnerDiscordId?: string | null;
}

export interface DiscordRuleEvaluation {
  allowed: boolean;
  effect: 'allow' | 'deny' | 'neutral';
  denialReason?: 'acl_denied' | 'discord_admin_required';
  matchedRuleId?: string;
  matchedRules: AclRuleRecord[];
  delegatedAllowed: boolean;
}

export type LocalAccessResult =
  | {
      allowed: true;
      effect: 'allow' | 'neutral';
      matchedRuleId?: string;
      panelUrl: string | null;
    }
  | {
      allowed: false;
      reason: 'acl_denied' | 'discord_admin_required';
      matchedRuleId?: string;
      panelUrl: string | null;
    };

export interface CapabilityAccessSummary {
  capability: BotCapability;
  allowed: boolean;
  reason?: AccessDenialReason;
  discordEffect: 'allow' | 'deny' | 'neutral';
  matchedRuleId?: string;
  missingPermissions?: PermissionScopeSet;
  delegated: boolean;
}

export interface EffectiveAccessReport {
  guildId: string | null;
  panelUrl: string | null;
  authMode: GuildAuthMode;
  subject: AccessSubject;
  serverUuid: string | null;
  accountLinked: boolean;
  oauthVerified: boolean;
  calagopusUserUuid: string | null;
  calagopusUsername: string | null;
  isCalagopusAdmin: boolean;
  impersonated: boolean;
  matchingRules: AclRuleRecord[];
  capabilities: Record<BotCapability, CapabilityAccessSummary>;
  allowedCapabilities: BotCapability[];
  deniedCapabilities: BotCapability[];
}

export interface AclEngineOptions<TClient = unknown> {
  repos: Pick<Repositories, 'guilds' | 'userAccounts' | 'acl'>;
  encryptionKey: string;
  clientFactory: CalagopusClientFactory<TClient>;
  defaultPanelUrl?: string | null;
  defaultOAuthProviderUuid?: string | null;
  oauthLinkChecker?: OAuthLinkChecker<TClient>;
  lookupOAuthUser?: OAuthUserLookup<TClient>;
  oauthVerifyCacheTtlMs?: number;
  oauthUserCacheTtlMs?: number;
  now?: () => number;
  logger?: Logger;
}

interface CachedOAuthUser {
  user: AdminApiUser;
  expiresAt: number;
}

function normalizePanelUrl(url: string | null | undefined): string | null {
  if (url == null) return null;
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : null;
}

function emptyPermissions(): PermissionScopeSet {
  return { user: [], server: [], admin: [] };
}

function cappedPermissionsForCapability(capability: BotCapability): PermissionScopeSet {
  const reqs = CAPABILITY_REQUIREMENTS[capability];
  return {
    user: reqs.user ? [...reqs.user] : [],
    server: reqs.server ? [...reqs.server] : [],
    admin: reqs.admin ? [...reqs.admin] : [],
  };
}

function buildScopeTargets(
  guildId: string,
  scope: { channelId?: string | null; serverUuid?: string | null; panelUrl?: string | null; panelId?: string | null },
): AclExplicitScopeTarget[] {
  const targets: AclExplicitScopeTarget[] = [{ scopeType: 'guild', scopeId: guildId }];
  if (scope.channelId) {
    targets.push({ scopeType: 'channel', scopeId: scope.channelId });
  }
  if (scope.serverUuid) {
    targets.push({ scopeType: 'server', scopeId: scope.serverUuid });
  }
  const normalizedPanelUrl = normalizePanelUrl(scope.panelUrl);
  if (normalizedPanelUrl) {
    targets.push({ scopeType: 'panel', scopeId: normalizedPanelUrl });
  }
  if (scope.panelId && scope.panelId !== normalizedPanelUrl) {
    targets.push({ scopeType: 'panel', scopeId: scope.panelId });
  }
  return targets;
}

/**
 * Deterministic rule resolution:
 * 1. Filter rules to those whose `actionPattern` matches `capability`.
 * 2. Order by `priority DESC, createdAt ASC`.
 * 3. Inspect all rules at the highest matching priority:
 *    - If ANY rule at that highest priority has `effect === 'deny'`, explicit `deny` wins.
 *    - Otherwise, the earliest highest-priority `allow` rule wins.
 * 4. With 0 matching rules, effect is `'neutral'`:
 *    - For `requiresDiscordAdmin` capabilities, allowed iff `subject.isDiscordGuildAdmin`.
 *    - For all other capabilities, neutral defers to the user's Calagopus account.
 */
function resolveDiscordRuleDecision(
  candidateRules: readonly AclRuleRecord[],
  capability: BotCapability,
  subject: AccessSubject,
  isSharedPanelRequest: boolean,
): DiscordRuleEvaluation {
  const matchedRules = candidateRules
    .filter((rule) => matchesActionPattern(rule.actionPattern, capability))
    .sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);

  if (matchedRules.length === 0) {
    const reqs = CAPABILITY_REQUIREMENTS[capability];
    if (reqs.requiresDiscordAdmin && !subject.isDiscordGuildAdmin) {
      return {
        allowed: false,
        effect: 'neutral',
        denialReason: 'discord_admin_required',
        matchedRules: [],
        delegatedAllowed: false,
      };
    }
    return {
      allowed: true,
      effect: 'neutral',
      matchedRules: [],
      delegatedAllowed: false,
    };
  }

  const topRule = matchedRules[0];
  if (!topRule) {
    return {
      allowed: true,
      effect: 'neutral',
      matchedRules: [],
      delegatedAllowed: false,
    };
  }

  const topPriority = topRule.priority;
  const topPriorityRules = matchedRules.filter((rule) => rule.priority === topPriority);
  const winningDeny = topPriorityRules.find((rule) => rule.effect === 'deny');

  if (winningDeny) {
    return {
      allowed: false,
      effect: 'deny',
      denialReason: 'acl_denied',
      matchedRuleId: winningDeny.id,
      matchedRules,
      delegatedAllowed: false,
    };
  }

  const winningAllow = topPriorityRules[0] ?? topRule;
  return {
    allowed: true,
    effect: 'allow',
    matchedRuleId: winningAllow.id,
    matchedRules,
    delegatedAllowed: isSharedPanelRequest,
  };
}

export class AclEngine<TClient = unknown> {
  private readonly repos: Pick<Repositories, 'guilds' | 'userAccounts' | 'acl'>;
  private readonly encryptionKey: string;
  private readonly clientFactory: CalagopusClientFactory<TClient>;
  private readonly defaultPanelUrl: string | null;
  private readonly defaultOAuthProviderUuid: string | null;
  private readonly oauthLinkChecker?: OAuthLinkChecker<TClient>;
  private readonly lookupOAuthUserHook?: OAuthUserLookup<TClient>;
  private readonly oauthVerifyCacheTtlMs: number;
  private readonly oauthUserCacheTtlMs: number;
  private readonly now: () => number;
  private readonly log: Logger;
  private readonly oauthUserCache = new Map<string, CachedOAuthUser>();
  private readonly oauthVerifyCache = new Map<string, number>();

  constructor(options: AclEngineOptions<TClient>) {
    this.repos = options.repos;
    this.encryptionKey = options.encryptionKey;
    this.clientFactory = options.clientFactory;
    this.defaultPanelUrl = normalizePanelUrl(options.defaultPanelUrl);
    this.defaultOAuthProviderUuid = options.defaultOAuthProviderUuid ?? null;
    this.oauthLinkChecker = options.oauthLinkChecker;
    this.lookupOAuthUserHook = options.lookupOAuthUser;
    this.oauthVerifyCacheTtlMs = options.oauthVerifyCacheTtlMs ?? DEFAULT_OAUTH_VERIFY_CACHE_TTL_MS;
    this.oauthUserCacheTtlMs = options.oauthUserCacheTtlMs ?? DEFAULT_OAUTH_USER_CACHE_TTL_MS;
    this.now = options.now ?? (() => Date.now());
    this.log = (options.logger ?? rootLogger).child('acl');
  }

  invalidateOAuthUserCache(discordUserId?: string, panelUrl?: string): void {
    if (!discordUserId && !panelUrl) {
      this.oauthUserCache.clear();
      this.oauthVerifyCache.clear();
      return;
    }
    const normalizedPanel = normalizePanelUrl(panelUrl);
    for (const key of this.oauthUserCache.keys()) {
      const [cachedPanel, , cachedUser] = key.split('\0');
      const matchesUser = !discordUserId || cachedUser === discordUserId;
      const matchesPanel = !normalizedPanel || cachedPanel === normalizedPanel;
      if (matchesUser && matchesPanel) {
        this.oauthUserCache.delete(key);
      }
    }
    for (const key of this.oauthVerifyCache.keys()) {
      const [cachedPanel, , cachedUser] = key.split('\0');
      const matchesUser = !discordUserId || cachedUser === discordUserId;
      const matchesPanel = !normalizedPanel || cachedPanel === normalizedPanel;
      if (matchesUser && matchesPanel) {
        this.oauthVerifyCache.delete(key);
      }
    }
  }

  /**
   * Evaluates Layer 1 (Discord guild admin + DB ACL rules) without requiring a Calagopus account.
   * Local commands (`/config`, `/acl`) can call this or `authorizeLocal()` before panel login.
   */
  async evaluateDiscordRules(
    subject: AccessSubject,
    capability: BotCapability,
    scope: DiscordRuleScope = {},
  ): Promise<DiscordRuleEvaluation> {
    const isSharedPanelRequest = Boolean(
      scope.panelId &&
        scope.panelOwnerDiscordId &&
        scope.panelOwnerDiscordId !== subject.discordUserId,
    );

    if (!subject.guildId) {
      return resolveDiscordRuleDecision([], capability, subject, isSharedPanelRequest);
    }

    const targets = buildScopeTargets(subject.guildId, {
      channelId: subject.channelId,
      serverUuid: scope.serverUuid,
      panelUrl: scope.panelUrl,
      panelId: scope.panelId,
    });

    const candidateRules = await this.repos.acl.findMatchingRules(subject.guildId, targets, {
      userId: subject.discordUserId,
      roleIds: subject.roleIds,
    });

    return resolveDiscordRuleDecision(candidateRules, capability, subject, isSharedPanelRequest);
  }

  /**
   * Authorizes local Discord-only capabilities (such as `config.manage` and `acl.manage`)
   * without requiring a panel URL or Calagopus login.
   */
  async authorizeLocal(
    req: Pick<AccessRequest, 'subject' | 'capability' | 'panelUrlOverride' | 'serverUuid' | 'panelId'>,
  ): Promise<LocalAccessResult> {
    const guild = req.subject.guildId ? await this.repos.guilds.get(req.subject.guildId) : null;
    const panelUrl =
      normalizePanelUrl(req.panelUrlOverride) ??
      normalizePanelUrl(guild?.panelUrl) ??
      this.defaultPanelUrl;

    const evalResult = await this.evaluateDiscordRules(req.subject, req.capability, {
      panelUrl,
      serverUuid: req.serverUuid,
      panelId: req.panelId,
    });

    if (!evalResult.allowed) {
      return {
        allowed: false,
        reason: evalResult.denialReason ?? 'acl_denied',
        ...(evalResult.matchedRuleId ? { matchedRuleId: evalResult.matchedRuleId } : {}),
        panelUrl,
      };
    }

    return {
      allowed: true,
      effect: evalResult.effect === 'allow' ? 'allow' : 'neutral',
      ...(evalResult.matchedRuleId ? { matchedRuleId: evalResult.matchedRuleId } : {}),
      panelUrl,
    };
  }

  /**
   * Runs the full 3-layer authorization pipeline and constructs an authenticated Calagopus client.
   */
  async authorize(req: AccessRequest): Promise<AccessResult<TClient>> {
    const guild = req.subject.guildId ? await this.repos.guilds.get(req.subject.guildId) : null;
    const panelUrl =
      normalizePanelUrl(req.panelUrlOverride) ??
      normalizePanelUrl(guild?.panelUrl) ??
      this.defaultPanelUrl;

    const needsCalagopus = requiresCalagopusAuth(req.capability);

    // For Calagopus-backed capabilities, verify panel configuration first.
    if (needsCalagopus && !panelUrl) {
      return { allowed: false, reason: 'panel_not_configured' };
    }

    // Layer 1: Discord Guild Admin & DB ACL rules
    const discordEval = await this.evaluateDiscordRules(req.subject, req.capability, {
      panelUrl,
      serverUuid: req.serverUuid,
      panelId: req.panelId,
      panelOwnerDiscordId: req.panelOwnerDiscordId,
    });

    if (!discordEval.allowed) {
      return {
        allowed: false,
        reason: discordEval.denialReason ?? 'acl_denied',
        ...(panelUrl ? { panelUrl } : {}),
        ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
      };
    }

    if (!panelUrl) {
      return { allowed: false, reason: 'panel_not_configured' };
    }

    const authMode: GuildAuthMode = guild?.authMode ?? 'consent_only';

    if (authMode === 'oauth_impersonate') {
      return this.authorizeOAuthImpersonate(req, guild, panelUrl, discordEval.delegatedAllowed);
    }

    return this.authorizeConsentMode(req, guild, panelUrl, authMode, discordEval.delegatedAllowed);
  }

  /**
   * Produces a comprehensive per-capability breakdown for `/acl check`.
   */
  async inspectEffectiveAccess(
    subject: AccessSubject,
    guildId: string | null = subject.guildId,
    serverUuid?: string,
    options?: {
      panelUrlOverride?: string;
      panelId?: string;
      panelOwnerDiscordId?: string;
      serverPermissions?: readonly string[];
    },
  ): Promise<EffectiveAccessReport> {
    const effectiveSubject: AccessSubject = {
      ...subject,
      guildId,
    };

    const guild = guildId ? await this.repos.guilds.get(guildId) : null;
    const panelUrl =
      normalizePanelUrl(options?.panelUrlOverride) ??
      normalizePanelUrl(guild?.panelUrl) ??
      this.defaultPanelUrl;
    const authMode: GuildAuthMode = guild?.authMode ?? 'consent_only';

    const matchingRules = guildId
      ? await this.repos.acl.findMatchingRules(
          guildId,
          buildScopeTargets(guildId, {
            channelId: effectiveSubject.channelId,
            serverUuid: serverUuid ?? null,
            panelUrl,
            panelId: options?.panelId ?? null,
          }),
          {
            userId: effectiveSubject.discordUserId,
            roleIds: effectiveSubject.roleIds,
          },
        )
      : [];

    const isSharedPanelRequest = Boolean(
      options?.panelId &&
        options?.panelOwnerDiscordId &&
        options.panelOwnerDiscordId !== effectiveSubject.discordUserId,
    );

    let callerAccount: UserAccountRecord | null = null;
    let ownerAccount: UserAccountRecord | null = null;
    let callerOAuthVerified = false;
    let impersonatedUser: AdminApiUser | null = null;
    let impersonateError: AccessDenialReason | null = null;

    if (panelUrl) {
      if (authMode === 'oauth_impersonate') {
        const oauthProviderUuid = guild?.oauthProviderUuid ?? this.defaultOAuthProviderUuid;
        const adminKey = guild?.adminApiKeyEncrypted
          ? this.decryptGuildAdminKey(guild.adminApiKeyEncrypted)
          : null;

        if (!oauthProviderUuid || !adminKey || !this.lookupOAuthUserHook) {
          impersonateError = 'admin_key_not_configured';
        } else {
          const adminClient = this.clientFactory.createClient({
            baseUrl: panelUrl,
            apiKey: adminKey,
          });
          impersonatedUser = await this.lookupOAuthUserCached(
            panelUrl,
            oauthProviderUuid,
            effectiveSubject.discordUserId,
            adminClient,
          );
          if (!impersonatedUser) {
            impersonateError = 'oauth_user_not_found';
            if (isSharedPanelRequest && options?.panelOwnerDiscordId) {
              ownerAccount = await this.repos.userAccounts.getByDiscordAndPanel(
                options.panelOwnerDiscordId,
                panelUrl,
              );
            }
          } else if (impersonatedUser.frozen || impersonatedUser.suspended) {
            impersonateError = 'account_suspended_or_frozen';
          }
        }
      } else {
        callerAccount = await this.repos.userAccounts.getByDiscordAndPanel(
          effectiveSubject.discordUserId,
          panelUrl,
        );
        if (!callerAccount && isSharedPanelRequest && options?.panelOwnerDiscordId) {
          ownerAccount = await this.repos.userAccounts.getByDiscordAndPanel(
            options.panelOwnerDiscordId,
            panelUrl,
          );
        }
        if (callerAccount) {
          if (authMode === 'consent_verify_oauth' && (guild?.oauthProviderUuid ?? this.defaultOAuthProviderUuid)) {
            const oauthProviderUuid = (guild?.oauthProviderUuid ?? this.defaultOAuthProviderUuid)!;
            const verification = await this.verifyConsentOAuthLink(
              callerAccount,
              panelUrl,
              oauthProviderUuid,
              guild,
            );
            callerOAuthVerified = verification.verified;
            callerAccount = verification.account;
          } else {
            callerOAuthVerified = callerAccount.oauthVerified;
          }
        }
      }
    }

    const capabilities = {} as Record<BotCapability, CapabilityAccessSummary>;
    const allowedCapabilities: BotCapability[] = [];
    const deniedCapabilities: BotCapability[] = [];

    for (const capability of BOT_CAPABILITIES) {
      const discordEval = resolveDiscordRuleDecision(
        matchingRules,
        capability,
        effectiveSubject,
        isSharedPanelRequest,
      );

      let summary: CapabilityAccessSummary;

      if (!discordEval.allowed) {
        summary = {
          capability,
          allowed: false,
          reason: discordEval.denialReason ?? 'acl_denied',
          discordEffect: discordEval.effect,
          ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
          delegated: false,
        };
      } else if (!requiresCalagopusAuth(capability)) {
        summary = {
          capability,
          allowed: true,
          discordEffect: discordEval.effect,
          ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
          delegated: false,
        };
      } else if (!panelUrl) {
        summary = {
          capability,
          allowed: false,
          reason: 'panel_not_configured',
          discordEffect: discordEval.effect,
          ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
          delegated: false,
        };
      } else if (authMode === 'oauth_impersonate') {
        if (impersonateError === 'admin_key_not_configured' || impersonateError === 'account_suspended_or_frozen') {
          summary = {
            capability,
            allowed: false,
            reason: impersonateError,
            discordEffect: discordEval.effect,
            ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
            delegated: false,
          };
        } else if (!impersonatedUser) {
          if (discordEval.delegatedAllowed && ownerAccount) {
            const missing = checkAccountMissingPermissions(ownerAccount, capability);
            const missingPerServer = checkServerMissingPermissions(
              options?.serverPermissions,
              capability,
            );
            if (missing) {
              summary = {
                capability,
                allowed: false,
                reason: 'missing_panel_scopes',
                discordEffect: discordEval.effect,
                ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
                missingPermissions: missing,
                delegated: true,
              };
            } else if (missingPerServer) {
              summary = {
                capability,
                allowed: false,
                reason: 'missing_server_permissions',
                discordEffect: discordEval.effect,
                ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
                missingPermissions: missingPerServer,
                delegated: true,
              };
            } else {
              summary = {
                capability,
                allowed: true,
                discordEffect: discordEval.effect,
                ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
                delegated: true,
              };
            }
          } else {
            summary = {
              capability,
              allowed: false,
              reason: 'oauth_user_not_found',
              discordEffect: discordEval.effect,
              ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
              delegated: false,
            };
          }
        } else {
          const permCheck = checkImpersonatedUserPermissions(
            impersonatedUser,
            capability,
            options?.serverPermissions,
          );
          if (!permCheck.allowed) {
            summary = {
              capability,
              allowed: false,
              reason: permCheck.reason,
              discordEffect: discordEval.effect,
              ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
              missingPermissions: permCheck.missingPermissions,
              delegated: false,
            };
          } else {
            summary = {
              capability,
              allowed: true,
              discordEffect: discordEval.effect,
              ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
              delegated: false,
            };
          }
        }
      } else {
        // consent_only / consent_verify_oauth
        const delegated = !callerAccount && discordEval.delegatedAllowed && ownerAccount !== null;
        const effectiveAccount = callerAccount ?? (delegated ? ownerAccount : null);

        if (!effectiveAccount) {
          summary = {
            capability,
            allowed: false,
            reason: 'not_linked',
            discordEffect: discordEval.effect,
            ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
            delegated: false,
          };
        } else if (
          authMode === 'consent_verify_oauth' &&
          !delegated &&
          (guild?.oauthProviderUuid ?? this.defaultOAuthProviderUuid) &&
          !callerOAuthVerified
        ) {
          summary = {
            capability,
            allowed: false,
            reason: 'oauth_link_required',
            discordEffect: discordEval.effect,
            ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
            delegated: false,
          };
        } else {
          const missing = checkAccountMissingPermissions(effectiveAccount, capability);
          const missingPerServer = checkServerMissingPermissions(
            options?.serverPermissions,
            capability,
          );
          if (missing) {
            summary = {
              capability,
              allowed: false,
              reason: 'missing_panel_scopes',
              discordEffect: discordEval.effect,
              ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
              missingPermissions: missing,
              delegated,
            };
          } else if (missingPerServer) {
            summary = {
              capability,
              allowed: false,
              reason: 'missing_server_permissions',
              discordEffect: discordEval.effect,
              ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
              missingPermissions: missingPerServer,
              delegated,
            };
          } else {
            summary = {
              capability,
              allowed: true,
              discordEffect: discordEval.effect,
              ...(discordEval.matchedRuleId ? { matchedRuleId: discordEval.matchedRuleId } : {}),
              delegated,
            };
          }
        }
      }

      capabilities[capability] = summary;
      if (summary.allowed) {
        allowedCapabilities.push(capability);
      } else {
        deniedCapabilities.push(capability);
      }
    }

    return {
      guildId,
      panelUrl,
      authMode,
      subject: effectiveSubject,
      serverUuid: serverUuid ?? null,
      accountLinked: authMode === 'oauth_impersonate' ? impersonatedUser !== null : callerAccount !== null,
      oauthVerified: authMode === 'oauth_impersonate' ? impersonatedUser !== null : callerOAuthVerified,
      calagopusUserUuid:
        authMode === 'oauth_impersonate'
          ? (impersonatedUser?.uuid ?? null)
          : (callerAccount?.calagopusUserUuid ?? null),
      calagopusUsername:
        authMode === 'oauth_impersonate'
          ? (impersonatedUser?.username ?? null)
          : (callerAccount?.calagopusUsername ?? null),
      isCalagopusAdmin:
        authMode === 'oauth_impersonate'
          ? Boolean(impersonatedUser?.admin)
          : Boolean(callerAccount?.isAdmin),
      impersonated: authMode === 'oauth_impersonate' && impersonatedUser !== null,
      matchingRules,
      capabilities,
      allowedCapabilities,
      deniedCapabilities,
    };
  }

  private async authorizeConsentMode(
    req: AccessRequest,
    guild: GuildRecord | null,
    panelUrl: string,
    authMode: GuildAuthMode,
    delegatedAllowed: boolean,
  ): Promise<AccessResult<TClient>> {
    let account = await this.repos.userAccounts.getByDiscordAndPanel(
      req.subject.discordUserId,
      panelUrl,
    );
    let isDelegatedPanelAccess = false;

    if (!account && delegatedAllowed && req.panelOwnerDiscordId) {
      const ownerAccount = await this.repos.userAccounts.getByDiscordAndPanel(
        req.panelOwnerDiscordId,
        panelUrl,
      );
      if (ownerAccount) {
        account = ownerAccount;
        isDelegatedPanelAccess = true;
      }
    }

    if (!account) {
      return {
        allowed: false,
        reason: 'not_linked',
        panelUrl,
      };
    }

    const encryptedApiKey = account.apiKeyEncrypted;
    let decryptedClient: TClient | null = null;
    const getOrCreateUserClient = (): TClient => {
      if (!decryptedClient) {
        const apiKey = decryptSecret(
          encryptedApiKey,
          this.encryptionKey,
          API_KEY_ENCRYPTION_CONTEXT,
        );
        decryptedClient = this.clientFactory.createClient({
          baseUrl: panelUrl,
          apiKey,
        });
      }
      return decryptedClient;
    };

    const oauthProviderUuid = guild?.oauthProviderUuid ?? this.defaultOAuthProviderUuid;
    if (authMode === 'consent_verify_oauth' && oauthProviderUuid && !isDelegatedPanelAccess) {
      const verification = await this.verifyConsentOAuthLink(
        account,
        panelUrl,
        oauthProviderUuid,
        guild,
        getOrCreateUserClient,
      );
      if (!verification.verified) {
        return {
          allowed: false,
          reason: 'oauth_link_required',
          panelUrl,
          oauthProviderUuid,
        };
      }
      account = verification.account;
    }

    // Layer 2: Verify API key permission scopes against CAPABILITY_REQUIREMENTS
    const missingScopes = checkAccountMissingPermissions(account, req.capability);
    if (missingScopes) {
      return {
        allowed: false,
        reason: 'missing_panel_scopes',
        panelUrl,
        missingPermissions: missingScopes,
        ...(account.apiKeyIdentifier ? { keyStart: account.apiKeyIdentifier } : {}),
      };
    }

    // Layer 3: Optional per-server permission check
    const missingServer = checkServerMissingPermissions(req.serverPermissions, req.capability);
    if (missingServer) {
      return {
        allowed: false,
        reason: 'missing_server_permissions',
        panelUrl,
        missingPermissions: missingServer,
      };
    }

    const client = getOrCreateUserClient();
    const grantedPermissions: PermissionScopeSet = isDelegatedPanelAccess
      ? cappedPermissionsForCapability(req.capability)
      : {
          user: [...account.userPermissions],
          server: [...account.serverPermissions],
          admin: [...account.adminPermissions],
        };

    return {
      allowed: true,
      panelUrl,
      authMode,
      client,
      account,
      calagopusUserUuid: account.calagopusUserUuid ?? '',
      calagopusUsername: account.calagopusUsername ?? '',
      isDelegatedPanelAccess,
      impersonated: false,
      grantedPermissions,
    };
  }

  private async authorizeOAuthImpersonate(
    req: AccessRequest,
    guild: GuildRecord | null,
    panelUrl: string,
    delegatedAllowed: boolean,
  ): Promise<AccessResult<TClient>> {
    const oauthProviderUuid = guild?.oauthProviderUuid ?? this.defaultOAuthProviderUuid;
    if (!guild?.adminApiKeyEncrypted || !oauthProviderUuid || !this.lookupOAuthUserHook) {
      return {
        allowed: false,
        reason: 'admin_key_not_configured',
        panelUrl,
        oauthProviderUuid,
      };
    }

    const guildAdminKey = this.decryptGuildAdminKey(guild.adminApiKeyEncrypted);
    if (!guildAdminKey) {
      return {
        allowed: false,
        reason: 'admin_key_not_configured',
        panelUrl,
        oauthProviderUuid,
      };
    }

    const adminClient = this.clientFactory.createClient({
      baseUrl: panelUrl,
      apiKey: guildAdminKey,
    });

    let user = await this.lookupOAuthUserCached(
      panelUrl,
      oauthProviderUuid,
      req.subject.discordUserId,
      adminClient,
    );
    let isDelegatedPanelAccess = false;

    if (!user && delegatedAllowed && req.panelOwnerDiscordId) {
      // Try resolving the panel owner via OAuth impersonation first
      const ownerUser = await this.lookupOAuthUserCached(
        panelUrl,
        oauthProviderUuid,
        req.panelOwnerDiscordId,
        adminClient,
      );
      if (ownerUser) {
        user = ownerUser;
        isDelegatedPanelAccess = true;
      } else {
        // Fallback: if panel owner has a linked consent API key account, delegate using strictly capped scopes
        const ownerAccount = await this.repos.userAccounts.getByDiscordAndPanel(
          req.panelOwnerDiscordId,
          panelUrl,
        );
        if (ownerAccount) {
          const missingScopes = checkAccountMissingPermissions(ownerAccount, req.capability);
          if (missingScopes) {
            return {
              allowed: false,
              reason: 'missing_panel_scopes',
              panelUrl,
              missingPermissions: missingScopes,
              ...(ownerAccount.apiKeyIdentifier ? { keyStart: ownerAccount.apiKeyIdentifier } : {}),
            };
          }
          const missingServer = checkServerMissingPermissions(req.serverPermissions, req.capability);
          if (missingServer) {
            return {
              allowed: false,
              reason: 'missing_server_permissions',
              panelUrl,
              missingPermissions: missingServer,
            };
          }
          const ownerApiKey = decryptSecret(
            ownerAccount.apiKeyEncrypted,
            this.encryptionKey,
            API_KEY_ENCRYPTION_CONTEXT,
          );
          const ownerClient = this.clientFactory.createClient({
            baseUrl: panelUrl,
            apiKey: ownerApiKey,
          });
          return {
            allowed: true,
            panelUrl,
            authMode: 'oauth_impersonate',
            client: ownerClient,
            account: ownerAccount,
            calagopusUserUuid: ownerAccount.calagopusUserUuid ?? '',
            calagopusUsername: ownerAccount.calagopusUsername ?? '',
            isDelegatedPanelAccess: true,
            impersonated: false,
            grantedPermissions: cappedPermissionsForCapability(req.capability),
          };
        }
      }
    }

    if (!user) {
      return {
        allowed: false,
        reason: 'oauth_user_not_found',
        panelUrl,
        oauthProviderUuid,
      };
    }

    if (user.frozen || user.suspended) {
      return {
        allowed: false,
        reason: 'account_suspended_or_frozen',
        panelUrl,
        oauthProviderUuid,
      };
    }

    const permCheck = checkImpersonatedUserPermissions(user, req.capability, req.serverPermissions);
    if (!permCheck.allowed) {
      return {
        allowed: false,
        reason: permCheck.reason,
        panelUrl,
        oauthProviderUuid,
        missingPermissions: permCheck.missingPermissions,
      };
    }

    const client = this.clientFactory.createClient({
      baseUrl: panelUrl,
      apiKey: guildAdminKey,
      impersonateUserUuid: user.uuid,
    });

    const grantedPermissions: PermissionScopeSet = isDelegatedPanelAccess
      ? cappedPermissionsForCapability(req.capability)
      : user.admin
        ? { user: ['*'], server: ['*'], admin: ['*'] }
        : {
            user: ['*'],
            server: user.role
              ? [...user.role.server_permissions]
              : req.serverPermissions
                ? [...req.serverPermissions]
                : [],
            admin: user.role ? [...user.role.admin_permissions] : [],
          };

    return {
      allowed: true,
      panelUrl,
      authMode: 'oauth_impersonate',
      client,
      account: null,
      calagopusUserUuid: user.uuid,
      calagopusUsername: user.username,
      isDelegatedPanelAccess,
      impersonated: true,
      grantedPermissions,
    };
  }

  private async verifyConsentOAuthLink(
    account: UserAccountRecord,
    panelUrl: string,
    oauthProviderUuid: string,
    guild: GuildRecord | null,
    getUserClient?: () => TClient,
  ): Promise<{ verified: boolean; account: UserAccountRecord }> {
    const nowMs = this.now();
    const cacheKey = `${panelUrl}\0${oauthProviderUuid}\0${account.discordUserId}\0${account.id}`;
    const cachedVerifiedAt = this.oauthVerifyCache.get(cacheKey);
    const effectiveLastVerifiedAt =
      cachedVerifiedAt !== undefined && account.lastVerifiedAt !== null
        ? Math.max(cachedVerifiedAt, account.lastVerifiedAt)
        : (cachedVerifiedAt ?? account.lastVerifiedAt);

    const isFreshlyVerified =
      account.oauthVerified &&
      effectiveLastVerifiedAt !== null &&
      nowMs - effectiveLastVerifiedAt < this.oauthVerifyCacheTtlMs;

    if (isFreshlyVerified) {
      return { verified: true, account };
    }

    if (!this.oauthLinkChecker) {
      return { verified: account.oauthVerified, account };
    }

    try {
      const client =
        getUserClient?.() ??
        this.clientFactory.createClient({
          baseUrl: panelUrl,
          apiKey: decryptSecret(
            account.apiKeyEncrypted,
            this.encryptionKey,
            API_KEY_ENCRYPTION_CONTEXT,
          ),
        });

      let adminClient: TClient | undefined;
      if (guild?.adminApiKeyEncrypted) {
        const adminKey = this.decryptGuildAdminKey(guild.adminApiKeyEncrypted);
        if (adminKey) {
          adminClient = this.clientFactory.createClient({
            baseUrl: panelUrl,
            apiKey: adminKey,
          });
        }
      }

      const verified = await this.oauthLinkChecker({
        panelUrl,
        oauthProviderUuid,
        discordUserId: account.discordUserId,
        account,
        client,
        adminClient,
      });

      if (verified) {
        const updated = (await this.repos.userAccounts.setOAuthVerified(account.id, true)) ?? {
          ...account,
          oauthVerified: true,
          lastVerifiedAt: nowMs,
        };
        this.oauthVerifyCache.set(cacheKey, nowMs);
        return { verified: true, account: updated };
      }

      this.oauthVerifyCache.delete(cacheKey);
      if (account.oauthVerified) {
        const updated = (await this.repos.userAccounts.setOAuthVerified(account.id, false)) ?? {
          ...account,
          oauthVerified: false,
        };
        return { verified: false, account: updated };
      }
      return { verified: false, account };
    } catch (err) {
      this.log.warn('Live OAuth link verification failed', {
        discordUserId: account.discordUserId,
        panelUrl,
        oauthProviderUuid,
        error: err,
      });
      return { verified: false, account };
    }
  }

  private async lookupOAuthUserCached(
    panelUrl: string,
    oauthProviderUuid: string,
    discordUserId: string,
    adminClient: TClient,
  ): Promise<AdminApiUser | null> {
    if (!this.lookupOAuthUserHook) return null;

    const cacheKey = `${panelUrl}\0${oauthProviderUuid}\0${discordUserId}`;
    const nowMs = this.now();
    const cached = this.oauthUserCache.get(cacheKey);
    if (cached && cached.expiresAt > nowMs) {
      return cached.user;
    }
    if (cached) {
      this.oauthUserCache.delete(cacheKey);
    }

    const user = await this.lookupOAuthUserHook({
      panelUrl,
      oauthProviderUuid,
      discordUserId,
      adminClient,
    });

    if (user) {
      if (this.oauthUserCache.size >= MAX_OAUTH_USER_CACHE_ENTRIES) {
        this.pruneExpiredOAuthUserCache(nowMs);
        if (this.oauthUserCache.size >= MAX_OAUTH_USER_CACHE_ENTRIES) {
          const oldestKey = this.oauthUserCache.keys().next().value;
          if (oldestKey !== undefined) {
            this.oauthUserCache.delete(oldestKey);
          }
        }
      }
      this.oauthUserCache.set(cacheKey, {
        user,
        expiresAt: nowMs + this.oauthUserCacheTtlMs,
      });
    }

    return user;
  }

  private pruneExpiredOAuthUserCache(nowMs: number): void {
    for (const [key, entry] of this.oauthUserCache.entries()) {
      if (entry.expiresAt <= nowMs) {
        this.oauthUserCache.delete(key);
      }
    }
  }

  private decryptGuildAdminKey(encrypted: string): string | null {
    const contexts = [API_KEY_ENCRYPTION_CONTEXT, ADMIN_API_KEY_ENCRYPTION_CONTEXT];
    for (const context of contexts) {
      try {
        return decryptSecret(encrypted, this.encryptionKey, context);
      } catch {
        // Try next candidate context
      }
    }
    this.log.error('Failed to decrypt guild admin API key');
    return null;
  }
}

function checkAccountMissingPermissions(
  account: UserAccountRecord,
  capability: BotCapability,
): PermissionScopeSet | null {
  const reqs = CAPABILITY_REQUIREMENTS[capability];
  const missingUser = reqs.user ? findMissingPermissions(account.userPermissions, reqs.user) : [];
  const missingServer = reqs.server
    ? findMissingPermissions(account.serverPermissions, reqs.server)
    : [];
  const missingAdmin = reqs.admin
    ? findMissingPermissions(account.adminPermissions, reqs.admin)
    : [];

  if (missingUser.length > 0 || missingServer.length > 0 || missingAdmin.length > 0) {
    return {
      user: missingUser,
      server: missingServer,
      admin: missingAdmin,
    };
  }
  return null;
}

function checkServerMissingPermissions(
  serverPermissions: readonly string[] | undefined,
  capability: BotCapability,
): PermissionScopeSet | null {
  if (serverPermissions === undefined) return null;
  const reqs = CAPABILITY_REQUIREMENTS[capability];
  if (!reqs.server || reqs.server.length === 0) return null;

  const missingServer = findMissingPermissions(serverPermissions, reqs.server);
  if (missingServer.length > 0) {
    return {
      user: [],
      server: missingServer,
      admin: [],
    };
  }
  return null;
}

function checkImpersonatedUserPermissions(
  user: AdminApiUser,
  capability: BotCapability,
  serverPermissions: readonly string[] | undefined,
):
  | { allowed: true }
  | {
      allowed: false;
      reason: 'missing_panel_scopes' | 'missing_server_permissions';
      missingPermissions: PermissionScopeSet;
    } {
  if (user.admin) {
    return { allowed: true };
  }

  const reqs = CAPABILITY_REQUIREMENTS[capability];

  if (reqs.admin && reqs.admin.length > 0) {
    const roleAdminPerms = user.role?.admin_permissions ?? [];
    const missingAdmin = findMissingPermissions(roleAdminPerms, reqs.admin);
    if (missingAdmin.length > 0) {
      return {
        allowed: false,
        reason: 'missing_panel_scopes',
        missingPermissions: {
          ...emptyPermissions(),
          admin: missingAdmin,
        },
      };
    }
  }

  if (serverPermissions !== undefined && reqs.server && reqs.server.length > 0) {
    const effectiveServerPerms = [
      ...(user.role?.server_permissions ?? []),
      ...serverPermissions,
    ];
    const missingServer = findMissingPermissions(effectiveServerPerms, reqs.server);
    if (missingServer.length > 0) {
      return {
        allowed: false,
        reason: 'missing_server_permissions',
        missingPermissions: {
          ...emptyPermissions(),
          server: missingServer,
        },
      };
    }
  }

  return { allowed: true };
}

/**
 * Standalone helper for `/acl check` delegating to `AclEngine.inspectEffectiveAccess`.
 */
export async function inspectEffectiveAccess<TClient = unknown>(
  engine: AclEngine<TClient>,
  subject: AccessSubject,
  guildId: string | null = subject.guildId,
  serverUuid?: string,
  options?: {
    panelUrlOverride?: string;
    panelId?: string;
    panelOwnerDiscordId?: string;
    serverPermissions?: readonly string[];
  },
): Promise<EffectiveAccessReport> {
  return engine.inspectEffectiveAccess(subject, guildId, serverUuid, options);
}
