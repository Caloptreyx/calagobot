import { BRANDING } from '../config/branding.js';
import { normalizePanelUrl } from './auth-urls.js';
import type {
  AdminApiAdminActivity,
  AdminApiLocation,
  AdminApiNest,
  AdminApiNestEgg,
  AdminApiNode,
  AdminApiNodeSystemOverview,
  AdminApiNodeSystemStats,
  AdminApiOAuthProvider,
  AdminApiOAuthProviderMapping,
  AdminApiRole,
  AdminApiServer,
  AdminApiServerLimits,
  AdminApiUser,
  AdminApiUserOAuthLink,
  AdminBackupStats,
  AdminGeneralStats,
  ApiAnnouncement,
  ApiDatabaseHost,
  ApiFullUser,
  ApiOAuthProvider,
  ApiServer,
  ApiServerActivity,
  ApiServerAllocation,
  ApiServerBackup,
  ApiServerBackupGroup,
  ApiServerDatabase,
  ApiServerDatabaseInstance,
  ApiServerDatabaseInstanceDatabase,
  ApiServerDatabaseInstanceUser,
  ApiServerDevice,
  ApiServerFeatureLimits,
  ApiServerMount,
  ApiServerSchedule,
  ApiServerScheduleStep,
  ApiServerSubuser,
  ApiServerTunnel,
  ApiServerVariable,
  ApiUserActivity,
  ApiUserApiKey,
  ApiUserCommandSnippet,
  ApiUserOAuthLink,
  ApiUserServerGroup,
  ApiUserSession,
  ApiUserSshKey,
  ArchiveFormat,
  AsyncOperationResponse,
  AutoStartBehavior,
  BackupUsage,
  CrashReport,
  CreateAdminServerPayload,
  CreateAdminUserPayload,
  CreateOAuthProviderPayload,
  DatabaseAgentType,
  DirectoryEntry,
  DirectorySizes,
  DiscoveredOAuthProvider,
  FileLinesResponse,
  FileListResponse,
  FileRevision,
  FileSearchRequest,
  FileSearchResponse,
  FirewallResponse,
  FirewallRule,
  OAuthProviderMappingMatcher,
  OAuthProviderMappingType,
  Paginated,
  PermissionsResponse,
  PowerAction,
  PublicSettingsResponse,
  QueryResultSet,
  ResourceHistory,
  ResourceUsage,
  ScheduleCondition,
  ScheduleStatus,
  ScheduleTrigger,
  SchemaTable,
  ServerBackupKind,
  ServerState,
  ServerTunnelResponse,
  StreamableArchiveFormat,
  TrashEntry,
  TunnelProtocol,
  UserCommandSnippetMatcher,
  WebsocketCredentials,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRY_DELAY_MS = 250;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_GET_RETRIES = 2;
const RETRYABLE_STATUS_CODES = new Set([429, 502, 503]);

type QueryParamPrimitive = string | number | boolean;
type QueryParams = Record<string, QueryParamPrimitive | readonly QueryParamPrimitive[] | undefined>;
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type SshKeyProvider = 'github' | 'gitlab' | 'launchpad';

export interface UpdateAccountProfilePayload {
  username?: string | null;
  name_first?: string | null;
  name_last?: string | null;
  language?: string | null;
}

export interface CreateCommandSnippetPayload {
  name: string;
  matcher: UserCommandSnippetMatcher;
  command: string;
}

export interface ListServersOptions {
  page?: number;
  perPage?: number;
  search?: string;
  other?: boolean;
}

export interface CompressFilesPayload {
  name?: string | null;
  format: ArchiveFormat;
  root?: string;
  files: string[];
  foreground?: boolean;
}

export interface PullFilePayload {
  root?: string;
  url: string;
  name?: string | null;
  use_header?: boolean;
  foreground?: boolean;
}

export interface RestoreTrashResult {
  restored: TrashEntry[];
  conflicts: { uuid: string; destination: string }[];
}

export interface ListBackupsOptions {
  page?: number;
  perPage?: number;
  search?: string;
  ungrouped?: boolean;
  kind?: ServerBackupKind;
  databaseInstanceUuid?: string;
  databaseType?: DatabaseAgentType;
}

export interface CreateBackupPayload {
  name?: string | null;
  backup_group_uuid?: string | null;
  database_instance_uuid?: string | null;
  ignored_files?: string[];
}

export interface UpdateBackupPayload {
  name?: string | null;
  backup_group_uuid?: string | null;
  locked?: boolean | null;
}

export interface RestoreBackupPayload {
  truncate_directory?: boolean;
  restore_startup?: boolean;
  database_instance_uuid?: string | null;
}

export interface ListDatabasesOptions {
  page?: number;
  perPage?: number;
  search?: string;
  includePassword?: boolean;
}

export interface CreateDatabaseInstancePayload {
  template_uuid: string;
  name: string;
  image?: string | null;
}

export interface DatabaseInstanceResources {
  memory_bytes: number;
  memory_limit_bytes: number;
  disk_bytes: number;
  state: ServerState;
  cpu_absolute: number;
  uptime: number;
}

export interface DatabaseInstanceDetails {
  instance: ApiServerDatabaseInstance;
  live?: {
    suspended: boolean;
    utilization: DatabaseInstanceResources;
  } | null;
}

export interface ExplorerQueryOptions {
  rows?: number;
  readOnly?: boolean;
  instanceUuid?: string;
}

export interface UpdateAllocationPayload {
  notes?: string | null;
  primary?: boolean | null;
}

export interface TunnelPortInput {
  port: number;
  protocols: TunnelProtocol[];
}

export interface StartupVariableUpdate {
  env_variable: string;
  value: string;
}

export interface UpdateSchedulePayload {
  name?: string | null;
  enabled?: boolean | null;
  triggers?: ScheduleTrigger[] | null;
  condition?: ScheduleCondition | null;
}

export interface CreateSubuserPayload {
  email: string;
  permissions: string[];
  ignored_files?: string[];
  captcha?: string | null;
}

export interface UpdateSubuserPayload {
  permissions?: string[] | null;
  ignored_files?: string[] | null;
}

export interface TrashSettingsInput {
  retention: number;
  usage_threshold: number;
}

export interface NodeBandwidthStatus {
  enabled: boolean;
  ready: boolean;
  reason?: string | null;
}

export interface UpdateAdminServerPayload {
  owner_uuid?: string | null;
  egg_uuid?: string | null;
  backup_configuration_uuid?: string | null;
  suspended?: boolean | null;
  external_id?: string | null;
  name?: string | null;
  description?: string | null;
  limits?: AdminApiServerLimits | null;
  pinned_cpus?: number[] | null;
  startup?: string | null;
  image?: string | null;
  labels?: Record<string, string> | null;
  auto_kill?: { enabled: boolean; seconds: number } | null;
  auto_start_behavior?: AutoStartBehavior | null;
  timezone?: string | null;
  trash?: TrashSettingsInput | null;
  hugepages_passthrough_enabled?: boolean | null;
  kvm_passthrough_enabled?: boolean | null;
  feature_limits?: ApiServerFeatureLimits | null;
}

export interface UpdateAdminUserPayload {
  role_uuid?: string | null;
  external_id?: string | null;
  username?: string | null;
  email?: string | null;
  name_first?: string | null;
  name_last?: string | null;
  password?: string | null;
  admin?: boolean | null;
  frozen?: boolean | null;
  suspended?: boolean | null;
  language?: string | null;
}

export interface CreateOAuthMappingPayload {
  name?: string | null;
  matcher: OAuthProviderMappingMatcher;
  mapping: OAuthProviderMappingType;
}

export class CalagopusApiError extends Error {
  readonly status: number;
  readonly errors: string[];
  readonly method: string;
  readonly path: string;

  constructor(status: number, errors: string[], method: string, path: string) {
    const detail = errors.length > 0 ? errors.join('; ') : `HTTP ${status}`;
    super(`Calagopus API ${method} ${path} failed (${status}): ${detail}`);
    this.name = 'CalagopusApiError';
    this.status = status;
    this.errors = errors;
    this.method = method;
    this.path = path;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export interface CalagopusClientOptions {
  baseUrl: string;
  apiKey?: string;
  impersonateUserUuid?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
}

interface InternalRequestOptions {
  method: HttpMethod;
  path: string;
  query?: QueryParams;
  jsonBody?: unknown;
  textBody?: string;
  responseType: 'json' | 'text' | 'void';
}

function encodeSegment(segment: string | number): string {
  return encodeURIComponent(String(segment));
}

function omitUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}

function parseApiErrorMessages(rawText: string, status: number, statusText: string): string[] {
  const trimmed = rawText.trim();
  if (trimmed.length > 0) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        if (Array.isArray(record['errors'])) {
          const messages = record['errors']
            .map((entry) => (typeof entry === 'string' ? entry : String(entry)))
            .filter((entry) => entry.length > 0);
          if (messages.length > 0) {
            return messages;
          }
        }
        if (typeof record['error'] === 'string' && record['error'].length > 0) {
          return [record['error']];
        }
        if (typeof record['message'] === 'string' && record['message'].length > 0) {
          return [record['message']];
        }
      }
    } catch {
      return [trimmed.slice(0, 500)];
    }
  }

  return [statusText || `HTTP ${status}`];
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }

  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1_000, MAX_RETRY_DELAY_MS);
  }

  const parsedDate = Date.parse(headerValue);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - Date.now();
    return delta > 0 ? Math.min(delta, MAX_RETRY_DELAY_MS) : 0;
  }

  return null;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class CalagopusClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly impersonateUserUuid?: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;

  readonly public: {
    getSettings: () => Promise<PublicSettingsResponse>;
    getLanguages: () => Promise<string[]>;
    getTimezones: () => Promise<string[]>;
    getAnnouncements: () => Promise<ApiAnnouncement[]>;
  };

  readonly account: {
    getProfile: () => Promise<ApiFullUser>;
    updateProfile: (body: UpdateAccountProfilePayload) => Promise<void>;
    getPermissions: () => Promise<PermissionsResponse>;
    getOAuthLinks: (page?: number, perPage?: number) => Promise<Paginated<ApiUserOAuthLink>>;
    getOAuthProviders: () => Promise<ApiOAuthProvider[]>;
    deleteOAuthLink: (uuid: string) => Promise<void>;
    getSessions: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiUserSession>>;
    revokeSession: (uuid: string) => Promise<void>;
    revokeOtherSessions: () => Promise<{ deleted: number }>;
    getSshKeys: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiUserSshKey>>;
    createSshKey: (name: string, publicKey: string) => Promise<ApiUserSshKey>;
    importSshKeys: (provider: SshKeyProvider, username: string) => Promise<ApiUserSshKey[]>;
    deleteSshKey: (uuid: string) => Promise<void>;
    getCommandSnippets: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiUserCommandSnippet>>;
    createCommandSnippet: (body: CreateCommandSnippetPayload) => Promise<ApiUserCommandSnippet>;
    deleteCommandSnippet: (uuid: string) => Promise<void>;
    getActivity: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiUserActivity>>;
    getApiKeyByIdentifier: (identifier: string) => Promise<ApiUserApiKey>;
  };

  readonly servers: {
    list: (opts?: ListServersOptions) => Promise<Paginated<ApiServer>>;
    get: (serverUuid: string) => Promise<ApiServer>;
    getResources: (serverUuid: string) => Promise<ResourceUsage>;
    getResourcesHistory: (
      serverUuid: string,
      start: string,
      end: string,
      points?: number,
    ) => Promise<ResourceHistory>;
    getNodeResources: (nodeUuid: string) => Promise<Record<string, ResourceUsage>>;
    power: (serverUuid: string, action: PowerAction) => Promise<void>;
    sendCommand: (serverUuid: string, command: string) => Promise<void>;
    getWebsocket: (serverUuid: string) => Promise<WebsocketCredentials>;
    getLogs: (serverUuid: string, lines?: number) => Promise<string>;
    getCrashes: (serverUuid: string) => Promise<CrashReport[]>;
    getCrashLog: (serverUuid: string, crashId: number) => Promise<string>;
    deleteCrash: (serverUuid: string, crashId: number) => Promise<void>;
    getGroups: () => Promise<ApiUserServerGroup[]>;
    getGroupServers: (
      groupUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServer>>;
    getEggCommandSnippets: (eggUuid: string) => Promise<ApiUserCommandSnippet[]>;
    getActivity: (
      serverUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServerActivity>>;
  };

  readonly files: {
    list: (
      serverUuid: string,
      directory?: string,
      page?: number,
      perPage?: number,
      sort?: string,
    ) => Promise<FileListResponse>;
    getContents: (serverUuid: string, file: string) => Promise<string>;
    getLines: (
      serverUuid: string,
      file: string,
      startLine: number,
      endLine: number,
    ) => Promise<FileLinesResponse>;
    write: (serverUuid: string, file: string, content: string) => Promise<void>;
    createDirectory: (serverUuid: string, root: string, name: string) => Promise<void>;
    rename: (
      serverUuid: string,
      root: string,
      files: { from: string; to: string }[],
    ) => Promise<{ renamed: number }>;
    delete: (
      serverUuid: string,
      root: string,
      files: string[],
      permanent?: boolean,
    ) => Promise<{ deleted: number; entries: TrashEntry[] }>;
    copy: (
      serverUuid: string,
      path: string,
      destination?: string | null,
      overwrite?: boolean,
      foreground?: boolean,
    ) => Promise<{ entry: DirectoryEntry } | AsyncOperationResponse>;
    compress: (
      serverUuid: string,
      body: CompressFilesPayload,
    ) => Promise<{ entry: DirectoryEntry } | AsyncOperationResponse>;
    decompress: (
      serverUuid: string,
      root: string,
      file: string,
      foreground?: boolean,
    ) => Promise<AsyncOperationResponse | Record<string, never>>;
    pull: (
      serverUuid: string,
      body: PullFilePayload,
    ) => Promise<AsyncOperationResponse | Record<string, never>>;
    getDownloadUrl: (
      serverUuid: string,
      root: string,
      files: string[],
      directory?: boolean,
      archiveFormat?: StreamableArchiveFormat,
    ) => Promise<string>;
    getUploadUrl: (serverUuid: string) => Promise<string>;
    search: (serverUuid: string, body: FileSearchRequest) => Promise<FileSearchResponse>;
    getDirectorySizes: (
      serverUuid: string,
      directory?: string,
      depth?: number,
    ) => Promise<DirectorySizes>;
    getLargestDirectories: (serverUuid: string, directory?: string) => Promise<DirectoryEntry[]>;
    getRevisions: (serverUuid: string, file: string) => Promise<FileRevision[]>;
    getRevisionContent: (
      serverUuid: string,
      file: string,
      revisionId: number,
    ) => Promise<string>;
    listTrash: (
      serverUuid: string,
      page?: number,
      perPage?: number,
    ) => Promise<Paginated<TrashEntry>>;
    restoreTrash: (
      serverUuid: string,
      entries: { uuid: string; path: string }[],
      overwrite?: boolean,
    ) => Promise<RestoreTrashResult>;
    emptyTrash: (serverUuid: string, uuids?: string[]) => Promise<{ deleted: number }>;
  };

  readonly backups: {
    list: (serverUuid: string, opts?: ListBackupsOptions) => Promise<Paginated<ApiServerBackup>>;
    create: (serverUuid: string, body?: CreateBackupPayload) => Promise<ApiServerBackup>;
    get: (serverUuid: string, backupUuid: string) => Promise<ApiServerBackup>;
    update: (
      serverUuid: string,
      backupUuid: string,
      body: UpdateBackupPayload,
    ) => Promise<void>;
    delete: (serverUuid: string, backupUuid: string) => Promise<void>;
    getDownloadUrl: (
      serverUuid: string,
      backupUuid: string,
      archiveFormat?: StreamableArchiveFormat,
    ) => Promise<string>;
    restore: (
      serverUuid: string,
      backupUuid: string,
      body?: RestoreBackupPayload,
    ) => Promise<void>;
    listGroups: (serverUuid: string) => Promise<ApiServerBackupGroup[]>;
    getUsage: (serverUuid: string) => Promise<BackupUsage>;
  };

  readonly databases: {
    list: (
      serverUuid: string,
      opts?: ListDatabasesOptions,
    ) => Promise<Paginated<ApiServerDatabase>>;
    create: (
      serverUuid: string,
      databaseHostUuid: string,
      name: string,
    ) => Promise<ApiServerDatabase>;
    delete: (serverUuid: string, databaseUuid: string) => Promise<void>;
    rotatePassword: (serverUuid: string, databaseUuid: string) => Promise<string | null>;
    listHosts: (serverUuid: string) => Promise<ApiDatabaseHost[]>;
    listInstances: (
      serverUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServerDatabaseInstance>>;
    createInstance: (
      serverUuid: string,
      body: CreateDatabaseInstancePayload,
    ) => Promise<ApiServerDatabaseInstance>;
    getInstance: (serverUuid: string, instanceUuid: string) => Promise<DatabaseInstanceDetails>;
    deleteInstance: (serverUuid: string, instanceUuid: string, force?: boolean) => Promise<void>;
    powerInstance: (
      serverUuid: string,
      instanceUuid: string,
      action: PowerAction,
    ) => Promise<void>;
    getInstanceResources: (
      serverUuid: string,
      instanceUuid: string,
    ) => Promise<DatabaseInstanceResources>;
    getInstanceLogs: (
      serverUuid: string,
      instanceUuid: string,
      lines?: number,
    ) => Promise<string>;
    listInstanceDatabases: (
      serverUuid: string,
      instanceUuid: string,
    ) => Promise<ApiServerDatabaseInstanceDatabase[]>;
    listInstanceUsers: (
      serverUuid: string,
      instanceUuid: string,
    ) => Promise<ApiServerDatabaseInstanceUser[]>;
    explorerSchema: (
      serverUuid: string,
      databaseUuid: string,
      instanceUuid?: string,
    ) => Promise<{ tables: SchemaTable[]; truncated: boolean }>;
    explorerQuery: (
      serverUuid: string,
      databaseUuid: string,
      query: string,
      opts?: ExplorerQueryOptions,
    ) => Promise<QueryResultSet[]>;
  };

  readonly network: {
    listAllocations: (
      serverUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServerAllocation>>;
    createAllocation: (serverUuid: string) => Promise<ApiServerAllocation>;
    updateAllocation: (
      serverUuid: string,
      allocationUuid: string,
      body: UpdateAllocationPayload,
    ) => Promise<void>;
    deleteAllocation: (serverUuid: string, allocationUuid: string) => Promise<void>;
    getFirewall: (serverUuid: string) => Promise<FirewallResponse>;
    updateFirewall: (serverUuid: string, rules: FirewallRule[]) => Promise<void>;
    getTunnel: (serverUuid: string) => Promise<ServerTunnelResponse>;
    createTunnel: (serverUuid: string, name?: string | null) => Promise<ApiServerTunnel>;
    deleteTunnel: (serverUuid: string) => Promise<void>;
    updateTunnelPorts: (serverUuid: string, ports: TunnelPortInput[]) => Promise<void>;
    connectTunnel: (serverUuid: string, targetServerUuid: string) => Promise<void>;
    disconnectTunnel: (
      serverUuid: string,
      connectionUuid: string,
      incoming: boolean,
    ) => Promise<void>;
  };

  readonly startup: {
    listVariables: (serverUuid: string) => Promise<ApiServerVariable[]>;
    updateVariables: (
      serverUuid: string,
      variables: StartupVariableUpdate[],
    ) => Promise<void>;
    updateCommand: (serverUuid: string, command: string) => Promise<void>;
    updateDockerImage: (serverUuid: string, image: string) => Promise<void>;
  };

  readonly schedules: {
    list: (
      serverUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServerSchedule>>;
    get: (serverUuid: string, scheduleUuid: string) => Promise<ApiServerSchedule>;
    getStatus: (serverUuid: string, scheduleUuid: string) => Promise<ScheduleStatus>;
    getSteps: (serverUuid: string, scheduleUuid: string) => Promise<ApiServerScheduleStep[]>;
    trigger: (
      serverUuid: string,
      scheduleUuid: string,
      skipCondition?: boolean,
    ) => Promise<void>;
    abort: (serverUuid: string, scheduleUuid: string) => Promise<void>;
    update: (
      serverUuid: string,
      scheduleUuid: string,
      body: UpdateSchedulePayload,
    ) => Promise<void>;
    delete: (serverUuid: string, scheduleUuid: string) => Promise<void>;
  };

  readonly subusers: {
    list: (
      serverUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServerSubuser>>;
    create: (serverUuid: string, body: CreateSubuserPayload) => Promise<ApiServerSubuser>;
    update: (
      serverUuid: string,
      subuserUuid: string,
      body: UpdateSubuserPayload,
    ) => Promise<void>;
    delete: (serverUuid: string, subuserUuid: string) => Promise<void>;
  };

  readonly settings: {
    rename: (
      serverUuid: string,
      name?: string | null,
      description?: string | null,
    ) => Promise<void>;
    reinstall: (
      serverUuid: string,
      truncateDirectory: boolean,
      startOnCompletion?: boolean,
    ) => Promise<void>;
    cancelInstall: (serverUuid: string) => Promise<void>;
    updateAutoKill: (
      serverUuid: string,
      enabled: boolean,
      seconds?: number | null,
    ) => Promise<void>;
    updateAutoStart: (serverUuid: string, behavior: AutoStartBehavior) => Promise<void>;
    getTimezone: (serverUuid: string) => Promise<string | null>;
    updateTimezone: (serverUuid: string, timezone: string | null) => Promise<void>;
    updateTrash: (serverUuid: string, custom: TrashSettingsInput | null) => Promise<void>;
  };

  readonly mounts: {
    list: (
      serverUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServerMount>>;
    attach: (serverUuid: string, mountUuid: string) => Promise<void>;
    detach: (serverUuid: string, mountUuid: string) => Promise<void>;
  };

  readonly devices: {
    list: (
      serverUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<ApiServerDevice>>;
    attach: (serverUuid: string, deviceUuid: string) => Promise<void>;
    detach: (serverUuid: string, deviceUuid: string) => Promise<void>;
  };

  readonly admin: {
    getGeneralStats: () => Promise<AdminGeneralStats>;
    getBackupStats: () => Promise<AdminBackupStats>;
    listNodes: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiNode>>;
    getNode: (nodeUuid: string) => Promise<AdminApiNode>;
    getNodeSystemOverview: (nodeUuid: string) => Promise<AdminApiNodeSystemOverview>;
    getNodeSystemStats: (nodeUuid: string) => Promise<AdminApiNodeSystemStats>;
    getNodeBandwidth: (nodeUuid: string) => Promise<NodeBandwidthStatus>;
    listServers: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiServer>>;
    getServer: (serverUuid: string) => Promise<AdminApiServer>;
    createServer: (body: CreateAdminServerPayload) => Promise<AdminApiServer>;
    updateServer: (serverUuid: string, body: UpdateAdminServerPayload) => Promise<void>;
    deleteServer: (
      serverUuid: string,
      force?: boolean,
      deleteBackups?: boolean,
    ) => Promise<void>;
    listUsers: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiUser>>;
    getUser: (userUuid: string) => Promise<AdminApiUser>;
    createUser: (body: CreateAdminUserPayload) => Promise<AdminApiUser>;
    updateUser: (userUuid: string, body: UpdateAdminUserPayload) => Promise<void>;
    getUserServers: (
      userUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
      owned?: boolean,
    ) => Promise<Paginated<AdminApiServer>>;
    listRoles: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiRole>>;
    listOAuthProviders: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiOAuthProvider>>;
    discoverOAuthProvider: (url: string) => Promise<DiscoveredOAuthProvider>;
    createOAuthProvider: (body: CreateOAuthProviderPayload) => Promise<AdminApiOAuthProvider>;
    deleteOAuthProvider: (providerUuid: string) => Promise<void>;
    lookupOAuthUser: (
      providerUuid: string,
      identifier: string,
    ) => Promise<AdminApiUserOAuthLink>;
    listOAuthMappings: (
      providerUuid: string,
      page?: number,
      perPage?: number,
    ) => Promise<Paginated<AdminApiOAuthProviderMapping>>;
    createOAuthMapping: (
      providerUuid: string,
      body: CreateOAuthMappingPayload,
    ) => Promise<AdminApiOAuthProviderMapping>;
    deleteOAuthMapping: (providerUuid: string, mappingUuid: string) => Promise<void>;
    listLocations: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiLocation>>;
    listNests: (
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiNest>>;
    listNestEggs: (
      nestUuid: string,
      page?: number,
      perPage?: number,
      search?: string,
    ) => Promise<Paginated<AdminApiNestEgg>>;
    getActivity: (
      page?: number,
      perPage?: number,
      search?: string,
      userUuid?: string,
    ) => Promise<Paginated<AdminApiAdminActivity>>;
  };

  constructor(options: CalagopusClientOptions) {
    this.baseUrl = normalizePanelUrl(options.baseUrl);
    this.apiKey = options.apiKey;
    this.impersonateUserUuid = options.impersonateUserUuid;
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

    this.public = {
      getSettings: () => this.getJson<PublicSettingsResponse>('/api/settings'),
      getLanguages: async () => {
        const res = await this.getJson<{ languages: string[] }>('/api/languages');
        return res.languages;
      },
      getTimezones: async () => {
        const res = await this.getJson<{ timezones: string[] }>('/api/timezones');
        return res.timezones;
      },
      getAnnouncements: async () => {
        const res = await this.getJson<{ announcements: ApiAnnouncement[] }>('/api/announcements');
        return res.announcements;
      },
    };

    this.account = {
      getProfile: async () => {
        const res = await this.getJson<{ user: ApiFullUser }>('/api/client/account');
        return res.user;
      },
      updateProfile: (body) => this.sendVoid('PATCH', '/api/client/account', undefined, body),
      getPermissions: () => this.getJson<PermissionsResponse>('/api/client/permissions'),
      getOAuthLinks: async (page = 1, perPage = 25) => {
        const res = await this.getJson<{ oauth_links: Paginated<ApiUserOAuthLink> }>(
          '/api/client/account/oauth-links',
          { page, per_page: perPage },
        );
        return res.oauth_links;
      },
      getOAuthProviders: async () => {
        const res = await this.getJson<{ oauth_providers: ApiOAuthProvider[] }>(
          '/api/client/account/oauth-links/providers',
        );
        return res.oauth_providers;
      },
      deleteOAuthLink: (uuid) =>
        this.sendVoid('DELETE', `/api/client/account/oauth-links/${encodeSegment(uuid)}`),
      getSessions: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ sessions: Paginated<ApiUserSession> }>(
          '/api/client/account/sessions',
          { page, per_page: perPage, search },
        );
        return res.sessions;
      },
      revokeSession: (uuid) =>
        this.sendVoid('DELETE', `/api/client/account/sessions/${encodeSegment(uuid)}`),
      revokeOtherSessions: () =>
        this.sendJson<{ deleted: number }>('DELETE', '/api/client/account/sessions'),
      getSshKeys: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ ssh_keys: Paginated<ApiUserSshKey> }>(
          '/api/client/account/ssh-keys',
          { page, per_page: perPage, search },
        );
        return res.ssh_keys;
      },
      createSshKey: async (name, publicKey) => {
        const res = await this.sendJson<{ ssh_key: ApiUserSshKey }>(
          'POST',
          '/api/client/account/ssh-keys',
          undefined,
          { name, public_key: publicKey },
        );
        return res.ssh_key;
      },
      importSshKeys: async (provider, username) => {
        const res = await this.sendJson<{ ssh_keys: ApiUserSshKey[] }>(
          'POST',
          '/api/client/account/ssh-keys/import',
          undefined,
          { provider, username },
        );
        return res.ssh_keys;
      },
      deleteSshKey: (uuid) =>
        this.sendVoid('DELETE', `/api/client/account/ssh-keys/${encodeSegment(uuid)}`),
      getCommandSnippets: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ command_snippets: Paginated<ApiUserCommandSnippet> }>(
          '/api/client/account/command-snippets',
          { page, per_page: perPage, search },
        );
        return res.command_snippets;
      },
      createCommandSnippet: async (body) => {
        const res = await this.sendJson<{ command_snippet: ApiUserCommandSnippet }>(
          'POST',
          '/api/client/account/command-snippets',
          undefined,
          body,
        );
        return res.command_snippet;
      },
      deleteCommandSnippet: (uuid) =>
        this.sendVoid('DELETE', `/api/client/account/command-snippets/${encodeSegment(uuid)}`),
      getActivity: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ activities: Paginated<ApiUserActivity> }>(
          '/api/client/account/activity',
          { page, per_page: perPage, search },
        );
        return res.activities;
      },
      getApiKeyByIdentifier: async (identifier) => {
        const res = await this.getJson<{ api_key: ApiUserApiKey }>(
          `/api/client/account/api-keys/identifier/${encodeSegment(identifier)}`,
        );
        return res.api_key;
      },
    };

    this.servers = {
      list: async (opts) => {
        const res = await this.getJson<{ servers: Paginated<ApiServer> }>('/api/client/servers', {
          page: opts?.page ?? 1,
          per_page: opts?.perPage ?? 25,
          search: opts?.search,
          other: opts?.other ?? false,
        });
        return res.servers;
      },
      get: async (serverUuid) => {
        const res = await this.getJson<{ server: ApiServer }>(
          `/api/client/servers/${encodeSegment(serverUuid)}`,
        );
        return res.server;
      },
      getResources: async (serverUuid) => {
        const res = await this.getJson<{ resources: ResourceUsage }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/resources`,
        );
        return res.resources;
      },
      getResourcesHistory: async (serverUuid, start, end, points = 48) => {
        const res = await this.getJson<{ history: ResourceHistory }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/resources/history`,
          { start, end, points },
        );
        return res.history;
      },
      getNodeResources: async (nodeUuid) => {
        const res = await this.getJson<{ resources: Record<string, ResourceUsage> }>(
          `/api/client/servers/nodes/${encodeSegment(nodeUuid)}/resources`,
        );
        return res.resources;
      },
      power: (serverUuid, action) =>
        this.sendVoid('POST', `/api/client/servers/${encodeSegment(serverUuid)}/power`, undefined, {
          action,
        }),
      sendCommand: (serverUuid, command) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/command`,
          undefined,
          { command },
        ),
      getWebsocket: (serverUuid) =>
        this.getJson<WebsocketCredentials>(
          `/api/client/servers/${encodeSegment(serverUuid)}/websocket`,
        ),
      getLogs: (serverUuid, lines = 100) =>
        this.getText(`/api/client/servers/${encodeSegment(serverUuid)}/logs`, { lines }),
      getCrashes: async (serverUuid) => {
        const res = await this.getJson<{ crashes: CrashReport[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/logs/crashes`,
        );
        return res.crashes;
      },
      getCrashLog: (serverUuid, crashId) =>
        this.getText(
          `/api/client/servers/${encodeSegment(serverUuid)}/logs/crashes/${encodeSegment(crashId)}`,
        ),
      deleteCrash: (serverUuid, crashId) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/logs/crashes/${encodeSegment(crashId)}`,
        ),
      getGroups: async () => {
        const res = await this.getJson<{ server_groups: ApiUserServerGroup[] }>(
          '/api/client/servers/groups',
        );
        return res.server_groups;
      },
      getGroupServers: async (groupUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ servers: Paginated<ApiServer> }>(
          `/api/client/servers/groups/${encodeSegment(groupUuid)}`,
          { page, per_page: perPage, search },
        );
        return res.servers;
      },
      getEggCommandSnippets: async (eggUuid) => {
        const res = await this.getJson<{ command_snippets: ApiUserCommandSnippet[] }>(
          `/api/client/servers/eggs/${encodeSegment(eggUuid)}/command-snippets`,
        );
        return res.command_snippets;
      },
      getActivity: async (serverUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ activities: Paginated<ApiServerActivity> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/activity`,
          { page, per_page: perPage, search },
        );
        return res.activities;
      },
    };

    this.files = {
      list: (serverUuid, directory = '/', page = 1, perPage = 50, sort = 'name_asc') =>
        this.getJson<FileListResponse>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/list`,
          { directory, page, per_page: perPage, sort },
        ),
      getContents: (serverUuid, file) =>
        this.getText(`/api/client/servers/${encodeSegment(serverUuid)}/files/contents`, { file }),
      getLines: (serverUuid, file, startLine, endLine) =>
        this.getJson<FileLinesResponse>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/lines`,
          { file, start_line: startLine, end_line: endLine },
        ),
      write: (serverUuid, file, content) =>
        this.request<void>({
          method: 'POST',
          path: `/api/client/servers/${encodeSegment(serverUuid)}/files/write`,
          query: { file },
          textBody: content,
          responseType: 'void',
        }),
      createDirectory: (serverUuid, root, name) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/create-directory`,
          undefined,
          { root, name },
        ),
      rename: (serverUuid, root, files) =>
        this.sendJson<{ renamed: number }>(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/rename`,
          undefined,
          { root, files },
        ),
      delete: (serverUuid, root, files, permanent) =>
        this.sendJson<{ deleted: number; entries: TrashEntry[] }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/delete`,
          undefined,
          omitUndefined({ root, files, permanent }),
        ),
      copy: (serverUuid, path, destination, overwrite, foreground) =>
        this.sendJson<{ entry: DirectoryEntry } | AsyncOperationResponse>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/copy`,
          undefined,
          omitUndefined({ path, destination, overwrite, foreground }),
        ),
      compress: (serverUuid, body) =>
        this.sendJson<{ entry: DirectoryEntry } | AsyncOperationResponse>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/compress`,
          undefined,
          body,
        ),
      decompress: (serverUuid, root, file, foreground) =>
        this.sendJson<AsyncOperationResponse | Record<string, never>>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/decompress`,
          undefined,
          omitUndefined({ root, file, foreground }),
        ),
      pull: (serverUuid, body) =>
        this.sendJson<AsyncOperationResponse | Record<string, never>>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/pull`,
          undefined,
          body,
        ),
      getDownloadUrl: async (
        serverUuid,
        root,
        files,
        directory = false,
        archiveFormat = 'tar_gz',
      ) => {
        const res = await this.getJson<{ url: string }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/download`,
          {
            root,
            files,
            directory,
            archive_format: archiveFormat,
          },
        );
        return res.url;
      },
      getUploadUrl: async (serverUuid) => {
        const res = await this.getJson<{ url: string }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/upload`,
        );
        return res.url;
      },
      search: (serverUuid, body) =>
        this.sendJson<FileSearchResponse>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/search`,
          undefined,
          body,
        ),
      getDirectorySizes: async (serverUuid, directory = '/', depth) => {
        const res = await this.getJson<{ directory_sizes: DirectorySizes }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/directory-sizes`,
          { directory, depth },
        );
        return res.directory_sizes;
      },
      getLargestDirectories: async (serverUuid, directory = '/') => {
        const res = await this.getJson<{ largest_directories: DirectoryEntry[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/largest-directories`,
          { directory },
        );
        return res.largest_directories;
      },
      getRevisions: async (serverUuid, file) => {
        const res = await this.getJson<{ revisions: FileRevision[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/revisions`,
          { file },
        );
        return res.revisions;
      },
      getRevisionContent: (serverUuid, file, revisionId) =>
        this.getText(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/revisions/${encodeSegment(revisionId)}`,
          { file },
        ),
      listTrash: async (serverUuid, page = 1, perPage = 25) => {
        const res = await this.getJson<{ entries: Paginated<TrashEntry> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/files/trash`,
          { page, per_page: perPage },
        );
        return res.entries;
      },
      restoreTrash: (serverUuid, entries, overwrite) =>
        this.sendJson<RestoreTrashResult>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/trash/restore`,
          undefined,
          omitUndefined({ entries, overwrite }),
        ),
      emptyTrash: (serverUuid, uuids) =>
        this.sendJson<{ deleted: number }>(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/files/trash`,
          undefined,
          {
            selector:
              uuids && uuids.length > 0 ? { type: 'uuids', uuids } : { type: 'all' },
          },
        ),
    };

    this.backups = {
      list: async (serverUuid, opts) => {
        const res = await this.getJson<{ backups: Paginated<ApiServerBackup> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/backups`,
          {
            page: opts?.page ?? 1,
            per_page: opts?.perPage ?? 25,
            search: opts?.search,
            ungrouped: opts?.ungrouped ?? false,
            kind: opts?.kind,
            database_instance_uuid: opts?.databaseInstanceUuid,
            database_type: opts?.databaseType,
          },
        );
        return res.backups;
      },
      create: async (serverUuid, body) => {
        const res = await this.sendJson<{ backup: ApiServerBackup }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/backups`,
          undefined,
          {
            ...body,
            ignored_files: body?.ignored_files ?? [],
          },
        );
        return res.backup;
      },
      get: async (serverUuid, backupUuid) => {
        const res = await this.getJson<{ backup: ApiServerBackup }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/backups/${encodeSegment(backupUuid)}`,
        );
        return res.backup;
      },
      update: (serverUuid, backupUuid, body) =>
        this.sendVoid(
          'PATCH',
          `/api/client/servers/${encodeSegment(serverUuid)}/backups/${encodeSegment(backupUuid)}`,
          undefined,
          body,
        ),
      delete: (serverUuid, backupUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/backups/${encodeSegment(backupUuid)}`,
        ),
      getDownloadUrl: async (serverUuid, backupUuid, archiveFormat = 'tar_gz') => {
        const res = await this.getJson<{ url: string }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/backups/${encodeSegment(backupUuid)}/download`,
          { archive_format: archiveFormat },
        );
        return res.url;
      },
      restore: (serverUuid, backupUuid, body) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/backups/${encodeSegment(backupUuid)}/restore`,
          undefined,
          body ?? {},
        ),
      listGroups: async (serverUuid) => {
        const res = await this.getJson<{ backup_groups: ApiServerBackupGroup[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/backups/groups`,
        );
        return res.backup_groups;
      },
      getUsage: async (serverUuid) => {
        const res = await this.getJson<{ usage: BackupUsage }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/backups/usage`,
        );
        return res.usage;
      },
    };

    this.databases = {
      list: async (serverUuid, opts) => {
        const res = await this.getJson<{ databases: Paginated<ApiServerDatabase> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases`,
          {
            page: opts?.page ?? 1,
            per_page: opts?.perPage ?? 25,
            search: opts?.search,
            include_password: opts?.includePassword ?? false,
          },
        );
        return res.databases;
      },
      create: async (serverUuid, databaseHostUuid, name) => {
        const res = await this.sendJson<{ database: ApiServerDatabase }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/databases`,
          undefined,
          { database_host_uuid: databaseHostUuid, name },
        );
        return res.database;
      },
      delete: (serverUuid, databaseUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/${encodeSegment(databaseUuid)}`,
        ),
      rotatePassword: async (serverUuid, databaseUuid) => {
        const res = await this.sendJson<{ password?: string | null }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/${encodeSegment(databaseUuid)}/rotate-password`,
        );
        return res.password ?? null;
      },
      listHosts: async (serverUuid) => {
        const res = await this.getJson<{ database_hosts: ApiDatabaseHost[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/hosts`,
        );
        return res.database_hosts;
      },
      listInstances: async (serverUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ instances: Paginated<ApiServerDatabaseInstance> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances`,
          { page, per_page: perPage, search },
        );
        return res.instances;
      },
      createInstance: async (serverUuid, body) => {
        const res = await this.sendJson<{ instance: ApiServerDatabaseInstance }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances`,
          undefined,
          body,
        );
        return res.instance;
      },
      getInstance: (serverUuid, instanceUuid) =>
        this.getJson<DatabaseInstanceDetails>(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}`,
        ),
      deleteInstance: (serverUuid, instanceUuid, force = false) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}`,
          { force },
        ),
      powerInstance: (serverUuid, instanceUuid, action) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}/power`,
          undefined,
          { action },
        ),
      getInstanceResources: async (serverUuid, instanceUuid) => {
        const res = await this.getJson<{ resources: DatabaseInstanceResources }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}/resources`,
        );
        return res.resources;
      },
      getInstanceLogs: (serverUuid, instanceUuid, lines = 100) =>
        this.getText(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}/logs`,
          { lines },
        ),
      listInstanceDatabases: async (serverUuid, instanceUuid) => {
        const res = await this.getJson<{ databases: ApiServerDatabaseInstanceDatabase[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}/databases`,
        );
        return res.databases;
      },
      listInstanceUsers: async (serverUuid, instanceUuid) => {
        const res = await this.getJson<{ users: ApiServerDatabaseInstanceUser[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}/users`,
        );
        return res.users;
      },
      explorerSchema: (serverUuid, databaseUuid, instanceUuid) => {
        const path = instanceUuid
          ? `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(instanceUuid)}/databases/${encodeSegment(databaseUuid)}/explorer/schema`
          : `/api/client/servers/${encodeSegment(serverUuid)}/databases/${encodeSegment(databaseUuid)}/explorer/schema`;
        return this.getJson<{ tables: SchemaTable[]; truncated: boolean }>(path);
      },
      explorerQuery: async (serverUuid, databaseUuid, query, opts) => {
        const path = opts?.instanceUuid
          ? `/api/client/servers/${encodeSegment(serverUuid)}/databases/instances/${encodeSegment(opts.instanceUuid)}/databases/${encodeSegment(databaseUuid)}/explorer/query`
          : `/api/client/servers/${encodeSegment(serverUuid)}/databases/${encodeSegment(databaseUuid)}/explorer/query`;
        const res = await this.sendJson<{ results: QueryResultSet[] }>(
          'POST',
          path,
          undefined,
          omitUndefined({
            query,
            rows: opts?.rows,
            read_only: opts?.readOnly,
          }),
        );
        return res.results;
      },
    };

    this.network = {
      listAllocations: async (serverUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ allocations: Paginated<ApiServerAllocation> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/allocations`,
          { page, per_page: perPage, search },
        );
        return res.allocations;
      },
      createAllocation: async (serverUuid) => {
        const res = await this.sendJson<{ allocation: ApiServerAllocation }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/allocations`,
        );
        return res.allocation;
      },
      updateAllocation: (serverUuid, allocationUuid, body) =>
        this.sendVoid(
          'PATCH',
          `/api/client/servers/${encodeSegment(serverUuid)}/allocations/${encodeSegment(allocationUuid)}`,
          undefined,
          body,
        ),
      deleteAllocation: (serverUuid, allocationUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/allocations/${encodeSegment(allocationUuid)}`,
        ),
      getFirewall: (serverUuid) =>
        this.getJson<FirewallResponse>(
          `/api/client/servers/${encodeSegment(serverUuid)}/firewall`,
        ),
      updateFirewall: (serverUuid, rules) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/firewall`,
          undefined,
          { rules },
        ),
      getTunnel: (serverUuid) =>
        this.getJson<ServerTunnelResponse>(
          `/api/client/servers/${encodeSegment(serverUuid)}/tunnel`,
        ),
      createTunnel: async (serverUuid, name) => {
        const res = await this.sendJson<{ tunnel: ApiServerTunnel }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/tunnel`,
          undefined,
          omitUndefined({ name }),
        );
        return res.tunnel;
      },
      deleteTunnel: (serverUuid) =>
        this.sendVoid('DELETE', `/api/client/servers/${encodeSegment(serverUuid)}/tunnel`),
      updateTunnelPorts: (serverUuid, ports) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/tunnel/ports`,
          undefined,
          { ports },
        ),
      connectTunnel: (serverUuid, targetServerUuid) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/tunnel/connections`,
          undefined,
          { server: targetServerUuid },
        ),
      disconnectTunnel: (serverUuid, connectionUuid, incoming) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/tunnel/connections/${encodeSegment(connectionUuid)}`,
          { incoming },
        ),
    };

    this.startup = {
      listVariables: async (serverUuid) => {
        const res = await this.getJson<{ variables: ApiServerVariable[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/startup/variables`,
        );
        return res.variables;
      },
      updateVariables: (serverUuid, variables) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/startup/variables`,
          undefined,
          { variables },
        ),
      updateCommand: (serverUuid, command) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/startup/command`,
          undefined,
          { command },
        ),
      updateDockerImage: (serverUuid, image) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/startup/docker-image`,
          undefined,
          { image },
        ),
    };

    this.schedules = {
      list: async (serverUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ schedules: Paginated<ApiServerSchedule> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules`,
          { page, per_page: perPage, search },
        );
        return res.schedules;
      },
      get: async (serverUuid, scheduleUuid) => {
        const res = await this.getJson<{ schedule: ApiServerSchedule }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules/${encodeSegment(scheduleUuid)}`,
        );
        return res.schedule;
      },
      getStatus: async (serverUuid, scheduleUuid) => {
        const res = await this.getJson<{ status: ScheduleStatus }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules/${encodeSegment(scheduleUuid)}/status`,
        );
        return res.status;
      },
      getSteps: async (serverUuid, scheduleUuid) => {
        const res = await this.getJson<{ schedule_steps: ApiServerScheduleStep[] }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules/${encodeSegment(scheduleUuid)}/steps`,
        );
        return res.schedule_steps;
      },
      trigger: (serverUuid, scheduleUuid, skipCondition) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules/${encodeSegment(scheduleUuid)}/trigger`,
          undefined,
          omitUndefined({ skip_condition: skipCondition }),
        ),
      abort: (serverUuid, scheduleUuid) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules/${encodeSegment(scheduleUuid)}/abort`,
        ),
      update: (serverUuid, scheduleUuid, body) =>
        this.sendVoid(
          'PATCH',
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules/${encodeSegment(scheduleUuid)}`,
          undefined,
          body,
        ),
      delete: (serverUuid, scheduleUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/schedules/${encodeSegment(scheduleUuid)}`,
        ),
    };

    this.subusers = {
      list: async (serverUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ subusers: Paginated<ApiServerSubuser> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/subusers`,
          { page, per_page: perPage, search },
        );
        return res.subusers;
      },
      create: async (serverUuid, body) => {
        const res = await this.sendJson<{ subuser: ApiServerSubuser }>(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/subusers`,
          undefined,
          {
            ...body,
            ignored_files: body.ignored_files ?? [],
          },
        );
        return res.subuser;
      },
      update: (serverUuid, subuserUuid, body) =>
        this.sendVoid(
          'PATCH',
          `/api/client/servers/${encodeSegment(serverUuid)}/subusers/${encodeSegment(subuserUuid)}`,
          undefined,
          body,
        ),
      delete: (serverUuid, subuserUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/subusers/${encodeSegment(subuserUuid)}`,
        ),
    };

    this.settings = {
      rename: (serverUuid, name, description) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/rename`,
          undefined,
          omitUndefined({ name, description }),
        ),
      reinstall: (serverUuid, truncateDirectory, startOnCompletion) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/install`,
          undefined,
          omitUndefined({
            truncate_directory: truncateDirectory,
            start_on_completion: startOnCompletion,
          }),
        ),
      cancelInstall: (serverUuid) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/install/cancel`,
        ),
      updateAutoKill: (serverUuid, enabled, seconds) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/auto-kill`,
          undefined,
          omitUndefined({ enabled, seconds }),
        ),
      updateAutoStart: (serverUuid, behavior) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/auto-start`,
          undefined,
          { behavior },
        ),
      getTimezone: async (serverUuid) => {
        const res = await this.getJson<{ default_timezone?: string | null }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/timezone`,
        );
        return res.default_timezone ?? null;
      },
      updateTimezone: (serverUuid, timezone) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/timezone`,
          undefined,
          { timezone },
        ),
      updateTrash: (serverUuid, custom) =>
        this.sendVoid(
          'PUT',
          `/api/client/servers/${encodeSegment(serverUuid)}/settings/trash`,
          undefined,
          { custom },
        ),
    };

    this.mounts = {
      list: async (serverUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ mounts: Paginated<ApiServerMount> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/mounts`,
          { page, per_page: perPage, search },
        );
        return res.mounts;
      },
      attach: (serverUuid, mountUuid) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/mounts`,
          undefined,
          { mount_uuid: mountUuid },
        ),
      detach: (serverUuid, mountUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/mounts/${encodeSegment(mountUuid)}`,
        ),
    };

    this.devices = {
      list: async (serverUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ devices: Paginated<ApiServerDevice> }>(
          `/api/client/servers/${encodeSegment(serverUuid)}/devices`,
          { page, per_page: perPage, search },
        );
        return res.devices;
      },
      attach: (serverUuid, deviceUuid) =>
        this.sendVoid(
          'POST',
          `/api/client/servers/${encodeSegment(serverUuid)}/devices`,
          undefined,
          { device_uuid: deviceUuid },
        ),
      detach: (serverUuid, deviceUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/client/servers/${encodeSegment(serverUuid)}/devices/${encodeSegment(deviceUuid)}`,
        ),
    };

    this.admin = {
      getGeneralStats: async () => {
        const res = await this.getJson<{ stats: AdminGeneralStats }>('/api/admin/stats/general');
        return res.stats;
      },
      getBackupStats: () => this.getJson<AdminBackupStats>('/api/admin/stats/backups'),
      listNodes: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ nodes: Paginated<AdminApiNode> }>('/api/admin/nodes', {
          page,
          per_page: perPage,
          search,
        });
        return res.nodes;
      },
      getNode: async (nodeUuid) => {
        const res = await this.getJson<{ node: AdminApiNode }>(
          `/api/admin/nodes/${encodeSegment(nodeUuid)}`,
        );
        return res.node;
      },
      getNodeSystemOverview: (nodeUuid) =>
        this.getJson<AdminApiNodeSystemOverview>(
          `/api/admin/nodes/${encodeSegment(nodeUuid)}/system/overview`,
        ),
      getNodeSystemStats: async (nodeUuid) => {
        const res = await this.getJson<{ stats: AdminApiNodeSystemStats }>(
          `/api/admin/nodes/${encodeSegment(nodeUuid)}/system/stats`,
        );
        return res.stats;
      },
      getNodeBandwidth: (nodeUuid) =>
        this.getJson<NodeBandwidthStatus>(
          `/api/admin/nodes/${encodeSegment(nodeUuid)}/bandwidth`,
        ),
      listServers: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ servers: Paginated<AdminApiServer> }>(
          '/api/admin/servers',
          { page, per_page: perPage, search },
        );
        return res.servers;
      },
      getServer: async (serverUuid) => {
        const res = await this.getJson<{ server: AdminApiServer }>(
          `/api/admin/servers/${encodeSegment(serverUuid)}`,
        );
        return res.server;
      },
      createServer: async (body) => {
        const res = await this.sendJson<{ server: AdminApiServer }>(
          'POST',
          '/api/admin/servers',
          undefined,
          body,
        );
        return res.server;
      },
      updateServer: (serverUuid, body) =>
        this.sendVoid(
          'PATCH',
          `/api/admin/servers/${encodeSegment(serverUuid)}`,
          undefined,
          body,
        ),
      deleteServer: (serverUuid, force = false, deleteBackups) =>
        this.sendVoid(
          'DELETE',
          `/api/admin/servers/${encodeSegment(serverUuid)}`,
          undefined,
          omitUndefined({ force, delete_backups: deleteBackups }),
        ),
      listUsers: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ users: Paginated<AdminApiUser> }>('/api/admin/users', {
          page,
          per_page: perPage,
          search,
        });
        return res.users;
      },
      getUser: async (userUuid) => {
        const res = await this.getJson<{ user: AdminApiUser }>(
          `/api/admin/users/${encodeSegment(userUuid)}`,
        );
        return res.user;
      },
      createUser: async (body) => {
        const res = await this.sendJson<{ user: AdminApiUser }>(
          'POST',
          '/api/admin/users',
          undefined,
          body,
        );
        return res.user;
      },
      updateUser: (userUuid, body) =>
        this.sendVoid('PATCH', `/api/admin/users/${encodeSegment(userUuid)}`, undefined, body),
      getUserServers: async (userUuid, page = 1, perPage = 25, search, owned = false) => {
        const res = await this.getJson<{ servers: Paginated<AdminApiServer> }>(
          `/api/admin/users/${encodeSegment(userUuid)}/servers`,
          { page, per_page: perPage, search, owned },
        );
        return res.servers;
      },
      listRoles: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ roles: Paginated<AdminApiRole> }>('/api/admin/roles', {
          page,
          per_page: perPage,
          search,
        });
        return res.roles;
      },
      listOAuthProviders: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ oauth_providers: Paginated<AdminApiOAuthProvider> }>(
          '/api/admin/oauth-providers',
          { page, per_page: perPage, search },
        );
        return res.oauth_providers;
      },
      discoverOAuthProvider: async (url) => {
        const res = await this.sendJson<{ oauth_provider: DiscoveredOAuthProvider }>(
          'POST',
          '/api/admin/oauth-providers/discover',
          undefined,
          { url },
        );
        return res.oauth_provider;
      },
      createOAuthProvider: async (body) => {
        const res = await this.sendJson<{ oauth_provider: AdminApiOAuthProvider }>(
          'POST',
          '/api/admin/oauth-providers',
          undefined,
          body,
        );
        return res.oauth_provider;
      },
      deleteOAuthProvider: (providerUuid) =>
        this.sendVoid('DELETE', `/api/admin/oauth-providers/${encodeSegment(providerUuid)}`),
      lookupOAuthUser: async (providerUuid, identifier) => {
        const res = await this.getJson<{ user_oauth_link: AdminApiUserOAuthLink }>(
          `/api/admin/oauth-providers/${encodeSegment(providerUuid)}/users/identifier/${encodeSegment(identifier)}`,
        );
        return res.user_oauth_link;
      },
      listOAuthMappings: async (providerUuid, page = 1, perPage = 25) => {
        const res = await this.getJson<{
          oauth_mappings: Paginated<AdminApiOAuthProviderMapping>;
        }>(`/api/admin/oauth-providers/${encodeSegment(providerUuid)}/mappings`, {
          page,
          per_page: perPage,
        });
        return res.oauth_mappings;
      },
      createOAuthMapping: async (providerUuid, body) => {
        const res = await this.sendJson<{ oauth_mapping: AdminApiOAuthProviderMapping }>(
          'POST',
          `/api/admin/oauth-providers/${encodeSegment(providerUuid)}/mappings`,
          undefined,
          body,
        );
        return res.oauth_mapping;
      },
      deleteOAuthMapping: (providerUuid, mappingUuid) =>
        this.sendVoid(
          'DELETE',
          `/api/admin/oauth-providers/${encodeSegment(providerUuid)}/mappings/${encodeSegment(mappingUuid)}`,
        ),
      listLocations: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ locations: Paginated<AdminApiLocation> }>(
          '/api/admin/locations',
          { page, per_page: perPage, search },
        );
        return res.locations;
      },
      listNests: async (page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ nests: Paginated<AdminApiNest> }>('/api/admin/nests', {
          page,
          per_page: perPage,
          search,
        });
        return res.nests;
      },
      listNestEggs: async (nestUuid, page = 1, perPage = 25, search) => {
        const res = await this.getJson<{ eggs: Paginated<AdminApiNestEgg> }>(
          `/api/admin/nests/${encodeSegment(nestUuid)}/eggs`,
          { page, per_page: perPage, search },
        );
        return res.eggs;
      },
      getActivity: async (page = 1, perPage = 25, search, userUuid) => {
        const res = await this.getJson<{ activities: Paginated<AdminApiAdminActivity> }>(
          '/api/admin/activity',
          { page, per_page: perPage, search, user: userUuid },
        );
        return res.activities;
      },
    };
  }

  /**
   * Creates a derived client targeting the same panel with an impersonated Calagopus user UUID.
   */
  withImpersonation(userUuid: string): CalagopusClient {
    return new CalagopusClient({
      baseUrl: this.baseUrl,
      apiKey: this.apiKey,
      impersonateUserUuid: userUuid,
      fetchFn: this.fetchFn,
      timeoutMs: this.timeoutMs,
      retryDelayMs: this.retryDelayMs,
    });
  }

  private getJson<T>(path: string, query?: QueryParams): Promise<T> {
    return this.request<T>({ method: 'GET', path, query, responseType: 'json' });
  }

  private getText(path: string, query?: QueryParams): Promise<string> {
    return this.request<string>({ method: 'GET', path, query, responseType: 'text' });
  }

  private sendJson<T>(
    method: Exclude<HttpMethod, 'GET'>,
    path: string,
    query?: QueryParams,
    jsonBody?: unknown,
  ): Promise<T> {
    return this.request<T>({ method, path, query, jsonBody, responseType: 'json' });
  }

  private sendVoid(
    method: Exclude<HttpMethod, 'GET'>,
    path: string,
    query?: QueryParams,
    jsonBody?: unknown,
  ): Promise<void> {
    return this.request<void>({ method, path, query, jsonBody, responseType: 'void' });
  }

  private buildUrl(path: string, query?: QueryParams): string {
    const url = new URL(`${this.baseUrl}${path}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined) {
          continue;
        }
        if (Array.isArray(value)) {
          for (const item of value) {
            url.searchParams.append(key, String(item));
          }
        } else {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  private async request<T>(options: InternalRequestOptions): Promise<T> {
    const url = this.buildUrl(options.path, options.query);
    const maxAttempts = options.method === 'GET' ? MAX_GET_RETRIES + 1 : 1;

    const headers = new Headers();
    headers.set('User-Agent', BRANDING.userAgent);
    headers.set('Accept', options.responseType === 'text' ? 'text/plain' : 'application/json');

    if (this.apiKey) {
      headers.set('Authorization', `Bearer ${this.apiKey}`);
    }
    if (this.impersonateUserUuid) {
      headers.set('Calagopus-User', this.impersonateUserUuid);
    }

    let body: string | undefined;
    if (options.textBody !== undefined) {
      headers.set('Content-Type', 'text/plain');
      body = options.textBody;
    } else if (options.jsonBody !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(options.jsonBody);
    }

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort();
      }, this.timeoutMs);

      let response: Response;
      try {
        response = await this.fetchFn(url, {
          method: options.method,
          headers,
          body,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      if (
        !response.ok &&
        options.method === 'GET' &&
        RETRYABLE_STATUS_CODES.has(response.status) &&
        attempt < maxAttempts - 1
      ) {
        const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
        const delayMs =
          retryAfterMs ?? Math.min(this.retryDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
        await sleep(delayMs);
        continue;
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        const errors = parseApiErrorMessages(errorText, response.status, response.statusText);
        throw new CalagopusApiError(response.status, errors, options.method, options.path);
      }

      if (options.responseType === 'void') {
        return undefined as T;
      }

      if (options.responseType === 'text') {
        return (await response.text()) as T;
      }

      if (response.status === 204) {
        return {} as T;
      }

      const raw = await response.text();
      if (raw.trim().length === 0) {
        return {} as T;
      }

      return JSON.parse(raw) as T;
    }

    throw new CalagopusApiError(503, ['Request failed after retries'], options.method, options.path);
  }
}
