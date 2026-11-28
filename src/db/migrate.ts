import type Database from 'better-sqlite3';
import type postgres from 'postgres';

const SQLITE_DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS guilds (
    guild_id TEXT PRIMARY KEY,
    panel_url TEXT,
    auth_mode TEXT NOT NULL DEFAULT 'consent_only',
    oauth_provider_uuid TEXT,
    admin_api_key_encrypted TEXT,
    default_locale TEXT NOT NULL DEFAULT 'en',
    audit_channel_id TEXT,
    allow_custom_panels INTEGER NOT NULL DEFAULT 0,
    allow_thread_console INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS user_accounts (
    id TEXT PRIMARY KEY,
    discord_user_id TEXT NOT NULL,
    panel_url TEXT NOT NULL,
    api_key_encrypted TEXT NOT NULL,
    api_key_identifier TEXT,
    calagopus_user_uuid TEXT,
    calagopus_username TEXT,
    calagopus_email TEXT,
    is_admin INTEGER NOT NULL DEFAULT 0,
    oauth_verified INTEGER NOT NULL DEFAULT 0,
    user_permissions_json TEXT NOT NULL DEFAULT '[]',
    server_permissions_json TEXT NOT NULL DEFAULT '[]',
    admin_permissions_json TEXT NOT NULL DEFAULT '[]',
    default_server_uuid TEXT,
    last_verified_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS user_accounts_discord_panel_uq
    ON user_accounts (discord_user_id, panel_url);`,
  `CREATE INDEX IF NOT EXISTS user_accounts_discord_idx
    ON user_accounts (discord_user_id);`,
  `CREATE INDEX IF NOT EXISTS user_accounts_calagopus_panel_idx
    ON user_accounts (calagopus_user_uuid, panel_url);`,
  `CREATE TABLE IF NOT EXISTS user_preferences (
    discord_user_id TEXT PRIMARY KEY,
    locale TEXT,
    default_panel_url TEXT,
    graph_timeframe TEXT NOT NULL DEFAULT '1h',
    compact_mode INTEGER NOT NULL DEFAULT 0,
    ephemeral_default INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS auth_states (
    nonce TEXT PRIMARY KEY,
    flow_type TEXT NOT NULL,
    discord_user_id TEXT,
    guild_id TEXT,
    channel_id TEXT,
    panel_url TEXT,
    interaction_token TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS auth_states_expires_at_idx
    ON auth_states (expires_at);`,
  `CREATE TABLE IF NOT EXISTS oidc_clients (
    client_id TEXT PRIMARY KEY,
    client_secret_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    guild_id TEXT,
    panel_url TEXT,
    redirect_uris_json TEXT NOT NULL DEFAULT '[]',
    allowed_scopes_json TEXT NOT NULL DEFAULT '["openid","profile","email"]',
    created_by_discord_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS oidc_clients_guild_idx
    ON oidc_clients (guild_id);`,
  `CREATE TABLE IF NOT EXISTS oidc_tokens (
    token_hash TEXT PRIMARY KEY,
    token_type TEXT NOT NULL,
    client_id TEXT NOT NULL,
    discord_user_id TEXT NOT NULL,
    discord_username TEXT NOT NULL,
    discord_global_name TEXT,
    discord_email TEXT,
    discord_email_verified INTEGER NOT NULL DEFAULT 0,
    discord_avatar_url TEXT,
    scope TEXT NOT NULL DEFAULT 'openid profile email',
    redirect_uri TEXT,
    nonce TEXT,
    code_challenge TEXT,
    code_challenge_method TEXT,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS oidc_tokens_client_idx
    ON oidc_tokens (client_id);`,
  `CREATE INDEX IF NOT EXISTS oidc_tokens_expires_at_idx
    ON oidc_tokens (expires_at);`,
  `CREATE TABLE IF NOT EXISTS acl_rules (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    scope_type TEXT NOT NULL,
    scope_id TEXT,
    subject_type TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    action_pattern TEXT NOT NULL,
    effect TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0,
    created_by_discord_id TEXT NOT NULL,
    note TEXT,
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS acl_rules_guild_idx
    ON acl_rules (guild_id);`,
  `CREATE INDEX IF NOT EXISTS acl_rules_guild_scope_idx
    ON acl_rules (guild_id, scope_type, scope_id);`,
  `CREATE INDEX IF NOT EXISTS acl_rules_guild_subject_idx
    ON acl_rules (guild_id, subject_type, subject_id);`,
  `CREATE TABLE IF NOT EXISTS persistent_panels (
    id TEXT PRIMARY KEY,
    panel_type TEXT NOT NULL,
    guild_id TEXT,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    thread_id TEXT,
    owner_discord_id TEXT NOT NULL,
    panel_url TEXT NOT NULL,
    server_uuid TEXT,
    node_uuid TEXT,
    refresh_interval_seconds INTEGER NOT NULL DEFAULT 30,
    active INTEGER NOT NULL DEFAULT 1,
    config_json TEXT NOT NULL DEFAULT '{}',
    last_refreshed_at INTEGER,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS persistent_panels_message_uq
    ON persistent_panels (message_id);`,
  `CREATE INDEX IF NOT EXISTS persistent_panels_thread_idx
    ON persistent_panels (thread_id);`,
  `CREATE INDEX IF NOT EXISTS persistent_panels_active_type_idx
    ON persistent_panels (active, panel_type);`,
  `CREATE INDEX IF NOT EXISTS persistent_panels_owner_idx
    ON persistent_panels (owner_discord_id, active);`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    guild_id TEXT,
    channel_id TEXT,
    discord_user_id TEXT NOT NULL,
    panel_url TEXT,
    server_uuid TEXT,
    action TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'success',
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS audit_logs_guild_created_idx
    ON audit_logs (guild_id, created_at);`,
  `CREATE INDEX IF NOT EXISTS audit_logs_user_created_idx
    ON audit_logs (discord_user_id, created_at);`,
  `CREATE INDEX IF NOT EXISTS audit_logs_server_created_idx
    ON audit_logs (server_uuid, created_at);`,
  `CREATE TABLE IF NOT EXISTS system_kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
];

const PG_DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS guilds (
    guild_id TEXT PRIMARY KEY,
    panel_url TEXT,
    auth_mode TEXT NOT NULL DEFAULT 'consent_only',
    oauth_provider_uuid TEXT,
    admin_api_key_encrypted TEXT,
    default_locale TEXT NOT NULL DEFAULT 'en',
    audit_channel_id TEXT,
    allow_custom_panels BOOLEAN NOT NULL DEFAULT false,
    allow_thread_console BOOLEAN NOT NULL DEFAULT false,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS user_accounts (
    id TEXT PRIMARY KEY,
    discord_user_id TEXT NOT NULL,
    panel_url TEXT NOT NULL,
    api_key_encrypted TEXT NOT NULL,
    api_key_identifier TEXT,
    calagopus_user_uuid TEXT,
    calagopus_username TEXT,
    calagopus_email TEXT,
    is_admin BOOLEAN NOT NULL DEFAULT false,
    oauth_verified BOOLEAN NOT NULL DEFAULT false,
    user_permissions_json TEXT NOT NULL DEFAULT '[]',
    server_permissions_json TEXT NOT NULL DEFAULT '[]',
    admin_permissions_json TEXT NOT NULL DEFAULT '[]',
    default_server_uuid TEXT,
    last_verified_at BIGINT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS user_accounts_discord_panel_uq
    ON user_accounts (discord_user_id, panel_url);`,
  `CREATE INDEX IF NOT EXISTS user_accounts_discord_idx
    ON user_accounts (discord_user_id);`,
  `CREATE INDEX IF NOT EXISTS user_accounts_calagopus_panel_idx
    ON user_accounts (calagopus_user_uuid, panel_url);`,
  `CREATE TABLE IF NOT EXISTS user_preferences (
    discord_user_id TEXT PRIMARY KEY,
    locale TEXT,
    default_panel_url TEXT,
    graph_timeframe TEXT NOT NULL DEFAULT '1h',
    compact_mode BOOLEAN NOT NULL DEFAULT false,
    ephemeral_default BOOLEAN NOT NULL DEFAULT true,
    updated_at BIGINT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS auth_states (
    nonce TEXT PRIMARY KEY,
    flow_type TEXT NOT NULL,
    discord_user_id TEXT,
    guild_id TEXT,
    channel_id TEXT,
    panel_url TEXT,
    interaction_token TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS auth_states_expires_at_idx
    ON auth_states (expires_at);`,
  `CREATE TABLE IF NOT EXISTS oidc_clients (
    client_id TEXT PRIMARY KEY,
    client_secret_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    guild_id TEXT,
    panel_url TEXT,
    redirect_uris_json TEXT NOT NULL DEFAULT '[]',
    allowed_scopes_json TEXT NOT NULL DEFAULT '["openid","profile","email"]',
    created_by_discord_id TEXT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS oidc_clients_guild_idx
    ON oidc_clients (guild_id);`,
  `CREATE TABLE IF NOT EXISTS oidc_tokens (
    token_hash TEXT PRIMARY KEY,
    token_type TEXT NOT NULL,
    client_id TEXT NOT NULL,
    discord_user_id TEXT NOT NULL,
    discord_username TEXT NOT NULL,
    discord_global_name TEXT,
    discord_email TEXT,
    discord_email_verified BOOLEAN NOT NULL DEFAULT false,
    discord_avatar_url TEXT,
    scope TEXT NOT NULL DEFAULT 'openid profile email',
    redirect_uri TEXT,
    nonce TEXT,
    code_challenge TEXT,
    code_challenge_method TEXT,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS oidc_tokens_client_idx
    ON oidc_tokens (client_id);`,
  `CREATE INDEX IF NOT EXISTS oidc_tokens_expires_at_idx
    ON oidc_tokens (expires_at);`,
  `CREATE TABLE IF NOT EXISTS acl_rules (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    scope_type TEXT NOT NULL,
    scope_id TEXT,
    subject_type TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    action_pattern TEXT NOT NULL,
    effect TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0,
    created_by_discord_id TEXT NOT NULL,
    note TEXT,
    created_at BIGINT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS acl_rules_guild_idx
    ON acl_rules (guild_id);`,
  `CREATE INDEX IF NOT EXISTS acl_rules_guild_scope_idx
    ON acl_rules (guild_id, scope_type, scope_id);`,
  `CREATE INDEX IF NOT EXISTS acl_rules_guild_subject_idx
    ON acl_rules (guild_id, subject_type, subject_id);`,
  `CREATE TABLE IF NOT EXISTS persistent_panels (
    id TEXT PRIMARY KEY,
    panel_type TEXT NOT NULL,
    guild_id TEXT,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    thread_id TEXT,
    owner_discord_id TEXT NOT NULL,
    panel_url TEXT NOT NULL,
    server_uuid TEXT,
    node_uuid TEXT,
    refresh_interval_seconds INTEGER NOT NULL DEFAULT 30,
    active BOOLEAN NOT NULL DEFAULT true,
    config_json TEXT NOT NULL DEFAULT '{}',
    last_refreshed_at BIGINT,
    expires_at BIGINT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS persistent_panels_message_uq
    ON persistent_panels (message_id);`,
  `CREATE INDEX IF NOT EXISTS persistent_panels_thread_idx
    ON persistent_panels (thread_id);`,
  `CREATE INDEX IF NOT EXISTS persistent_panels_active_type_idx
    ON persistent_panels (active, panel_type);`,
  `CREATE INDEX IF NOT EXISTS persistent_panels_owner_idx
    ON persistent_panels (owner_discord_id, active);`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    guild_id TEXT,
    channel_id TEXT,
    discord_user_id TEXT NOT NULL,
    panel_url TEXT,
    server_uuid TEXT,
    action TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'success',
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at BIGINT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS audit_logs_guild_created_idx
    ON audit_logs (guild_id, created_at);`,
  `CREATE INDEX IF NOT EXISTS audit_logs_user_created_idx
    ON audit_logs (discord_user_id, created_at);`,
  `CREATE INDEX IF NOT EXISTS audit_logs_server_created_idx
    ON audit_logs (server_uuid, created_at);`,
  `CREATE TABLE IF NOT EXISTS system_kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at BIGINT NOT NULL
  );`,
];

export function runSqliteMigrations(sqlite: Database.Database): void {
  sqlite.exec(SQLITE_DDL_STATEMENTS.join('\n'));
}

export async function runPgMigrations(sql: postgres.Sql): Promise<void> {
  for (const statement of PG_DDL_STATEMENTS) {
    await sql.unsafe(statement);
  }
}

export async function runMigrations(
  target:
    | { dialect: 'sqlite'; client: Database.Database }
    | { dialect: 'pg'; client: postgres.Sql },
): Promise<void> {
  if (target.dialect === 'sqlite') {
    runSqliteMigrations(target.client);
    return;
  }
  await runPgMigrations(target.client);
}

export { SQLITE_DDL_STATEMENTS, PG_DDL_STATEMENTS };
