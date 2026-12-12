import {
  ActivityType,
  AttachmentBuilder,
  Client,
  DiscordAPIError,
  Events,
  GatewayIntentBits,
  REST,
  Routes,
} from 'discord.js';
import { AclEngine, AuditService } from './acl/index.js';
import { CalagopusClient } from './calagopus/index.js';
import { BRANDING } from './config/branding.js';
import { getEnv } from './config/env.js';
import { createDatabase } from './db/index.js';
import { buildNodeMonitorPayload } from './discord/commands/admin.js';
import { resumeActiveConsolesOnBoot } from './discord/commands/console.js';
import { buildServerControlPayload } from './discord/commands/server.js';
import type { BotContext } from './discord/context.js';
import { registerDiscordHandlers } from './discord/router.js';
import { syncSlashCommands } from './discord/deploy-commands.js';
import { buildNoticeCard } from './discord/ui/v2.js';
import { startHttpServer } from './http/server.js';
import { getTranslator } from './i18n/index.js';
import { Logger } from './lib/logger.js';
import { renderEngine } from './render/index.js';
import { LiveConsoleManager } from './runtime/console-manager.js';
import { PanelRefresher } from './runtime/panel-refresher.js';

function printStartupBanner(): void {
  const useColor = !process.env.NO_COLOR && (process.env.FORCE_COLOR === '1' || process.stdout.isTTY);
  const c = (code: string, text: string) => (useColor ? `${code}${text}\x1b[0m` : text);
  const cyan = '\x1b[96;1m';
  const yellow = '\x1b[93;1m';
  const gray = '\x1b[90m';
  const white = '\x1b[97m';
  const blue = '\x1b[94m';
  const bold = '\x1b[1m';

  console.log(
    `\n` +
      c(cyan, `   ______      __                 __          __ \n`) +
      c(cyan, `  / ____/___ _/ /___ _____ ____  / /_  ____  / /_\n`) +
      c(cyan, ` / /   / __ \`/ / __ \`/ __ \`/ _ \\/ __ \\/ __ \\/ __/\n`) +
      c(cyan, `/ /___/ /_/ / / /_/ / /_/ / (_) / /_/ / /_/ / /_  \n`) +
      c(cyan, `\\____/\\__,_/_/\\__,_/\\__, /\\____/_.___/\\____/\\__/  `) +
      c(yellow, `v${BRANDING.version}\n`) +
      c(cyan, `                   /____/                         \n`),
  );

  console.log(
    `  ${c(gray, '─────────────── [ Project Details ] ───────────────')}\n` +
      `  ${c(cyan, '●')} ${c(bold, 'Version')} : ${c(yellow, BRANDING.version)}\n` +
      `  ${c(cyan, '●')} ${c(bold, 'Author')}  : ${c(white, BRANDING.author)}\n` +
      `  ${c(cyan, '●')} ${c(bold, 'Source')}  : ${c(blue, 'https://github.com/Caloptreyx/calagobot')}\n` +
      `  ${c(cyan, '●')} ${c(bold, 'License')} : ${c(gray, 'MIT')}\n` +
      `  ${c(gray, '───────────────────────────────────────────────────')}\n`,
  );
}

async function main(): Promise<void> {
  const env = getEnv();
  const log = new Logger({ level: env.LOG_LEVEL, scope: 'calagobot' });
  const startedAt = Date.now();

  printStartupBanner();

  log.info(`Starting ${BRANDING.name} (${BRANDING.author})`, {
    version: BRANDING.version,
    node: process.version,
    threadConsole: env.ENABLE_THREAD_CONSOLE,
  });

  // 1. Initialize database & Takumi rendering engine
  const db = await createDatabase(env.DATABASE_URL);
  await renderEngine.init();
  log.info('Database and Takumi render engine initialized', {
    dialect: db.dialect,
    fonts: renderEngine.getRegisteredFonts().length,
  });

  // 2. Initialize ACL & Audit services
  const acl = new AclEngine<CalagopusClient>({
    repos: db.repos,
    encryptionKey: env.ENCRYPTION_KEY,
    defaultPanelUrl: env.DEFAULT_PANEL_URL,
    defaultOAuthProviderUuid: env.DEFAULT_OAUTH_PROVIDER_UUID,
    clientFactory: {
      createClient: ({ baseUrl, apiKey, impersonateUserUuid }) =>
        new CalagopusClient({ baseUrl, apiKey, impersonateUserUuid }),
    },
    oauthLinkChecker: async ({ client, oauthProviderUuid, discordUserId }) => {
      const links = await client.account.getOAuthLinks(1, 100);
      return links.data.some(
        (l) => l.oauth_provider.uuid === oauthProviderUuid && l.identifier === discordUserId,
      );
    },
    lookupOAuthUser: async ({ adminClient, oauthProviderUuid, discordUserId }) => {
      try {
        const link = await adminClient.admin.lookupOAuthUser(oauthProviderUuid, discordUserId);
        return link.user;
      } catch {
        return null;
      }
    },
    logger: log,
  });

  const intents = [GatewayIntentBits.Guilds];
  if (env.ENABLE_THREAD_CONSOLE) {
    intents.push(GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent);
  }
  const client = new Client({ intents });

  const audit = new AuditService({
    repos: db.repos,
    logger: log,
    onAuditEmit: async (_guildId, auditChannelId, entry) => {
      const ch = await client.channels.fetch(auditChannelId).catch(() => null);
      if (!ch || !ch.isTextBased() || !('send' in ch)) return;
      const guild = entry.guildId ? await db.repos.guilds.get(entry.guildId) : null;
      const tr = getTranslator((guild?.defaultLocale ?? env.DEFAULT_LOCALE) as 'en');
      const card = buildNoticeCard({
        title: `Audit • ${entry.action}`,
        body:
          `**User:** <@${entry.discordUserId}> • **Status:** \`${entry.status}\`` +
          (entry.serverUuid ? `\n**Server:** \`${entry.serverUuid}\`` : ''),
        accentColor:
          entry.status === 'success'
            ? BRANDING.colors.success
            : entry.status === 'denied'
              ? BRANDING.colors.warning
              : BRANDING.colors.danger,
        tr,
      });
      await ch.send(card as Parameters<typeof ch.send>[0]);
    },
  });

  const consoles = new LiveConsoleManager({
    maxPerUser: env.MAX_CONSOLES_PER_USER,
    idleTimeoutMs: env.CONSOLE_IDLE_TIMEOUT_SECONDS * 1000,
    maxDurationMs: env.CONSOLE_MAX_DURATION_SECONDS * 1000,
    logger: log,
  });

  let ctx!: BotContext;

  const panelRefresher = new PanelRefresher({
    panels: db.repos.panels,
    logger: log,
    refreshPanel: async (panel) => {
      if (panel.messageId === 'pending') return 'skip';
      const ch = await client.channels.fetch(panel.channelId).catch(() => null);
      if (!ch || !ch.isTextBased() || !('messages' in ch)) return 'delete';

      const access = await acl.authorize({
        subject: {
          discordUserId: panel.ownerDiscordId,
          guildId: panel.guildId,
          channelId: panel.channelId,
          roleIds: [],
          isDiscordGuildAdmin: false,
        },
        capability: panel.panelType === 'node_monitor' ? 'admin.nodes' : 'server.view',
        panelUrlOverride: panel.panelUrl,
        serverUuid: panel.serverUuid ?? undefined,
      });
      if (!access.allowed) return 'skip';

      const guild = panel.guildId ? await db.repos.guilds.get(panel.guildId) : null;
      const tr = getTranslator((guild?.defaultLocale ?? env.DEFAULT_LOCALE) as 'en');

      try {
        const payload =
          panel.panelType === 'node_monitor'
            ? await buildNodeMonitorPayload({
                panel,
                client: access.client,
                ctx,
                tr,
                clearAttachments: true,
              })
            : await buildServerControlPayload({
                panel,
                client: access.client,
                ctx,
                tr,
                clearAttachments: true,
              });

        await ch.messages.edit(panel.messageId, {
          components: payload.components,
          files: payload.files,
          attachments: [],
        } as Parameters<typeof ch.messages.edit>[1]);
        return 'ok';
      } catch (err) {
        if (err instanceof DiscordAPIError && (err.code === 10008 || err.code === 10003)) {
          return 'delete';
        }
        log.warn('Panel refresh failed', { panelId: panel.id, err });
        return 'skip';
      }
    },
  });

  ctx = {
    env,
    db,
    repos: db.repos,
    acl,
    audit,
    render: renderEngine,
    consoles,
    panelRefresher,
    client,
    logger: log,
    startedAt,
  };

  registerDiscordHandlers(client, ctx);

  // 3. Start Hono HTTP server (Consent Callback + OIDC Provider)
  const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);
  const httpServer = await startHttpServer({
    repos: db.repos,
    encryptionKey: env.ENCRYPTION_KEY,
    publicBaseUrl: env.PUBLIC_BASE_URL,
    host: env.HTTP_HOST,
    port: env.HTTP_PORT,
    logger: log,
    discordClientId: env.DISCORD_CLIENT_ID,
    discordStatus: () => ({
      ready: client.isReady(),
      guilds: client.guilds.cache.size,
      latencyMs: client.ws.ping,
    }),
    discordOAuthClientId: env.DISCORD_OAUTH_CLIENT_ID,
    discordOAuthClientSecret: env.DISCORD_OAUTH_CLIENT_SECRET,
    startedAt,
    getMemberRolesAndGroups: async (discordUserId) => {
      const discordGuilds: string[] = [];
      const discordRoles: Record<string, string[]> = {};
      for (const guild of client.guilds.cache.values()) {
        const member = await guild.members.fetch(discordUserId).catch(() => null);
        if (member) {
          discordGuilds.push(guild.id);
          discordRoles[guild.id] = [...member.roles.cache.keys()];
        }
      }
      return {
        discordGuilds,
        discordRoles,
        calagobotAclGroups: [],
      };
    },
    onAuthCompleted: async (event) => {
      if (!event.state.interactionToken) return;
      try {
        const prefs = await db.repos.preferences.get(event.account.discordUserId);
        const guild = event.state.guildId ? await db.repos.guilds.get(event.state.guildId) : null;
        const tr = getTranslator(
          (prefs?.locale ?? guild?.defaultLocale ?? env.DEFAULT_LOCALE) as 'en',
        );
        const png = await renderEngine.renderAccountProfile({
          username: event.account.calagopusUsername ?? 'Calagopus User',
          email: event.account.calagopusEmail ?? '',
          maskEmail: true,
          isAdmin: event.account.isAdmin,
          twoFactorEnabled: event.user?.totp_enabled ?? false,
          twoFactorMethods: event.user?.two_factor_methods,
          oauthLinked: event.account.oauthVerified,
          panelHost: new URL(event.account.panelUrl).host,
          language: tr.locale,
          permissionCounts: {
            user: event.account.userPermissions.length,
            server: event.account.serverPermissions.length,
            admin: event.account.adminPermissions.length,
          },
          rtl: tr.rtl,
        });
        const requestedPreset =
          typeof event.state.payload.preset === 'string' ? event.state.payload.preset : null;
        const adminDowngraded =
          requestedPreset === 'admin' &&
          (!event.account.isAdmin || event.account.adminPermissions.length === 0);
        const scopeCheckNote = adminDowngraded
          ? `\n\n⚠️ **Scope Check:** You selected the \`admin\` preset, but your Calagopus account is not a Panel Admin—admin scopes were omitted. Connected with \`${event.account.userPermissions.length}\` user & \`${event.account.serverPermissions.length}\` server scopes.`
          : '';

        const card = buildNoticeCard({
          title: tr('auth.loginSuccessTitle'),
          body:
            tr('auth.loginSuccessDesc', {
              username: event.account.calagopusUsername ?? 'User',
              panel: event.account.panelUrl,
            }) + scopeCheckNote,
          accentColor: BRANDING.colors.success,
          tr,
          imageAttachmentName: 'profile.png',
          files: [new AttachmentBuilder(png, { name: 'profile.png' })],
          clearAttachments: true,
        });
        await rest.patch(
          Routes.webhookMessage(env.DISCORD_CLIENT_ID, event.state.interactionToken, '@original'),
          {
            body: {
              flags: card.flags & ~64,
              components: card.components.map((c) => ('toJSON' in c ? c.toJSON() : c)),
              attachments: [],
            },
            files: [{ name: 'profile.png', data: png }],
          },
        );
      } catch (err) {
        log.debug('Could not update Discord interaction after OAuth callback', { err });
      }
    },
  });

  // 4. Connect Discord gateway
  client.once(Events.ClientReady, async (readyClient) => {
    log.info(`Logged in as ${readyClient.user.tag}`, { guilds: readyClient.guilds.cache.size });
    readyClient.user.setPresence({
      activities: [
        { name: `${BRANDING.name} • ${BRANDING.author}`, type: ActivityType.Watching },
      ],
      status: 'online',
    });
    panelRefresher.start();
    await syncSlashCommands({ env }).catch((err) => {
      log.warn('Auto-syncing slash commands failed', { err });
    });
    await resumeActiveConsolesOnBoot(ctx);
  });

  await client.login(env.DISCORD_TOKEN);

  // 5. Graceful shutdown
  const shutdown = async (signal: string) => {
    log.info(`Received ${signal}, shutting down cleanly...`);
    panelRefresher.stop();
    await consoles.closeAll('shutdown');
    await httpServer.close();
    await client.destroy();
    await db.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
