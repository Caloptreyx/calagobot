import type { CommandModule } from '../types.js';
import { aboutCommand } from './about.js';
import { accountCommand } from './account.js';
import { aclCommand } from './acl.js';
import { adminCommand } from './admin.js';
import { backupsCommand } from './backups.js';
import { configCommand } from './config.js';
import { consoleCommand } from './console.js';
import { databaseCommand } from './database.js';
import { filesCommand } from './files.js';
import { helpCommand } from './help.js';
import { languageCommand } from './language.js';
import { networkCommand } from './network.js';
import { serverCommand } from './server.js';

export const ALL_COMMANDS: readonly CommandModule[] = [
  accountCommand,
  languageCommand,
  helpCommand,
  aboutCommand,
  serverCommand,
  consoleCommand,
  filesCommand,
  backupsCommand,
  databaseCommand,
  networkCommand,
  aclCommand,
  configCommand,
  adminCommand,
];

export {
  aboutCommand,
  accountCommand,
  aclCommand,
  adminCommand,
  backupsCommand,
  configCommand,
  consoleCommand,
  databaseCommand,
  filesCommand,
  helpCommand,
  languageCommand,
  networkCommand,
  serverCommand,
};
