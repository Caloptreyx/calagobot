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
import type { Translator } from '../../i18n/index.js';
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
  type V2MessagePayload,
} from '../ui/v2.js';
import { deferOnce, runCommand } from './_shared.js';

export type HelpCategory =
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
  { labelKey: Parameters<Translator>[0]; cmds: string[] }
> = {
  account: {
    labelKey: 'help.catAccount',
    cmds: [
      '`/account login` — Connect your panel account in DMs',
      '`/account upgrade-scopes` — Grant additional permissions',
      '`/account profile` — View linked account, 2FA & permissions',
      '`/account consoles` — Manage your open live consoles',
      '`/account sessions` — View and revoke active panel sessions',
      '`/account ssh-keys` — Add, import, or delete SSH keys',
      '`/account snippets` — Save reusable console commands',
      '`/account activity` — View recent account activity',
      '`/account logout` — Unlink one or all connected accounts',
    ],
  },
  server: {
    labelKey: 'help.catServer',
    cmds: [
      '`/server list` — Server overview card with CPU & memory usage',
      '`/server control` — Pin a live server control panel to a channel',
      '`/server power` · `/server command` — Send a power signal or command',
      '`/server stats` — Historical CPU, memory & network charts',
      '`/server logs` · `/server crashes` · `/server startup` · `/server schedules`',
      '`/server subusers` · `/server settings` · `/server sftp` · `/server groups` · `/server mounts` · `/server devices` · `/server activity`',
    ],
  },
  console: {
    labelKey: 'help.catConsole',
    cmds: [
      '`/console open` — Stream live console output in a message or private thread',
      '`/console snapshot` — Capture a color terminal image for phones',
      '`/console list` · `/console close` — List or close open consoles',
    ],
  },
  files: {
    labelKey: 'help.catFiles',
    cmds: [
      '`/files browse` — Browse folders and manage server files',
      '`/files read` · `/files edit` — View or edit text files',
      '`/files upload` — Upload a file directly from Discord',
      '`/files search` · `/files trash` · `/files revisions`',
      '`/files disk-usage` — Disk and trash usage breakdown card',
    ],
  },
  backups: {
    labelKey: 'help.catBackups',
    cmds: [
      '`/backups list` · `/backups create` · `/backups groups`',
      '`/backups restore` — Restore a backup with file & startup options',
      '`/backups lock` · `/backups download` · `/backups delete`',
    ],
  },
  database: {
    labelKey: 'help.catDatabase',
    cmds: [
      '`/database list` · `/database create` · `/database rotate-password` · `/database delete`',
      '`/database instances` — Manage dedicated database instances',
      '`/database explorer` — Inspect tables and run read-only SQL queries',
    ],
  },
  network: {
    labelKey: 'help.catNetwork',
    cmds: [
      '`/network allocations` — List, assign, set primary, or remove ports',
      '`/network firewall` — View and add server firewall rules',
      '`/network tunnel` — Check, create, or delete private tunnels',
    ],
  },
  acl: {
    labelKey: 'help.catAcl',
    cmds: [
      '`/acl grant` · `/acl revoke` · `/acl list` · `/acl check` — Discord role, user, channel & panel permissions',
      '`/acl mapping-list` · `/acl mapping-add` · `/acl mapping-remove` — Sync Discord roles to panel OAuth roles',
    ],
  },
  admin: {
    labelKey: 'help.catAdmin',
    cmds: [
      '`/admin nodes` · `/admin node-monitor` — Node health card (one-shot or auto-refreshing)',
      '`/admin stats` · `/admin servers` · `/admin server-create` · `/admin users` · `/admin user-create` · `/admin roles`',
      '`/admin oauth-providers` · `/admin oauth-setup` — Set up Discord or Calagobot OIDC on your panel',
      '`/config view` · `/config panel` · `/config oauth` · `/config audit-channel` · `/config language` · `/config limits`',
    ],
  },
};

export async function renderHelpPayload(
  ctx: BotContext,
  tr: Translator,
  category: HelpCategory,
  panelUrl: string | null,
  ephemeral = false,
): Promise<V2MessagePayload> {
  const container = createCardContainer(BRANDING.colors.primary);

  if (category === 'overview') {
    container.addTextDisplayComponents((t) =>
      t.setContent(
        [
          `## ${tr('help.welcomeTitle')}`,
          tr('help.welcomeSubtitle'),
          '',
          `**${tr('help.groupServerRuntime')}:** ${tr('help.catServersLabel')} · ${tr('help.catConsole')} · ${tr('help.catFilesLabel')} · ${tr('help.catBackups')}`,
          `**${tr('help.groupInfra')}:** ${tr('help.catDatabasesLabel')} · ${tr('help.catNetwork')}`,
          `**${tr('help.groupAccessAdmin')}:** ${tr('help.catAccountLabel')} · ${tr('help.catAcl')} · ${tr('help.catAdmin')}`,
        ].join('\n'),
      ),
    );
  } else {
    const info = CATEGORY_COMMANDS[category];
    container.addTextDisplayComponents((t) =>
      t.setContent(`## ${tr(info.labelKey)}\n${info.cmds.join('\n')}`),
    );
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(encodeCustomId('help', 'cat'))
    .setPlaceholder(tr('help.browsePlaceholder').slice(0, 150))
    .addOptions(
      new StringSelectMenuOptionBuilder()
        .setLabel(tr('help.overviewLabel').slice(0, 100))
        .setDescription(tr('help.overviewDesc').slice(0, 100))
        .setValue('overview')
        .setDefault(category === 'overview'),
      ...(Object.keys(CATEGORY_COMMANDS) as Array<Exclude<HelpCategory, 'overview'>>).map((key) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(tr(CATEGORY_COMMANDS[key].labelKey).slice(0, 100))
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
        .setURL(panelUrl),
    );
  }
  linkRow.addComponents(
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(tr('help.btnGitHub'))
      .setURL(GITHUB_REPO_URL),
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(tr('help.btnTerms'))
      .setURL(`${ctx.env.PUBLIC_BASE_URL}/tos`),
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(tr('help.btnPrivacy'))
      .setURL(`${ctx.env.PUBLIC_BASE_URL}/privacy`),
  );
  container.addActionRowComponents(linkRow);

  addCardFooter(container, tr, '/language · /about');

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
