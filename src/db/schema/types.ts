export type GuildAuthMode = 'consent_only' | 'consent_verify_oauth' | 'oauth_impersonate';

export type AuthStateFlowType = 'key_create' | 'key_update' | 'oidc_discord';

export type OidcTokenType = 'authorization_code' | 'access_token';

export type AclScopeType = 'guild' | 'channel' | 'server' | 'panel';

export type AclSubjectType = 'role' | 'user';

export type AclEffect = 'allow' | 'deny';

export type PersistentPanelType = 'server_control' | 'live_console' | 'node_monitor';

export type GraphTimeframe = '1h' | '6h' | '24h' | '7d';

export type AuditLogStatus = 'success' | 'denied' | 'error';

export interface GuildRecord {
  guildId: string;
  panelUrl: string | null;
  authMode: GuildAuthMode;
  oauthProviderUuid: string | null;
  adminApiKeyEncrypted: string | null;
  defaultLocale: string;
  auditChannelId: string | null;
  allowCustomPanels: boolean;
  allowThreadConsole: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface UpsertGuildInput {
  guildId: string;
  panelUrl?: string | null;
  authMode?: GuildAuthMode;
  oauthProviderUuid?: string | null;
  adminApiKeyEncrypted?: string | null;
  defaultLocale?: string;
  auditChannelId?: string | null;
  allowCustomPanels?: boolean;
  allowThreadConsole?: boolean;
}

export interface UserAccountRecord {
  id: string;
  discordUserId: string;
  panelUrl: string;
  apiKeyEncrypted: string;
  apiKeyIdentifier: string | null;
  calagopusUserUuid: string | null;
  calagopusUsername: string | null;
  calagopusEmail: string | null;
  isAdmin: boolean;
  oauthVerified: boolean;
  userPermissions: string[];
  serverPermissions: string[];
  adminPermissions: string[];
  defaultServerUuid: string | null;
  lastVerifiedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface UpsertUserAccountInput {
  id?: string;
  discordUserId: string;
  panelUrl: string;
  apiKeyEncrypted: string;
  apiKeyIdentifier?: string | null;
  calagopusUserUuid?: string | null;
  calagopusUsername?: string | null;
  calagopusEmail?: string | null;
  isAdmin?: boolean;
  oauthVerified?: boolean;
  userPermissions?: string[];
  serverPermissions?: string[];
  adminPermissions?: string[];
  defaultServerUuid?: string | null;
  lastVerifiedAt?: number | null;
}

export interface UserAccountPermissionsUpdate {
  userPermissions?: string[];
  serverPermissions?: string[];
  adminPermissions?: string[];
  isAdmin?: boolean;
  lastVerifiedAt?: number | null;
}

export interface UserPreferencesRecord {
  discordUserId: string;
  locale: string | null;
  defaultPanelUrl: string | null;
  graphTimeframe: GraphTimeframe;
  compactMode: boolean;
  ephemeralDefault: boolean;
  updatedAt: number;
}

export interface UpsertUserPreferencesPatch {
  locale?: string | null;
  defaultPanelUrl?: string | null;
  graphTimeframe?: GraphTimeframe;
  compactMode?: boolean;
  ephemeralDefault?: boolean;
}

export interface AuthStateRecord {
  nonce: string;
  flowType: AuthStateFlowType;
  discordUserId: string | null;
  guildId: string | null;
  channelId: string | null;
  panelUrl: string | null;
  interactionToken: string | null;
  payload: Record<string, unknown>;
  expiresAt: number;
  createdAt: number;
}

export interface CreateAuthStateInput {
  nonce: string;
  flowType: AuthStateFlowType;
  discordUserId?: string | null;
  guildId?: string | null;
  channelId?: string | null;
  panelUrl?: string | null;
  interactionToken?: string | null;
  payload?: Record<string, unknown>;
  expiresAt: number;
}

export interface OidcClientRecord {
  clientId: string;
  clientSecretHash: string;
  name: string;
  guildId: string | null;
  panelUrl: string | null;
  redirectUris: string[];
  allowedScopes: string[];
  createdByDiscordId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface CreateOidcClientInput {
  clientId: string;
  clientSecretHash: string;
  name: string;
  guildId?: string | null;
  panelUrl?: string | null;
  redirectUris: string[];
  allowedScopes?: string[];
  createdByDiscordId?: string | null;
}

export interface OidcTokenRecord {
  tokenHash: string;
  tokenType: OidcTokenType;
  clientId: string;
  discordUserId: string;
  discordUsername: string;
  discordGlobalName: string | null;
  discordEmail: string | null;
  discordEmailVerified: boolean;
  discordAvatarUrl: string | null;
  scope: string;
  redirectUri: string | null;
  nonce: string | null;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
  expiresAt: number;
  createdAt: number;
}

export interface CreateOidcTokenInput {
  tokenHash: string;
  tokenType: OidcTokenType;
  clientId: string;
  discordUserId: string;
  discordUsername: string;
  discordGlobalName?: string | null;
  discordEmail?: string | null;
  discordEmailVerified?: boolean;
  discordAvatarUrl?: string | null;
  scope?: string;
  redirectUri?: string | null;
  nonce?: string | null;
  codeChallenge?: string | null;
  codeChallengeMethod?: string | null;
  expiresAt: number;
}

/**
 * Structured representation for an OIDC RS256 signing keypair persisted
 * (encrypted) inside the `system_kv` table.
 */
export interface OidcKeyRecord {
  kid: string;
  privateKeyEncrypted: string;
  publicKeyPem: string;
  createdAt: number;
}

export interface AclRuleRecord {
  id: string;
  guildId: string;
  scopeType: AclScopeType;
  scopeId: string | null;
  subjectType: AclSubjectType;
  subjectId: string;
  actionPattern: string;
  effect: AclEffect;
  priority: number;
  createdByDiscordId: string;
  note: string | null;
  createdAt: number;
}

export interface CreateAclRuleInput {
  id?: string;
  guildId: string;
  scopeType: AclScopeType;
  scopeId?: string | null;
  subjectType: AclSubjectType;
  subjectId: string;
  actionPattern: string;
  effect: AclEffect;
  priority?: number;
  createdByDiscordId: string;
  note?: string | null;
}

export interface AclRuleListFilters {
  scopeType?: AclScopeType;
  scopeId?: string | null;
  subjectType?: AclSubjectType;
  subjectId?: string;
  effect?: AclEffect;
}

export interface AclScopeContext {
  channelId?: string | null;
  serverUuid?: string | null;
  panelUrl?: string | null;
}

export interface AclExplicitScopeTarget {
  scopeType: AclScopeType;
  scopeId?: string | null;
}

export type AclScopeFilter = AclScopeContext | ReadonlyArray<AclExplicitScopeTarget>;

export type AclSubjectFilter =
  | readonly string[]
  | {
      userId?: string;
      roleIds?: readonly string[];
    };

export interface PersistentPanelRecord {
  id: string;
  panelType: PersistentPanelType;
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
  config: Record<string, unknown>;
  lastRefreshedAt: number | null;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CreatePersistentPanelInput {
  id?: string;
  panelType: PersistentPanelType;
  guildId?: string | null;
  channelId: string;
  messageId: string;
  threadId?: string | null;
  ownerDiscordId: string;
  panelUrl: string;
  serverUuid?: string | null;
  nodeUuid?: string | null;
  refreshIntervalSeconds?: number;
  active?: boolean;
  config?: Record<string, unknown>;
  lastRefreshedAt?: number | null;
  expiresAt?: number | null;
}

export interface UpdatePersistentPanelPatch {
  messageId?: string;
  threadId?: string | null;
  serverUuid?: string | null;
  nodeUuid?: string | null;
  refreshIntervalSeconds?: number;
  active?: boolean;
  config?: Record<string, unknown>;
  lastRefreshedAt?: number | null;
  expiresAt?: number | null;
}

export interface AuditLogRecord {
  id: string;
  guildId: string | null;
  channelId: string | null;
  discordUserId: string;
  panelUrl: string | null;
  serverUuid: string | null;
  action: string;
  status: AuditLogStatus;
  details: Record<string, unknown>;
  createdAt: number;
}

export interface CreateAuditLogInput {
  id?: string;
  guildId?: string | null;
  channelId?: string | null;
  discordUserId: string;
  panelUrl?: string | null;
  serverUuid?: string | null;
  action: string;
  status?: AuditLogStatus;
  details?: Record<string, unknown>;
  createdAt?: number;
}

export interface SystemKvRecord {
  key: string;
  value: string;
  updatedAt: number;
}
