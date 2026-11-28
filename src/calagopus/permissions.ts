/**
 * Exhaustive Calagopus Panel permissions (252 verified keys from `calagopus/panel/shared/src/permissions.rs`),
 * curated API key presets, and permission-checking helpers.
 */

export const USER_PERMISSIONS = [
  // account (6)
  'account.infos',
  'account.email',
  'account.password',
  'account.password-login',
  'account.two-factor',
  'account.avatar',
  // servers (4)
  'servers.create',
  'servers.read',
  'servers.update',
  'servers.delete',
  // teams (5)
  'teams.create',
  'teams.read',
  'teams.update',
  'teams.delete',
  'teams.membership',
  // api-keys (5)
  'api-keys.create',
  'api-keys.read',
  'api-keys.update',
  'api-keys.delete',
  'api-keys.recreate',
  // security-keys (4)
  'security-keys.create',
  'security-keys.read',
  'security-keys.update',
  'security-keys.delete',
  // ssh-keys (4)
  'ssh-keys.create',
  'ssh-keys.read',
  'ssh-keys.update',
  'ssh-keys.delete',
  // oauth-links (3)
  'oauth-links.create',
  'oauth-links.read',
  'oauth-links.delete',
  // command-snippets (4)
  'command-snippets.create',
  'command-snippets.read',
  'command-snippets.update',
  'command-snippets.delete',
  // sessions (2)
  'sessions.read',
  'sessions.delete',
  // settings (2)
  'settings.read',
  'settings.update',
  // activity (1)
  'activity.read',
] as const;

export const SERVER_PERMISSIONS = [
  // control (6)
  'control.read-console',
  'control.delete-crashes',
  'control.console',
  'control.start',
  'control.stop',
  'control.restart',
  // subusers (4)
  'subusers.create',
  'subusers.read',
  'subusers.update',
  'subusers.delete',
  // files (8)
  'files.create',
  'files.read',
  'files.read-content',
  'files.update',
  'files.delete',
  'files.archive',
  'files.sftp',
  'files.query-raw',
  // backups (6)
  'backups.create',
  'backups.read',
  'backups.download',
  'backups.restore',
  'backups.update',
  'backups.delete',
  // backup-groups (4)
  'backup-groups.create',
  'backup-groups.read',
  'backup-groups.update',
  'backup-groups.delete',
  // schedules (4)
  'schedules.create',
  'schedules.read',
  'schedules.update',
  'schedules.delete',
  // allocations (4)
  'allocations.read',
  'allocations.create',
  'allocations.update',
  'allocations.delete',
  // firewall (2)
  'firewall.read',
  'firewall.update',
  // connections (4)
  'connections.create',
  'connections.read',
  'connections.update',
  'connections.delete',
  // startup (4)
  'startup.read',
  'startup.update',
  'startup.command',
  'startup.docker-image',
  // databases (11)
  'databases.create',
  'databases.read',
  'databases.read-password',
  'databases.update',
  'databases.recreate',
  'databases.delete',
  'databases.query',
  'databases.query-raw',
  'databases.edit-rows',
  'databases.edit-structure',
  'databases.delete-structure',
  // database-instances (17)
  'database-instances.create',
  'database-instances.read',
  'database-instances.update',
  'database-instances.apply-update',
  'database-instances.delete',
  'database-instances.power',
  'database-instances.logs',
  'database-instances.databases',
  'database-instances.recreate',
  'database-instances.users',
  'database-instances.import',
  'database-instances.export',
  'database-instances.query',
  'database-instances.query-raw',
  'database-instances.edit-rows',
  'database-instances.edit-structure',
  'database-instances.delete-structure',
  // mounts (3)
  'mounts.attach',
  'mounts.read',
  'mounts.detach',
  // devices (3)
  'devices.attach',
  'devices.read',
  'devices.detach',
  // settings (7)
  'settings.rename',
  'settings.timezone',
  'settings.auto-kill',
  'settings.auto-start',
  'settings.trash',
  'settings.install',
  'settings.cancel-install',
  // activity (2)
  'activity.read',
  'activity.read-ip',
] as const;

export const ADMIN_PERMISSIONS = [
  // stats (1)
  'stats.read',
  // settings (2)
  'settings.read',
  'settings.update',
  // email-templates (2)
  'email-templates.read',
  'email-templates.update',
  // extensions (2)
  'extensions.read',
  'extensions.manage',
  // announcements (4)
  'announcements.create',
  'announcements.read',
  'announcements.update',
  'announcements.delete',
  // assets (3)
  'assets.read',
  'assets.upload',
  'assets.delete',
  // users (9)
  'users.create',
  'users.read',
  'users.update',
  'users.disable-two-factor',
  'users.delete',
  'users.email',
  'users.activity',
  'users.oauth-links',
  'users.impersonate',
  // roles (4)
  'roles.create',
  'roles.read',
  'roles.update',
  'roles.delete',
  // teams (5)
  'teams.create',
  'teams.read',
  'teams.update',
  'teams.delete',
  'teams.activity',
  // locations (6)
  'locations.create',
  'locations.read',
  'locations.update',
  'locations.delete',
  'locations.database-hosts',
  'locations.database-agent-hosts',
  // backup-configurations (5)
  'backup-configurations.create',
  'backup-configurations.read',
  'backup-configurations.update',
  'backup-configurations.delete',
  'backup-configurations.backups',
  // system-backup-policies (5)
  'system-backup-policies.create',
  'system-backup-policies.read',
  'system-backup-policies.update',
  'system-backup-policies.delete',
  'system-backup-policies.backups',
  // nodes (16)
  'nodes.create',
  'nodes.read',
  'nodes.update',
  'nodes.delete',
  'nodes.read-token',
  'nodes.reset-token',
  'nodes.upgrade',
  'nodes.allocations',
  'nodes.mounts',
  'nodes.devices',
  'nodes.database-hosts',
  'nodes.database-agent-hosts',
  'nodes.backups',
  'nodes.tunnel',
  'nodes.power',
  'nodes.transfers',
  // servers (9)
  'servers.create',
  'servers.read',
  'servers.update',
  'servers.delete',
  'servers.transfer',
  'servers.allocations',
  'servers.variables',
  'servers.mounts',
  'servers.devices',
  // nests (4)
  'nests.create',
  'nests.read',
  'nests.update',
  'nests.delete',
  // eggs (6)
  'eggs.create',
  'eggs.read',
  'eggs.update',
  'eggs.delete',
  'eggs.mounts',
  'eggs.devices',
  // egg-configurations (4)
  'egg-configurations.create',
  'egg-configurations.read',
  'egg-configurations.update',
  'egg-configurations.delete',
  // egg-repositories (5)
  'egg-repositories.create',
  'egg-repositories.read',
  'egg-repositories.update',
  'egg-repositories.delete',
  'egg-repositories.sync',
  // database-hosts (5)
  'database-hosts.create',
  'database-hosts.read',
  'database-hosts.update',
  'database-hosts.delete',
  'database-hosts.test',
  // database-agent-hosts (9)
  'database-agent-hosts.create',
  'database-agent-hosts.read',
  'database-agent-hosts.update',
  'database-agent-hosts.delete',
  'database-agent-hosts.read-token',
  'database-agent-hosts.reset-token',
  'database-agent-hosts.upgrade',
  'database-agent-hosts.test',
  'database-agent-hosts.backups',
  // database-agent-templates (4)
  'database-agent-templates.create',
  'database-agent-templates.read',
  'database-agent-templates.update',
  'database-agent-templates.delete',
  // oauth-providers (4)
  'oauth-providers.create',
  'oauth-providers.read',
  'oauth-providers.update',
  'oauth-providers.delete',
  // mounts (4)
  'mounts.create',
  'mounts.read',
  'mounts.update',
  'mounts.delete',
  // devices (4)
  'devices.create',
  'devices.read',
  'devices.update',
  'devices.delete',
  // activity (1)
  'activity.read',
] as const;

export type UserPermission = (typeof USER_PERMISSIONS)[number];
export type ServerPermission = (typeof SERVER_PERMISSIONS)[number];
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export type CalagopusPermission = UserPermission | ServerPermission | AdminPermission | '*';

export type PermissionPresetName = 'standard' | 'operator' | 'admin';

export interface PermissionPreset {
  userPermissions: string[];
  serverPermissions: string[];
  adminPermissions: string[];
}

const STANDARD_USER_PERMISSIONS: readonly UserPermission[] = [
  'account.infos',
  'servers.read',
  'servers.update',
  'api-keys.read',
  'ssh-keys.read',
  'oauth-links.read',
  'command-snippets.create',
  'command-snippets.read',
  'command-snippets.update',
  'command-snippets.delete',
  'sessions.read',
  'settings.read',
  'activity.read',
];

const STANDARD_SERVER_PERMISSIONS: readonly ServerPermission[] = [
  'control.read-console',
  'control.delete-crashes',
  'control.console',
  'control.start',
  'control.stop',
  'control.restart',
  'files.create',
  'files.read',
  'files.read-content',
  'files.update',
  'files.delete',
  'files.archive',
  'backups.create',
  'backups.read',
  'backups.download',
  'backups.restore',
  'backups.update',
  'backups.delete',
  'backup-groups.read',
  'schedules.create',
  'schedules.read',
  'schedules.update',
  'schedules.delete',
  'allocations.read',
  'firewall.read',
  'connections.read',
  'startup.read',
  'startup.update',
  'databases.create',
  'databases.read',
  'databases.read-password',
  'databases.update',
  'databases.recreate',
  'databases.delete',
  'database-instances.read',
  'mounts.read',
  'devices.read',
  'settings.rename',
  'settings.timezone',
  'settings.auto-kill',
  'settings.auto-start',
  'activity.read',
];

const OPERATOR_USER_PERMISSIONS: readonly UserPermission[] = USER_PERMISSIONS.filter(
  (permission): permission is UserPermission =>
    permission !== 'account.password' &&
    permission !== 'account.password-login' &&
    permission !== 'account.two-factor',
);

export const PERMISSION_PRESETS: Record<PermissionPresetName, PermissionPreset> = {
  standard: {
    userPermissions: [...STANDARD_USER_PERMISSIONS],
    serverPermissions: [...STANDARD_SERVER_PERMISSIONS],
    adminPermissions: [],
  },
  operator: {
    userPermissions: [...OPERATOR_USER_PERMISSIONS],
    serverPermissions: [...SERVER_PERMISSIONS],
    adminPermissions: [],
  },
  admin: {
    userPermissions: [...USER_PERMISSIONS],
    serverPermissions: [...SERVER_PERMISSIONS],
    adminPermissions: [...ADMIN_PERMISSIONS],
  },
};

export const USER_PERMISSION_SET: ReadonlySet<string> = new Set(USER_PERMISSIONS);
export const SERVER_PERMISSION_SET: ReadonlySet<string> = new Set(SERVER_PERMISSIONS);
export const ADMIN_PERMISSION_SET: ReadonlySet<string> = new Set(ADMIN_PERMISSIONS);

export function isUserPermission(value: string): value is UserPermission {
  return USER_PERMISSION_SET.has(value);
}

export function isServerPermission(value: string): value is ServerPermission {
  return SERVER_PERMISSION_SET.has(value);
}

export function isAdminPermission(value: string): value is AdminPermission {
  return ADMIN_PERMISSION_SET.has(value);
}

/**
 * Checks whether a granted permission list satisfies a required permission key.
 * Handles global wildcard (`'*'`) and group wildcard (`'<group>.*'`).
 */
export function hasPermission(granted: readonly string[], required: string): boolean {
  if (granted.includes('*') || granted.includes(required)) {
    return true;
  }

  const dotIndex = required.indexOf('.');
  if (dotIndex > 0) {
    const groupWildcard = `${required.slice(0, dotIndex)}.*`;
    if (granted.includes(groupWildcard)) {
      return true;
    }
  }

  return false;
}

/**
 * Returns every permission in `required` not satisfied by `granted`.
 */
export function findMissingPermissions(
  granted: readonly string[],
  required: readonly string[],
): string[] {
  return required.filter((permission) => !hasPermission(granted, permission));
}
