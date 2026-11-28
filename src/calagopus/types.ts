/**
 * Exact TypeScript definitions matching the Calagopus OpenAPI specification (`api-1(1).yaml`)
 * and Wings WebSocket protocol.
 */

// ---------------------------------------------------------------------------
// Core Envelopes & Shared Enums
// ---------------------------------------------------------------------------

export interface Paginated<T> {
  total: number;
  per_page: number;
  page: number;
  data: T[];
}

export interface ApiErrorBody {
  errors: string[];
}

export interface AsyncOperationResponse {
  identifier: string;
}

export type TwoFactorMethod = 'totp' | 'security_key' | 'email';

export type TwoFactorRequirement = 'admins' | 'all_users' | 'none';

export type ServerState = 'offline' | 'starting' | 'stopping' | 'running';

export type PowerAction = 'start' | 'stop' | 'restart' | 'kill';

export type AutoStartBehavior = 'always' | 'unless_stopped' | 'never';

export type ServerStatus =
  | 'installing'
  | 'install_failed'
  | 'reinstall_failed'
  | 'restoring_backup'
  | (string & {});

export type ServerDatabaseInstanceStatus =
  | 'installing'
  | 'install_failed'
  | 'reinstall_failed'
  | 'restoring_backup'
  | (string & {});

export type AnnouncementType = 'info' | 'success' | 'warning' | 'error';

export type AppContainerType =
  | 'official'
  | 'official_aio'
  | 'official_heavy'
  | 'official_heavy_aio'
  | 'unknown'
  | 'none';

// ---------------------------------------------------------------------------
// Users, Roles, API Keys, Sessions, SSH Keys, OAuth, Snippets, Activity, Permissions
// ---------------------------------------------------------------------------

export interface ApiUser {
  uuid: string;
  username: string;
  avatar?: string | null;
  totp_enabled: boolean;
  created: string;
}

export interface AdminApiRole {
  uuid: string;
  name: string;
  description?: string | null;
  require_two_factor: boolean;
  admin_permissions: string[];
  server_permissions: string[];
  created: string;
}

export interface ApiFullUser {
  uuid: string;
  username: string;
  role?: AdminApiRole | null;
  avatar?: string | null;
  email: string;
  name_first?: string | null;
  name_last?: string | null;
  admin: boolean;
  frozen: boolean;
  suspended: boolean;
  totp_enabled: boolean;
  totp_last_used?: string | null;
  email_two_factor_enabled: boolean;
  two_factor_methods: TwoFactorMethod[];
  require_two_factor: boolean;
  two_factor_satisfied: boolean;
  email_verified: boolean;
  require_email_verification: boolean;
  password_login_disabled: boolean;
  language: string;
  has_password: boolean;
  created: string;
}

export interface AdminApiUser extends ApiFullUser {
  external_id?: string | null;
}

export interface ApiUserApiKey {
  uuid: string;
  name: string;
  key_start: string;
  allowed_ips: string[];
  enabled: boolean;
  user_permissions: string[];
  admin_permissions: string[];
  server_permissions: string[];
  last_used?: string | null;
  expires?: string | null;
  created: string;
}

export interface ApiUserSession {
  uuid: string;
  ip: string;
  user_agent: string;
  is_using: boolean;
  last_used: string;
  created: string;
}

export interface ApiUserSshKey {
  uuid: string;
  name: string;
  fingerprint: string;
  created: string;
}

export interface ApiUserSecurityKey {
  uuid: string;
  name: string;
  credential_id: string;
  last_used?: string | null;
  created: string;
}

export interface ApiOAuthProvider {
  uuid: string;
  name: string;
  icon?: string | null;
  link_viewable: boolean;
  user_manageable: boolean;
}

export interface ApiUserOAuthLink {
  uuid: string;
  oauth_provider: ApiOAuthProvider;
  identifier: string;
  last_used?: string | null;
  created: string;
}

export interface AdminApiUserOAuthLink {
  uuid: string;
  user: AdminApiUser;
  identifier: string;
  last_used?: string | null;
  created: string;
}

export type UserCommandSnippetMatcher =
  | { type: 'never' }
  | { type: 'all' }
  | { type: 'and'; matchers: UserCommandSnippetMatcher[] }
  | { type: 'or'; matchers: UserCommandSnippetMatcher[] }
  | { type: 'not'; matcher: UserCommandSnippetMatcher }
  | { type: 'eggs'; eggs: string[] };

export interface ApiUserCommandSnippet {
  uuid: string;
  name: string;
  matcher: UserCommandSnippetMatcher;
  command: string;
  created: string;
}

export interface ApiUserActivity {
  impersonator?: ApiUser | null;
  event: string;
  ip?: string | null;
  data: unknown;
  is_api: boolean;
  created: string;
}

export interface ApiServerActivity {
  user?: ApiUser | null;
  impersonator?: ApiUser | null;
  event: string;
  ip?: string | null;
  data: unknown;
  is_api: boolean;
  is_schedule: boolean;
  created: string;
}

export interface AdminApiAdminActivity {
  user?: ApiUser | null;
  impersonator?: ApiUser | null;
  event: string;
  ip?: string | null;
  data: unknown;
  is_api: boolean;
  created: string;
}

export interface PermissionGroup {
  description: string;
  keys: Record<string, string>;
}

export type PermissionMap = Record<string, PermissionGroup>;

export interface PermissionsResponse {
  user_permissions: PermissionMap;
  admin_permissions: PermissionMap;
  server_permissions: PermissionMap;
}

// ---------------------------------------------------------------------------
// Announcements & Public Panel Settings
// ---------------------------------------------------------------------------

export interface ApiAnnouncement {
  uuid: string;
  type: AnnouncementType;
  dismissible: boolean;
  dismissible_end?: string | null;
  title: string;
  title_translations: Record<string, string>;
  content: string;
  content_translations: Record<string, string>;
}

export type RouteOrderItem =
  | {
      type: 'route';
      path: string;
      icon?: string | null;
    }
  | {
      type: 'divider';
      name?: string | null;
      name_translations: Record<string, string>;
    }
  | {
      type: 'redirect';
      name: string;
      name_translations: Record<string, string>;
      destination: string;
      icon?: string | null;
    };

export type PublicCaptchaProvider =
  | { type: 'none' }
  | { type: 'turnstile'; site_key: string }
  | { type: 'recaptcha'; v3: boolean; site_key: string }
  | { type: 'hcaptcha'; site_key: string }
  | { type: 'friendly_captcha'; site_key: string }
  | { type: 'cap'; api_url: string; site_key: string };

export interface PublicSettingsResponse {
  time: string;
  oobe_step?: string | null;
  disabled_extensions: string[];
  captcha_provider: PublicCaptchaProvider;
  app: {
    url: string;
    additional_urls: string[];
    icon: string;
    icon_light?: string | null;
    banner?: string | null;
    banner_light?: string | null;
    name: string;
    language: string;
    registration_enabled: boolean;
    password_login_enabled: boolean;
    email_two_factor_enabled: boolean;
    email_verification_required: boolean;
    two_factor_accepted_methods: TwoFactorMethod[];
    debug: boolean;
  };
  webauthn: {
    enabled: boolean;
    allow_discoverable: boolean;
  };
  server: {
    max_file_manager_view_size: number;
    max_file_manager_content_search_size: number;
    max_file_manager_search_results: number;
    max_subuser_count: number;
    max_schedule_step_count: number;
    max_backup_group_count: number;
    max_firewall_rule_count: number;
    max_firewall_rule_source_count: number;
    max_tunnel_connection_count: number;
    max_tunnel_port_count: number;
    max_database_instance_database_count: number;
    max_database_instance_user_count: number;
    allow_overwriting_custom_docker_image: boolean;
    allow_acknowledging_installation_failure: boolean;
    allow_changing_trash_settings: boolean;
    container_prelude: string;
  };
  user: {
    max_server_group_count: number;
    max_api_key_count: number;
    max_command_snippet_count: number;
    max_security_key_count: number;
    max_ssh_key_count: number;
    allow_changing_language: boolean;
    allow_changing_avatar: boolean;
    route_order?: RouteOrderItem[] | null;
  };
}

// ---------------------------------------------------------------------------
// Servers, Resources, History, Websocket & Crashes
// ---------------------------------------------------------------------------

export interface ApiNestEgg {
  uuid: string;
  name: string;
  description?: string | null;
  startup_commands: Record<string, string>;
  separate_port: boolean;
  features: string[];
  docker_images: Record<string, string>;
  created: string;
}

export interface ApiEggConfiguration {
  config_allocations?: {
    user_self_assign?: Record<string, unknown> | null;
    deployment?: Record<string, unknown> | null;
  } | null;
  config_startup?: {
    allow_custom_startup_command: boolean;
  } | null;
  config_routes?: {
    order: RouteOrderItem[];
  } | null;
  config_features?: {
    firewall?: boolean | null;
    private_network?: boolean | null;
  } | null;
}

export interface ApiServerAllocation {
  uuid: string;
  ip: string;
  ip_alias?: string | null;
  port: number;
  notes?: string | null;
  is_primary: boolean;
  created: string;
}

export interface ApiServerBandwidth {
  upload: number;
  download: number;
}

export interface ApiServerFeatureLimits {
  allocations: number;
  databases: number;
  backups: number;
  schedules: number;
}

export interface ApiServer {
  uuid: string;
  uuid_short: string;
  allocation?: ApiServerAllocation | null;
  egg: ApiNestEgg;
  egg_configuration: ApiEggConfiguration;
  status?: ServerStatus | null;
  is_owner: boolean;
  is_suspended: boolean;
  is_transferring: boolean;
  permissions: string[];
  ignored_files: string[];
  location_uuid: string;
  location_name: string;
  location_flag?: string | null;
  node_uuid: string;
  node_name: string;
  node_maintenance_enabled: boolean;
  sftp_host: string;
  sftp_port: number;
  name: string;
  description?: string | null;
  limits: {
    cpu: number;
    memory: number;
    swap: number;
    disk: number;
    bandwidth?: ApiServerBandwidth;
  };
  feature_limits: ApiServerFeatureLimits;
  startup: string;
  image: string;
  auto_kill: {
    enabled: boolean;
    seconds: number;
  };
  auto_start_behavior: AutoStartBehavior;
  timezone?: string | null;
  trash: {
    retention?: number | null;
    usage_threshold?: number | null;
    custom: boolean;
    defaults: {
      retention: number;
      usage_threshold: number;
    };
  };
  created: string;
}

export interface ApiUserServerGroup {
  uuid: string;
  name: string;
  order: number;
  server_order: string[];
  created: string;
}

export interface ResourceUsageNetwork {
  rx_bytes: number;
  rx_packets?: number;
  tx_bytes: number;
  tx_packets?: number;
}

export interface ResourceUsageDisk {
  read_bytes: number;
  read_ops: number;
  write_bytes: number;
  write_ops: number;
}

export interface ResourceUsage {
  memory_bytes: number;
  memory_limit_bytes: number;
  disk_bytes: number;
  trash_bytes?: number;
  state: ServerState;
  network: ResourceUsageNetwork;
  disk?: ResourceUsageDisk;
  cpu_absolute: number;
  cpu_limit_absolute?: number;
  /** Server uptime in milliseconds. */
  uptime: number;
}

export interface ResourceHistoryPoint {
  start: string;
  states?: {
    offline: number;
    starting: number;
    stopping: number;
    running: number;
  } | null;
  sampled_seconds?: number | null;
  cpu_average?: number | null;
  cpu_max?: number | null;
  memory_average_bytes?: number | null;
  memory_max_bytes?: number | null;
  disk_bytes?: number | null;
  network_rx_bytes?: number | null;
  network_tx_bytes?: number | null;
}

export interface ResourceHistoryLimit {
  since: string;
  memory_limit_bytes: number;
  cpu_limit: number;
}

export interface ResourceHistory {
  resolution: number;
  points: ResourceHistoryPoint[];
  limits: ResourceHistoryLimit[];
}

export interface WebsocketCredentials {
  token: string;
  url: string;
}

export interface CrashReport {
  id: number;
  timestamp: string;
  exit_code: number;
  oom_killed: boolean;
  lines: number;
  bytes: number;
  truncated: boolean;
}

// ---------------------------------------------------------------------------
// File Manager
// ---------------------------------------------------------------------------

export type ArchiveFormat =
  | 'tar'
  | 'tar_gz'
  | 'tar_xz'
  | 'tar_lzip'
  | 'tar_bz2'
  | 'tar_lz4'
  | 'tar_zstd'
  | 'zip'
  | 'seven_zip';

export type StreamableArchiveFormat =
  | 'tar'
  | 'tar_gz'
  | 'tar_xz'
  | 'tar_lzip'
  | 'tar_bz2'
  | 'tar_lz4'
  | 'tar_zstd'
  | 'itaf'
  | 'itaf_gz'
  | 'itaf_xz'
  | 'itaf_lzip'
  | 'itaf_bz2'
  | 'itaf_lz4'
  | 'itaf_zstd'
  | 'zip';

export interface DirectoryEntry {
  name: string;
  mode: string;
  mode_bits: string;
  size: number;
  size_physical: number;
  editable: boolean;
  inner_editable: boolean;
  directory: boolean;
  file: boolean;
  symlink: boolean;
  virtual: boolean;
  mime: string;
  created: string;
  modified: string;
}

export interface UploadEntry {
  name: string;
  target_name: string;
  directory: string;
  user?: string | null;
  user_name?: string | null;
  uploaded: number;
  total?: number | null;
  resumable: boolean;
  active: boolean;
  started?: string | null;
  updated?: string | null;
}

export interface TrashEntry {
  uuid: string;
  name: string;
  path: string;
  directory: boolean;
  file: boolean;
  size: number;
  deleted: string;
}

export interface FileRevision {
  id: number;
  user?: ApiUser | null;
  size: number;
  is_snapshot: boolean;
  created: string;
}

export interface DirectorySizes {
  name: string;
  size: number;
  size_physical: number;
  files_size: number;
  inaccessible_size: number;
  other_size: number;
  other_count: number;
  truncated: boolean;
  children: DirectorySizes[];
}

export interface ContentMatchSpan {
  start_byte: number;
  end_byte: number;
}

export interface ContentMatchBlock {
  start_line: number;
  end_line: number;
  content: string;
  matches: ContentMatchSpan[];
}

export interface ContentMatches {
  file: string;
  truncated: boolean;
  blocks: ContentMatchBlock[];
}

export interface FileListResponse {
  is_filesystem_primary: boolean;
  is_filesystem_writable: boolean;
  is_filesystem_fast: boolean;
  entries: Paginated<DirectoryEntry>;
  uploads: UploadEntry[];
}

export interface FileLinesResponse {
  start_line?: number | null;
  end_line?: number | null;
  content: string;
  eof: boolean;
}

export interface FileSearchRequest {
  root?: string;
  path_filter?: {
    include: string[];
    exclude: string[];
    case_insensitive: boolean;
  } | null;
  size_filter?: {
    min: number;
    max: number;
  } | null;
  content_filter?: {
    query: string;
    max_search_size: number;
    include_unmatched: boolean;
    case_insensitive: boolean;
  } | null;
  match_context?: {
    before: number;
    after: number;
    max_matches: number;
  } | null;
}

export interface FileSearchResponse {
  entries: DirectoryEntry[];
  content_matches?: ContentMatches[] | null;
}

// ---------------------------------------------------------------------------
// Backups & Backup Groups
// ---------------------------------------------------------------------------

export type ServerBackupStatus = 'starting' | 'finished' | 'failed';
export type ServerBackupKind = 'server' | 'database_instance';
export type ServerBackupDeletionStatus = 'deleting' | 'failed';
export type ServerBackupRetentionState = 'retained' | 'locked' | 'indefinite' | 'expired' | 'failed';
export type BackupRetentionRule = 'count' | 'days' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export type BackupDisk =
  | 'local'
  | 's3'
  | 'ddup-bak'
  | 'btrfs'
  | 'zfs'
  | 'restic'
  | 'proxmox-backup-server'
  | 'kopia';

export type BackupAdapter =
  | 'wings'
  | 's3'
  | 'ddup-bak'
  | 'btrfs'
  | 'zfs'
  | 'restic'
  | 'proxmox-backup-server'
  | 'kopia';

export interface BackupRetention {
  count?: number;
  days?: number;
  daily?: number;
  weekly?: number;
  monthly?: number;
  yearly?: number;
}

export interface ServerBackupRetentionStatus {
  state: ServerBackupRetentionState;
  retention: BackupRetention;
  rule?: BackupRetentionRule | null;
  rules: BackupRetentionRule[];
  expires?: string | null;
}

export interface ApiServerBackup {
  uuid: string;
  backup_group_uuid?: string | null;
  database_instance_uuid?: string | null;
  kind: ServerBackupKind;
  database_type?: DatabaseAgentType | null;
  name: string;
  ignored_files: string[];
  is_successful: boolean;
  is_locked: boolean;
  is_browsable: boolean;
  is_streaming: boolean;
  checksum?: string | null;
  bytes: number;
  files: number;
  metadata: unknown;
  deletion_status?: ServerBackupDeletionStatus | null;
  retention_status?: ServerBackupRetentionStatus | null;
  completed?: string | null;
  created: string;
}

export interface ApiServerBackupGroup {
  uuid: string;
  name: string;
  order: number;
  retention: BackupRetention;
  total_backups: number;
  usable_backups: number;
  usable_unlocked_backups: number;
  created: string;
}

export interface BackupUsage {
  server: number;
  database_instance: number;
}

// ---------------------------------------------------------------------------
// Databases & Managed Database Instances
// ---------------------------------------------------------------------------

export type DatabaseType = 'mysql' | 'postgres' | 'mongodb';
export type DatabaseAgentType = 'postgres' | 'mariadb' | 'mongodb' | 'redis' | 'clickhouse';
export type DatabasePermission = 'none' | 'read_only' | 'read_write';

export interface ApiDatabaseHost {
  uuid: string;
  name: string;
  maintenance_enabled: boolean;
  type: DatabaseType;
  host: string;
  port: number;
}

export interface ApiServerDatabase {
  uuid: string;
  database_host_uuid: string;
  type: DatabaseType;
  host: string;
  port: number;
  name: string;
  is_locked: boolean;
  username: string;
  password?: string | null;
  created: string;
}

export interface ApiDatabaseAgentTemplate {
  uuid: string;
  name: string;
  description?: string | null;
  type: DatabaseAgentType;
  docker_images: Record<string, string>;
  memory: number;
  swap: number;
  disk: number;
  io_weight?: number | null;
  cpu: number;
  version: number;
  created: string;
}

export interface ApiServerDatabaseInstance {
  uuid: string;
  update_available: boolean;
  type: DatabaseAgentType;
  host?: string | null;
  port?: number | null;
  name: string;
  is_locked: boolean;
  status?: ServerDatabaseInstanceStatus | null;
  memory: number;
  swap: number;
  disk: number;
  io_weight?: number | null;
  cpu: number;
  created: string;
}

export interface ApiServerDatabaseInstanceDatabase {
  uuid: string;
  name: string;
  created: string;
}

export interface ApiServerDatabaseInstanceUserDatabase {
  database_uuid: string;
  permission: DatabasePermission;
  created: string;
}

export interface ApiServerDatabaseInstanceUser {
  uuid: string;
  username: string;
  password: string;
  databases: ApiServerDatabaseInstanceUserDatabase[];
}

export interface SchemaColumn {
  name: string;
  type_name: string;
  nullable: boolean;
  default?: string | null;
  primary_key: boolean;
  auto_increment: boolean;
  generated: boolean;
  binary: boolean;
  enum_values?: string[] | null;
  set_values?: string[] | null;
}

export interface SchemaTable {
  schema?: string | null;
  name: string;
  view: boolean;
  row_estimate?: number | null;
  columns: SchemaColumn[];
}

export interface QueryColumn {
  name: string;
  type_name: string;
  binary: boolean;
}

export type QueryValue =
  | { type: 'null' }
  | { type: 'text'; value: string; truncated: boolean }
  | { type: 'binary'; value: string; truncated: boolean };

export interface QueryResultSet {
  columns: QueryColumn[];
  rows: QueryValue[][];
  rows_affected: number;
  truncated: boolean;
}

// ---------------------------------------------------------------------------
// Networking: Firewall & Private Tunnels
// ---------------------------------------------------------------------------

export type FirewallRuleAction = 'allow' | 'deny';
export type FirewallRuleProtocol = 'tcp' | 'udp';
export type TunnelProtocol = 'tcp' | 'udp';

export interface FirewallRule {
  action: FirewallRuleAction;
  protocols?: FirewallRuleProtocol[];
  sources?: string[];
  ports?: number[] | null;
  source_file?: string | null;
}

export interface FirewallResponse {
  supported?: boolean | null;
  allocation_ports: number[];
  rules: FirewallRule[];
}

export interface ApiServerTunnel {
  name: string;
  alias: string;
  address?: string | null;
  created: string;
}

export interface ServerTunnelPort {
  port: number;
  protocols: TunnelProtocol[];
  created: string;
}

export interface ServerTunnelPeer {
  server_uuid: string;
  server_name: string;
  name: string;
  alias: string;
  address?: string | null;
  ports: ServerTunnelPort[];
  created: string;
}

export interface ServerTunnelResponse {
  supported: boolean;
  tunnel?: ApiServerTunnel | null;
  ports: ServerTunnelPort[];
  allocation_ports: number[];
  outgoing: ServerTunnelPeer[];
  incoming: ServerTunnelPeer[];
}

// ---------------------------------------------------------------------------
// Startup, Schedules, Subusers, Mounts & Devices
// ---------------------------------------------------------------------------

export interface ApiServerVariable {
  name: string;
  name_translations: Record<string, string>;
  description?: string | null;
  description_translations: Record<string, string>;
  env_variable: string;
  default_value?: string | null;
  value: string;
  is_editable: boolean;
  is_secret: boolean;
  rules: string[];
  created: string;
}

export interface ScheduleVariable {
  variable: string;
}

export type ScheduleDynamicParameter = string | ScheduleVariable;

export type ScheduleConditionComparator =
  | 'smaller_than'
  | 'smaller_than_or_equals'
  | 'equal'
  | 'greater_than'
  | 'greater_than_or_equals';

export type ScheduleResourceMetric = 'cpu' | 'memory' | 'disk';
export type ScheduleHttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head';

export interface ScheduleHttpHeader {
  name: string;
  value: ScheduleDynamicParameter;
}

export type ScheduleBackupSelector =
  | { mode: 'latest'; backup_group_uuid?: string | null }
  | { mode: 'oldest'; backup_group_uuid?: string | null }
  | { mode: 'uuid'; uuid: ScheduleDynamicParameter }
  | {
      mode: 'name';
      name: ScheduleDynamicParameter;
      backup_group_uuid?: string | null;
      oldest?: boolean;
    };

export type ScheduleTrigger =
  | { type: 'cron'; schedule: string; week_interval?: number; week_anchor?: string | null }
  | { type: 'power_action'; action: PowerAction }
  | { type: 'server_state'; state: ServerState }
  | { type: 'backup_status'; status: ServerBackupStatus }
  | { type: 'database_backup_status'; status: ServerBackupStatus }
  | { type: 'schedule_completion'; schedule: string; successful: boolean }
  | {
      type: 'resource_usage';
      metric: ScheduleResourceMetric;
      comparator: ScheduleConditionComparator;
      value: number;
      percentage?: boolean;
      for_seconds?: number;
    }
  | {
      type: 'console_line';
      contains: string;
      case_insensitive?: boolean;
      output_into?: ScheduleVariable | null;
    }
  | { type: 'crash' };

export type ScheduleCondition =
  | { type: 'none' }
  | { type: 'and'; conditions: ScheduleCondition[] }
  | { type: 'or'; conditions: ScheduleCondition[] }
  | { type: 'not'; condition: ScheduleCondition }
  | { type: 'server_state'; state: ServerState }
  | { type: 'uptime'; comparator: ScheduleConditionComparator; value: number }
  | {
      type: 'resource_usage';
      metric: ScheduleResourceMetric;
      comparator: ScheduleConditionComparator;
      value: number;
      percentage?: boolean;
    }
  | { type: 'file_exists'; file: string }
  | { type: 'variable_exists'; variable: ScheduleVariable }
  | { type: 'variable_equals'; variable: ScheduleVariable; equals: ScheduleDynamicParameter }
  | { type: 'variable_contains'; variable: ScheduleVariable; contains: ScheduleDynamicParameter }
  | {
      type: 'variable_starts_with';
      variable: ScheduleVariable;
      starts_with: ScheduleDynamicParameter;
    }
  | {
      type: 'variable_ends_with';
      variable: ScheduleVariable;
      ends_with: ScheduleDynamicParameter;
    };

export type ScheduleActionInner =
  | { type: 'sleep'; duration: number }
  | { type: 'ensure'; condition: ScheduleCondition }
  | { type: 'if'; condition: ScheduleCondition }
  | { type: 'else_if'; condition: ScheduleCondition }
  | { type: 'else' }
  | { type: 'end_if' }
  | { type: 'exit'; successful: boolean }
  | { type: 'wait_for_state'; ignore_failure: boolean; state: ServerState; timeout: number }
  | { type: 'format'; format: string; output_into: ScheduleVariable }
  | {
      type: 'match_regex';
      input: ScheduleDynamicParameter;
      regex: string;
      output_into: (ScheduleVariable | null)[];
    }
  | {
      type: 'wait_for_console_line';
      ignore_failure: boolean;
      contains: ScheduleDynamicParameter;
      case_insensitive?: boolean;
      timeout: number;
      output_into?: ScheduleVariable | null;
    }
  | { type: 'send_power'; ignore_failure: boolean; action: PowerAction }
  | { type: 'send_command'; ignore_failure: boolean; command: ScheduleDynamicParameter }
  | {
      type: 'create_backup';
      ignore_failure: boolean;
      foreground: boolean;
      name?: ScheduleDynamicParameter | null;
      backup_group_uuid?: string | null;
      ignored_files: string[];
      output_into?: ScheduleVariable | null;
    }
  | {
      type: 'restore_backup';
      ignore_failure: boolean;
      truncate_directory: boolean;
      restore_startup?: boolean;
      backup: ScheduleBackupSelector;
    }
  | { type: 'delete_backup'; ignore_failure?: boolean; backup: ScheduleBackupSelector }
  | {
      type: 'move_backup';
      ignore_failure?: boolean;
      backup: ScheduleBackupSelector;
      backup_group_uuid?: string | null;
    }
  | {
      type: 'create_database_backup';
      ignore_failure: boolean;
      foreground: boolean;
      name?: ScheduleDynamicParameter | null;
      database_instance_uuid: string;
      backup_group_uuid?: string | null;
      output_into?: ScheduleVariable | null;
    }
  | {
      type: 'delete_database_backup';
      ignore_failure?: boolean;
      backup: ScheduleBackupSelector;
      database_instance_uuid?: string | null;
    }
  | {
      type: 'move_database_backup';
      ignore_failure?: boolean;
      backup: ScheduleBackupSelector;
      database_instance_uuid?: string | null;
      backup_group_uuid?: string | null;
    }
  | {
      type: 'restore_database_backup';
      ignore_failure?: boolean;
      backup: ScheduleBackupSelector;
      source_database_instance_uuid?: string | null;
      database_instance_uuid?: string | null;
    }
  | {
      type: 'create_directory';
      ignore_failure: boolean;
      root: ScheduleDynamicParameter;
      name: ScheduleDynamicParameter;
    }
  | {
      type: 'write_file';
      ignore_failure: boolean;
      append: boolean;
      file: ScheduleDynamicParameter;
      content: ScheduleDynamicParameter;
    }
  | {
      type: 'copy_file';
      ignore_failure: boolean;
      foreground: boolean;
      file: ScheduleDynamicParameter;
      destination: ScheduleDynamicParameter;
    }
  | {
      type: 'delete_files';
      ignore_failure?: boolean;
      trash?: boolean;
      root: ScheduleDynamicParameter;
      files: string[];
    }
  | {
      type: 'rename_files';
      ignore_failure?: boolean;
      root: ScheduleDynamicParameter;
      files: { from: string; to: string }[];
    }
  | {
      type: 'compress_files';
      ignore_failure: boolean;
      foreground: boolean;
      root: ScheduleDynamicParameter;
      files: string[];
      format: ArchiveFormat;
      name: ScheduleDynamicParameter;
    }
  | {
      type: 'decompress_file';
      ignore_failure: boolean;
      foreground: boolean;
      root: ScheduleDynamicParameter;
      file: ScheduleDynamicParameter;
    }
  | {
      type: 'pull_file';
      ignore_failure: boolean;
      foreground: boolean;
      root: ScheduleDynamicParameter;
      url: ScheduleDynamicParameter;
      file_name?: ScheduleDynamicParameter | null;
      use_header?: boolean;
    }
  | {
      type: 'update_startup_variable';
      ignore_failure: boolean;
      env_variable: ScheduleDynamicParameter;
      value: ScheduleDynamicParameter;
    }
  | {
      type: 'update_startup_command';
      ignore_failure: boolean;
      command: ScheduleDynamicParameter;
    }
  | {
      type: 'update_startup_docker_image';
      ignore_failure: boolean;
      image: ScheduleDynamicParameter;
    }
  | {
      type: 'http_request';
      ignore_failure: boolean;
      method: ScheduleHttpMethod;
      url: string;
      headers?: ScheduleHttpHeader[];
      body?: ScheduleDynamicParameter | null;
      timeout: number;
      ignore_error_status?: boolean;
      output_status_into?: ScheduleVariable | null;
      output_body_into?: ScheduleVariable | null;
    };

export interface ApiServerSchedule {
  uuid: string;
  name: string;
  enabled: boolean;
  triggers: ScheduleTrigger[];
  condition: ScheduleCondition;
  last_run?: string | null;
  last_failure?: string | null;
  created: string;
}

export interface ApiServerScheduleStep {
  uuid: string;
  action: ScheduleActionInner;
  order: number;
  error?: string | null;
  created: string;
}

export interface ScheduleStatus {
  running: boolean;
  errors: Record<string, string>;
  step?: string | null;
}

export interface ApiServerSubuser {
  user: ApiUser;
  permissions: string[];
  ignored_files: string[];
  created: string;
}

export interface ApiServerMount {
  uuid: string;
  name: string;
  description?: string | null;
  target: string;
  read_only: boolean;
  created?: string | null;
}

export interface ApiServerDevice {
  uuid: string;
  name: string;
  description?: string | null;
  target: string;
  permissions: string;
  created?: string | null;
}

// ---------------------------------------------------------------------------
// Admin API
// ---------------------------------------------------------------------------

export interface BackupConfigs {
  s3?: {
    access_key: string;
    secret_key: string;
    bucket: string;
    region: string;
    endpoint: string;
    path_style: boolean;
    compression_type?: string;
    part_size: number;
  } | null;
  restic?: {
    repository: string;
    retry_lock_seconds: number;
    environment: Record<string, string>;
    prune_jobs?: { cron: string; nodes: string[] }[];
  } | null;
  pbs?: {
    url: string;
    datastore: string;
    namespace?: string | null;
    token_id: string;
    token_secret: string;
    fingerprint?: string | null;
    backup_id_prefix?: string | null;
  } | null;
  kopia?: {
    url: string;
    username: string;
    password: string;
    fingerprint?: string | null;
    tags: Record<string, string>;
  } | null;
}

export interface AdminApiBackupConfiguration {
  uuid: string;
  name: string;
  description?: string | null;
  maintenance_enabled: boolean;
  shared: boolean;
  backup_disk: BackupDisk;
  backup_configs: BackupConfigs;
  created: string;
}

export interface AdminApiLocation {
  uuid: string;
  backup_configuration?: AdminApiBackupConfiguration | null;
  name: string;
  description?: string | null;
  flag?: string | null;
  created: string;
}

export interface AdminApiNode {
  uuid: string;
  location: AdminApiLocation;
  backup_configuration?: AdminApiBackupConfiguration | null;
  name: string;
  description?: string | null;
  deployment_enabled: boolean;
  maintenance_enabled: boolean;
  public_url?: string | null;
  url: string;
  sftp_host?: string | null;
  sftp_port: number;
  memory: number;
  disk: number;
  created: string;
}

export interface AdminApiNodeAllocation {
  uuid: string;
  server?: AdminApiServer | null;
  ip: string;
  ip_alias?: string | null;
  port: number;
  created: string;
}

export interface AdminApiNodeSystemOverview {
  version: string;
  local_time: string;
  container_type: AppContainerType;
  cpu: {
    name: string;
    brand: string;
    vendor_id: string;
    frequency_mhz: number;
    cpu_count: number;
  };
  memory: {
    total_bytes: number;
    free_bytes: number;
    used_bytes: number;
    used_bytes_process: number;
  };
  servers: {
    total: number;
    online: number;
    offline: number;
  };
  architecture: string;
  kernel_version: string;
  upgrade?: {
    provider: string;
    repository: string;
    api_url: string;
  } | null;
}

export interface AdminApiNodeSystemStats {
  cpu: {
    used: number;
    threads: number;
    model: string;
  };
  network: {
    received: number;
    received_packets: number;
    receiving_rate: number;
    received_packets_rate: number;
    sent: number;
    sent_packets: number;
    sending_rate: number;
    sending_packets_rate: number;
  };
  memory: {
    used: number;
    used_process: number;
    total: number;
  };
  disk: {
    used: number;
    total: number;
    read: number;
    reading_rate: number;
    written: number;
    writing_rate: number;
  };
}

export interface AdminApiNest {
  uuid: string;
  name: string;
  description?: string | null;
  author: string;
  created: string;
}

export interface AdminApiNestEggConfigFile {
  file: string;
  create_new?: boolean;
  parser: 'file' | 'yaml' | 'properties' | 'ini' | 'json' | 'xml' | 'toml';
  replace: {
    match: string;
    insert_new?: boolean;
    update_existing?: boolean;
    if_value?: string | null;
    replace_with: unknown;
  }[];
}

export interface AdminApiNestEgg {
  uuid: string;
  egg_repository_egg?: {
    uuid: string;
    path: string;
    egg_repository: {
      uuid: string;
      name: string;
      description?: string | null;
      git_repository: string;
      credentials: unknown;
      ssh_host_key?: string | null;
      default_nest?: AdminApiNest | null;
      auto_sync: boolean;
      last_synced?: string | null;
      created: string;
    };
    readme?: string | null;
    banner?: string | null;
    exported_egg: unknown;
    hash: string;
    updated: string;
  } | null;
  egg_repository_egg_hash?: string | null;
  name: string;
  description?: string | null;
  author: string;
  config_files: AdminApiNestEggConfigFile[];
  config_startup: {
    done?: string[];
    strip_ansi?: boolean;
  };
  config_stop: {
    type: string;
    value?: string | null;
  };
  config_script: {
    container: string;
    entrypoint: string;
    content: string;
  };
  startup_commands: Record<string, string>;
  force_outgoing_ip: boolean;
  separate_port: boolean;
  features: string[];
  docker_images: Record<string, string>;
  file_denylist: string[];
  created: string;
}

export interface AdminApiNestEggVariable {
  uuid: string;
  name: string;
  name_translations: Record<string, string>;
  description?: string | null;
  description_translations: Record<string, string>;
  order: number;
  env_variable: string;
  default_value?: string | null;
  user_viewable: boolean;
  user_editable: boolean;
  is_secret: boolean;
  rules: string[];
  created: string;
}

export interface AdminApiServerLimits {
  cpu: number;
  memory: number;
  memory_overhead: number;
  swap: number;
  disk: number;
  io_weight?: number | null;
  bandwidth?: ApiServerBandwidth | null;
}

export interface AdminApiServer {
  uuid: string;
  uuid_short: string;
  external_id?: string | null;
  allocation?: ApiServerAllocation | null;
  node: AdminApiNode;
  owner: AdminApiUser;
  egg: AdminApiNestEgg;
  nest: AdminApiNest;
  backup_configuration?: AdminApiBackupConfiguration | null;
  status?: ServerStatus | null;
  is_suspended: boolean;
  is_transferring: boolean;
  name: string;
  description?: string | null;
  limits: AdminApiServerLimits;
  pinned_cpus: number[];
  feature_limits: ApiServerFeatureLimits;
  startup: string;
  image: string;
  labels: Record<string, string>;
  auto_kill: {
    enabled: boolean;
    seconds: number;
  };
  auto_start_behavior: AutoStartBehavior;
  timezone?: string | null;
  trash?: {
    retention: number;
    usage_threshold: number;
  } | null;
  trash_defaults: {
    retention: number;
    usage_threshold: number;
  };
  hugepages_passthrough_enabled: boolean;
  kvm_passthrough_enabled: boolean;
  created: string;
}

export interface AdminApiOAuthProvider {
  uuid: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  client_id: string;
  client_secret?: string | null;
  auth_url: string;
  token_url: string;
  info_url: string;
  info_urls: Record<string, string>;
  scopes: string[];
  identifier_path: string;
  email_path?: string | null;
  username_path?: string | null;
  name_first_path?: string | null;
  name_last_path?: string | null;
  avatar_url_template?: string | null;
  avatar_overwrite: boolean;
  enabled: boolean;
  login_viewable: boolean;
  login_only: boolean;
  login_bypass_two_factor: boolean;
  link_viewable: boolean;
  api_linkable: boolean;
  user_manageable: boolean;
  basic_auth: boolean;
  pkce: boolean;
  created: string;
}

export interface DiscoveredOAuthProvider {
  name: string;
  auth_url: string;
  token_url: string;
  info_url: string;
  scopes: string[];
  identifier_path: string;
  email_path?: string | null;
  username_path?: string | null;
  name_first_path?: string | null;
  name_last_path?: string | null;
  avatar_url_template?: string | null;
  basic_auth: boolean;
  pkce: boolean;
}

export type OAuthProviderMappingMatcher =
  | { type: 'none' }
  | { type: 'never' }
  | { type: 'and'; matchers: OAuthProviderMappingMatcher[] }
  | { type: 'or'; matchers: OAuthProviderMappingMatcher[] }
  | { type: 'not'; matcher: OAuthProviderMappingMatcher }
  | { type: 'scopes'; scopes: string[] }
  | { type: 'field_exists'; source?: string | null; path: string }
  | { type: 'field_equals'; source?: string | null; path: string; equals: string }
  | { type: 'field_contains'; source?: string | null; path: string; contains: string }
  | { type: 'field_starts_with'; source?: string | null; path: string; starts_with: string }
  | { type: 'field_ends_with'; source?: string | null; path: string; ends_with: string };

export type OAuthProviderMappingType =
  | {
      type: 'role';
      role_uuid: string;
      revoke_unmatched?: boolean;
    }
  | {
      type: 'server_subuser';
      server_uuid: string;
      permissions: string[];
      ignored_files: string[];
      revoke_unmatched?: boolean;
    };

export interface AdminApiOAuthProviderMapping {
  uuid: string;
  name?: string | null;
  matcher: OAuthProviderMappingMatcher;
  mapping: OAuthProviderMappingType;
  created: string;
}

export interface AdminGeneralStats {
  users: number;
  servers: number;
  locations: number;
  nodes: number;
  nest_eggs: number;
  database_hosts: number;
  backup_configurations: number;
  roles: number;
}

export interface AdminBackupStatsPeriod {
  total: number;
  successful: number;
  successful_bytes: number;
  failed: number;
  deleted: number;
  deleted_bytes: number;
}

export interface AdminBackupStats {
  all_time: AdminBackupStatsPeriod;
  today: AdminBackupStatsPeriod;
  week: AdminBackupStatsPeriod;
  month: AdminBackupStatsPeriod;
}

export interface CreateOAuthProviderPayload {
  name: string;
  description?: string | null;
  icon?: string | null;
  enabled: boolean;
  login_viewable?: boolean;
  login_only: boolean;
  login_bypass_two_factor: boolean;
  link_viewable: boolean;
  api_linkable?: boolean;
  user_manageable: boolean;
  basic_auth: boolean;
  pkce?: boolean;
  client_id: string;
  client_secret?: string | null;
  auth_url: string;
  token_url: string;
  info_url: string;
  info_urls?: Record<string, string>;
  scopes: string[];
  identifier_path: string;
  email_path?: string | null;
  username_path?: string | null;
  name_first_path?: string | null;
  name_last_path?: string | null;
  avatar_url_template?: string | null;
  avatar_overwrite?: boolean;
}

export interface CreateAdminServerPayload {
  node_uuid: string;
  owner_uuid: string;
  egg_uuid: string;
  backup_configuration_uuid?: string | null;
  allocation_uuid?: string | null;
  allocation_uuids: string[];
  start_on_completion: boolean;
  skip_installer: boolean;
  external_id?: string | null;
  name: string;
  description?: string | null;
  limits: AdminApiServerLimits;
  pinned_cpus: number[];
  startup: string;
  image: string;
  labels?: Record<string, string>;
  timezone?: string | null;
  trash?: {
    retention: number;
    usage_threshold: number;
  } | null;
  hugepages_passthrough_enabled: boolean;
  kvm_passthrough_enabled: boolean;
  feature_limits: ApiServerFeatureLimits;
  variables: {
    env_variable: string;
    value: string;
  }[];
}

export interface CreateAdminUserPayload {
  role_uuid?: string | null;
  external_id?: string | null;
  username: string;
  email: string;
  name_first?: string | null;
  name_last?: string | null;
  password?: string | null;
  admin: boolean;
  frozen?: boolean;
  suspended?: boolean;
  verify_email?: boolean;
  send_email?: boolean;
  language: string;
}

// ---------------------------------------------------------------------------
// Wings WebSocket Protocol
// ---------------------------------------------------------------------------

export type WingsClientEvent =
  | 'auth'
  | 'set state'
  | 'send command'
  | 'send logs'
  | 'send stats'
  | 'send schedule status';

export type WingsServerEvent =
  | 'auth success'
  | 'token expiring'
  | 'token expired'
  | 'jwt error'
  | 'daemon message'
  | 'daemon error'
  | 'console output'
  | 'status'
  | 'stats'
  | 'install started'
  | 'install output'
  | 'install completed'
  | 'transfer logs'
  | 'transfer status'
  | 'backup completed'
  | 'backup restore completed'
  | 'operation progress'
  | 'operation completed'
  | 'operation error'
  | 'schedule status'
  | 'schedule step status'
  | 'schedule step error'
  | 'server description'
  | 'database backup completed'
  | 'database backup restore completed'
  | 'database instance status'
  | 'database instance stats'
  | 'database instance logs';

export interface WingsMessage<E extends string = WingsClientEvent | WingsServerEvent> {
  event: E;
  args?: string[];
}

export interface WingsStatsPayload {
  memory_bytes: number;
  memory_limit_bytes: number;
  cpu_absolute: number;
  cpu_limit_absolute?: number;
  disk_bytes: number;
  trash_bytes?: number;
  network: ResourceUsageNetwork;
  disk?: ResourceUsageDisk;
  state: ServerState;
  /** Server uptime in milliseconds. */
  uptime: number;
}
