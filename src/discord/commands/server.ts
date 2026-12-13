import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  LabelBuilder,
  ModalBuilder,
  RadioGroupBuilder,
  RadioGroupOptionBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import type {
  ApiServer,
  ApiUserCommandSnippet,
  AutoStartBehavior,
  CalagopusClient,
  PowerAction,
  ResourceHistory,
  ResourceUsage,
} from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import type { GraphTimeframe, PersistentPanelRecord } from '../../db/index.js';
import { truncateForDiscord } from '../../i18n/discord-localizations.js';
import type { Translator } from '../../i18n/index.js';
import {
  authorizeInteraction,
  autocompleteServers,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import { formatConsoleViewport } from '../ui/ansi.js';
import {
  addCardFooter,
  buildErrorCard,
  buildNoticeCard,
  buildSuccessCard,
  buildV2Payload,
  createCardContainer,
  truncateTextDisplay,
  UI_ICONS,
  type V2MessagePayload,
} from '../ui/v2.js';
import {
  TokenStore,
  audit,
  buildActivityCardPayload,
  buildActivityDetailCard,
  code,
  deferOnce,
  discordTimestamp,
  effectiveServerPermissions,
  mb,
  pngAttachment,
  requiredServerOption,
  runCommand,
  serverAddress,
  stateEmoji,
  stateLabel,
  textAttachment,
  withServerAccess,
  type ActivityEntry,
} from './_shared.js';

const serverActivityCache = new TokenStore<{
  title: string;
  events: ActivityEntry[];
}>(15 * 60 * 1000);
import { openLiveConsoleForPanel } from './console.js';

export interface ServerControlRenderOptions {
  panel: PersistentPanelRecord;
  client: CalagopusClient;
  ctx: BotContext;
  tr: Translator;
  clearAttachments?: boolean;
}

const TIMEFRAME_MS: Record<GraphTimeframe, number> = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

function timeframePoints(tf: GraphTimeframe): number {
  switch (tf) {
    case '1h':
      return 30;
    case '6h':
      return 36;
    case '24h':
      return 48;
    case '7d':
      return 56;
  }
}

export async function buildServerControlPayload(
  opts: ServerControlRenderOptions,
): Promise<V2MessagePayload> {
  const { panel, client, ctx, tr } = opts;
  const serverUuid = panel.serverUuid;
  if (!serverUuid) {
    throw new Error('Server control panel missing serverUuid');
  }

  const showIp = Boolean(panel.config.showIp);
  const showButtons = panel.config.showButtons !== false;

  const end = new Date();
  const start = new Date(end.getTime() - TIMEFRAME_MS['1h']);

  const [server, resources, history, snippets] = await Promise.all([
    client.servers.get(serverUuid),
    client.servers.getResources(serverUuid),
    client.servers
      .getResourcesHistory(serverUuid, start.toISOString(), end.toISOString(), 24)
      .catch(() => null),
    client.servers.getEggCommandSnippets(serverUuid).catch(() => [] as ApiUserCommandSnippet[]),
  ]);

  const cpuHistory = history?.points
    .map((p) => p.cpu_average)
    .filter((v): v is number => typeof v === 'number');
  const memoryHistory = history?.points
    .map((p) => {
      if (typeof p.memory_average_bytes !== 'number' || resources.memory_limit_bytes <= 0) {
        return null;
      }
      return (p.memory_average_bytes / resources.memory_limit_bytes) * 100;
    })
    .filter((v): v is number => typeof v === 'number');

  const address = showIp ? serverAddress(server) : undefined;
  const png = await ctx.render.renderServerDashboard({
    serverName: server.name,
    serverId: server.uuid_short,
    state: resources.state,
    stateLabel: stateLabel(tr, resources.state),
    eggName: server.egg.name,
    nodeName: server.node_name,
    locationName: server.location_name,
    address,
    uptimeMs: resources.uptime,
    cpuAbsolute: resources.cpu_absolute,
    cpuLimit: resources.cpu_limit_absolute || server.limits.cpu,
    memoryBytes: resources.memory_bytes,
    memoryLimitBytes: resources.memory_limit_bytes,
    diskBytes: resources.disk_bytes,
    diskLimitBytes: server.limits.disk * 1024 * 1024,
    networkRxBytes: resources.network.rx_bytes,
    networkTxBytes: resources.network.tx_bytes,
    diskReadBytes: resources.disk?.read_bytes,
    diskWriteBytes: resources.disk?.write_bytes,
    cpuHistory,
    memoryHistory,
    suspended: server.is_suspended,
    nodeMaintenance: server.node_maintenance_enabled,
    rtl: tr.rtl,
    labels: {
      cpu: tr('common.cpu'),
      ram: tr('common.memory'),
      disk: tr('common.disk'),
      uptime: tr('common.uptime'),
      network: tr('render.networkIo'),
      rx: tr('common.rx'),
      tx: tr('common.tx'),
    },
  });

  const accent =
    resources.state === 'running'
      ? BRANDING.colors.success
      : resources.state === 'offline'
        ? BRANDING.colors.danger
        : BRANDING.colors.warning;

  const container = createCardContainer(accent)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${stateEmoji(resources.state)} ${server.name} ${code(server.uuid_short)}\n` +
          `**${tr('common.status')}:** ${stateLabel(tr, resources.state)} · **${tr('common.node')}:** ${server.node_name} · **${tr('common.egg')}:** ${server.egg.name}` +
          (address ? ` · **${tr('common.ip')}:** ${code(address)}` : ''),
      ),
    )
    .addMediaGalleryComponents((g) =>
      g.addItems((item) =>
        item
          .setURL('attachment://dashboard.png')
          .setDescription(`${server.name} (${stateLabel(tr, resources.state)})`),
      ),
    );

  if (showButtons) {
    const running = resources.state === 'running' || resources.state === 'starting';
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'pwr', panel.id, 'start'))
          .setLabel(tr('server.powerStart'))
          .setEmoji(UI_ICONS.start)
          .setStyle(ButtonStyle.Success)
          .setDisabled(resources.state === 'running'),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'pwr', panel.id, 'restart'))
          .setLabel(tr('server.powerRestart'))
          .setEmoji(UI_ICONS.restart)
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'pwr', panel.id, 'stop'))
          .setLabel(tr('server.powerStop'))
          .setEmoji(UI_ICONS.stop)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(!running),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'pwr', panel.id, 'kill'))
          .setLabel(tr('server.powerKill'))
          .setEmoji(UI_ICONS.kill)
          .setStyle(ButtonStyle.Danger)
          .setDisabled(resources.state === 'offline'),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'cmd', panel.id))
          .setLabel(tr('console.sendCommand'))
          .setStyle(ButtonStyle.Secondary),
      ),
    );

    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'con', panel.id))
          .setLabel(tr('help.catConsole'))
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'ip', panel.id))
          .setLabel(showIp ? tr('server.hideIp') : tr('server.showIp'))
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'ref', panel.id))
          .setLabel(tr('common.refresh'))
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'hist', panel.id))
          .setLabel(tr('render.resourceHistory'))
          .setStyle(ButtonStyle.Secondary),
      ),
    );

    if (snippets.length > 0) {
      container.addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(encodeCustomId('srv', 'snip', panel.id))
            .setPlaceholder(tr('server.snippetPlaceholder'))
            .addOptions(
              snippets.slice(0, 25).map((s) =>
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

  if (!panel.id.startsWith('tmp_')) {
    addCardFooter(container, tr, `Panel ${panel.id.slice(0, 8)}`);
  }
  return buildV2Payload([container], {
    files: [pngAttachment(png, 'dashboard.png')],
    clearAttachments: opts.clearAttachments,
  });
}

async function renderServerListResponse(
  client: CalagopusClient,
  ctx: BotContext,
  tr: Translator,
  pageNum: number,
  search?: string,
): Promise<V2MessagePayload> {
  const page = await client.servers.list({ page: pageNum, perPage: 6, search });
  if (page.data.length === 0) {
    return buildNoticeCard({
      title: tr('server.listTitle'),
      body: tr('server.listEmpty'),
      accentColor: BRANDING.colors.muted,
      tr,
      ephemeral: true,
    });
  }

  const usages = await Promise.all(
    page.data.map((s) => client.servers.getResources(s.uuid).catch(() => null)),
  );

  let onlineCount = 0;
  const items = page.data.map((s, idx) => {
    const res = usages[idx] ?? null;
    if (res?.state === 'running') onlineCount += 1;
    const cpuLimit = res?.cpu_limit_absolute || s.limits.cpu || 100;
    const cpuPct = res ? (res.cpu_absolute / Math.max(1, cpuLimit)) * 100 : 0;
    const memLimit = res?.memory_limit_bytes || s.limits.memory * 1024 * 1024;
    const memPct = res && memLimit > 0 ? (res.memory_bytes / memLimit) * 100 : 0;
    return {
      uuidShort: s.uuid_short,
      name: s.name,
      state: res?.state ?? ('offline' as const),
      stateLabel: stateLabel(tr, res?.state ?? 'offline'),
      nodeName: s.node_name,
      eggName: s.egg.name,
      cpuPercent: cpuPct,
      cpuDisplay: `${Math.round(res?.cpu_absolute ?? 0)}%`,
      memoryPercent: memPct,
      memoryDisplay: res ? mb(res.memory_bytes) : '—',
      address: serverAddress(s),
      suspended: s.is_suspended,
    };
  });

  const totalPages = Math.max(1, Math.ceil(page.total / page.per_page));
  const png = await ctx.render.renderServerList({
    title: tr('server.listTitle'),
    servers: items,
    page: page.page,
    totalPages,
    totalServers: page.total,
    onlineCount,
    rtl: tr.rtl,
  });

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${tr('server.listTitle')}\n` +
          tr('common.pageOf', { page: page.page, total: totalPages }),
      ),
    )
    .addMediaGalleryComponents((g) =>
      g.addItems((item) => item.setURL('attachment://servers.png')),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'list', Math.max(1, page.page - 1), 'prev'))
          .setLabel(tr('common.previous'))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page.page <= 1),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'list', String(page.page)))
          .setLabel(tr('common.refresh'))
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'list', Math.min(totalPages, page.page + 1), 'next'))
          .setLabel(tr('common.next'))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page.page >= totalPages),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(encodeCustomId('srv', 'pick'))
          .setPlaceholder(tr('server.selectPlaceholder'))
          .addOptions(
            page.data.map((s, idx) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`${s.name} (${s.uuid_short})`.slice(0, 100))
                .setDescription(
                  `${stateLabel(tr, usages[idx]?.state ?? 'offline')} • ${s.node_name}`.slice(0, 100),
                )
                .setValue(s.uuid),
            ),
          ),
      ),
    );

  return buildV2Payload([container], {
    files: [pngAttachment(png, 'servers.png')],
    clearAttachments: true,
  });
}

async function renderHistoryResponse(
  client: CalagopusClient,
  ctx: BotContext,
  tr: Translator,
  server: ApiServer,
  tf: GraphTimeframe,
  clearAttachments = false,
): Promise<V2MessagePayload> {
  const end = new Date();
  const start = new Date(end.getTime() - TIMEFRAME_MS[tf]);
  const [history, resources]: [ResourceHistory, ResourceUsage] = await Promise.all([
    client.servers.getResourcesHistory(
      server.uuid,
      start.toISOString(),
      end.toISOString(),
      timeframePoints(tf),
    ),
    client.servers.getResources(server.uuid),
  ]);

  const png = await ctx.render.renderResourceHistory({
    serverName: server.name,
    serverId: server.uuid_short,
    timeframe: tf,
    points: history.points,
    cpuLimit: resources.cpu_limit_absolute || server.limits.cpu,
    memoryLimitBytes: resources.memory_limit_bytes,
    rtl: tr.rtl,
  });

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(`## ${tr('server.statsTitle', { server: server.name })} ${code(server.uuid_short)}`),
    )
    .addMediaGalleryComponents((g) =>
      g.addItems((item) => item.setURL('attachment://history.png')),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        (['1h', '6h', '24h', '7d'] as const).map((window) =>
          new ButtonBuilder()
            .setCustomId(encodeCustomId('srv', 'tf', server.uuid, window))
            .setLabel(window.toUpperCase())
            .setStyle(window === tf ? ButtonStyle.Primary : ButtonStyle.Secondary),
        ),
      ),
    );

  return buildV2Payload([container], {
    files: [pngAttachment(png, 'history.png')],
    clearAttachments,
  });
}

export const serverCommand: CommandModule = {
  customIdNamespaces: ['srv'],
  data: new SlashCommandBuilder()
    .setName('server')
    .setDescription('Manage Calagopus servers, live control decks, stats, logs, startup & subusers')
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('View a rendered overview card of your Calagopus servers')
        .addIntegerOption((o) => o.setName('page').setDescription('Page number').setMinValue(1))
        .addStringOption((o) => o.setName('search').setDescription('Filter by server name')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('control')
        .setDescription('Deploy a persistent Components V2 server control panel')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addBooleanOption((o) =>
          o.setName('show_ip').setDescription('Show primary IP:port on the card (default: false)'),
        )
        .addBooleanOption((o) =>
          o.setName('show_buttons').setDescription('Show interactive power/console buttons (default: true)'),
        )
        .addRoleOption((o) =>
          o.setName('role_access').setDescription('Grant a Discord role access to use this control panel'),
        )
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Channel to send the persistent panel in')
            .addChannelTypes(ChannelType.GuildText, ChannelType.PublicThread, ChannelType.PrivateThread),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('power')
        .setDescription('Send a power action to a server')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('action')
            .setDescription('Power action')
            .setRequired(true)
            .addChoices(
              { name: 'Start', value: 'start' },
              { name: 'Restart', value: 'restart' },
              { name: 'Stop', value: 'stop' },
              { name: 'Kill', value: 'kill' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('command')
        .setDescription('Send a single console command to a running server')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o.setName('command').setDescription('Console command to execute').setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('stats')
        .setDescription('Render historical CPU, RAM, Network & State telemetry graphs')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('timeframe')
            .setDescription('Time window')
            .addChoices(
              { name: '1 Hour', value: '1h' },
              { name: '6 Hours', value: '6h' },
              { name: '24 Hours', value: '24h' },
              { name: '7 Days', value: '7d' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('logs')
        .setDescription('Fetch recent server console log lines')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o.setName('lines').setDescription('Lines to fetch (10-500)').setMinValue(10).setMaxValue(500),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('crashes')
        .setDescription('List and download server crash reports')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('startup')
        .setDescription('View and edit startup command, Docker image & variables')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('schedules')
        .setDescription('View, trigger, or abort Calagopus automation schedules')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('subusers')
        .setDescription('View, invite, or remove server subusers & permissions')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('settings')
        .setDescription('Rename server, configure auto-start/auto-kill, or trigger reinstall')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sftp')
        .setDescription('View SFTP connection host, port & username')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('groups').setDescription('View your Calagopus server groups'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('mounts')
        .setDescription('List host mounts attached to a server')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('devices')
        .setDescription('List passthrough devices attached to a server')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('activity')
        .setDescription('View recent server audit activity')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    ),

  async autocomplete(interaction: AutocompleteInteraction, ctx: BotContext): Promise<void> {
    await autocompleteServers(interaction, ctx);
  },

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const sub = interaction.options.getSubcommand(true);

      if (sub === 'list') {
        await deferOnce(interaction, false);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'server.view',
        });
        if (!access) return;
        const page = interaction.options.getInteger('page') ?? 1;
        const search = interaction.options.getString('search') ?? undefined;
        await sendV2Response(
          interaction,
          await renderServerListResponse(access.client, ctx, tr, page, search),
        );
        return;
      }

      if (sub === 'groups') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'server.view',
        });
        if (!access) return;
        const groups = await access.client.servers.getGroups();
        const body =
          groups.length === 0
            ? tr('common.none')
            : groups
                .map((g) => `• **${g.name}** — \`${g.server_order.length}\` servers (${code(g.uuid.slice(0, 8))})`)
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('server.groupsTitle'),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'control') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'server.view',
          requiredServerOption(interaction),
        );
        if (!srv) return;

        const showIp = interaction.options.getBoolean('show_ip') ?? false;
        const showButtons = interaction.options.getBoolean('show_buttons') ?? true;
        const roleAccess = interaction.options.getRole('role_access');
        const targetChannel = interaction.options.getChannel('channel') ?? interaction.channel;

        if (!targetChannel || !('send' in targetChannel)) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Target channel cannot receive messages.'),
          );
          return;
        }

        const panel = await ctx.repos.panels.create({
          panelType: 'server_control',
          guildId: interaction.guildId,
          channelId: targetChannel.id,
          messageId: 'pending',
          ownerDiscordId: interaction.user.id,
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          refreshIntervalSeconds: ctx.env.PANEL_REFRESH_INTERVAL_SECONDS,
          config: { showIp, showButtons },
        });

        if (roleAccess && interaction.guildId) {
          await ctx.repos.acl.createRule({
            guildId: interaction.guildId,
            scopeType: 'panel',
            scopeId: panel.id,
            subjectType: 'role',
            subjectId: roleAccess.id,
            actionPattern: 'server.view,server.power,console.read,console.write',
            effect: 'allow',
            priority: 20,
            createdByDiscordId: interaction.user.id,
            note: `Control panel ${panel.id.slice(0, 8)} role access`,
          });
        }

        const payload = await buildServerControlPayload({
          panel,
          client: srv.access.client,
          ctx,
          tr,
        });
        const sent = await targetChannel.send(
          payload as Parameters<typeof targetChannel.send>[0],
        );
        await ctx.repos.panels.update(panel.id, {
          messageId: sent.id,
          lastRefreshedAt: Date.now(),
        });
        await audit(ctx, interaction, 'server.control.create', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { panelId: panel.id, channelId: targetChannel.id },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('server.controlTitle', { server: srv.server.name }),
            `${tr('server.controlCreated', { server: srv.server.name })}\n\n**Jump:** ${sent.url}`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'power') {
        await deferOnce(interaction, true);
        const action = interaction.options.getString('action', true) as PowerAction;
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'server.power',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        await srv.access.client.servers.power(srv.server.uuid, action);
        await audit(ctx, interaction, `server.power.${action}`, {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.powerSent', { action, server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'command') {
        await deferOnce(interaction, true);
        const cmd = interaction.options.getString('command', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'console.write',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        await srv.access.client.servers.sendCommand(srv.server.uuid, cmd);
        await audit(ctx, interaction, 'server.command', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { command: cmd.slice(0, 200) },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.commandSent', { server: srv.server.name, command: cmd }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'stats') {
        await deferOnce(interaction, false);
        const tf = (interaction.options.getString('timeframe') as GraphTimeframe | null) ?? '1h';
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'server.view',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        await sendV2Response(
          interaction,
          await renderHistoryResponse(srv.access.client, ctx, tr, srv.server, tf),
        );
        return;
      }

      if (sub === 'logs') {
        await deferOnce(interaction, true);
        const linesCount = interaction.options.getInteger('lines') ?? 80;
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'console.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const raw = await srv.access.client.servers.getLogs(srv.server.uuid, linesCount);
        const lines = raw.split(/\r?\n/).filter((l) => l.length > 0);
        const logsTitle = tr('server.logsTitle', { server: srv.server.name });
        if (lines.length === 0) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: logsTitle,
              body: tr('server.logsEmpty'),
              accentColor: BRANDING.colors.muted,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        const viewport = formatConsoleViewport(lines, 2400);
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: logsTitle,
            body: viewport.ansiBlock,
            accentColor: BRANDING.colors.primary,
            tr,
            fileAttachmentName: 'server-logs.txt',
            files: [textAttachment(raw, 'server-logs.txt')],
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'crashes') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'console.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const crashes = await srv.access.client.servers.getCrashes(srv.server.uuid);
        const crashesTitle = tr('server.crashesTitle', { server: srv.server.name });
        if (crashes.length === 0) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: crashesTitle,
              body: tr('server.crashesEmpty'),
              accentColor: BRANDING.colors.success,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        const container = createCardContainer(BRANDING.colors.danger)
          .addTextDisplayComponents((t) =>
            t.setContent(
              `## ${crashesTitle}\n` +
                crashes
                  .slice(0, 10)
                  .map(
                    (c) =>
                      `• #${c.id} — Exit \`${c.exit_code}\`${c.oom_killed ? ' **[OOM]**' : ''} · ${mb(c.bytes)} · ${discordTimestamp(c.timestamp)}`,
                  )
                  .join('\n'),
            ),
          )
          .addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('srv', 'crash', srv.server.uuid))
                .setPlaceholder('Download crash log...')
                .addOptions(
                  crashes.slice(0, 25).map((c) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(`Crash #${c.id} (Exit ${c.exit_code})`)
                      .setDescription(`${mb(c.bytes)} • ${c.lines} lines`)
                      .setValue(String(c.id)),
                  ),
                ),
            ),
          );
        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'startup') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'startup.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const vars = await srv.access.client.startup.listVariables(srv.server.uuid);
        const dockerImages = Object.entries(srv.server.egg.docker_images);
        const lines = [
          `**Startup Command:** ${code(srv.server.startup.slice(0, 200))}`,
          `**Docker Image:** ${code(srv.server.image)}`,
          '',
          ...vars
            .slice(0, 15)
            .map(
              (v) =>
                `• ${code(v.env_variable)}: ${v.is_secret ? '`[SECRET]`' : code(v.value.slice(0, 60) || '""')}${v.is_editable ? '' : ' *(locked)*'}`,
            ),
        ];

        const container = createCardContainer(BRANDING.colors.primary).addTextDisplayComponents(
          (t) =>
            t.setContent(
              `## ${tr('server.startupTitle', { server: srv.server.name })}\n${truncateTextDisplay(lines.join('\n'), 2900)}`,
            ),
        );

        const editableVars = vars.filter((v) => v.is_editable && !v.is_secret);
        if (editableVars.length > 0) {
          container.addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('srv', 'varsel', srv.server.uuid))
                .setPlaceholder('Edit an environment variable...')
                .addOptions(
                  editableVars.slice(0, 25).map((v) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(v.name.slice(0, 100))
                      .setDescription(`${v.env_variable} = ${v.value}`.slice(0, 100))
                      .setValue(v.env_variable.slice(0, 100)),
                  ),
                ),
            ),
          );
        }

        if (dockerImages.length > 0) {
          container.addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('srv', 'imgsel', srv.server.uuid))
                .setPlaceholder('Switch Docker image...')
                .addOptions(
                  dockerImages.slice(0, 25).map(([label, img]) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(label.slice(0, 100))
                      .setDescription(img.slice(0, 100))
                      .setValue(img.slice(0, 100))
                      .setDefault(img === srv.server.image),
                  ),
                ),
            ),
          );
        }

        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'schedules') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'schedules.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const page = await srv.access.client.schedules.list(srv.server.uuid, 1, 15);
        const schedulesTitle = tr('server.schedulesTitle', { server: srv.server.name });
        if (page.data.length === 0) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: schedulesTitle,
              body: tr('server.schedulesEmpty'),
              accentColor: BRANDING.colors.muted,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        const lines = page.data
          .map(
            (s) =>
              `• **${s.name}** (${s.enabled ? tr('common.enabled') : tr('common.disabled')}) — last: ${discordTimestamp(s.last_run)}`,
          )
          .join('\n');
        const container = createCardContainer(BRANDING.colors.primary)
          .addTextDisplayComponents((t) =>
            t.setContent(`## ${schedulesTitle}\n${lines}`),
          )
          .addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('srv', 'schedtrig', srv.server.uuid))
                .setPlaceholder('Trigger schedule now...')
                .addOptions(
                  page.data.slice(0, 25).map((s) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(s.name.slice(0, 100))
                      .setDescription(s.enabled ? 'Enabled' : 'Disabled')
                      .setValue(s.uuid),
                  ),
                ),
            ),
          );
        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'subusers') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'subusers.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const page = await srv.access.client.subusers.list(srv.server.uuid, 1, 15);
        const lines =
          page.data.length === 0
            ? tr('server.subusersEmpty')
            : page.data
                .map(
                  (u) =>
                    `• **${u.user.username}** — \`${u.permissions.length}\` perms, \`${u.ignored_files.length}\` ignored files`,
                )
                .join('\n');
        const container = createCardContainer(BRANDING.colors.primary)
          .addTextDisplayComponents((t) =>
            t.setContent(`## ${tr('server.subusersTitle', { server: srv.server.name })}\n${lines}`),
          )
          .addActionRowComponents(
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setCustomId(encodeCustomId('srv', 'addsub', srv.server.uuid))
                .setLabel('Add Subuser')
                .setStyle(ButtonStyle.Primary),
            ),
          );
        if (page.data.length > 0) {
          container.addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('srv', 'delsub', srv.server.uuid))
                .setPlaceholder('Remove subuser...')
                .addOptions(
                  page.data.slice(0, 25).map((u) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(u.user.username.slice(0, 100))
                      .setDescription(`${u.permissions.length} permissions`)
                      .setValue(u.user.uuid),
                  ),
                ),
            ),
          );
        }
        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'settings') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'settings.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const s = srv.server;
        const body = [
          `**Name:** ${s.name}`,
          `**Auto-Start:** ${code(s.auto_start_behavior)}`,
          `**Auto-Kill:** ${s.auto_kill.enabled ? `${tr('common.enabled')} (${s.auto_kill.seconds}s)` : tr('common.disabled')}`,
          `**Timezone:** ${code(s.timezone ?? 'Panel Default')}`,
        ].join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('server.settingsTitle', { server: s.name }),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
            buttons: [
              new ButtonBuilder()
                .setCustomId(encodeCustomId('srv', 'setmodal', s.uuid))
                .setLabel('Edit Settings')
                .setStyle(ButtonStyle.Primary),
              new ButtonBuilder()
                .setCustomId(encodeCustomId('srv', 'reinstall', s.uuid))
                .setLabel('Reinstall Server')
                .setStyle(ButtonStyle.Danger),
            ],
          }),
        );
        return;
      }

      if (sub === 'sftp') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const profile = await srv.access.client.account.getProfile();
        const body = [
          `**Host:** ${code(srv.server.sftp_host)}`,
          `**Port:** ${code(String(srv.server.sftp_port))}`,
          `**Username:** ${code(`${profile.username}.${srv.server.uuid_short}`)}`,
          `**URL:** ${code(`sftp://${profile.username}.${srv.server.uuid_short}@${srv.server.sftp_host}:${srv.server.sftp_port}`)}`,
        ].join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('server.sftpTitle', { server: srv.server.name }),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'mounts') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'server.view',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const page = await srv.access.client.mounts.list(srv.server.uuid, 1, 20);
        const body =
          page.data.length === 0
            ? tr('common.none')
            : page.data
                .map((m) => `• **${m.name}** → ${code(m.target)} (${m.read_only ? 'RO' : 'RW'})`)
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('server.mountsTitle', { server: srv.server.name }),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'devices') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'server.view',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const page = await srv.access.client.devices.list(srv.server.uuid, 1, 20);
        const body =
          page.data.length === 0
            ? tr('common.none')
            : page.data
                .map((d) => `• **${d.name}** → ${code(d.target)} (${code(d.permissions)})`)
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('server.devicesTitle', { server: srv.server.name }),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'activity') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'server.view',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const page = await srv.access.client.servers.getActivity(srv.server.uuid, 1, 12);
        await sendV2Response(
          interaction,
          buildActivityCardPayload({
            title: tr('server.activityTitle', { server: srv.server.name }),
            subtitle: srv.server.uuid_short,
            accentColor: BRANDING.colors.primary,
            namespace: 'srv',
            pageAction: 'actpage',
            detailAction: 'actdetail',
            targetArg: srv.server.uuid,
            page,
            tr,
            emptyText: tr('auth.activityEmpty'),
            activityCache: serverActivityCache,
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
      if (decoded.action === 'actpage') {
        const serverUuid = decoded.args[1];
        const pageNum = Math.max(1, Number(decoded.args[2] ?? 1) || 1);
        if (!serverUuid) return;
        await interaction.deferUpdate();
        const srv = await withServerAccess(interaction, ctx, tr, 'server.view', serverUuid);
        if (!srv) return;
        const page = await srv.access.client.servers.getActivity(srv.server.uuid, pageNum, 12);
        const payload = buildActivityCardPayload({
          title: tr('server.activityTitle', { server: srv.server.name }),
          subtitle: srv.server.uuid_short,
          accentColor: BRANDING.colors.primary,
          namespace: 'srv',
          pageAction: 'actpage',
          detailAction: 'actdetail',
          targetArg: srv.server.uuid,
          page,
          tr,
          emptyText: tr('auth.activityEmpty'),
          activityCache: serverActivityCache,
        });
        await interaction.editReply({
          components: payload.components,
        } as Parameters<ButtonInteraction['editReply']>[0]);
        return;
      }

      if (decoded.action === 'list') {
        await interaction.deferUpdate();
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'server.view',
        });
        if (!access) return;
        const pageNum = Math.max(1, Number(decoded.args[0] ?? '1') || 1);
        const payload = await renderServerListResponse(access.client, ctx, tr, pageNum);
        await interaction.editReply({
          components: payload.components,
          files: payload.files,
          attachments: [],
        } as Parameters<ButtonInteraction['editReply']>[0]);
        return;
      }

      if (decoded.action === 'tf') {
        const serverUuid = decoded.args[0];
        const tf = (decoded.args[1] as GraphTimeframe | undefined) ?? '1h';
        if (!serverUuid) return;
        await interaction.deferUpdate();
        const srv = await withServerAccess(interaction, ctx, tr, 'server.view', serverUuid);
        if (!srv) return;
        const payload = await renderHistoryResponse(
          srv.access.client,
          ctx,
          tr,
          srv.server,
          tf,
          true,
        );
        await interaction.editReply({
          components: payload.components,
          files: payload.files,
          attachments: [],
        } as Parameters<ButtonInteraction['editReply']>[0]);
        return;
      }

      if (decoded.action === 'addsub') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('srv', 'submodal', serverUuid))
          .setTitle(truncateForDiscord(tr('server.subusersTitle', { server: serverUuid.slice(0, 8) }), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel('User Email')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('email')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true),
              ),
            new LabelBuilder()
              .setLabel('Permissions (comma-separated)')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('permissions')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue('control.read-console,control.start,control.restart,files.read')
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'setmodal') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('srv', 'setsubmit', serverUuid))
          .setTitle(truncateForDiscord(tr('server.settingsTitle', { server: serverUuid.slice(0, 8) }), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel('New Server Name (optional)')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('name')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(false),
              ),
            new LabelBuilder()
              .setLabel('Auto-Start Behavior')
              .setRadioGroupComponent(
                new RadioGroupBuilder()
                  .setCustomId('auto_start')
                  .setRequired(true)
                  .addOptions(
                    new RadioGroupOptionBuilder()
                      .setLabel('Unless Stopped')
                      .setValue('unless_stopped')
                      .setDefault(true),
                    new RadioGroupOptionBuilder().setLabel('Always').setValue('always'),
                    new RadioGroupOptionBuilder().setLabel('Never').setValue('never'),
                  ),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'reinstall') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'settings.manage', serverUuid);
        if (!srv) return;
        await srv.access.client.settings.reinstall(srv.server.uuid, false, false);
        await audit(ctx, interaction, 'server.reinstall', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.reinstallStarted', { server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      // Panel-scoped actions (pwr, cmd, con, ip, ref, hist)
      const panelId = decoded.args[0];
      if (!panelId) return;
      const panel = await ctx.repos.panels.getById(panelId);
      if (!panel || !panel.serverUuid) {
        await sendV2Response(
          interaction,
          buildErrorCard(
            tr,
            tr('common.errorTitle'),
            tr('server.notFound', { server: panelId.slice(0, 8) }),
            true,
          ),
        );
        return;
      }

      if (decoded.action === 'pwr') {
        const action = decoded.args[1] as PowerAction | undefined;
        if (!action) return;
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'server.power',
          serverUuid: panel.serverUuid,
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        await access.client.servers.power(panel.serverUuid, action);
        await audit(ctx, interaction, `server.panel.power.${action}`, {
          panelUrl: access.panelUrl,
          serverUuid: panel.serverUuid,
          details: { panelId: panel.id },
        });
        const targetLabel = panel.serverUuid.slice(0, 8);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('server.controlTitle', { server: targetLabel }),
            tr('server.powerSent', { action, server: targetLabel }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'cmd') {
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'console.write',
          serverUuid: panel.serverUuid,
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('srv', 'cmdmodal', panel.id))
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

      if (decoded.action === 'con') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'console.read',
          serverUuid: panel.serverUuid,
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        const server = await access.client.servers.get(panel.serverUuid);
        await openLiveConsoleForPanel({
          interaction,
          ctx,
          tr,
          client: access.client,
          panelUrl: access.panelUrl,
          server,
          mode: 'panel',
          ephemeral: true,
        });
        return;
      }

      if (decoded.action === 'ip' || decoded.action === 'ref') {
        await interaction.deferUpdate();
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'server.view',
          serverUuid: panel.serverUuid,
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        let updatedPanel = panel;
        if (decoded.action === 'ip') {
          const nextShowIp = !Boolean(panel.config.showIp);
          updatedPanel =
            (await ctx.repos.panels.update(panel.id, {
              config: { ...panel.config, showIp: nextShowIp },
            })) ?? panel;
        }
        const payload = await buildServerControlPayload({
          panel: updatedPanel,
          client: access.client,
          ctx,
          tr,
          clearAttachments: true,
        });
        await interaction.editReply({
          components: payload.components,
          files: payload.files,
          attachments: [],
        } as Parameters<ButtonInteraction['editReply']>[0]);
        return;
      }

      if (decoded.action === 'hist') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'server.view',
          serverUuid: panel.serverUuid,
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        const server = await access.client.servers.get(panel.serverUuid);
        await sendV2Response(
          interaction,
          await renderHistoryResponse(access.client, ctx, tr, server, '1h'),
        );
      }
    });
  },

  async handleSelect(
    interaction: AnySelectMenuInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (!interaction.isStringSelectMenu()) return;
    await runCommand(interaction, ctx, async (tr) => {
      const value = interaction.values[0];
      if (!value) return;

      if (decoded.action === 'actdetail') {
        const idx = Number(value);
        const tok = decoded.args[0];
        const cached = tok ? serverActivityCache.get(tok) : null;
        const item = cached && Number.isInteger(idx) ? cached.events[idx] : undefined;
        if (!cached || !item) {
          await sendV2Response(
            interaction,
            buildErrorCard(
              tr,
              tr('common.errorTitle'),
              'Activity snapshot expired. Click **Refresh** to reload.',
              true,
            ),
          );
          return;
        }
        await sendV2Response(
          interaction,
          buildActivityDetailCard(item, BRANDING.colors.primary, tr),
        );
        return;
      }

      if (decoded.action === 'pick') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'server.view', value);
        if (!srv) return;
        const tempPanel: PersistentPanelRecord = {
          id: `tmp_${interaction.id.slice(0, 12)}`,
          panelType: 'server_control',
          guildId: interaction.guildId,
          channelId: interaction.channelId ?? '',
          messageId: 'ephemeral',
          threadId: null,
          ownerDiscordId: interaction.user.id,
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          nodeUuid: null,
          refreshIntervalSeconds: 60,
          active: false,
          config: { showIp: false, showButtons: false },
          lastRefreshedAt: null,
          expiresAt: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        const payload = await buildServerControlPayload({
          panel: tempPanel,
          client: srv.access.client,
          ctx,
          tr,
        });
        payload.flags = payload.flags | 64;
        await sendV2Response(interaction, payload);
        return;
      }

      if (decoded.action === 'crash') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'console.read', serverUuid);
        if (!srv) return;
        const log = await srv.access.client.servers.getCrashLog(serverUuid, Number(value));
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: `${tr('server.crashesTitle', { server: srv.server.name })} #${value}`,
            body: `Attached crash log for **${srv.server.name}**.`,
            accentColor: BRANDING.colors.danger,
            tr,
            fileAttachmentName: `crash-${value}.log`,
            files: [textAttachment(log, `crash-${value}.log`)],
            ephemeral: true,
          }),
        );
        return;
      }

      if (decoded.action === 'varsel') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('srv', 'varmodal', serverUuid, value))
          .setTitle(truncateForDiscord(tr('server.startupTitle', { server: serverUuid.slice(0, 8) }), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(`Value for ${value}`, 45))
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('value')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(false),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'imgsel') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'startup.manage', serverUuid);
        if (!srv) return;
        await srv.access.client.startup.updateDockerImage(serverUuid, value);
        await audit(ctx, interaction, 'server.startup.image', {
          panelUrl: srv.access.panelUrl,
          serverUuid,
          details: { image: value },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.startupUpdated', { variable: 'IMAGE', server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'schedtrig') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'schedules.manage', serverUuid);
        if (!srv) return;
        await srv.access.client.schedules.trigger(serverUuid, value, false);
        await audit(ctx, interaction, 'server.schedule.trigger', {
          panelUrl: srv.access.panelUrl,
          serverUuid,
          details: { scheduleUuid: value },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.scheduleTriggered', { schedule: value.slice(0, 8), server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'delsub') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'subusers.manage', serverUuid);
        if (!srv) return;
        await srv.access.client.subusers.delete(serverUuid, value);
        await audit(ctx, interaction, 'server.subuser.delete', {
          panelUrl: srv.access.panelUrl,
          serverUuid,
          details: { subuserUuid: value },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.subuserRemoved', { user: value.slice(0, 8), server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'snip') {
        const panelId = decoded.args[0];
        if (!panelId) return;
        const panel = await ctx.repos.panels.getById(panelId);
        if (!panel?.serverUuid) return;
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'console.write',
          serverUuid: panel.serverUuid,
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        await access.client.servers.sendCommand(panel.serverUuid, value);
        const targetLabel = panel.serverUuid.slice(0, 8);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('server.controlTitle', { server: targetLabel }),
            tr('server.commandSent', { server: targetLabel, command: value }),
            { ephemeral: true },
          ),
        );
      }
    });
  },

  async handleModal(
    interaction: ModalSubmitInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      if (decoded.action === 'cmdmodal') {
        const panelId = decoded.args[0];
        if (!panelId) return;
        const panel = await ctx.repos.panels.getById(panelId);
        if (!panel?.serverUuid) return;
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'console.write',
          serverUuid: panel.serverUuid,
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        const cmd = interaction.fields.getTextInputValue('command').trim();
        await access.client.servers.sendCommand(panel.serverUuid, cmd);
        await audit(ctx, interaction, 'server.panel.command', {
          panelUrl: access.panelUrl,
          serverUuid: panel.serverUuid,
          details: { panelId: panel.id, command: cmd.slice(0, 200) },
        });
        const targetLabel = panel.serverUuid.slice(0, 8);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('server.controlTitle', { server: targetLabel }),
            tr('server.commandSent', { server: targetLabel, command: cmd }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'varmodal') {
        const serverUuid = decoded.args[0];
        const envVar = decoded.args[1];
        if (!serverUuid || !envVar) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'startup.manage', serverUuid);
        if (!srv) return;
        const val = interaction.fields.getTextInputValue('value');
        await srv.access.client.startup.updateVariables(serverUuid, [
          { env_variable: envVar, value: val },
        ]);
        await audit(ctx, interaction, 'server.startup.variable', {
          panelUrl: srv.access.panelUrl,
          serverUuid,
          details: { envVar },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.startupUpdated', { variable: envVar, server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'submodal') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'subusers.manage', serverUuid);
        if (!srv) return;
        const email = interaction.fields.getTextInputValue('email').trim();
        const permissions = interaction.fields
          .getTextInputValue('permissions')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        await srv.access.client.subusers.create(serverUuid, {
          email,
          permissions,
          ignored_files: [],
        });
        await audit(ctx, interaction, 'server.subuser.create', {
          panelUrl: srv.access.panelUrl,
          serverUuid,
          details: { email },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            srv.server.name,
            tr('server.subuserAdded', { user: email, server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'setsubmit') {
        const serverUuid = decoded.args[0];
        if (!serverUuid) return;
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'settings.manage', serverUuid);
        if (!srv) return;
        const name = interaction.fields.getTextInputValue('name').trim();
        const autoStart = interaction.fields.getRadioGroup('auto_start', true) as AutoStartBehavior;
        if (name.length > 0) {
          await srv.access.client.settings.rename(serverUuid, name);
        }
        await srv.access.client.settings.updateAutoStart(serverUuid, autoStart);
        await audit(ctx, interaction, 'server.settings.update', {
          panelUrl: srv.access.panelUrl,
          serverUuid,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            name || srv.server.name,
            tr('server.settingsUpdated', { server: name || srv.server.name }),
            { ephemeral: true },
          ),
        );
      }
    });
  },
};
