import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  LabelBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Message,
  type ModalSubmitInteraction,
  type RepliableInteraction,
} from 'discord.js';
import type {
  ApiServer,
  ApiUserCommandSnippet,
  CalagopusClient,
  PowerAction,
} from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import { truncateForDiscord } from '../../i18n/discord-localizations.js';
import { getTranslator, type Translator } from '../../i18n/index.js';
import type { ConsoleSessionView } from '../../runtime/console-manager.js';
import {
  authorizeInteraction,
  autocompleteServers,
  extractSubject,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import { formatConsoleViewport, parseAnsiLine } from '../ui/ansi.js';
import {
  addCardFooter,
  buildErrorCard,
  buildNoticeCard,
  buildSuccessCard,
  buildV2Payload,
  createCardContainer,
  UI_ICONS,
  type V2MessagePayload,
} from '../ui/v2.js';
import {
  audit,
  code,
  deferOnce,
  mb,
  pngAttachment,
  requiredServerOption,
  runCommand,
  stateEmoji,
  stateLabel,
  withServerAccess,
} from './_shared.js';

export function buildLiveConsolePayload(
  session: ConsoleSessionView,
  tr: Translator,
  opts: {
    expiringSoon?: boolean;
    snippets?: ApiUserCommandSnippet[];
  } & (
    | { closedReason?: undefined }
    | {
        closedReason: string;
        timeouts: Pick<BotContext['env'], 'CONSOLE_IDLE_TIMEOUT_SECONDS' | 'CONSOLE_MAX_DURATION_SECONDS'>;
      }
  ) = {},
): V2MessagePayload {
  const closed = Boolean(opts.closedReason);
  const accent = closed
    ? BRANDING.colors.muted
    : session.state === 'running'
      ? BRANDING.colors.success
      : session.state === 'offline'
        ? BRANDING.colors.danger
        : BRANDING.colors.warning;

  const viewport = formatConsoleViewport(session.lines, 2400);
  const stats = session.latestStats;
  const currentStateText = session.connected
    ? stateLabel(tr, session.state)
    : tr('console.connecting');
  const telemetryLine = stats
    ? `**${tr('common.status')}:** ${stateLabel(tr, session.state)} · ` +
      `**${tr('common.cpu')}:** ${code(`${Math.round(stats.cpu_absolute)}%`)} · ` +
      `**${tr('common.memory')}:** ${code(`${mb(stats.memory_bytes)} / ${mb(stats.memory_limit_bytes)}`)} · ` +
      `**${tr('common.disk')}:** ${code(mb(stats.disk_bytes))}`
    : `**${tr('common.status')}:** ${currentStateText}`;

  const closedMessage =
    opts.closedReason === 'idle_timeout'
      ? tr('console.idleTimeout', { minutes: Number((opts.timeouts.CONSOLE_IDLE_TIMEOUT_SECONDS / 60).toFixed(2)) })
      : opts.closedReason === 'max_duration'
        ? tr('console.maxDuration', { minutes: Number((opts.timeouts.CONSOLE_MAX_DURATION_SECONDS / 60).toFixed(2)) })
        : opts.closedReason && /revoked/i.test(opts.closedReason)
          ? tr('console.revoked')
          : `${tr('console.disconnected')} (${code(opts.closedReason ?? 'closed')})`;

  const statusNote = closed
    ? `\n\n> ${closedMessage}`
    : opts.expiringSoon
      ? `\n\n> ${tr('console.ephemeralWarning')}`
      : session.threadId
        ? `\n\n> ${tr('console.threadCreated', { server: session.serverName })}`
        : '';

  const container = createCardContainer(accent).addTextDisplayComponents((t) =>
    t.setContent(
      `## ${stateEmoji(session.state)} ${tr('console.title', { server: session.serverName })}\n` +
        `${telemetryLine}\n` +
        `${viewport.ansiBlock}${statusNote}`,
    ),
  );

  if (closed) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('con', 'reconn', session.panelId))
          .setLabel(tr('console.reconnect'))
          .setStyle(ButtonStyle.Primary),
      ),
    );
  } else {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(encodeCustomId('con', 'cmd', session.panelId))
        .setLabel(tr('console.sendCommand'))
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(encodeCustomId('con', 'pwr', session.panelId, 'start'))
        .setLabel(tr('server.powerStart'))
        .setEmoji(UI_ICONS.start)
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(encodeCustomId('con', 'pwr', session.panelId, 'restart'))
        .setLabel(tr('server.powerRestart'))
        .setEmoji(UI_ICONS.restart)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(encodeCustomId('con', 'snap', session.panelId))
        .setLabel(tr('console.snapshot'))
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(encodeCustomId('con', 'stop', session.panelId))
        .setLabel(tr('console.disconnect'))
        .setEmoji(UI_ICONS.stop)
        .setStyle(ButtonStyle.Danger),
    );
    container.addActionRowComponents(row);

    if (opts.expiringSoon) {
      container.addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(encodeCustomId('con', 'ext', session.panelId))
            .setLabel(tr('console.extendSession'))
            .setStyle(ButtonStyle.Primary),
        ),
      );
    }

    if (opts.snippets && opts.snippets.length > 0) {
      container.addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(encodeCustomId('con', 'snip', session.panelId))
            .setPlaceholder(tr('server.snippetPlaceholder'))
            .addOptions(
              opts.snippets.slice(0, 25).map((s) =>
                new StringSelectMenuOptionBuilder()
                  .setLabel(s.name.slice(0, 100))
                  .setDescription(s.command.slice(0, 100))
                  .setValue(s.command.slice(0, 100)),
              ),
            ),
        ),
      );
    }
  }

  addCardFooter(container, tr, `Console ${session.panelId.slice(0, 8)}`);
  return buildV2Payload([container], { ephemeral: session.isEphemeral });
}

export async function openLiveConsoleForPanel(opts: {
  interaction: RepliableInteraction;
  ctx: BotContext;
  tr: Translator;
  client: CalagopusClient;
  panelUrl: string;
  server: ApiServer;
  mode: 'panel' | 'thread';
  ephemeral: boolean;
  roleAccessId?: string;
}): Promise<void> {
  const { interaction, ctx, tr, client, panelUrl, server, mode, ephemeral, roleAccessId } = opts;
  const activeCount = ctx.consoles.listSessionsByOwner(interaction.user.id).length;
  if (activeCount >= ctx.env.MAX_CONSOLES_PER_USER) {
    await sendV2Response(
      interaction,
      buildErrorCard(
        tr,
        tr('console.title', { server: server.name }),
        tr('console.limitReached', { max: ctx.env.MAX_CONSOLES_PER_USER }),
        true,
      ),
    );
    return;
  }

  let targetChannelId = interaction.channelId ?? '';
  let threadId: string | null = null;
  let isEphemeral = ephemeral && mode === 'panel';

  if (mode === 'thread') {
    const guild = interaction.guildId ? await ctx.repos.guilds.get(interaction.guildId) : null;
    const threadEnabled = ctx.env.ENABLE_THREAD_CONSOLE || Boolean(guild?.allowThreadConsole);
    if (!threadEnabled) {
      await sendV2Response(
        interaction,
        buildErrorCard(
          tr,
          tr('console.title', { server: server.name }),
          tr('console.threadDisabled'),
          true,
        ),
      );
      return;
    }
    const ch = interaction.channel;
    if (!ch || ch.type !== ChannelType.GuildText) {
      await sendV2Response(
        interaction,
        buildErrorCard(
          tr,
          tr('console.title', { server: server.name }),
          'Private threads can only be created in standard text channels.',
          true,
        ),
      );
      return;
    }
    const thread = await ch.threads.create({
      name: `console-${server.name.slice(0, 40)}-${server.uuid_short}`,
      type: ChannelType.PrivateThread,
      autoArchiveDuration: 60,
      reason: `Calagobot live console for ${server.name}`,
    });
    await thread.members.add(interaction.user.id).catch(() => {});
    threadId = thread.id;
    targetChannelId = thread.id;
    isEphemeral = false;
  }

  const panel = isEphemeral
    ? null
    : await ctx.repos.panels.create({
        panelType: 'live_console',
        guildId: interaction.guildId,
        channelId: targetChannelId,
        messageId: 'pending',
        threadId,
        ownerDiscordId: interaction.user.id,
        panelUrl,
        serverUuid: server.uuid,
        refreshIntervalSeconds: 2,
        config: { serverName: server.name, mode },
      });

  const panelId = panel?.id ?? `eph_${interaction.id.slice(0, 14)}`;

  if (panel && roleAccessId && interaction.guildId) {
    await ctx.repos.acl.createRule({
      guildId: interaction.guildId,
      scopeType: 'panel',
      scopeId: panel.id,
      subjectType: 'role',
      subjectId: roleAccessId,
      actionPattern: 'console.read,console.write,server.power',
      effect: 'allow',
      priority: 20,
      createdByDiscordId: interaction.user.id,
      note: `Live console ${panel.id.slice(0, 8)} role access`,
    });
  }

  const snippets = await client.servers
    .getEggCommandSnippets(server.uuid)
    .catch(() => [] as ApiUserCommandSnippet[]);

  const initialView: ConsoleSessionView = {
    panelId,
    serverUuid: server.uuid,
    serverName: server.name,
    panelUrl,
    ownerDiscordId: interaction.user.id,
    guildId: interaction.guildId,
    channelId: targetChannelId,
    messageId: 'pending',
    threadId,
    isEphemeral,
    state: 'offline',
    latestStats: null,
    lines: [],
    startedAt: Date.now(),
    lastActivityAt: Date.now(),
    connected: false,
    permissions: [],
  };

  let messageId = 'ephemeral';
  if (threadId) {
    const ch = await ctx.client.channels.fetch(threadId);
    if (ch && ch.isTextBased() && 'send' in ch) {
      const sent = await ch.send(
        buildLiveConsolePayload(initialView, tr, { snippets }) as Parameters<
          typeof ch.send
        >[0],
      );
      messageId = sent.id;
    }
    await sendV2Response(
      interaction,
      buildSuccessCard(
        tr,
        tr('console.title', { server: server.name }),
        `${tr('console.threadCreated', { server: server.name })}\n<#${threadId}>`,
        { ephemeral: true },
      ),
    );
  } else {
    await sendV2Response(interaction, buildLiveConsolePayload(initialView, tr, { snippets }));
    if (!isEphemeral) {
      const msg = await interaction.fetchReply();
      messageId = msg.id;
    }
  }

  if (panel) {
    await ctx.repos.panels.update(panel.id, { messageId });
  }

  let expiringWarned = false;

  const editConsoleMessage = async (payload: V2MessagePayload) => {
    if (isEphemeral) {
      await interaction.editReply({
        components: payload.components,
      } as Parameters<RepliableInteraction['editReply']>[0]);
      return;
    }
    const ch = await ctx.client.channels.fetch(targetChannelId);
    if (ch && ch.isTextBased() && 'messages' in ch) {
      await ch.messages.edit(messageId, {
        components: payload.components,
      } as Parameters<typeof ch.messages.edit>[1]);
    }
  };

  await ctx.consoles.openSession({
    panelId,
    serverUuid: server.uuid,
    serverName: server.name,
    panelUrl,
    ownerDiscordId: interaction.user.id,
    guildId: interaction.guildId,
    channelId: targetChannelId,
    messageId,
    threadId,
    isEphemeral,
    credentialsProvider: client.servers,
    hooks: {
      onFlush: async (session) => {
        try {
          await editConsoleMessage(
            buildLiveConsolePayload(session, tr, { expiringSoon: expiringWarned, snippets }),
          );
        } catch (err) {
          ctx.logger.warn('Console message flush failed; closing session', { panelId, err });
          await ctx.consoles.closeSession(panelId, 'message_unavailable');
          if (panel) await ctx.repos.panels.deactivate(panel.id);
        }
      },
      onExpiringSoon: async (session) => {
        expiringWarned = true;
        await editConsoleMessage(
          buildLiveConsolePayload(session, tr, { expiringSoon: true, snippets }),
        ).catch(() => {});
      },
      onClosed: async (session, reason) => {
        if (panel) await ctx.repos.panels.deactivate(panel.id).catch(() => {});
        await editConsoleMessage(
          buildLiveConsolePayload(session, tr, { closedReason: reason, timeouts: ctx.env }),
        ).catch(() => {});
      },
    },
  });

  await audit(ctx, interaction, 'console.open', {
    panelUrl,
    serverUuid: server.uuid,
    details: { panelId, mode, ephemeral: isEphemeral },
  });
}

/**
 * Resumes persistent live console panels from DB after a bot restart.
 */
export async function resumeActiveConsolesOnBoot(ctx: BotContext): Promise<void> {
  const active = await ctx.repos.panels.listActive('live_console');
  for (const panel of active) {
    if (!panel.serverUuid || panel.messageId === 'pending') continue;
    try {
      const access = await ctx.acl.authorize({
        subject: {
          discordUserId: panel.ownerDiscordId,
          guildId: panel.guildId,
          channelId: panel.channelId,
          roleIds: [],
          isDiscordGuildAdmin: false,
        },
        capability: 'console.read',
        panelUrlOverride: panel.panelUrl,
        serverUuid: panel.serverUuid,
      });
      if (!access.allowed) {
        await ctx.repos.panels.deactivate(panel.id);
        continue;
      }

      const prefs = await ctx.repos.preferences.get(panel.ownerDiscordId);
      const guild = panel.guildId ? await ctx.repos.guilds.get(panel.guildId) : null;
      const tr = getTranslator(
        (prefs?.locale ?? guild?.defaultLocale ?? ctx.env.DEFAULT_LOCALE) as Parameters<
          typeof getTranslator
        >[0],
      );
      const serverName = String(panel.config.serverName ?? panel.serverUuid.slice(0, 8));

      await ctx.consoles.openSession({
        panelId: panel.id,
        serverUuid: panel.serverUuid,
        serverName,
        panelUrl: panel.panelUrl,
        ownerDiscordId: panel.ownerDiscordId,
        guildId: panel.guildId,
        channelId: panel.channelId,
        messageId: panel.messageId,
        threadId: panel.threadId,
        isEphemeral: false,
        credentialsProvider: access.client.servers,
        hooks: {
          onFlush: async (session) => {
            const ch = await ctx.client.channels.fetch(panel.channelId).catch(() => null);
            if (!ch || !ch.isTextBased() || !('messages' in ch)) {
              await ctx.consoles.closeSession(panel.id, 'channel_missing');
              await ctx.repos.panels.deactivate(panel.id);
              return;
            }
            await ch.messages.edit(panel.messageId, {
              components: buildLiveConsolePayload(session, tr).components,
            } as Parameters<typeof ch.messages.edit>[1]);
          },
          onClosed: async (session, reason) => {
            await ctx.repos.panels.deactivate(panel.id).catch(() => {});
            const ch = await ctx.client.channels.fetch(panel.channelId).catch(() => null);
            if (ch && ch.isTextBased() && 'messages' in ch) {
              await ch.messages
                .edit(panel.messageId, {
                  components: buildLiveConsolePayload(session, tr, { closedReason: reason, timeouts: ctx.env })
                    .components,
                } as Parameters<typeof ch.messages.edit>[1])
                .catch(() => {});
            }
          },
        },
      });
    } catch (err) {
      ctx.logger.warn('Failed to resume live console panel on boot', { panelId: panel.id, err });
      await ctx.repos.panels.deactivate(panel.id).catch(() => {});
    }
  }
}

/**
 * Forwards plain messages typed inside an active live console Private Thread.
 */
export async function handleConsoleThreadMessage(
  message: Message,
  ctx: BotContext,
): Promise<void> {
  if (message.author.bot || !message.inGuild()) return;
  const session = ctx.consoles.getSessionByThreadId(message.channelId);
  if (!session) return;

  const commandText = message.content.trim();
  if (!commandText) return;

  const member = message.member;
  const roleIds = member ? [...member.roles.cache.keys()] : [];
  const isDiscordGuildAdmin = member ? member.permissions.has('Administrator') : false;

  const access = await ctx.acl.authorize({
    subject: {
      discordUserId: message.author.id,
      guildId: message.guildId,
      channelId: message.channelId,
      roleIds,
      isDiscordGuildAdmin,
    },
    capability: 'console.write',
    serverUuid: session.serverUuid,
    panelId: session.panelId,
    panelOwnerDiscordId: session.ownerDiscordId,
  });

  if (!access.allowed) {
    await message.react('❌').catch(() => {});
    return;
  }

  const sent = ctx.consoles.sendCommand(session.panelId, commandText);
  if (sent) {
    ctx.consoles.touchActivity(session.panelId);
    await message.react('✅').catch(() => {});
    await ctx.audit.log({
      guildId: message.guildId,
      channelId: message.channelId,
      discordUserId: message.author.id,
      panelUrl: session.panelUrl,
      serverUuid: session.serverUuid,
      action: 'console.thread.command',
      status: 'success',
      details: { panelId: session.panelId, command: commandText.slice(0, 200) },
    });
  } else {
    await message.react('❌').catch(() => {});
  }
}

export const consoleCommand: CommandModule = {
  customIdNamespaces: ['con'],
  data: new SlashCommandBuilder()
    .setName('console')
    .setDescription('Stream live Wings console output, send commands, or capture HD terminal snapshots')
    .addSubcommand((sub) =>
      sub
        .setName('open')
        .setDescription('Open a live Wings WebSocket console stream')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('mode')
            .setDescription('Console mode')
            .addChoices(
              { name: 'Components V2 Panel (Default)', value: 'panel' },
              { name: 'Private Thread (Direct Typing)', value: 'thread' },
            ),
        )
        .addBooleanOption((o) =>
          o.setName('ephemeral').setDescription('Make panel private (14-min Discord token limit)'),
        )
        .addRoleOption((o) =>
          o.setName('role_access').setDescription('Grant a Discord role access to this console'),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('list').setDescription('List your active live console streams'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('close')
        .setDescription('Close an active live console stream')
        .addStringOption((o) =>
          o.setName('panel_id').setDescription('Panel ID (omit to close all your active consoles)'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('snapshot')
        .setDescription('Render a true-color HD PNG terminal snapshot (mobile-friendly)')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o.setName('lines').setDescription('Lines to render (10-40)').setMinValue(10).setMaxValue(40),
        ),
    ),

  async autocomplete(interaction: AutocompleteInteraction, ctx: BotContext): Promise<void> {
    await autocompleteServers(interaction, ctx);
  },

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const sub = interaction.options.getSubcommand(true);

      if (sub === 'list') {
        const sessions = ctx.consoles.listSessionsByOwner(interaction.user.id);
        if (sessions.length === 0) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: tr('console.activeListTitle'),
              body: tr('console.activeListEmpty'),
              accentColor: BRANDING.colors.muted,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        const body = sessions
          .map(
            (s) =>
              `• **${s.serverName}** (${code(s.panelId)}) — \`${s.state}\` • <#${s.channelId}>`,
          )
          .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('console.activeListTitle'),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'close') {
        const panelId = interaction.options.getString('panel_id');
        let closedTarget: string | null = null;
        if (panelId) {
          const s = ctx.consoles.getSession(panelId);
          if (s && s.ownerDiscordId === interaction.user.id) {
            closedTarget = s.serverName;
            await ctx.consoles.closeSession(panelId, 'user_closed');
            await ctx.repos.panels.deactivate(panelId);
          }
        } else {
          const owned = ctx.consoles.listSessionsByOwner(interaction.user.id);
          if (owned.length > 0) {
            closedTarget = owned.map((s) => s.serverName).join(', ');
          }
          for (const s of owned) {
            await ctx.consoles.closeSession(s.panelId, 'user_closed');
            await ctx.repos.panels.deactivate(s.panelId);
          }
        }
        if (!closedTarget) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: tr('console.activeListTitle'),
              body: tr('console.activeListEmpty'),
              accentColor: BRANDING.colors.muted,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('help.catConsole'),
            tr('console.closedSuccess', { server: closedTarget }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'open') {
        const mode = (interaction.options.getString('mode') as 'panel' | 'thread' | null) ?? 'panel';
        const ephemeral = interaction.options.getBoolean('ephemeral') ?? false;
        const roleAccess = interaction.options.getRole('role_access');
        await deferOnce(interaction, ephemeral || mode === 'thread');

        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'console.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;

        await openLiveConsoleForPanel({
          interaction,
          ctx,
          tr,
          client: srv.access.client,
          panelUrl: srv.access.panelUrl,
          server: srv.server,
          mode,
          ephemeral,
          roleAccessId: roleAccess?.id,
        });
        return;
      }

      if (sub === 'snapshot') {
        const lineCount = interaction.options.getInteger('lines') ?? 30;
        await deferOnce(interaction, false);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'console.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;

        const existing = ctx.consoles
          .listAllSessions()
          .find((s) => s.serverUuid === srv.server.uuid);
        let rawLines: string[];
        if (existing && existing.lines.length > 0) {
          rawLines = ctx.consoles.getSnapshotLines(existing.panelId, lineCount);
        } else {
          const raw = await srv.access.client.servers.getLogs(srv.server.uuid, lineCount);
          rawLines = raw.split(/\r?\n/).slice(-lineCount);
        }

        const resources = await srv.access.client.servers.getResources(srv.server.uuid).catch(() => null);
        const state = resources?.state ?? existing?.state ?? 'offline';
        const parsed = rawLines.map((l) => parseAnsiLine(l));
        const png = await ctx.render.renderConsoleSnapshot({
          serverName: srv.server.name,
          serverId: srv.server.uuid_short,
          state,
          stateLabel: stateLabel(tr, state),
          lines: parsed.map((l) => l.spans),
          rtl: tr.rtl,
        });

        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: `${tr('render.consoleSnapshot')} — ${srv.server.name}`,
            body: `Captured \`${parsed.length}\` lines (${stateLabel(tr, state)}).`,
            accentColor: BRANDING.colors.primary,
            tr,
            imageAttachmentName: 'console.png',
            files: [pngAttachment(png, 'console.png')],
            clearAttachments: true,
          }),
        );
      }
    });
  },

  async handleButton(
    interaction: ButtonInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const panelId = decoded.args[0];
      if (!panelId) return;

      if (decoded.action === 'reconn') {
        await deferOnce(interaction, true);
        const panel = await ctx.repos.panels.getById(panelId);
        if (!panel?.serverUuid) {
          await sendV2Response(
            interaction,
            buildErrorCard(
              tr,
              tr('help.catConsole'),
              tr('server.notFound', { server: panelId.slice(0, 8) }),
              true,
            ),
          );
          return;
        }
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'console.read',
          panel.serverUuid,
          { panelId: panel.id, panelOwnerDiscordId: panel.ownerDiscordId },
        );
        if (!srv) return;
        await openLiveConsoleForPanel({
          interaction,
          ctx,
          tr,
          client: srv.access.client,
          panelUrl: srv.access.panelUrl,
          server: srv.server,
          mode: 'panel',
          ephemeral: false,
        });
        return;
      }

      const session = ctx.consoles.getSession(panelId);
      if (!session) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('help.catConsole'), tr('console.disconnected'), true),
        );
        return;
      }

      if (decoded.action === 'cmd') {
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'console.write',
          serverUuid: session.serverUuid,
          panelId: session.panelId,
          panelOwnerDiscordId: session.ownerDiscordId,
        });
        if (!access) return;
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('con', 'cmdmodal', session.panelId))
          .setTitle(truncateForDiscord(tr('server.commandModalTitle'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(tr('server.commandInputLabel'), 45))
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('command')
                  .setStyle(TextInputStyle.Short)
                  .setPlaceholder(tr('server.commandInputPlaceholder').slice(0, 100))
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'pwr') {
        const action = decoded.args[1] as PowerAction | undefined;
        if (!action) return;
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'server.power',
          serverUuid: session.serverUuid,
          panelId: session.panelId,
          panelOwnerDiscordId: session.ownerDiscordId,
        });
        if (!access) return;
        ctx.consoles.sendPower(session.panelId, action);
        ctx.consoles.touchActivity(session.panelId);
        await audit(ctx, interaction, `console.power.${action}`, {
          panelUrl: session.panelUrl,
          serverUuid: session.serverUuid,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            session.serverName,
            tr('server.powerSent', { action, server: session.serverName }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'snap') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'console.read',
          serverUuid: session.serverUuid,
          panelId: session.panelId,
          panelOwnerDiscordId: session.ownerDiscordId,
        });
        if (!access) return;
        const lines = ctx.consoles.getSnapshotLines(session.panelId, 32).map((l) => parseAnsiLine(l));
        const png = await ctx.render.renderConsoleSnapshot({
          serverName: session.serverName,
          serverId: session.serverUuid.slice(0, 8),
          state: session.state,
          stateLabel: stateLabel(tr, session.state),
          lines: lines.map((l) => l.spans),
          rtl: tr.rtl,
        });
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: `${tr('render.consoleSnapshot')} — ${session.serverName}`,
            body: `Live snapshot (\`${lines.length}\` lines).`,
            accentColor: BRANDING.colors.primary,
            tr,
            imageAttachmentName: 'console.png',
            files: [pngAttachment(png, 'console.png')],
            clearAttachments: true,
            ephemeral: true,
          }),
        );
        return;
      }

      if (decoded.action === 'ext') {
        ctx.consoles.touchActivity(session.panelId);
        await interaction.update({
          components: buildLiveConsolePayload(session, tr, { expiringSoon: false }).components,
        } as Parameters<ButtonInteraction['update']>[0]);
        return;
      }

      if (decoded.action === 'stop') {
        const subject = extractSubject(interaction);
        if (
          interaction.user.id !== session.ownerDiscordId &&
          !subject.isDiscordGuildAdmin
        ) {
          const access = await authorizeInteraction(interaction, ctx, tr, {
            capability: 'console.write',
            serverUuid: session.serverUuid,
            panelId: session.panelId,
            panelOwnerDiscordId: session.ownerDiscordId,
          });
          if (!access) return;
        }
        await deferOnce(interaction, true);
        await ctx.consoles.closeSession(session.panelId, 'user_closed');
        await ctx.repos.panels.deactivate(session.panelId).catch(() => {});
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('console.title', { server: session.serverName }),
            tr('console.closedSuccess', { server: session.serverName }),
            { ephemeral: true },
          ),
        );
      }
    });
  },

  async handleSelect(
    interaction: AnySelectMenuInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (!interaction.isStringSelectMenu() || decoded.action !== 'snip') return;
    await runCommand(interaction, ctx, async (tr) => {
      const panelId = decoded.args[0];
      const cmd = interaction.values[0];
      if (!panelId || !cmd) return;
      const session = ctx.consoles.getSession(panelId);
      if (!session) return;
      await deferOnce(interaction, true);
      const access = await authorizeInteraction(interaction, ctx, tr, {
        capability: 'console.write',
        serverUuid: session.serverUuid,
        panelId: session.panelId,
        panelOwnerDiscordId: session.ownerDiscordId,
      });
      if (!access) return;
      ctx.consoles.sendCommand(session.panelId, cmd);
      ctx.consoles.touchActivity(session.panelId);
      await sendV2Response(
        interaction,
        buildSuccessCard(
          tr,
          session.serverName,
          tr('server.commandSent', { server: session.serverName, command: cmd }),
          { ephemeral: true },
        ),
      );
    });
  },

  async handleModal(
    interaction: ModalSubmitInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (decoded.action !== 'cmdmodal') return;
    await runCommand(interaction, ctx, async (tr) => {
      const panelId = decoded.args[0];
      if (!panelId) return;
      const session = ctx.consoles.getSession(panelId);
      if (!session) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('help.catConsole'), tr('console.disconnected'), true),
        );
        return;
      }
      await deferOnce(interaction, true);
      const access = await authorizeInteraction(interaction, ctx, tr, {
        capability: 'console.write',
        serverUuid: session.serverUuid,
        panelId: session.panelId,
        panelOwnerDiscordId: session.ownerDiscordId,
      });
      if (!access) return;
      const cmd = interaction.fields.getTextInputValue('command').trim();
      ctx.consoles.sendCommand(session.panelId, cmd);
      ctx.consoles.touchActivity(session.panelId);
      await audit(ctx, interaction, 'console.modal.command', {
        panelUrl: session.panelUrl,
        serverUuid: session.serverUuid,
        details: { panelId, command: cmd.slice(0, 200) },
      });
      await sendV2Response(
        interaction,
        buildSuccessCard(
          tr,
          session.serverName,
          tr('server.commandSent', { server: session.serverName, command: cmd }),
          { ephemeral: true },
        ),
      );
    });
  },
};
