import {
  type AdminPermission,
  type ServerPermission,
  type UserPermission,
} from '../calagopus/permissions.js';

export const BOT_CAPABILITIES = [
  'server.view',
  'server.power',
  'console.read',
  'console.write',
  'files.read',
  'files.write',
  'backups.read',
  'backups.manage',
  'databases.read',
  'databases.manage',
  'network.read',
  'network.manage',
  'startup.manage',
  'schedules.manage',
  'subusers.manage',
  'settings.manage',
  'account.manage',
  'admin.nodes',
  'admin.servers',
  'admin.users',
  'admin.oauth',
  'acl.manage',
  'config.manage',
] as const;

export type BotCapability = (typeof BOT_CAPABILITIES)[number];

export interface CapabilityPermissionRequirements {
  user?: readonly string[];
  server?: readonly string[];
  admin?: readonly string[];
  requiresDiscordAdmin?: boolean;
}

interface VerifiedCapabilityPermissionRequirements {
  user?: readonly UserPermission[];
  server?: readonly ServerPermission[];
  admin?: readonly AdminPermission[];
  requiresDiscordAdmin?: boolean;
}

const VERIFIED_CAPABILITY_REQUIREMENTS = {
  'server.view': {
    user: ['servers.read'],
  },
  'server.power': {
    user: ['servers.read'],
    server: ['control.start', 'control.stop', 'control.restart'],
  },
  'console.read': {
    user: ['servers.read'],
    server: ['control.read-console'],
  },
  'console.write': {
    user: ['servers.read'],
    server: ['control.read-console', 'control.console'],
  },
  'files.read': {
    user: ['servers.read'],
    server: ['files.read', 'files.read-content'],
  },
  'files.write': {
    user: ['servers.read'],
    server: ['files.read', 'files.create', 'files.update', 'files.delete', 'files.archive'],
  },
  'backups.read': {
    user: ['servers.read'],
    server: ['backups.read'],
  },
  'backups.manage': {
    user: ['servers.read'],
    server: [
      'backups.read',
      'backups.create',
      'backups.download',
      'backups.restore',
      'backups.update',
      'backups.delete',
    ],
  },
  'databases.read': {
    user: ['servers.read'],
    server: ['databases.read'],
  },
  'databases.manage': {
    user: ['servers.read'],
    server: [
      'databases.read',
      'databases.create',
      'databases.read-password',
      'databases.update',
      'databases.recreate',
      'databases.delete',
    ],
  },
  'network.read': {
    user: ['servers.read'],
    server: ['allocations.read', 'firewall.read', 'connections.read'],
  },
  'network.manage': {
    user: ['servers.read'],
    server: [
      'allocations.read',
      'allocations.create',
      'allocations.update',
      'allocations.delete',
      'firewall.read',
      'firewall.update',
      'connections.read',
      'connections.create',
      'connections.update',
      'connections.delete',
    ],
  },
  'startup.manage': {
    user: ['servers.read'],
    server: ['startup.read', 'startup.update'],
  },
  'schedules.manage': {
    user: ['servers.read'],
    server: ['schedules.read', 'schedules.create', 'schedules.update', 'schedules.delete'],
  },
  'subusers.manage': {
    user: ['servers.read'],
    server: ['subusers.read', 'subusers.create', 'subusers.update', 'subusers.delete'],
  },
  'settings.manage': {
    user: ['servers.read'],
    server: ['settings.rename', 'settings.timezone', 'settings.auto-kill', 'settings.auto-start'],
  },
  'account.manage': {
    user: [
      'account.infos',
      'api-keys.read',
      'ssh-keys.read',
      'oauth-links.read',
      'sessions.read',
    ],
  },
  'admin.nodes': {
    admin: ['stats.read', 'nodes.read', 'nodes.update', 'nodes.power'],
  },
  'admin.servers': {
    admin: ['servers.read', 'servers.create', 'servers.update', 'servers.delete'],
  },
  'admin.users': {
    admin: ['users.read', 'users.update', 'users.oauth-links'],
  },
  'admin.oauth': {
    admin: [
      'oauth-providers.read',
      'oauth-providers.create',
      'oauth-providers.update',
      'oauth-providers.delete',
      'users.oauth-links',
      'users.impersonate',
    ],
  },
  'acl.manage': {
    requiresDiscordAdmin: true,
  },
  'config.manage': {
    requiresDiscordAdmin: true,
  },
} as const satisfies Record<BotCapability, VerifiedCapabilityPermissionRequirements>;

export const CAPABILITY_REQUIREMENTS: Record<BotCapability, CapabilityPermissionRequirements> =
  VERIFIED_CAPABILITY_REQUIREMENTS;

export const BOT_CAPABILITY_SET: ReadonlySet<string> = new Set(BOT_CAPABILITIES);

export function isBotCapability(value: string): value is BotCapability {
  return BOT_CAPABILITY_SET.has(value);
}

/**
 * Returns true if executing the capability requires a Calagopus Panel identity/API scope,
 * or false for local-only Discord bot management capabilities (`acl.manage`, `config.manage`).
 */
export function requiresCalagopusAuth(capability: BotCapability): boolean {
  const req = CAPABILITY_REQUIREMENTS[capability];
  return (
    (req.user !== undefined && req.user.length > 0) ||
    (req.server !== undefined && req.server.length > 0) ||
    (req.admin !== undefined && req.admin.length > 0)
  );
}

/**
 * Matches an ACL `actionPattern` against a `BotCapability`.
 * Supports:
 * - Global wildcard: `'*'`
 * - Exact capability match: `'server.power'`
 * - Namespace wildcard: `'server.*'`, `'files.*'`, `'admin.*'`
 * - Comma-separated lists of any of the above: `'server.power, console.read'`
 */
export function matchesActionPattern(pattern: string, capability: BotCapability): boolean {
  if (!pattern) return false;
  const target = capability.toLowerCase();
  const tokens = pattern.split(',');

  for (const rawToken of tokens) {
    const token = rawToken.trim().toLowerCase();
    if (token.length === 0) continue;
    if (token === '*') return true;
    if (token === target) return true;
    if (token.endsWith('.*')) {
      const prefix = token.slice(0, -1); // includes trailing '.'
      if (prefix.length > 1 && target.startsWith(prefix)) {
        return true;
      }
    }
  }

  return false;
}
