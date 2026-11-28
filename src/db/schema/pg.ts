import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const guilds = pgTable('guilds', {
  guildId: text('guild_id').primaryKey(),
  panelUrl: text('panel_url'),
  authMode: text('auth_mode').notNull().default('consent_only'),
  oauthProviderUuid: text('oauth_provider_uuid'),
  adminApiKeyEncrypted: text('admin_api_key_encrypted'),
  defaultLocale: text('default_locale').notNull().default('en'),
  auditChannelId: text('audit_channel_id'),
  allowCustomPanels: boolean('allow_custom_panels').notNull().default(false),
  allowThreadConsole: boolean('allow_thread_console').notNull().default(false),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const userAccounts = pgTable(
  'user_accounts',
  {
    id: text('id').primaryKey(),
    discordUserId: text('discord_user_id').notNull(),
    panelUrl: text('panel_url').notNull(),
    apiKeyEncrypted: text('api_key_encrypted').notNull(),
    apiKeyIdentifier: text('api_key_identifier'),
    calagopusUserUuid: text('calagopus_user_uuid'),
    calagopusUsername: text('calagopus_username'),
    calagopusEmail: text('calagopus_email'),
    isAdmin: boolean('is_admin').notNull().default(false),
    oauthVerified: boolean('oauth_verified').notNull().default(false),
    userPermissionsJson: text('user_permissions_json').notNull().default('[]'),
    serverPermissionsJson: text('server_permissions_json').notNull().default('[]'),
    adminPermissionsJson: text('admin_permissions_json').notNull().default('[]'),
    defaultServerUuid: text('default_server_uuid'),
    lastVerifiedAt: bigint('last_verified_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    uniqueIndex('user_accounts_discord_panel_uq').on(table.discordUserId, table.panelUrl),
    index('user_accounts_discord_idx').on(table.discordUserId),
    index('user_accounts_calagopus_panel_idx').on(table.calagopusUserUuid, table.panelUrl),
  ],
);

export const userPreferences = pgTable('user_preferences', {
  discordUserId: text('discord_user_id').primaryKey(),
  locale: text('locale'),
  defaultPanelUrl: text('default_panel_url'),
  graphTimeframe: text('graph_timeframe').notNull().default('1h'),
  compactMode: boolean('compact_mode').notNull().default(false),
  ephemeralDefault: boolean('ephemeral_default').notNull().default(true),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const authStates = pgTable(
  'auth_states',
  {
    nonce: text('nonce').primaryKey(),
    flowType: text('flow_type').notNull(),
    discordUserId: text('discord_user_id'),
    guildId: text('guild_id'),
    channelId: text('channel_id'),
    panelUrl: text('panel_url'),
    interactionToken: text('interaction_token'),
    payloadJson: text('payload_json').notNull().default('{}'),
    expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('auth_states_expires_at_idx').on(table.expiresAt)],
);

export const oidcClients = pgTable(
  'oidc_clients',
  {
    clientId: text('client_id').primaryKey(),
    clientSecretHash: text('client_secret_hash').notNull(),
    name: text('name').notNull(),
    guildId: text('guild_id'),
    panelUrl: text('panel_url'),
    redirectUrisJson: text('redirect_uris_json').notNull().default('[]'),
    allowedScopesJson: text('allowed_scopes_json')
      .notNull()
      .default('["openid","profile","email"]'),
    createdByDiscordId: text('created_by_discord_id'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('oidc_clients_guild_idx').on(table.guildId)],
);

export const oidcTokens = pgTable(
  'oidc_tokens',
  {
    tokenHash: text('token_hash').primaryKey(),
    tokenType: text('token_type').notNull(),
    clientId: text('client_id').notNull(),
    discordUserId: text('discord_user_id').notNull(),
    discordUsername: text('discord_username').notNull(),
    discordGlobalName: text('discord_global_name'),
    discordEmail: text('discord_email'),
    discordEmailVerified: boolean('discord_email_verified').notNull().default(false),
    discordAvatarUrl: text('discord_avatar_url'),
    scope: text('scope').notNull().default('openid profile email'),
    redirectUri: text('redirect_uri'),
    nonce: text('nonce'),
    codeChallenge: text('code_challenge'),
    codeChallengeMethod: text('code_challenge_method'),
    expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('oidc_tokens_client_idx').on(table.clientId),
    index('oidc_tokens_expires_at_idx').on(table.expiresAt),
  ],
);

export const aclRules = pgTable(
  'acl_rules',
  {
    id: text('id').primaryKey(),
    guildId: text('guild_id').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeId: text('scope_id'),
    subjectType: text('subject_type').notNull(),
    subjectId: text('subject_id').notNull(),
    actionPattern: text('action_pattern').notNull(),
    effect: text('effect').notNull(),
    priority: integer('priority').notNull().default(0),
    createdByDiscordId: text('created_by_discord_id').notNull(),
    note: text('note'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('acl_rules_guild_idx').on(table.guildId),
    index('acl_rules_guild_scope_idx').on(table.guildId, table.scopeType, table.scopeId),
    index('acl_rules_guild_subject_idx').on(table.guildId, table.subjectType, table.subjectId),
  ],
);

export const persistentPanels = pgTable(
  'persistent_panels',
  {
    id: text('id').primaryKey(),
    panelType: text('panel_type').notNull(),
    guildId: text('guild_id'),
    channelId: text('channel_id').notNull(),
    messageId: text('message_id').notNull(),
    threadId: text('thread_id'),
    ownerDiscordId: text('owner_discord_id').notNull(),
    panelUrl: text('panel_url').notNull(),
    serverUuid: text('server_uuid'),
    nodeUuid: text('node_uuid'),
    refreshIntervalSeconds: integer('refresh_interval_seconds').notNull().default(30),
    active: boolean('active').notNull().default(true),
    configJson: text('config_json').notNull().default('{}'),
    lastRefreshedAt: bigint('last_refreshed_at', { mode: 'number' }),
    expiresAt: bigint('expires_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    uniqueIndex('persistent_panels_message_uq').on(table.messageId),
    index('persistent_panels_thread_idx').on(table.threadId),
    index('persistent_panels_active_type_idx').on(table.active, table.panelType),
    index('persistent_panels_owner_idx').on(table.ownerDiscordId, table.active),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    guildId: text('guild_id'),
    channelId: text('channel_id'),
    discordUserId: text('discord_user_id').notNull(),
    panelUrl: text('panel_url'),
    serverUuid: text('server_uuid'),
    action: text('action').notNull(),
    status: text('status').notNull().default('success'),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('audit_logs_guild_created_idx').on(table.guildId, table.createdAt),
    index('audit_logs_user_created_idx').on(table.discordUserId, table.createdAt),
    index('audit_logs_server_created_idx').on(table.serverUuid, table.createdAt),
  ],
);

export const systemKv = pgTable('system_kv', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const pgSchema = {
  guilds,
  userAccounts,
  userPreferences,
  authStates,
  oidcClients,
  oidcTokens,
  aclRules,
  persistentPanels,
  auditLogs,
  systemKv,
};

export type PgSchema = typeof pgSchema;
