import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type AnySelectMenuInteraction,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { BRANDING } from '../../config/branding.js';
import { SUPPORTED_LOCALES, type Translator } from '../../i18n/index.js';
import {
  resolvePanelUrlForInteraction,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import {
  addCardFooter,
  buildV2Payload,
  createCardContainer,
  SeparatorSpacingSize,
  UI_ICONS,
} from '../ui/v2.js';
import { deferOnce, runCommand } from './_shared.js';

type HelpCategory =
  | 'overview'
  | 'account'
  | 'server'
  | 'console'
  | 'files'
  | 'backups'
  | 'database'
  | 'network'
  | 'acl'
  | 'admin';

const GITHUB_REPO_URL = 'https://github.com/Caloptreyx/calagobot';

const CATEGORY_COMMANDS: Record<
  Exclude<HelpCategory, 'overview'>,
  { labelKey: Parameters<Translator>[0]; emoji: string; cmds: string[] }
> = {
  account: {
    labelKey: 'help.catAccount',
    emoji: UI_ICONS.login,
    cmds: [
      '`/account login` — 1-click browser consent login (in DMs)',
      '`/account upgrade-scopes` — Upgrade permissions on your existing connection',
      '`/account profile` — View your linked account, 2FA & permissions',
      '`/account consoles` — Manage your active live console streams',
      '`/account sessions` — View and revoke active panel web sessions',
      '`/account ssh-keys` — Add, import (GitHub/GitLab/Bitbucket), or delete SSH keys',
      '`/account snippets` — Save and manage reusable console command snippets',
      '`/account activity` — View recent security & account activity events',
      '`/account logout` — Unlink one or all connected Calagopus accounts',
    ],
  },
  server: {
    labelKey: 'help.catServer',
    emoji: UI_ICONS.console,
    cmds: [
      '`/server list` — Rendered fleet overview PNG with live CPU/RAM bars',
      '`/server control` — Persistent Components V2 control deck + role ACL',
      '`/server power` • `/server command` — Direct power signal & console command',
      '`/server stats` — Rendered historical CPU/RAM/Network telemetry PNG',
      '`/server logs` • `/server crashes` • `/server startup` • `/server schedules`',
      '`/server subusers` • `/server settings` • `/server sftp` • `/server groups` • `/server mounts` • `/server devices` • `/server activity`',
    ],
  },
  console: {
    labelKey: 'help.catConsole',
    emoji: UI_ICONS.command,
    cmds: [
      '`/console open` — Live Wings WebSocket console (V2 Panel or Private Thread)',
      '`/console snapshot` — True-color rendered terminal PNG (mobile-friendly)',
      '`/console list` • `/console close` — Manage active console streams',
    ],
  },
  files: {
    labelKey: 'help.catFiles',
    emoji: UI_ICONS.folder,
    cmds: [
      '`/files browse` — Interactive V2 directory browser & file actions',
      '`/files read` • `/files edit` — View or edit files via Modal V2',
      '`/files upload` — Direct upload via Discord Modal V2 FileUpload',
      '`/files search` • `/files trash` • `/files revisions`',
      '`/files disk-usage` — Rendered Disk & Trash breakdown PNG',
    ],
  },
  backups: {
    labelKey: 'help.catBackups',
    emoji: UI_ICONS.backup,
    cmds: [
      '`/backups list` • `/backups create` • `/backups groups`',
      '`/backups restore` — Modal V2 restore options (`truncate_directory`, `restore_startup`)',
      '`/backups lock` • `/backups download` • `/backups delete`',
    ],
  },
  database: {
    labelKey: 'help.catDatabase',
    emoji: UI_ICONS.database,
    cmds: [
      '`/database list` • `/database create` • `/database rotate-password` • `/database delete`',
      '`/database instances` — Calagopus dedicated Postgres/MariaDB/Mongo/Redis/ClickHouse instances',
      '`/database explorer` — Inspect SQL schemas & run read-only queries',
    ],
  },
  network: {
    labelKey: 'help.catNetwork',
    emoji: UI_ICONS.network,
    cmds: [
      '`/network allocations` — Assign, set primary, annotate, or delete allocations',
      '`/network firewall` — Inspect & add Calagopus firewall rules',
      '`/network tunnel` — Calagopus Tundra private mesh tunnel status & control',
    ],
  },
  acl: {
    labelKey: 'help.catAcl',
    emoji: UI_ICONS.acl,
    cmds: [
      '`/acl grant` • `/acl revoke` • `/acl list` • `/acl check` — Bot DB Discord Role/User/Channel/Panel ACL',
      '`/acl mapping-list` • `/acl mapping-add` • `/acl mapping-remove` — Sync Discord roles to Calagopus Panel OAuth mappings',
    ],
  },
  admin: {
    labelKey: 'help.catAdmin',
    emoji: UI_ICONS.admin,
    cmds: [
      '`/admin nodes` • `/admin node-monitor` — Rendered Node Fleet PNG (one-shot & persistent)',
      '`/admin stats` • `/admin servers` • `/admin server-create` • `/admin users` • `/admin user-create` • `/admin roles`',
      '`/admin oauth-providers` • `/admin oauth-setup` — Auto-provision Discord or Calagobot OIDC Provider in Calagopus',
      '`/config view` • `/config panel` • `/config oauth` • `/config audit-channel` • `/config language` • `/config limits`',
    ],
  },
};

async function renderHelpPayload(
  ctx: BotContext,
  tr: Translator,
  category: HelpCategory,
  panelUrl: string | null,
  ephemeral = false,
) {
  const guildCount = ctx.client.guilds.cache.size;
  const activeConsoles = ctx.consoles.listAllSessions().length;

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.console} ${tr('help.welcomeTitle')}\n` +
          `${tr('help.welcomeSubtitle')}\n` +
          `-# v${BRANDING.version} · Made by ${BRANDING.author} · 🌐 **${guildCount}** guilds · ${UI_ICONS.console} **${activeConsoles}** live consoles · ${UI_ICONS.folder} **13** commands · 🗣️ **${SUPPORTED_LOCALES.length}** languages`,
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  if (category === 'overview') {
    container
      .addTextDisplayComponents((t) =>
        t.setContent(
          `### ${tr('help.title')}\n` +
            `${UI_ICONS.console} **${tr('help.groupServerRuntime')}**\n` +
            `╰ ${UI_ICONS.stats} **${tr('help.catServersLabel')}** · ${UI_ICONS.command} **${tr('help.catConsole')}** · ${UI_ICONS.folder} **${tr('help.catFilesLabel')}** · ${UI_ICONS.backup} **${tr('help.catBackups')}**\n\n` +
            `${UI_ICONS.database} **${tr('help.groupInfra')}**\n` +
            `╰ ${UI_ICONS.database} **${tr('help.catDatabasesLabel')}** · ${UI_ICONS.network} **${tr('help.catNetwork')}**\n\n` +
            `${UI_ICONS.acl} **${tr('help.groupAccessAdmin')}**\n` +
            `╰ ${UI_ICONS.login} **${tr('help.catAccountLabel')}** · ${UI_ICONS.acl} **${tr('help.catAcl')}** · ${UI_ICONS.admin} **${tr('help.catAdmin')}**`,
        ),
      );
  } else {
    const info = CATEGORY_COMMANDS[category];
    container.addTextDisplayComponents((t) =>
      t.setContent(`### ${info.emoji} ${tr(info.labelKey)}\n${info.cmds.join('\n')}`),
    );
  }

  container.addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const select = new StringSelectMenuBuilder()
    .setCustomId(encodeCustomId('help', 'cat'))
    .setPlaceholder(tr('help.browsePlaceholder').slice(0, 150))
    .addOptions(
      new StringSelectMenuOptionBuilder()
        .setLabel(tr('help.overviewLabel').slice(0, 100))
        .setDescription(tr('help.overviewDesc').slice(0, 100))
        .setEmoji(UI_ICONS.info)
        .setValue('overview')
        .setDefault(category === 'overview'),
      ...(Object.keys(CATEGORY_COMMANDS) as Array<Exclude<HelpCategory, 'overview'>>).map((key) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(tr(CATEGORY_COMMANDS[key].labelKey).slice(0, 100))
          .setEmoji(CATEGORY_COMMANDS[key].emoji)
          .setValue(key)
          .setDefault(key === category),
      ),
    );

  container.addActionRowComponents(
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
  );

  const linkRow = new ActionRowBuilder<ButtonBuilder>();
  if (panelUrl) {
    linkRow.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(tr('help.btnPanel'))
        .setEmoji(UI_ICONS.console)
        .setURL(panelUrl),
    );
  }
  linkRow.addComponents(
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(tr('help.btnGitHub'))
      .setEmoji(UI_ICONS.oauth)
      .setURL(GITHUB_REPO_URL),
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(tr('help.btnTerms'))
      .setEmoji(UI_ICONS.file)
      .setURL(`${ctx.env.PUBLIC_BASE_URL}/tos`),
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(tr('help.btnPrivacy'))
      .setEmoji(UI_ICONS.lock)
      .setURL(`${ctx.env.PUBLIC_BASE_URL}/privacy`),
  );
  container.addActionRowComponents(linkRow);

  addCardFooter(container, tr, '/language • /about');

  return buildV2Payload([container], {
    ephemeral,
  });
}

export const helpCommand: CommandModule = {
  customIdNamespaces: ['help'],
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Interactive Calagobot command handbook')
    .addStringOption((opt) =>
      opt
        .setName('category')
        .setDescription('Jump to a command category')
        .addChoices(
          { name: 'Overview', value: 'overview' },
          { name: 'Account & Login', value: 'account' },
          { name: 'Servers & Power', value: 'server' },
          { name: 'Live Console', value: 'console' },
          { name: 'Files & Storage', value: 'files' },
          { name: 'Backups', value: 'backups' },
          { name: 'Databases & Explorer', value: 'database' },
          { name: 'Network, Firewall & Tunnel', value: 'network' },
          { name: 'ACL & OAuth Mappings', value: 'acl' },
          { name: 'Admin & Config', value: 'admin' },
        ),
    ),

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      await deferOnce(interaction, false);
      const cat = (interaction.options.getString('category') as HelpCategory | null) ?? 'overview';
      const panelUrl = await resolvePanelUrlForInteraction(interaction, ctx);
      await sendV2Response(interaction, await renderHelpPayload(ctx, tr, cat, panelUrl, false));
    });
  },

  async handleSelect(
    interaction: AnySelectMenuInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (!interaction.isStringSelectMenu() || decoded.action !== 'cat') return;
    await runCommand(interaction, ctx, async (tr) => {
      await interaction.deferUpdate();
      const cat = (interaction.values[0] as HelpCategory | undefined) ?? 'overview';
      const panelUrl = await resolvePanelUrlForInteraction(interaction, ctx);
      const payload = await renderHelpPayload(ctx, tr, cat, panelUrl, false);
      await interaction.editReply({
        components: payload.components,
      } as Parameters<AnySelectMenuInteraction['editReply']>[0]);
    });
  },
};
