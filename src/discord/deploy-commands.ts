import { REST, Routes } from 'discord.js';
import { getEnv } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { ALL_COMMANDS } from './commands/index.js';

async function main(): Promise<void> {
  const env = getEnv();
  const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);
  const body = ALL_COMMANDS.map((cmd) => cmd.data.toJSON());

  if (env.DISCORD_DEV_GUILD_ID) {
    logger.info('Deploying slash commands to dev guild', {
      guildId: env.DISCORD_DEV_GUILD_ID,
      count: body.length,
    });
    await rest.put(Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DISCORD_DEV_GUILD_ID), {
      body,
    });
  } else {
    logger.info('Deploying slash commands globally', { count: body.length });
    await rest.put(Routes.applicationCommands(env.DISCORD_CLIENT_ID), { body });
  }

  logger.info('Slash command deployment complete', { count: body.length });
}

main().catch((err) => {
  logger.error('Failed to deploy slash commands', { err });
  process.exit(1);
});
