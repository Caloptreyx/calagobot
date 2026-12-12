/**
 * Centralized Discord UI icons for Calagobot Components V2 controls and status cues.
 * Prefer label-only buttons and clean headings by default; retain icons only where they
 * disambiguate state, power signals, destructive actions, or file/folder types.
 * Swap any value here for a custom Discord Application Emoji (e.g. '<:calagobot:123456>') if desired.
 */
export const UI_ICONS = {
  // Status & Feedback
  success: '✅',
  error: '❌',
  warning: '⚠️',
  info: 'ℹ️',

  // Auth & Account
  login: '🔑',
  upgrade: '⬆️',
  logout: '🚪',
  oauth: '🔗',
  profile: '🪪',
  sshKey: '🗝️',
  snippet: '⚡',

  // Power & Console
  start: '▶️',
  restart: '🔄',
  stop: '⏹️',
  kill: '💀',
  console: '🖥️',
  command: '⌨️',
  snapshot: '📸',
  reconnect: '🔌',
  extend: '⏱️',

  // Telemetry & Navigation
  stats: '📊',
  refresh: '🔄',
  prev: '◀️',
  next: '▶️',
  up: '⬆️',
  ip: '🌐',

  // Files, Backups, DB, Network
  folder: '📁',
  file: '📄',
  upload: '📤',
  download: '⬇️',
  edit: '✏️',
  trash: '🗑️',
  backup: '💾',
  lock: '🔒',
  unlock: '🔓',
  restore: '♻️',
  database: '🗄️',
  network: '🌐',
  firewall: '🛡️',
  add: '➕',

  // ACL, Config & Admin
  acl: '🛡️',
  settings: '⚙️',
  user: '👤',
  admin: '🛠️',
} as const;
