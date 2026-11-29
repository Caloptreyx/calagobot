import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type RepliableInteraction,
} from 'discord.js';
import {
  CalagopusApiError,
  CalagopusClient,
  buildCalagobotOidcProviderPayload,
  buildDiscordOAuthProviderPayload,
} from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import type { PersistentPanelRecord } from '../../db/index.js';
import type { Translator } from '../../i18n/index.js';
import { randomToken, sha256Hex } from '../../lib/crypto.js';
import { authorizeInteraction, sendV2Response, type BotContext } from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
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
  TokenStore,
  audit,
  buildActivityCardPayload,
  buildActivityDetailCard,
  code,
  deferOnce,
  discordTimestamp,
  mb,
  pngAttachment,
  runCommand,
  type ActivityEntry,
} from './_shared.js';

const adminActivityCache = new TokenStore<{
  title: string;
  events: ActivityEntry[];
}>(15 * 60 * 1000);

interface OAuthSetupOptions {
  providerType: string;
  name?: string;
  clientId?: string;
  clientSecret?: string;
  apiLinkable: boolean;
}

const oauthSetupTokens = new TokenStore<OAuthSetupOptions>(10 * 60 * 1000);

async function runOAuthSetup(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  opts: OAuthSetupOptions,
  panelUrlOverride?: string,
  editExistingMessage = false,
): Promise<void> {
  const access = await authorizeInteraction(interaction, ctx, tr, {
    capability: 'admin.oauth',
    panelUrlOverride,
  });
  if (!access) return;

  const reply = async (payload: V2MessagePayload) => {
    if (editExistingMessage) {
      await interaction.editReply({
        components: payload.components,
      } as Parameters<RepliableInteraction['editReply']>[0]);
    } else {
      await sendV2Response(interaction, payload);
    }
  };

  const { providerType, name, apiLinkable } = opts;
  const targetName = name ?? (providerType === 'calagobot_oidc' ? BRANDING.name : 'Discord');

  const handleAlreadyExists = async () => {
    let existingUuid: string | undefined;
    let existingName = targetName;
    try {
      const list = await access.client.admin.listOAuthProviders(1, 50);
      const match = list.data.find(
        (p) => p.name.toLowerCase() === targetName.toLowerCase(),
      );
      if (match) {
        existingUuid = match.uuid;
        existingName = match.name;
      }
    } catch {
      // ignore lookup failure
    }
    const buttons: ButtonBuilder[] = [];
    if (existingUuid && interaction.guildId) {
      buttons.push(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('adm', 'bindoauth', existingUuid))
          .setLabel(`Bind "${existingName.slice(0, 20)}" to Guild`)
          .setStyle(ButtonStyle.Primary),
      );
    }
    await reply(
      buildNoticeCard({
        title: `⚠️ ${tr('admin.oauthProvidersTitle')}`,
        body:
          `An OAuth provider named **${existingName}**${existingUuid ? ` (${code(existingUuid)})` : ''} already exists on ${code(access.panelUrl)}.\n\n` +
          (existingUuid
            ? `**Redirect URI:** ${code(`${access.panelUrl}/api/auth/oauth/${existingUuid}`)}\n\n`
            : '') +
          `Pass a different \`name\` in \`/admin oauth-setup\` if you want to create another one.`,
        accentColor: BRANDING.colors.warning,
        tr,
        ephemeral: true,
        buttons,
      }),
    );
  };

  if (providerType === 'calagobot_oidc') {
    const clientId = opts.clientId ?? `calagobot_${randomToken(8)}`;
    const clientSecret = opts.clientSecret ?? randomToken(24);
    const payload = buildCalagobotOidcProviderPayload({
      publicBaseUrl: ctx.env.PUBLIC_BASE_URL,
      clientId,
      clientSecret,
      name,
      apiLinkable,
    });
    let created;
    try {
      created = await access.client.admin.createOAuthProvider(payload);
    } catch (err) {
      if (err instanceof CalagopusApiError && err.status === 409) {
        await handleAlreadyExists();
        return;
      }
      throw err;
    }
    const redirectUri = `${access.panelUrl}/api/auth/oauth/${created.uuid}`;
    await ctx.repos.oidc.createClient({
      clientId,
      clientSecretHash: sha256Hex(clientSecret),
      name: created.name,
      guildId: interaction.guildId,
      panelUrl: access.panelUrl,
      redirectUris: [redirectUri],
      allowedScopes: ['openid', 'profile', 'email', 'discord.roles'],
      createdByDiscordId: interaction.user.id,
    });
    if (interaction.guildId) {
      await ctx.repos.guilds.upsert({
        guildId: interaction.guildId,
        panelUrl: access.panelUrl,
        oauthProviderUuid: created.uuid,
      });
    }
    await audit(ctx, interaction, 'admin.oauth.setup_oidc', {
      panelUrl: access.panelUrl,
      details: { providerUuid: created.uuid, clientId },
    });
    await reply(
      buildSuccessCard(
        tr,
        tr('admin.oauthProvidersTitle'),
        `${tr('admin.oauthSetupSuccess', { name: created.name, uuid: created.uuid })}\n\n` +
          `${tr('admin.oauthSetupOidcInfo', { discoveryUrl: `${ctx.env.PUBLIC_BASE_URL}/.well-known/openid-configuration`, clientId })}\n` +
          `**Redirect URI:** ${code(redirectUri)}\n` +
          `Next: run \`/acl mapping-add\` to map Discord roles to Calagopus roles/subusers.`,
        { ephemeral: true },
      ),
    );
    return;
  }

  const clientId = opts.clientId;
  if (!clientId) {
    await reply(
      buildErrorCard(tr, tr('common.errorTitle'), 'Discord OAuth setup requires `client_id`.', true),
    );
    return;
  }
  let created;
  try {
    created = await access.client.admin.createOAuthProvider(
      buildDiscordOAuthProviderPayload({
        clientId,
        clientSecret: opts.clientSecret ?? null,
        guildId: interaction.guildId,
        name,
        apiLinkable,
      }),
    );
  } catch (err) {
    if (err instanceof CalagopusApiError && err.status === 409) {
      await handleAlreadyExists();
      return;
    }
    throw err;
  }
  if (interaction.guildId) {
    await ctx.repos.guilds.upsert({
      guildId: interaction.guildId,
      panelUrl: access.panelUrl,
      oauthProviderUuid: created.uuid,
    });
  }
  const redirectUri = `${access.panelUrl}/api/auth/oauth/${created.uuid}`;
  await audit(ctx, interaction, 'admin.oauth.setup_discord', {
    panelUrl: access.panelUrl,
    details: { providerUuid: created.uuid },
  });
  await reply(
    buildSuccessCard(
      tr,
      tr('admin.oauthProvidersTitle'),
      `${tr('admin.oauthSetupSuccess', { name: created.name, uuid: created.uuid })}\n\n` +
        `Add this Redirect URI in Discord Developer Portal:\n${code(redirectUri)}`,
      { ephemeral: true },
    ),
  );
}

export interface NodeMonitorRenderOptions {
  panel?: PersistentPanelRecord;
  client: CalagopusClient;
  ctx: BotContext;
  tr: Translator;
  clearAttachments?: boolean;
}

export async function buildNodeMonitorPayload(
  opts: NodeMonitorRenderOptions,
): Promise<V2MessagePayload> {
  const { panel, client, ctx, tr } = opts;
  const [nodesPage, stats] = await Promise.all([
    client.admin.listNodes(1, 25),
    client.admin.getGeneralStats().catch(() => null),
  ]);

  const topNodes = nodesPage.data.slice(0, 6);
  const sysStats = await Promise.all(
    topNodes.map((n) => client.admin.getNodeSystemStats(n.uuid).catch(() => null)),
  );

  let onlineCount = 0;
  let maintCount = 0;
  const items = topNodes.map((n, idx) => {
    const s = sysStats[idx] ?? null;
    if (n.maintenance_enabled) maintCount += 1;
    if (s) onlineCount += 1;
    return {
      name: n.name,
      fqdn: n.public_url || n.url,
      locationName: n.location.name,
      maintenance: n.maintenance_enabled,
      online: Boolean(s),
      memoryUsedBytes: s ? s.memory.used : 0,
      memoryTotalBytes: s ? s.memory.total : n.memory * 1024 * 1024,
      diskUsedBytes: s ? s.disk.used : 0,
      diskTotalBytes: s ? s.disk.total : n.disk * 1024 * 1024,
      cpuPercent: s ? s.cpu.used : undefined,
      cpuThreads: s ? s.cpu.threads : undefined,
      serversTotal: 0,
    };
  });

  const png = await ctx.render.renderNodeMonitor({
    title: tr('render.nodeFleetHealth'),
    totalNodes: nodesPage.total,
    onlineNodes: onlineCount,
    maintenanceNodes: maintCount,
    totalServers: stats?.servers ?? 0,
    nodes: items,
    rtl: tr.rtl,
  });

  const container = createCardContainer(BRANDING.colors.admin)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${tr('admin.nodeMonitorTitle')}\n` +
          `**Nodes:** \`${onlineCount}/${nodesPage.total}\` online • **Servers:** \`${stats?.servers ?? '—'}\``,
      ),
    )
    .addMediaGalleryComponents((g) =>
      g.addItems((item) => item.setURL('attachment://nodes.png')),
    );

  if (panel) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('adm', 'nmref', panel.id))
          .setLabel(tr('common.refresh'))
          .setEmoji(UI_ICONS.refresh)
          .setStyle(ButtonStyle.Primary),
      ),
    );
  }

  addCardFooter(container, tr);
  return buildV2Payload([container], {
    files: [pngAttachment(png, 'nodes.png')],
    clearAttachments: opts.clearAttachments,
  });
}

export const adminCommand: CommandModule = {
  customIdNamespaces: ['adm'],
  data: new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Calagopus panel administration: nodes, servers, users, roles & OAuth setup')
    .addSubcommand((sub) =>
      sub.setName('nodes').setDescription('Render a one-shot Node Fleet telemetry PNG'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('node-monitor')
        .setDescription('Deploy a persistent auto-refreshing Node Fleet monitor card')
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Target channel')
            .addChannelTypes(ChannelType.GuildText),
        )
        .addIntegerOption((o) =>
          o
            .setName('refresh_seconds')
            .setDescription('Refresh interval (30-300s, default 60s)')
            .setMinValue(30)
            .setMaxValue(300),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('stats').setDescription('View panel-wide general and backup statistics'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('servers')
        .setDescription('List panel servers (admin view)')
        .addStringOption((o) => o.setName('search').setDescription('Search query'))
        .addIntegerOption((o) => o.setName('page').setDescription('Page number').setMinValue(1)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('server-create')
        .setDescription('Create a new Calagopus server')
        .addStringOption((o) => o.setName('name').setDescription('Server name').setRequired(true))
        .addStringOption((o) => o.setName('owner_uuid').setDescription('Owner user UUID').setRequired(true))
        .addStringOption((o) => o.setName('node_uuid').setDescription('Node UUID').setRequired(true))
        .addStringOption((o) => o.setName('egg_uuid').setDescription('Nest Egg UUID').setRequired(true))
        .addIntegerOption((o) => o.setName('memory').setDescription('RAM in MB').setRequired(true))
        .addIntegerOption((o) => o.setName('disk').setDescription('Disk in MB').setRequired(true))
        .addIntegerOption((o) => o.setName('cpu').setDescription('CPU % (e.g. 100)').setRequired(true))
        .addStringOption((o) => o.setName('allocation_uuid').setDescription('Primary allocation UUID')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('users')
        .setDescription('List panel users or resolve a Discord user via OAuth link')
        .addUserOption((o) =>
          o.setName('discord_user').setDescription('Resolve linked Calagopus account for this Discord user'),
        )
        .addStringOption((o) => o.setName('search').setDescription('Search username/email')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('user-create')
        .setDescription('Create a new Calagopus panel user')
        .addStringOption((o) => o.setName('username').setDescription('Username').setRequired(true))
        .addStringOption((o) => o.setName('email').setDescription('Email').setRequired(true))
        .addStringOption((o) => o.setName('password').setDescription('Initial password'))
        .addBooleanOption((o) => o.setName('admin').setDescription('Grant panel admin flag')),
    )
    .addSubcommand((sub) =>
      sub.setName('roles').setDescription('List Calagopus RBAC roles and permission counts'),
    )
    .addSubcommand((sub) =>
      sub.setName('oauth-providers').setDescription('List configured OAuth providers on Calagopus'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('oauth-setup')
        .setDescription('Auto-provision a Calagobot OIDC or Discord OAuth Provider in Calagopus')
        .addStringOption((o) =>
          o
            .setName('provider_type')
            .setDescription('OAuth provider type')
            .setRequired(true)
            .addChoices(
              { name: 'Calagobot Built-in OIDC Provider (with Discord Role claims)', value: 'calagobot_oidc' },
              { name: 'Discord Official OAuth2 Provider', value: 'discord' },
            ),
        )
        .addStringOption((o) => o.setName('name').setDescription('Provider display name'))
        .addStringOption((o) => o.setName('client_id').setDescription('OAuth Client ID (required for Discord)'))
        .addStringOption((o) => o.setName('client_secret').setDescription('OAuth Client Secret'))
        .addBooleanOption((o) => o.setName('api_linkable').setDescription('Allow API key OAuth linking')),
    )
    .addSubcommand((sub) =>
      sub.setName('activity').setDescription('View recent global admin activity log'),
    ),

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const sub = interaction.options.getSubcommand(true);

      if (sub === 'nodes') {
        await deferOnce(interaction, false);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.nodes',
        });
        if (!access) return;
        await sendV2Response(
          interaction,
          await buildNodeMonitorPayload({ client: access.client, ctx, tr }),
        );
        return;
      }

      if (sub === 'node-monitor') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.nodes',
        });
        if (!access) return;
        const targetChannel = interaction.options.getChannel('channel') ?? interaction.channel;
        if (!targetChannel || !('send' in targetChannel)) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Target channel cannot receive messages.'),
          );
          return;
        }
        const refreshSeconds = interaction.options.getInteger('refresh_seconds') ?? 60;
        const panel = await ctx.repos.panels.create({
          panelType: 'node_monitor',
          guildId: interaction.guildId,
          channelId: targetChannel.id,
          messageId: 'pending',
          ownerDiscordId: interaction.user.id,
          panelUrl: access.panelUrl,
          refreshIntervalSeconds: refreshSeconds,
          config: {},
        });
        const payload = await buildNodeMonitorPayload({
          panel,
          client: access.client,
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
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('admin.nodeMonitorTitle'),
            `Node monitor deployed: ${sent.url}`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'stats') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.nodes',
        });
        if (!access) return;
        const [gen, bkp] = await Promise.all([
          access.client.admin.getGeneralStats(),
          access.client.admin.getBackupStats(),
        ]);
        const body = [
          `**Users:** \`${gen.users}\` • **Servers:** \`${gen.servers}\` • **Nodes:** \`${gen.nodes}\` • **Locations:** \`${gen.locations}\``,
          `**Eggs:** \`${gen.nest_eggs}\` • **Roles:** \`${gen.roles}\` • **DB Hosts:** \`${gen.database_hosts}\``,
          '',
          `**Backups (All-Time):** \`${bkp.all_time.successful}/${bkp.all_time.total}\` (${mb(bkp.all_time.successful_bytes)})`,
          `**Backups (Today):** \`${bkp.today.successful}/${bkp.today.total}\` (${mb(bkp.today.successful_bytes)})`,
        ].join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('admin.statsTitle'),
            body,
            accentColor: BRANDING.colors.admin,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'servers') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.servers',
        });
        if (!access) return;
        const search = interaction.options.getString('search') ?? undefined;
        const pageNum = interaction.options.getInteger('page') ?? 1;
        const page = await access.client.admin.listServers(pageNum, 15, search);
        const body =
          page.data.length === 0
            ? tr('common.none')
            : page.data
                .map(
                  (s) =>
                    `• **${s.name}** (${code(s.uuid_short)}) — Owner: **${s.owner.username}** • Node: ${s.node.name}${s.is_suspended ? ' **[SUSPENDED]**' : ''}`,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('admin.serversTitle'),
            body,
            accentColor: BRANDING.colors.admin,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'server-create') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.servers',
        });
        if (!access) return;
        const name = interaction.options.getString('name', true);
        const ownerUuid = interaction.options.getString('owner_uuid', true);
        const nodeUuid = interaction.options.getString('node_uuid', true);
        const eggUuid = interaction.options.getString('egg_uuid', true);
        const memory = interaction.options.getInteger('memory', true);
        const disk = interaction.options.getInteger('disk', true);
        const cpu = interaction.options.getInteger('cpu', true);
        const allocationUuid = interaction.options.getString('allocation_uuid');

        // Look up egg details from nests to obtain default startup + docker image
        const nests = await access.client.admin.listNests(1, 50);
        let startup = '';
        let image = '';
        for (const nest of nests.data) {
          const eggs = await access.client.admin.listNestEggs(nest.uuid, 1, 50);
          const found = eggs.data.find((e) => e.uuid === eggUuid);
          if (found) {
            startup = Object.values(found.startup_commands)[0] ?? '';
            image = Object.values(found.docker_images)[0] ?? '';
            break;
          }
        }
        if (!image) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), `Egg ${code(eggUuid)} not found or has no Docker image.`, true),
          );
          return;
        }

        const created = await access.client.admin.createServer({
          name,
          owner_uuid: ownerUuid,
          node_uuid: nodeUuid,
          egg_uuid: eggUuid,
          allocation_uuid: allocationUuid ?? null,
          allocation_uuids: [],
          start_on_completion: true,
          skip_installer: false,
          limits: { cpu, memory, memory_overhead: 0, swap: 0, disk },
          pinned_cpus: [],
          startup,
          image,
          hugepages_passthrough_enabled: false,
          kvm_passthrough_enabled: false,
          feature_limits: { allocations: 1, databases: 1, backups: 2, schedules: 2 },
          variables: [],
        });
        await audit(ctx, interaction, 'admin.server.create', {
          panelUrl: access.panelUrl,
          serverUuid: created.uuid,
          details: { name: created.name, ownerUuid, nodeUuid },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('admin.serversTitle'),
            `${tr('admin.serverCreated')}: **${created.name}** (${code(created.uuid)})`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'users') {
        await deferOnce(interaction, true);
        const discordUser = interaction.options.getUser('discord_user');
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: discordUser ? 'admin.oauth' : 'admin.users',
        });
        if (!access) return;

        if (discordUser) {
          const guild = interaction.guildId ? await ctx.repos.guilds.get(interaction.guildId) : null;
          const providerUuid =
            guild?.oauthProviderUuid ?? ctx.env.DEFAULT_OAUTH_PROVIDER_UUID;
          if (!providerUuid) {
            await sendV2Response(
              interaction,
              buildErrorCard(tr, tr('common.errorTitle'), 'No OAuth Provider UUID configured.', true),
            );
            return;
          }
          const link = await access.client.admin.lookupOAuthUser(providerUuid, discordUser.id);
          const u = link.user;
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: `${tr('admin.usersTitle')} — <@${discordUser.id}>`,
              body:
                `**Username:** ${u.username} (${code(u.uuid)})\n` +
                `**Email:** ${code(u.email)}\n` +
                `**Admin:** ${u.admin ? tr('common.yes') : tr('common.no')} • **Role:** ${u.role?.name ?? 'None'}\n` +
                `**Last OAuth Login:** ${discordTimestamp(link.last_used)}`,
              accentColor: BRANDING.colors.admin,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }

        const search = interaction.options.getString('search') ?? undefined;
        const page = await access.client.admin.listUsers(1, 15, search);
        const body =
          page.data.length === 0
            ? tr('common.none')
            : page.data
                .map(
                  (u) =>
                    `• **${u.username}** (${code(u.uuid.slice(0, 8))}) — ${code(u.email)}${u.admin ? ' `[ADMIN]`' : ''}`,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('admin.usersTitle'),
            body,
            accentColor: BRANDING.colors.admin,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'user-create') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.users',
        });
        if (!access) return;
        const username = interaction.options.getString('username', true);
        const email = interaction.options.getString('email', true);
        const password = interaction.options.getString('password');
        const admin = interaction.options.getBoolean('admin') ?? false;
        const created = await access.client.admin.createUser({
          username,
          email,
          password,
          admin,
          language: 'en',
        });
        await audit(ctx, interaction, 'admin.user.create', {
          panelUrl: access.panelUrl,
          details: { userUuid: created.uuid, username, admin },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('admin.usersTitle'),
            `${tr('admin.userCreated')}: **${created.username}** (${code(created.uuid)})`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'roles') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.users',
        });
        if (!access) return;
        const page = await access.client.admin.listRoles(1, 20);
        const body =
          page.data.length === 0
            ? tr('common.none')
            : page.data
                .map(
                  (r) =>
                    `• **${r.name}** (${code(r.uuid)}) — Admin: \`${r.admin_permissions.length}\` • Server: \`${r.server_permissions.length}\``,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('admin.rolesTitle'),
            body,
            accentColor: BRANDING.colors.admin,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'oauth-providers') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.oauth',
        });
        if (!access) return;
        const page = await access.client.admin.listOAuthProviders(1, 20);
        const guild = interaction.guildId ? await ctx.repos.guilds.get(interaction.guildId) : null;
        const boundUuid = guild?.oauthProviderUuid ?? null;
        const listText =
          page.data.length === 0
            ? tr('common.none')
            : page.data
                .map(
                  (p) =>
                    `• **${p.name}** (${code(p.uuid)})${p.uuid === boundUuid ? ' **[Bound]**' : ''} — ${p.enabled ? '✅' : '❌'} • PKCE: ${p.pkce ? 'Yes' : 'No'} • API Linkable: ${p.api_linkable ? 'Yes' : 'No'}`,
                )
                .join('\n');
        const body = interaction.guildId
          ? `-# Bound to this guild: ${boundUuid ? code(boundUuid) : tr('common.none')}\n\n${listText}`
          : listText;
        const container = createCardContainer(BRANDING.colors.admin).addTextDisplayComponents(
          (t) =>
            t.setContent(`## ${UI_ICONS.oauth} ${tr('admin.oauthProvidersTitle')}\n${body}`),
        );
        if (page.data.length === 1 && interaction.guildId) {
          const only = page.data[0]!;
          const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(encodeCustomId('adm', 'bindoauth', only.uuid))
              .setLabel(`Bind "${only.name.slice(0, 20)}" to Guild`)
              .setEmoji(UI_ICONS.oauth)
              .setStyle(ButtonStyle.Primary),
          );
          if (boundUuid) {
            row.addComponents(
              new ButtonBuilder()
                .setCustomId(encodeCustomId('adm', 'unbindoauth'))
                .setLabel('Unbind from Guild')
                .setEmoji(UI_ICONS.trash)
                .setStyle(ButtonStyle.Danger),
            );
          }
          container.addActionRowComponents(row);
        } else if (page.data.length > 1 && interaction.guildId) {
          container.addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('adm', 'bindoauthpick'))
                .setPlaceholder('Bind an OAuth provider to this guild...')
                .addOptions(
                  page.data.slice(0, 25).map((p) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(p.name.slice(0, 100))
                      .setDescription(p.uuid)
                      .setEmoji(UI_ICONS.oauth)
                      .setValue(p.uuid)
                      .setDefault(p.uuid === boundUuid),
                  ),
                ),
            ),
          );
          if (boundUuid) {
            container.addActionRowComponents(
              new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                  .setCustomId(encodeCustomId('adm', 'unbindoauth'))
                  .setLabel('Unbind from Guild')
                  .setEmoji(UI_ICONS.trash)
                  .setStyle(ButtonStyle.Danger),
              ),
            );
          }
        }
        addCardFooter(container, tr);
        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'oauth-setup') {
        await deferOnce(interaction, true);
        const opts: OAuthSetupOptions = {
          providerType: interaction.options.getString('provider_type', true),
          name: interaction.options.getString('name') ?? undefined,
          clientId: interaction.options.getString('client_id') ?? undefined,
          clientSecret: interaction.options.getString('client_secret') ?? undefined,
          apiLinkable: interaction.options.getBoolean('api_linkable') ?? false,
        };

        const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
        const adminAccounts = accounts.filter((a) => a.adminPermissions.length > 0);

        if (adminAccounts.length > 1) {
          const tok = oauthSetupTokens.put(opts);
          const container = createCardContainer(BRANDING.colors.primary)
            .addTextDisplayComponents((t) =>
              t.setContent(
                `## ${UI_ICONS.oauth} ${tr('admin.oauthProvidersTitle')}\n` +
                  `You have admin permissions on **${adminAccounts.length}** panels. Choose which panel to configure:`,
              ),
            )
            .addActionRowComponents(
              new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
                new StringSelectMenuBuilder()
                  .setCustomId(encodeCustomId('adm', 'oauthpick', tok))
                  .setPlaceholder('Choose a panel...')
                  .addOptions(
                    adminAccounts.slice(0, 25).map((a) =>
                      new StringSelectMenuOptionBuilder()
                        .setLabel(`${a.calagopusUsername ?? 'Admin'}`.slice(0, 100))
                        .setDescription(a.panelUrl.slice(0, 100))
                        .setEmoji(UI_ICONS.admin)
                        .setValue(a.id),
                    ),
                  ),
              ),
            );
          addCardFooter(container, tr);
          await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
          return;
        }

        await runOAuthSetup(interaction, ctx, tr, opts, adminAccounts[0]?.panelUrl);
        return;
      }

      if (sub === 'activity') {
        await deferOnce(interaction, true);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.users',
        });
        if (!access) return;
        const page = await access.client.admin.getActivity(1, 12);
        await sendV2Response(
          interaction,
          buildActivityCardPayload({
            title: tr('admin.activityTitle'),
            subtitle: new URL(access.panelUrl).host,
            accentColor: BRANDING.colors.admin,
            namespace: 'adm',
            pageAction: 'actpage',
            detailAction: 'actdetail',
            targetArg: 'global',
            page,
            tr,
            emptyText: tr('auth.activityEmpty'),
            activityCache: adminActivityCache,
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
      if (decoded.action === 'bindoauth') {
        const providerUuid = decoded.args[0];
        if (!providerUuid || !interaction.guildId) return;
        await ctx.repos.guilds.upsert({
          guildId: interaction.guildId,
          oauthProviderUuid: providerUuid,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('admin.oauthProvidersTitle'),
            `Bound OAuth Provider ${code(providerUuid)} to this Discord guild.`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'unbindoauth') {
        if (!interaction.guildId) return;
        await ctx.repos.guilds.upsert({
          guildId: interaction.guildId,
          oauthProviderUuid: null,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('admin.oauthProvidersTitle'),
            `Unbound the OAuth Provider from this Discord guild.`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'actpage') {
        const pageNum = Math.max(1, Number(decoded.args[2] ?? 1) || 1);
        await interaction.deferUpdate();
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.users',
        });
        if (!access) return;
        const page = await access.client.admin.getActivity(pageNum, 12);
        const payload = buildActivityCardPayload({
          title: tr('admin.activityTitle'),
          subtitle: new URL(access.panelUrl).host,
          accentColor: BRANDING.colors.admin,
          namespace: 'adm',
          pageAction: 'actpage',
          detailAction: 'actdetail',
          targetArg: 'global',
          page,
          tr,
          emptyText: tr('auth.activityEmpty'),
          activityCache: adminActivityCache,
        });
        await interaction.editReply({
          components: payload.components,
        } as Parameters<ButtonInteraction['editReply']>[0]);
        return;
      }

      if (decoded.action === 'nmref') {
        const panelId = decoded.args[0];
        if (!panelId) return;
        await interaction.deferUpdate();
        const panel = await ctx.repos.panels.getById(panelId);
        if (!panel) return;
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'admin.nodes',
          panelId: panel.id,
          panelOwnerDiscordId: panel.ownerDiscordId,
        });
        if (!access) return;
        const payload = await buildNodeMonitorPayload({
          panel,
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
      if (decoded.action === 'actdetail') {
        const tok = decoded.args[0];
        const idx = Number(interaction.values[0]);
        const cached = tok ? adminActivityCache.get(tok) : null;
        const item = cached && Number.isInteger(idx) ? cached.events[idx] : undefined;
        if (!cached || !item) {
          await sendV2Response(
            interaction,
            buildErrorCard(
              tr,
              tr('admin.activityTitle'),
              'Activity snapshot expired. Click **Refresh** to reload.',
              true,
            ),
          );
          return;
        }
        await sendV2Response(
          interaction,
          buildActivityDetailCard(item, BRANDING.colors.admin, tr),
        );
        return;
      }

      if (decoded.action === 'bindoauthpick') {
        const providerUuid = interaction.values[0];
        if (!providerUuid || !interaction.guildId) return;
        await ctx.repos.guilds.upsert({
          guildId: interaction.guildId,
          oauthProviderUuid: providerUuid,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('admin.oauthProvidersTitle'),
            `Bound OAuth Provider ${code(providerUuid)} to this Discord guild.`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action !== 'oauthpick') return;
      const tok = decoded.args[0];
      const opts = tok ? oauthSetupTokens.get(tok) : null;
      const accountId = interaction.values[0];
      if (!opts || !accountId) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('common.errorTitle'), 'Setup session expired. Run `/admin oauth-setup` again.', true),
        );
        return;
      }
      const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
      const target = accounts.find((a) => a.id === accountId);
      if (!target) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('auth.notLinkedTitle'), tr('auth.notLinkedDesc'), true),
        );
        return;
      }
      await interaction.deferUpdate();
      await runOAuthSetup(interaction, ctx, tr, opts, target.panelUrl, true);
    });
  },
};
