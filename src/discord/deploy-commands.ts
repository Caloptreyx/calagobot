import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ApplicationIntegrationType,
  InteractionContextType,
  REST,
  Routes,
} from 'discord.js';
import { getEnv, type AppEnv } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { ALL_COMMANDS } from './commands/index.js';

const CACHE_FILE = resolve(process.cwd(), 'data/.commands-sync.json');
const GUILD_ONLY_COMMANDS = new Set(['acl', 'config']);

export async function syncSlashCommands(options: {
  env?: AppEnv;
  force?: boolean;
} = {}): Promise<{ deployed: boolean; count: number }> {
  const env = options.env ?? getEnv();
  const isGuildDeploy = Boolean(env.DISCORD_DEV_GUILD_ID);
  const body = ALL_COMMANDS.map((cmd) => {
    const json = cmd.data.toJSON();
    if (isGuildDeploy) {
      // Guild-scoped commands cannot specify UserInstall / PrivateChannel contexts
      return json;
    }
    const isGuildOnly = GUILD_ONLY_COMMANDS.has(json.name);
    return {
      ...json,
      integration_types: isGuildOnly
        ? [ApplicationIntegrationType.GuildInstall]
        : [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
      contexts: isGuildOnly
        ? [InteractionContextType.Guild]
        : [
            InteractionContextType.Guild,
            InteractionContextType.BotDM,
            InteractionContextType.PrivateChannel,
          ],
    };
  });
  const target = env.DISCORD_DEV_GUILD_ID ? `guild:${env.DISCORD_DEV_GUILD_ID}` : 'global';
  const hash = createHash('sha256')
    .update(JSON.stringify({ clientId: env.DISCORD_CLIENT_ID, target, body }))
    .digest('hex');

  if (!options.force && existsSync(CACHE_FILE)) {
    try {
      const cached = JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as { hash?: string };
      if (cached.hash === hash) {
        logger.debug('Slash commands unchanged, skipping auto-deploy', {
          target,
          count: body.length,
        });
        return { deployed: false, count: body.length };
      }
    } catch {
      // Ignore corrupt cache and redeploy
    }
  }

  const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);

  if (env.DISCORD_DEV_GUILD_ID) {
    logger.info('Deploying slash commands to dev guild', {
      guildId: env.DISCORD_DEV_GUILD_ID,
      count: body.length,
    });
    await rest.put(
      Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DISCORD_DEV_GUILD_ID),
      { body },
    );
  } else {
    logger.info('Deploying slash commands globally', { count: body.length });
    await rest.put(Routes.applicationCommands(env.DISCORD_CLIENT_ID), { body });
  }

  try {
    mkdirSync(dirname(CACHE_FILE), { recursive: true });
    writeFileSync(CACHE_FILE, JSON.stringify({ hash, target, updatedAt: Date.now() }, null, 2));
  } catch (err) {
    logger.debug('Could not write slash command sync cache', { err });
  }

  logger.info('Slash command deployment complete', { count: body.length });
  return { deployed: true, count: body.length };
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  syncSlashCommands({ force: true }).catch((err) => {
    logger.error('Failed to deploy slash commands', { err });
    process.exit(1);
  });
}
