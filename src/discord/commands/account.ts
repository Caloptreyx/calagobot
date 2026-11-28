import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  DiscordAPIError,
  LabelBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
  type RepliableInteraction,
} from 'discord.js';
import type { UserAccountRecord } from '../../db/schema/types.js';
import {
  PERMISSION_PRESETS,
  normalizePanelUrl,
  type PermissionPresetName,
} from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import type { Translator } from '../../i18n/index.js';
import { buildDiscordLocalizations } from '../../i18n/discord-localizations.js';
import {
  authorizeInteraction,
  createLoginUrl,
  createScopeUpgradeUrl,
  resolvePanelUrlForInteraction,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import { decodeCustomId, encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import {
  addCardFooter,
  buildErrorCard,
  buildNoticeCard,
  buildSuccessCard,
  buildV2Payload,
  createCardContainer,
  SeparatorSpacingSize,
  truncateTextDisplay,
  UI_ICONS,
} from '../ui/v2.js';
import {
  TokenStore,
  audit,
  code,
  deferOnce,
  discordTimestamp,
  pngAttachment,
  runCommand,
} from './_shared.js';

interface DmLoginState {
  panelUrl: string | null;
  guildId: string | null;
  preset: PermissionPresetName;
}

const dmLoginTokens = new TokenStore<DmLoginState>(30 * 60 * 1000);

async function isCustomPanelAllowed(ctx: BotContext, guildId: string | null): Promise<boolean> {
  if (ctx.env.ALLOW_CUSTOM_PANEL_URL) return true;
  if (!guildId) return false;
  const guild = await ctx.repos.guilds.get(guildId);
  return Boolean(guild?.allowCustomPanels);
}

function isValidPreset(value: string | null | undefined): value is PermissionPresetName {
  return value === 'standard' || value === 'operator' || value === 'admin';
}

function buildDmLoginCard(
  tr: Translator,
  options: {
    loginUrl: string | null;
    panelUrl: string | null;
    preset: PermissionPresetName;
    allowCustomPanel: boolean;
    tok: string;
  },
) {
  const { loginUrl, panelUrl, preset, allowCustomPanel, tok } = options;
  const counts = PERMISSION_PRESETS[preset];
  const presetDesc =
    preset === 'admin'
      ? tr('auth.loginPresetAdmin')
      : preset === 'operator'
        ? tr('auth.loginPresetOperator')
        : tr('auth.loginPresetStandard');

  const container = createCardContainer(BRANDING.colors.primary).addTextDisplayComponents((t) =>
    t.setContent(
      `## ${UI_ICONS.login} ${tr('auth.loginTitle')}\n${tr('auth.loginDesc')}\n\n` +
        `**Panel:** ${panelUrl ? code(panelUrl) : '*Not set — click Custom Panel URL below*'}\n` +
        `**Preset:** ${code(preset)} — ${presetDesc}\n` +
        `**Scopes:** User \`${counts.userPermissions.length}\` • Server \`${counts.serverPermissions.length}\` • Admin \`${counts.adminPermissions.length}\``,
    ),
  );

  const row1 = new ActionRowBuilder<ButtonBuilder>();
  if (loginUrl) {
    row1.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(tr('auth.loginButton'))
        .setEmoji(UI_ICONS.login)
        .setURL(loginUrl),
    );
  }
  if (allowCustomPanel) {
    row1.addComponents(
      new ButtonBuilder()
        .setCustomId(encodeCustomId('acct', 'dmpanel', tok))
        .setLabel('Custom Panel URL')
        .setEmoji(UI_ICONS.settings)
        .setStyle(ButtonStyle.Secondary),
    );
  }
  if (row1.components.length > 0) {
    container.addActionRowComponents(row1);
  }

  container.addActionRowComponents(
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(encodeCustomId('acct', 'dmpreset', tok))
        .setPlaceholder('Select permission preset...')
        .addOptions(
          new StringSelectMenuOptionBuilder()
            .setLabel('Standard (Client + Server Control)')
            .setDescription(tr('auth.loginPresetStandard').slice(0, 100))
            .setValue('standard')
            .setEmoji(UI_ICONS.user)
            .setDefault(preset === 'standard'),
          new StringSelectMenuOptionBuilder()
            .setLabel('Operator (Full Client + All 89 Server Scopes)')
            .setDescription(tr('auth.loginPresetOperator').slice(0, 100))
            .setValue('operator')
            .setEmoji(UI_ICONS.console)
            .setDefault(preset === 'operator'),
          new StringSelectMenuOptionBuilder()
            .setLabel('Admin (Panel Admins Only)')
            .setDescription('Full admin scopes if Panel Admin; non-admins get user & server scopes')
            .setValue('admin')
            .setEmoji(UI_ICONS.admin)
            .setDefault(preset === 'admin'),
        ),
    ),
  );

  addCardFooter(container, tr);
  return buildV2Payload([container], { ephemeral: false });
}

async function closeConsolesForPanel(
  ctx: BotContext,
  discordUserId: string,
  panelUrl?: string,
): Promise<void> {
  for (const sess of ctx.consoles.listSessionsByOwner(discordUserId)) {
    if (!panelUrl || sess.panelUrl === panelUrl) {
      await ctx.consoles.closeSession(sess.panelId, 'logout');
    }
  }
}

async function handleLogoutPrompt(
  interaction: ChatInputCommandInteraction | ButtonInteraction,
  ctx: BotContext,
  tr: Translator,
): Promise<void> {
  const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
  if (accounts.length === 0) {
    await sendV2Response(
      interaction,
      buildNoticeCard({
        title: `${UI_ICONS.info} Already Logged Out`,
        body: `You don't have any Calagopus accounts connected right now.`,
        accentColor: BRANDING.colors.muted,
        tr,
        ephemeral: true,
      }),
    );
    return;
  }

  if (accounts.length === 1) {
    const only = accounts[0]!;
    await ctx.repos.userAccounts.deleteById(only.id);
    await closeConsolesForPanel(ctx, interaction.user.id, only.panelUrl);
    await audit(ctx, interaction, 'account.logout', {
      panelUrl: only.panelUrl,
      details: { username: only.calagopusUsername },
    });
    await sendV2Response(
      interaction,
      buildSuccessCard(
        tr,
        tr('brand.name'),
        `${tr('auth.logoutSuccess')}\n**Account:** ${only.calagopusUsername ?? 'User'} (${code(only.panelUrl)})`,
        { ephemeral: true },
      ),
    );
    return;
  }

  const container = createCardContainer(BRANDING.colors.warning)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.logout} Select Account to Logout\n` +
          `You have **${accounts.length}** Calagopus accounts connected. Pick which one to unlink, or log out of all of them:\n\n` +
          accounts
            .map(
              (a, i) =>
                `${i + 1}. **${a.calagopusUsername ?? 'User'}** — ${code(a.panelUrl)}`,
            )
            .join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(encodeCustomId('acct', 'logoutpick'))
          .setPlaceholder('Choose an account to logout...')
          .addOptions(
            accounts.slice(0, 25).map((a) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`${a.calagopusUsername ?? 'User'}`.slice(0, 100))
                .setDescription(a.panelUrl.slice(0, 100))
                .setEmoji(UI_ICONS.logout)
                .setValue(a.id),
            ),
          ),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('acct', 'logoutall'))
          .setLabel(`Logout All (${accounts.length})`)
          .setEmoji(UI_ICONS.trash)
          .setStyle(ButtonStyle.Danger),
      ),
    );

  addCardFooter(container, tr);
  await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
}

async function startDmLoginFlow(
  interaction: ChatInputCommandInteraction | ModalSubmitInteraction,
  ctx: BotContext,
  tr: Translator,
  panelUrl: string | null,
  allowCustomPanel: boolean,
): Promise<void> {
  const preset: PermissionPresetName = 'standard';
  const tok = dmLoginTokens.put({
    panelUrl,
    guildId: interaction.guildId,
    preset,
  });
  const loginUrl = panelUrl
    ? await createLoginUrl(ctx, {
        discordUserId: interaction.user.id,
        guildId: interaction.guildId,
        channelId: interaction.channelId,
        interactionToken: interaction.token,
        panelUrl,
        preset,
      })
    : null;

  const dmPayload = buildDmLoginCard(tr, {
    loginUrl,
    panelUrl,
    preset,
    allowCustomPanel,
    tok,
  });

  try {
    const dmMsg = await interaction.user.send(
      dmPayload as Parameters<typeof interaction.user.send>[0],
    );
    await sendV2Response(
      interaction,
      buildNoticeCard({
        title: `📬 ${tr('auth.loginTitle')}`,
        body:
          `Check your **Direct Messages**! I've sent your private Calagopus login card with the permission preset selector.` +
          `\n\n> Keep your DMs open if you want to switch presets or update your panel URL.`,
        accentColor: BRANDING.colors.success,
        tr,
        ephemeral: true,
        buttons: [
          new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel('Open DM')
            .setEmoji(UI_ICONS.login)
            .setURL(`https://discord.com/channels/@me/${dmMsg.channelId}/${dmMsg.id}`),
        ],
      }),
    );
  } catch (err) {
    if (err instanceof DiscordAPIError && err.code === 50007) {
      await sendV2Response(
        interaction,
        buildErrorCard(
          tr,
          tr('auth.loginTitle'),
          `I couldn't send you a DM because your **Direct Messages are disabled**.\n\n` +
            `Please enable **Direct Messages from server members** in your Discord Privacy Settings (` +
            `Server Settings → Privacy Settings → Direct Messages), then run \`/account login\` again.`,
          true,
        ),
      );
      return;
    }
    throw err;
  }
}

async function renderProfileResponse(
  ctx: BotContext,
  tr: Translator,
  userId: string,
  panelUrl: string,
) {
  const account = await ctx.repos.userAccounts.getByDiscordAndPanel(userId, panelUrl);
  if (!account) {
    return buildErrorCard(tr, tr('auth.notLinkedTitle'), tr('auth.notLinkedDesc'), true);
  }

  const access = await ctx.acl.authorize({
    subject: {
      discordUserId: userId,
      guildId: null,
      channelId: null,
      roleIds: [],
      isDiscordGuildAdmin: false,
    },
    capability: 'account.manage',
    panelUrlOverride: panelUrl,
  });

  if (!access.allowed) {
    return buildErrorCard(tr, tr('auth.aclDeniedTitle'), tr('auth.aclDeniedDesc'), true);
  }

  const profile = await access.client.account.getProfile();
  let oauthLinksCount = 0;
  let oauthProviderName: string | undefined;
  try {
    const links = await access.client.account.getOAuthLinks(1, 20);
    oauthLinksCount = links.data.length;
    oauthProviderName = links.data[0]?.oauth_provider.name;
  } catch {
    // oauth-links.read might not be granted on minimal keys
  }

  const png = await ctx.render.renderAccountProfile({
    username: profile.username,
    fullName:
      [profile.name_first, profile.name_last].filter(Boolean).join(' ').trim() || undefined,
    email: profile.email,
    maskEmail: true,
    roleName: profile.role?.name,
    isAdmin: profile.admin,
    twoFactorEnabled: profile.totp_enabled || profile.email_two_factor_enabled,
    twoFactorMethods: profile.two_factor_methods,
    oauthLinked: oauthLinksCount > 0 || account.oauthVerified,
    oauthProviderName,
    panelHost: new URL(panelUrl).host,
    language: tr.locale,
    permissionCounts: {
      user: account.userPermissions.length,
      server: account.serverPermissions.length,
      admin: account.adminPermissions.length,
    },
    rtl: tr.rtl,
    labels: {
      footer: tr('brand.footer'),
    },
  });

  return buildNoticeCard({
    title: tr('auth.profileTitle'),
    body: `**${profile.username}** (${code(profile.uuid.slice(0, 8))}) • ${code(new URL(panelUrl).host)}`,
    accentColor: BRANDING.colors.primary,
    tr,
    imageAttachmentName: 'profile.png',
    imageDescription: tr('render.accountProfile'),
    files: [pngAttachment(png, 'profile.png')],
    clearAttachments: true,
    ephemeral: true,
    buttons: [
      new ButtonBuilder()
        .setCustomId(encodeCustomId('acct', 'profref', account.id))
        .setLabel(tr('common.refresh'))
        .setEmoji(UI_ICONS.refresh)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(encodeCustomId('acct', 'upbtn', account.id))
        .setLabel(tr('auth.upgradeScopesButton'))
        .setEmoji(UI_ICONS.upgrade)
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(encodeCustomId('acct', 'logout'))
        .setLabel('Logout')
        .setEmoji(UI_ICONS.logout)
        .setStyle(ButtonStyle.Danger),
    ],
  });
}

type AccountPickAction = 'profile' | 'upgrade' | 'sessions' | 'ssh' | 'snippets' | 'activity';

function isAccountPickAction(value: string | undefined): value is AccountPickAction {
  return (
    value === 'profile' ||
    value === 'upgrade' ||
    value === 'sessions' ||
    value === 'ssh' ||
    value === 'snippets' ||
    value === 'activity'
  );
}

async function resolveAccountOrPrompt(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
  tr: Translator,
  action: AccountPickAction,
  extraArg?: string,
): Promise<UserAccountRecord | null> {
  const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
  if (accounts.length === 0) {
    await sendV2Response(
      interaction,
      buildErrorCard(tr, tr('auth.notLinkedTitle'), tr('auth.notLinkedDesc'), true),
    );
    return null;
  }
  if (accounts.length === 1) {
    return accounts[0]!;
  }

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.user} Select Account\n` +
          `You have **${accounts.length}** Calagopus accounts connected. Choose which one to use:\n\n` +
          accounts
            .map(
              (a, i) =>
                `${i + 1}. **${a.calagopusUsername ?? 'User'}** — ${code(a.panelUrl)}`,
            )
            .join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(encodeCustomId('acct', 'pick', action, extraArg))
          .setPlaceholder('Choose an account...')
          .addOptions(
            accounts.slice(0, 25).map((a) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`${a.calagopusUsername ?? 'User'}`.slice(0, 100))
                .setDescription(a.panelUrl.slice(0, 100))
                .setEmoji(UI_ICONS.user)
                .setValue(a.id),
            ),
          ),
      ),
    );

  addCardFooter(container, tr);
  await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
  return null;
}

async function resolveAccountByIdOrInteraction(
  interaction: RepliableInteraction,
  ctx: BotContext,
  accountId?: string,
): Promise<UserAccountRecord | null> {
  if (accountId) {
    const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
    return accounts.find((a) => a.id === accountId) ?? null;
  }
  const panelUrl = await resolvePanelUrlForInteraction(interaction, ctx);
  if (!panelUrl) return null;
  return ctx.repos.userAccounts.getByDiscordAndPanel(interaction.user.id, panelUrl);
}

async function buildUpgradeScopesPayload(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  account: UserAccountRecord,
  preset: PermissionPresetName,
) {
  if (!account.apiKeyIdentifier) {
    return buildErrorCard(tr, tr('auth.notLinkedTitle'), tr('auth.notLinkedDesc'), true);
  }
  const perms = PERMISSION_PRESETS[preset];
  const upgradeUrl = await createScopeUpgradeUrl(ctx, {
    discordUserId: interaction.user.id,
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    interactionToken: interaction.token,
    panelUrl: account.panelUrl,
    keyStart: account.apiKeyIdentifier,
    userPermissions: perms.userPermissions,
    serverPermissions: perms.serverPermissions,
    adminPermissions: perms.adminPermissions,
  });
  return buildNoticeCard({
    title: tr('auth.upgradeScopesTitle'),
    body: `${tr('auth.upgradeScopesDesc')}\n\n**Account:** ${account.calagopusUsername ?? 'User'} (${code(account.panelUrl)})\n**Preset:** ${code(preset)}`,
    accentColor: BRANDING.colors.primary,
    tr,
    ephemeral: true,
    buttons: [
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(tr('auth.upgradeScopesButton'))
        .setURL(upgradeUrl),
    ],
  });
}

async function buildSessionsPayload(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  account: UserAccountRecord,
) {
  const access = await authorizeInteraction(interaction, ctx, tr, {
    capability: 'account.manage',
    panelUrlOverride: account.panelUrl,
  });
  if (!access) return null;

  const page = await access.client.account.getSessions(1, 10);
  const host = new URL(account.panelUrl).host;
  const body =
    page.data.length === 0
      ? `> *No active web sessions found.*`
      : page.data
          .map(
            (s) =>
              `${s.is_using ? '🟢 **[Current]**' : '🌐'} ${code(s.ip)} · ${s.user_agent.slice(0, 50)}\n` +
              `╰ Last active ${discordTimestamp(s.last_used)}`,
          )
          .join('\n\n');

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.login} ${tr('auth.sessionsTitle')}\n` +
          `-# **${account.calagopusUsername ?? 'User'}** · ${host} · **${page.data.length}** active`,
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(truncateTextDisplay(body, 3000)));

  const actionRow = new ActionRowBuilder<ButtonBuilder>();
  if (page.data.length > 1) {
    actionRow.addComponents(
      new ButtonBuilder()
        .setCustomId(encodeCustomId('acct', 'revokesess', account.id))
        .setLabel('Revoke Other Sessions')
        .setEmoji(UI_ICONS.logout)
        .setStyle(ButtonStyle.Danger),
    );
  }
  actionRow.addComponents(
    new ButtonBuilder()
      .setCustomId(encodeCustomId('acct', 'refresh', 'sessions', account.id))
      .setLabel(tr('common.refresh'))
      .setEmoji(UI_ICONS.refresh)
      .setStyle(ButtonStyle.Secondary),
  );
  container
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(actionRow);

  addCardFooter(container, tr);
  return buildV2Payload([container], { ephemeral: true });
}

async function buildSshKeysPayload(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  account: UserAccountRecord,
) {
  const access = await authorizeInteraction(interaction, ctx, tr, {
    capability: 'account.manage',
    panelUrlOverride: account.panelUrl,
  });
  if (!access) return null;

  const page = await access.client.account.getSshKeys(1, 15);
  const host = new URL(account.panelUrl).host;
  const body =
    page.data.length === 0
      ? `> *No SSH keys added yet.*\n> Add a public key (such as \`ssh-ed25519\` or \`ssh-rsa\`) for passwordless SFTP access.`
      : page.data
          .map(
            (k) =>
              `${UI_ICONS.lock} **${k.name}**\n` +
              `╰ ${code(k.fingerprint)} · Added ${discordTimestamp(k.created)}`,
          )
          .join('\n\n');

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.lock} ${tr('auth.sshKeysTitle')}\n` +
          `-# **${account.calagopusUsername ?? 'User'}** · ${host} · **${page.data.length}** key${page.data.length === 1 ? '' : 's'}`,
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(truncateTextDisplay(body, 3000)))
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('acct', 'addssh', account.id))
          .setLabel('Add SSH Key')
          .setEmoji(UI_ICONS.lock)
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('acct', 'importssh', account.id))
          .setLabel('Import from Provider')
          .setEmoji(UI_ICONS.oauth)
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('acct', 'refresh', 'ssh', account.id))
          .setLabel(tr('common.refresh'))
          .setEmoji(UI_ICONS.refresh)
          .setStyle(ButtonStyle.Secondary),
      ),
    );

  if (page.data.length > 0) {
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(encodeCustomId('acct', 'delssh', account.id))
          .setPlaceholder('Delete an SSH key...')
          .addOptions(
            page.data.slice(0, 25).map((k) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(k.name.slice(0, 100))
                .setDescription(k.fingerprint.slice(0, 100))
                .setEmoji(UI_ICONS.trash)
                .setValue(k.uuid),
            ),
          ),
      ),
    );
  }
  addCardFooter(container, tr);
  return buildV2Payload([container], { ephemeral: true });
}

async function buildSnippetsPayload(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  account: UserAccountRecord,
) {
  const access = await authorizeInteraction(interaction, ctx, tr, {
    capability: 'account.manage',
    panelUrlOverride: account.panelUrl,
  });
  if (!access) return null;

  const page = await access.client.account.getCommandSnippets(1, 15);
  const host = new URL(account.panelUrl).host;
  const body =
    page.data.length === 0
      ? `> *No command snippets saved yet.*\n> Save frequent console commands so you can reuse them anytime.`
      : page.data
          .map(
            (s) =>
              `${UI_ICONS.command} **${s.name}**\n` +
              `╰ ${code(s.command.slice(0, 70))}`,
          )
          .join('\n\n');

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.command} ${tr('auth.snippetsTitle')}\n` +
          `-# **${account.calagopusUsername ?? 'User'}** · ${host} · **${page.data.length}** snippet${page.data.length === 1 ? '' : 's'}`,
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(truncateTextDisplay(body, 3000)))
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('acct', 'addsnip', account.id))
          .setLabel('New Snippet')
          .setEmoji(UI_ICONS.command)
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('acct', 'refresh', 'snippets', account.id))
          .setLabel(tr('common.refresh'))
          .setEmoji(UI_ICONS.refresh)
          .setStyle(ButtonStyle.Secondary),
      ),
    );

  if (page.data.length > 0) {
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(encodeCustomId('acct', 'delsnip', account.id))
          .setPlaceholder('Delete a snippet...')
          .addOptions(
            page.data.slice(0, 25).map((s) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(s.name.slice(0, 100))
                .setDescription(s.command.slice(0, 100))
                .setEmoji(UI_ICONS.trash)
                .setValue(s.uuid),
            ),
          ),
      ),
    );
  }
  addCardFooter(container, tr);
  return buildV2Payload([container], { ephemeral: true });
}

async function buildActivityPayload(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  account: UserAccountRecord,
) {
  const access = await authorizeInteraction(interaction, ctx, tr, {
    capability: 'account.manage',
    panelUrlOverride: account.panelUrl,
  });
  if (!access) return null;

  const page = await access.client.account.getActivity(1, 12);
  const host = new URL(account.panelUrl).host;
  const body =
    page.data.length === 0
      ? `> *No recent account activity recorded.*`
      : page.data
          .map(
            (a) =>
              `• ${code(a.event)}${a.is_api ? ' `API`' : ''} — ${discordTimestamp(a.created)}`,
          )
          .join('\n');

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.stats} ${tr('auth.activityTitle')}\n` +
          `-# **${account.calagopusUsername ?? 'User'}** · ${host} · Latest **${page.data.length}** event${page.data.length === 1 ? '' : 's'}`,
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(truncateTextDisplay(body, 3000)))
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('acct', 'refresh', 'activity', account.id))
          .setLabel(tr('common.refresh'))
          .setEmoji(UI_ICONS.refresh)
          .setStyle(ButtonStyle.Secondary),
      ),
    );

  addCardFooter(container, tr);
  return buildV2Payload([container], { ephemeral: true });
}

export const accountCommand: CommandModule = {
  customIdNamespaces: ['acct'],
  data: new SlashCommandBuilder()
    .setName('account')
    .setDescription('Manage your Calagopus panel login, profile, sessions, SSH keys, and consoles')
    .setDescriptionLocalizations(buildDiscordLocalizations('help.catAccount'))
    .addSubcommand((sub) =>
      sub
        .setName('login')
        .setDescription('Connect your Calagopus account via 1-click browser consent (sent to your DMs)'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('upgrade-scopes')
        .setDescription('Upgrade permissions on your existing Calagobot connection')
        .addStringOption((opt) =>
          opt
            .setName('preset')
            .setDescription('Target permission preset')
            .addChoices(
              { name: 'Standard', value: 'standard' },
              { name: 'Operator', value: 'operator' },
              { name: 'Admin', value: 'admin' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('logout').setDescription('Unlink your Calagopus account from Calagobot'),
    )
    .addSubcommand((sub) =>
      sub.setName('profile').setDescription('View your linked Calagopus profile card'),
    )
    .addSubcommand((sub) =>
      sub.setName('consoles').setDescription('List and manage your active live console sessions'),
    )
    .addSubcommand((sub) =>
      sub.setName('sessions').setDescription('View and revoke active Calagopus web sessions'),
    )
    .addSubcommand((sub) =>
      sub.setName('ssh-keys').setDescription('Manage SSH public keys on your Calagopus account'),
    )
    .addSubcommand((sub) =>
      sub.setName('snippets').setDescription('Manage saved Calagopus command snippets'),
    )
    .addSubcommand((sub) =>
      sub.setName('activity').setDescription('View recent Calagopus account activity'),
    ),

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const sub = interaction.options.getSubcommand(true);

      if (sub === 'login') {
        await deferOnce(interaction, true);
        const allowCustomPanel = await isCustomPanelAllowed(ctx, interaction.guildId);
        const panelUrl = await resolvePanelUrlForInteraction(interaction, ctx);
        if (!panelUrl && !allowCustomPanel) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), tr('auth.panelNotConfigured'), true),
          );
          return;
        }

        const existing = panelUrl
          ? await ctx.repos.userAccounts.getByDiscordAndPanel(interaction.user.id, panelUrl)
          : null;
        if (existing) {
          const buttons: ButtonBuilder[] = [
            new ButtonBuilder()
              .setCustomId(encodeCustomId('acct', 'upbtn'))
              .setLabel(tr('auth.upgradeScopesButton'))
              .setEmoji(UI_ICONS.upgrade)
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setCustomId(encodeCustomId('acct', 'logout'))
              .setLabel('Logout')
              .setEmoji(UI_ICONS.logout)
              .setStyle(ButtonStyle.Danger),
          ];
          if (allowCustomPanel) {
            buttons.push(
              new ButtonBuilder()
                .setCustomId(encodeCustomId('acct', 'custompanelstart'))
                .setLabel('Use Custom Panel URL')
                .setEmoji(UI_ICONS.settings)
                .setStyle(ButtonStyle.Secondary),
            );
          }

          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: `${UI_ICONS.success} Already Logged In`,
              body:
                `You're already connected to **${existing.calagopusUsername ?? 'Calagopus'}** on ${code(existing.panelUrl)}.\n` +
                `**Scopes:** User \`${existing.userPermissions.length}\` • Server \`${existing.serverPermissions.length}\` • Admin \`${existing.adminPermissions.length}\``,
              accentColor: BRANDING.colors.success,
              tr,
              ephemeral: true,
              buttons,
            }),
          );
          return;
        }

        await startDmLoginFlow(interaction, ctx, tr, panelUrl, allowCustomPanel);
        return;
      }

      if (sub === 'upgrade-scopes') {
        const presetRaw = interaction.options.getString('preset');
        const preset: PermissionPresetName = isValidPreset(presetRaw) ? presetRaw : 'operator';
        const account = await resolveAccountOrPrompt(interaction, ctx, tr, 'upgrade', preset);
        if (!account) return;
        const payload = await buildUpgradeScopesPayload(interaction, ctx, tr, account, preset);
        await sendV2Response(interaction, payload);
        return;
      }

      if (sub === 'logout') {
        await handleLogoutPrompt(interaction, ctx, tr);
        return;
      }

      if (sub === 'consoles') {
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
        const lines = sessions.map(
          (s) =>
            `• **${s.serverName}** (${code(s.panelId.slice(0, 8))}) — \`${s.state}\` • <#${s.channelId}>`,
        );
        const buttons = sessions.slice(0, 5).map((s) =>
          new ButtonBuilder()
            .setCustomId(encodeCustomId('acct', 'killcon', s.panelId))
            .setLabel(`${tr('console.disconnect')}: ${s.serverName.slice(0, 20)}`)
            .setStyle(ButtonStyle.Danger),
        );
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('console.activeListTitle'),
            body: lines.join('\n'),
            accentColor: BRANDING.colors.primary,
            tr,
            buttons,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'profile') {
        await deferOnce(interaction, true);
        const account = await resolveAccountOrPrompt(interaction, ctx, tr, 'profile');
        if (!account) return;
        const payload = await renderProfileResponse(ctx, tr, interaction.user.id, account.panelUrl);
        await sendV2Response(interaction, payload);
        return;
      }

      // Remaining subcommands require Calagopus auth
      await deferOnce(interaction, true);

      if (sub === 'sessions') {
        const account = await resolveAccountOrPrompt(interaction, ctx, tr, 'sessions');
        if (!account) return;
        const payload = await buildSessionsPayload(interaction, ctx, tr, account);
        if (payload) await sendV2Response(interaction, payload);
        return;
      }

      if (sub === 'ssh-keys') {
        const account = await resolveAccountOrPrompt(interaction, ctx, tr, 'ssh');
        if (!account) return;
        const payload = await buildSshKeysPayload(interaction, ctx, tr, account);
        if (payload) await sendV2Response(interaction, payload);
        return;
      }

      if (sub === 'snippets') {
        const account = await resolveAccountOrPrompt(interaction, ctx, tr, 'snippets');
        if (!account) return;
        const payload = await buildSnippetsPayload(interaction, ctx, tr, account);
        if (payload) await sendV2Response(interaction, payload);
        return;
      }

      if (sub === 'activity') {
        const account = await resolveAccountOrPrompt(interaction, ctx, tr, 'activity');
        if (!account) return;
        const payload = await buildActivityPayload(interaction, ctx, tr, account);
        if (payload) await sendV2Response(interaction, payload);
      }
    });
  },

  async handleButton(
    interaction: ButtonInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      if (decoded.action === 'custompanelstart') {
        if (!(await isCustomPanelAllowed(ctx, interaction.guildId))) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.aclDeniedTitle'), 'Custom panel URLs are disabled on this bot/guild.', true),
          );
          return;
        }
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('acct', 'custompanelstartmodal'))
          .setTitle(tr('auth.loginTitle'))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel('Calagopus Panel URL')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('panel_url')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true)
                  .setPlaceholder('https://panel.example.com'),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'dmpanel') {
        const tok = decoded.args[0];
        const state = tok ? dmLoginTokens.get(tok) : null;
        if (!state) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Login session expired. Run `/account login` again.', true),
          );
          return;
        }
        if (!(await isCustomPanelAllowed(ctx, state.guildId))) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.aclDeniedTitle'), 'Custom panel URLs are disabled on this bot/guild.', true),
          );
          return;
        }
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('acct', 'dmpanelmodal', tok!))
          .setTitle(tr('auth.loginTitle'))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel('Calagopus Panel URL')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('panel_url')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true)
                  .setValue(state.panelUrl ?? '')
                  .setPlaceholder('https://panel.example.com'),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'refresh') {
        const view = decoded.args[0];
        const account = await resolveAccountByIdOrInteraction(interaction, ctx, decoded.args[1]);
        if (!account) return;
        await interaction.deferUpdate();
        const payload =
          view === 'sessions'
            ? await buildSessionsPayload(interaction, ctx, tr, account)
            : view === 'ssh'
              ? await buildSshKeysPayload(interaction, ctx, tr, account)
              : view === 'snippets'
                ? await buildSnippetsPayload(interaction, ctx, tr, account)
                : view === 'activity'
                  ? await buildActivityPayload(interaction, ctx, tr, account)
                  : null;
        if (payload) {
          await interaction.editReply({
            components: payload.components,
          } as Parameters<ButtonInteraction['editReply']>[0]);
        }
        return;
      }

      if (decoded.action === 'profref') {
        await interaction.deferUpdate();
        const account = await resolveAccountByIdOrInteraction(interaction, ctx, decoded.args[0]);
        if (!account) return;
        const payload = await renderProfileResponse(ctx, tr, interaction.user.id, account.panelUrl);
        await interaction.editReply({
          components: payload.components,
          files: payload.files,
          attachments: [],
        } as Parameters<ButtonInteraction['editReply']>[0]);
        return;
      }

      if (decoded.action === 'upbtn') {
        const account = await resolveAccountByIdOrInteraction(interaction, ctx, decoded.args[0]);
        if (!account?.apiKeyIdentifier) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.notLinkedTitle'), tr('auth.notLinkedDesc'), true),
          );
          return;
        }
        const payload = await buildUpgradeScopesPayload(interaction, ctx, tr, account, 'operator');
        await sendV2Response(interaction, payload);
        return;
      }

      if (decoded.action === 'logout') {
        await handleLogoutPrompt(interaction, ctx, tr);
        return;
      }

      if (decoded.action === 'logoutall') {
        const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
        if (accounts.length === 0) {
          const card = buildNoticeCard({
            title: `${UI_ICONS.info} Already Logged Out`,
            body: `You don't have any Calagopus accounts connected right now.`,
            accentColor: BRANDING.colors.muted,
            tr,
            ephemeral: true,
          });
          await interaction.update({
            components: card.components,
          } as Parameters<ButtonInteraction['update']>[0]);
          return;
        }
        for (const acc of accounts) {
          await ctx.repos.userAccounts.deleteById(acc.id);
        }
        await closeConsolesForPanel(ctx, interaction.user.id);
        await audit(ctx, interaction, 'account.logout_all', {
          details: { count: accounts.length },
        });
        const card = buildSuccessCard(
          tr,
          tr('brand.name'),
          `${tr('auth.logoutSuccess')} (**${accounts.length}** accounts unlinked)`,
          { ephemeral: true },
        );
        await interaction.update({
          components: card.components,
        } as Parameters<ButtonInteraction['update']>[0]);
        return;
      }

      if (decoded.action === 'killcon') {
        const panelId = decoded.args[0];
        if (!panelId) return;
        const session = ctx.consoles.getSession(panelId);
        if (session && session.ownerDiscordId === interaction.user.id) {
          await ctx.consoles.closeSession(panelId, 'user_closed');
          await ctx.repos.panels.deactivate(panelId);
        }
        await sendV2Response(
          interaction,
          buildSuccessCard(tr, tr('console.title'), tr('console.closedSuccess'), {
            ephemeral: true,
          }),
        );
        return;
      }

      if (decoded.action === 'revokesess') {
        await deferOnce(interaction, true);
        const account = await resolveAccountByIdOrInteraction(interaction, ctx, decoded.args[0]);
        const access = await authorizeInteraction(interaction, ctx, tr, {
          capability: 'account.manage',
          panelUrlOverride: account?.panelUrl,
        });
        if (!access) return;
        const res = await access.client.account.revokeOtherSessions();
        await audit(ctx, interaction, 'account.sessions.revoke', {
          panelUrl: access.account?.panelUrl,
          details: { deleted: res.deleted },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('auth.sessionsTitle'),
            `${tr('auth.sessionRevoked', { session: `${res.deleted}` })}`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'addssh') {
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('acct', 'sshmodal', decoded.args[0]))
          .setTitle(tr('auth.sshKeysTitle'))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel('Key Name')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('name')
                  .setStyle(TextInputStyle.Short)
                  .setMinLength(1)
                  .setMaxLength(64)
                  .setRequired(true),
              ),
            new LabelBuilder()
              .setLabel('Public SSH Key')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('public_key')
                  .setStyle(TextInputStyle.Paragraph)
                  .setPlaceholder('ssh-ed25519 AAAA...')
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'importssh') {
        const accountId = decoded.args[0];
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: `${UI_ICONS.lock} Import SSH Keys`,
            body: 'Choose a Git provider to import your public SSH keys from:',
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
            buttons: [
              new ButtonBuilder()
                .setCustomId(encodeCustomId('acct', 'importprov', 'github', accountId))
                .setLabel('GitHub')
                .setEmoji(UI_ICONS.oauth)
                .setStyle(ButtonStyle.Secondary),
              new ButtonBuilder()
                .setCustomId(encodeCustomId('acct', 'importprov', 'gitlab', accountId))
                .setLabel('GitLab')
                .setEmoji(UI_ICONS.oauth)
                .setStyle(ButtonStyle.Secondary),
              new ButtonBuilder()
                .setCustomId(encodeCustomId('acct', 'importprov', 'bitbucket', accountId))
                .setLabel('Bitbucket')
                .setEmoji(UI_ICONS.oauth)
                .setStyle(ButtonStyle.Secondary),
            ],
          }),
        );
        return;
      }

      if (decoded.action === 'importprov') {
        const provider = decoded.args[0];
        const accountId = decoded.args[1];
        if (provider !== 'github' && provider !== 'gitlab' && provider !== 'bitbucket') return;
        const providerLabel =
          provider === 'github' ? 'GitHub' : provider === 'gitlab' ? 'GitLab' : 'Bitbucket';
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('acct', 'importsshmodal', provider, accountId))
          .setTitle(`Import SSH Keys — ${providerLabel}`)
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(`${providerLabel} Username`)
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('username')
                  .setStyle(TextInputStyle.Short)
                  .setMinLength(1)
                  .setMaxLength(64)
                  .setPlaceholder(provider === 'github' ? 'octocat' : 'username')
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'addsnip') {
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('acct', 'snipmodal', decoded.args[0]))
          .setTitle(tr('auth.snippetsTitle'))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel('Snippet Name')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('name')
                  .setStyle(TextInputStyle.Short)
                  .setMinLength(1)
                  .setMaxLength(31)
                  .setRequired(true),
              ),
            new LabelBuilder()
              .setLabel('Command')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('command')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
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
      if (decoded.action === 'dmpreset') {
        const tok = decoded.args[0];
        const state = tok ? dmLoginTokens.get(tok) : null;
        const selected = interaction.values[0];
        if (!state || !isValidPreset(selected)) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Login session expired. Run `/account login` again.', true),
          );
          return;
        }
        const allowCustomPanel = await isCustomPanelAllowed(ctx, state.guildId);
        const nextTok = dmLoginTokens.put({
          panelUrl: state.panelUrl,
          guildId: state.guildId,
          preset: selected,
        });
        const loginUrl = state.panelUrl
          ? await createLoginUrl(ctx, {
              discordUserId: interaction.user.id,
              guildId: state.guildId,
              channelId: interaction.channelId,
              interactionToken: interaction.token,
              panelUrl: state.panelUrl,
              preset: selected,
            })
          : null;
        const payload = buildDmLoginCard(tr, {
          loginUrl,
          panelUrl: state.panelUrl,
          preset: selected,
          allowCustomPanel,
          tok: nextTok,
        });
        await interaction.update({
          components: payload.components,
        } as Parameters<AnySelectMenuInteraction['update']>[0]);
        return;
      }

      if (decoded.action === 'logoutpick') {
        const accountId = interaction.values[0];
        if (!accountId) return;
        const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
        const target = accounts.find((a) => a.id === accountId);
        if (!target) {
          const card = buildNoticeCard({
            title: `${UI_ICONS.info} Already Logged Out`,
            body: `That account is already unlinked.`,
            accentColor: BRANDING.colors.muted,
            tr,
            ephemeral: true,
          });
          await interaction.update({
            components: card.components,
          } as Parameters<AnySelectMenuInteraction['update']>[0]);
          return;
        }
        await ctx.repos.userAccounts.deleteById(target.id);
        await closeConsolesForPanel(ctx, interaction.user.id, target.panelUrl);
        await audit(ctx, interaction, 'account.logout', {
          panelUrl: target.panelUrl,
          details: { username: target.calagopusUsername },
        });
        const card = buildSuccessCard(
          tr,
          tr('brand.name'),
          `${tr('auth.logoutSuccess')}\n**Account:** ${target.calagopusUsername ?? 'User'} (${code(target.panelUrl)})`,
          { ephemeral: true },
        );
        await interaction.update({
          components: card.components,
        } as Parameters<AnySelectMenuInteraction['update']>[0]);
        return;
      }

      if (decoded.action === 'pick') {
        const action = decoded.args[0];
        const extraArg = decoded.args[1];
        const accountId = interaction.values[0];
        if (!isAccountPickAction(action) || !accountId) return;

        await interaction.deferUpdate();
        const accounts = await ctx.repos.userAccounts.listByDiscordUser(interaction.user.id);
        const account = accounts.find((a) => a.id === accountId);
        if (!account) {
          const card = buildErrorCard(tr, tr('auth.notLinkedTitle'), tr('auth.notLinkedDesc'), true);
          await interaction.editReply({
            components: card.components,
            attachments: [],
          } as Parameters<AnySelectMenuInteraction['editReply']>[0]);
          return;
        }

        if (action === 'profile') {
          const payload = await renderProfileResponse(ctx, tr, interaction.user.id, account.panelUrl);
          await interaction.editReply({
            components: payload.components,
            files: payload.files,
            attachments: [],
          } as Parameters<AnySelectMenuInteraction['editReply']>[0]);
          return;
        }

        const payload =
          action === 'upgrade'
            ? await buildUpgradeScopesPayload(
                interaction,
                ctx,
                tr,
                account,
                isValidPreset(extraArg) ? extraArg : 'operator',
              )
            : action === 'sessions'
              ? await buildSessionsPayload(interaction, ctx, tr, account)
              : action === 'ssh'
                ? await buildSshKeysPayload(interaction, ctx, tr, account)
                : action === 'snippets'
                  ? await buildSnippetsPayload(interaction, ctx, tr, account)
                  : await buildActivityPayload(interaction, ctx, tr, account);

        if (payload) {
          await interaction.editReply({
            components: payload.components,
            attachments: [],
          } as Parameters<AnySelectMenuInteraction['editReply']>[0]);
        }
        return;
      }

      const targetUuid = interaction.values[0];
      if (!targetUuid) return;
      await deferOnce(interaction, true);
      const account = await resolveAccountByIdOrInteraction(interaction, ctx, decoded.args[0]);
      const access = await authorizeInteraction(interaction, ctx, tr, {
        capability: 'account.manage',
        panelUrlOverride: account?.panelUrl,
      });
      if (!access) return;

      if (decoded.action === 'delssh') {
        await access.client.account.deleteSshKey(targetUuid);
        await audit(ctx, interaction, 'account.ssh_key.delete', { details: { uuid: targetUuid } });
        await sendV2Response(
          interaction,
          buildSuccessCard(tr, tr('auth.sshKeysTitle'), tr('auth.sshKeyDeleted', { name: targetUuid }), {
            ephemeral: true,
          }),
        );
        return;
      }

      if (decoded.action === 'delsnip') {
        await access.client.account.deleteCommandSnippet(targetUuid);
        await audit(ctx, interaction, 'account.snippet.delete', { details: { uuid: targetUuid } });
        await sendV2Response(
          interaction,
          buildSuccessCard(tr, tr('auth.snippetsTitle'), tr('auth.snippetDeleted', { name: targetUuid }), {
            ephemeral: true,
          }),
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
      if (decoded.action === 'custompanelstartmodal') {
        await deferOnce(interaction, true);
        const allowCustomPanel = await isCustomPanelAllowed(ctx, interaction.guildId);
        if (!allowCustomPanel) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.aclDeniedTitle'), 'Custom panel URLs are disabled.', true),
          );
          return;
        }
        const rawUrl = interaction.fields.getTextInputValue('panel_url').trim();
        let panelUrl: string;
        try {
          panelUrl = normalizePanelUrl(new URL(rawUrl).toString());
        } catch {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Invalid panel URL.', true),
          );
          return;
        }
        const existing = await ctx.repos.userAccounts.getByDiscordAndPanel(
          interaction.user.id,
          panelUrl,
        );
        if (existing) {
          await ctx.repos.preferences.upsert(interaction.user.id, { defaultPanelUrl: panelUrl });
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: `${UI_ICONS.success} Already Logged In`,
              body: `You're already connected to **${existing.calagopusUsername ?? 'Calagopus'}** on ${code(panelUrl)}. Switched your active default panel to ${code(panelUrl)}.`,
              accentColor: BRANDING.colors.success,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        await startDmLoginFlow(interaction, ctx, tr, panelUrl, allowCustomPanel);
        return;
      }

      if (decoded.action === 'dmpanelmodal') {
        const tok = decoded.args[0];
        const state = tok ? dmLoginTokens.get(tok) : null;
        if (!state) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Login session expired. Run `/account login` again.', true),
          );
          return;
        }
        const allowCustomPanel = await isCustomPanelAllowed(ctx, state.guildId);
        if (!allowCustomPanel) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.aclDeniedTitle'), 'Custom panel URLs are disabled.', true),
          );
          return;
        }
        const rawUrl = interaction.fields.getTextInputValue('panel_url').trim();
        let panelUrl: string;
        try {
          panelUrl = normalizePanelUrl(new URL(rawUrl).toString());
        } catch {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Invalid panel URL.', true),
          );
          return;
        }
        const nextTok = dmLoginTokens.put({
          panelUrl,
          guildId: state.guildId,
          preset: state.preset,
        });
        const loginUrl = await createLoginUrl(ctx, {
          discordUserId: interaction.user.id,
          guildId: state.guildId,
          channelId: interaction.channelId,
          interactionToken: interaction.token,
          panelUrl,
          preset: state.preset,
        });
        const payload = buildDmLoginCard(tr, {
          loginUrl,
          panelUrl,
          preset: state.preset,
          allowCustomPanel,
          tok: nextTok,
        });
        if (interaction.isFromMessage()) {
          await interaction.update({
            components: payload.components,
          } as Parameters<typeof interaction.update>[0]);
        } else {
          await sendV2Response(interaction, payload);
        }
        return;
      }

      await deferOnce(interaction, true);
      const accountArg =
        decoded.action === 'importsshmodal' ? decoded.args[1] : decoded.args[0];
      const account = await resolveAccountByIdOrInteraction(interaction, ctx, accountArg);
      const access = await authorizeInteraction(interaction, ctx, tr, {
        capability: 'account.manage',
        panelUrlOverride: account?.panelUrl,
      });
      if (!access) return;

      if (decoded.action === 'importsshmodal') {
        const provider = decoded.args[0];
        if (provider !== 'github' && provider !== 'gitlab' && provider !== 'bitbucket') return;
        const username = interaction.fields.getTextInputValue('username').trim();
        const providerLabel =
          provider === 'github' ? 'GitHub' : provider === 'gitlab' ? 'GitLab' : 'Bitbucket';

        let importedCount = 0;
        const importedNames: string[] = [];

        if (provider === 'github' || provider === 'gitlab') {
          const keys = await access.client.account.importSshKeys(provider, username);
          importedCount = keys.length;
          for (const k of keys) {
            importedNames.push(`• **${k.name}** (${code(k.fingerprint)})`);
          }
        } else {
          const res = await fetch(
            `https://api.bitbucket.org/2.0/users/${encodeURIComponent(username)}/ssh-keys`,
            {
              headers: { Accept: 'application/json' },
              signal: AbortSignal.timeout(10_000),
            },
          );
          if (!res.ok) {
            await sendV2Response(
              interaction,
              buildErrorCard(
                tr,
                tr('auth.sshKeysTitle'),
                `Could not fetch Bitbucket SSH keys for ${code(username)} (HTTP ${res.status}).`,
                true,
              ),
            );
            return;
          }
          const json = (await res.json()) as {
            values?: Array<{ key?: string; label?: string }>;
          };
          const keys = (json.values ?? []).filter(
            (v): v is { key: string; label?: string } =>
              typeof v.key === 'string' && v.key.trim().length > 0,
          );
          if (keys.length === 0) {
            await sendV2Response(
              interaction,
              buildNoticeCard({
                title: tr('auth.sshKeysTitle'),
                body: `No public SSH keys found on **Bitbucket** for ${code(username)}.`,
                accentColor: BRANDING.colors.muted,
                tr,
                ephemeral: true,
              }),
            );
            return;
          }
          for (let i = 0; i < keys.length; i++) {
            const entry = keys[i]!;
            const rawLabel = entry.label?.trim() || `${username}-key-${i + 1}`;
            const keyName = `Bitbucket: ${rawLabel}`.slice(0, 64);
            try {
              const created = await access.client.account.createSshKey(keyName, entry.key.trim());
              importedCount++;
              importedNames.push(`• **${created.name}** (${code(created.fingerprint)})`);
            } catch {
              // Skip duplicate or rejected key and continue importing remaining keys
            }
          }
        }

        await audit(ctx, interaction, 'account.ssh_key.import', {
          panelUrl: access.account?.panelUrl,
          details: { provider, username, count: importedCount },
        });

        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('auth.sshKeysTitle'),
            importedCount === 0
              ? `No new SSH keys were imported from **${providerLabel}** for ${code(username)}.`
              : `Imported **${importedCount}** SSH key${importedCount === 1 ? '' : 's'} from **${providerLabel}** (${code(username)}):\n\n${importedNames.slice(0, 10).join('\n')}`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'sshmodal') {
        const name = interaction.fields.getTextInputValue('name').trim();
        const publicKey = interaction.fields.getTextInputValue('public_key').trim();
        await access.client.account.createSshKey(name, publicKey);
        await audit(ctx, interaction, 'account.ssh_key.create', { details: { name } });
        await sendV2Response(
          interaction,
          buildSuccessCard(tr, tr('auth.sshKeysTitle'), tr('auth.sshKeyAdded', { name }), {
            ephemeral: true,
          }),
        );
        return;
      }

      if (decoded.action === 'snipmodal') {
        const name = interaction.fields.getTextInputValue('name').trim();
        const command = interaction.fields.getTextInputValue('command').trim();
        await access.client.account.createCommandSnippet({
          name,
          matcher: { type: 'all' },
          command,
        });
        await audit(ctx, interaction, 'account.snippet.create', { details: { name } });
        await sendV2Response(
          interaction,
          buildSuccessCard(tr, tr('auth.snippetsTitle'), tr('auth.snippetCreated', { name }), {
            ephemeral: true,
          }),
        );
      }
    });
  },
};
