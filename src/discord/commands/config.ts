import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  LabelBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import { ADMIN_API_KEY_ENCRYPTION_CONTEXT } from '../../acl/index.js';
import { CalagopusClient, normalizePanelUrl } from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import type { GuildAuthMode } from '../../db/index.js';
import { LOCALE_BY_CODE, isSupportedLocale, normalizeLocaleCode } from '../../i18n/index.js';
import { encryptSecret } from '../../lib/crypto.js';
import {
  autocompleteLocales,
  extractSubject,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import { buildErrorCard, buildNoticeCard, buildSuccessCard } from '../ui/v2.js';
import { audit, code, deferOnce, runCommand } from './_shared.js';

export const configCommand: CommandModule = {
  customIdNamespaces: ['cfg'],
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Configure Calagobot panel URL, OAuth ACL mode, audit channel & guild defaults')
    .addSubcommand((sub) =>
      sub.setName('view').setDescription('View current guild configuration'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('Set this guild’s Calagopus panel URL')
        .addStringOption((o) =>
          o.setName('url').setDescription('Panel URL (e.g. https://panel.example.com)').setRequired(true),
        )
        .addBooleanOption((o) =>
          o.setName('allow_custom_panels').setDescription('Allow users to override panel URL'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('oauth')
        .setDescription('Configure guild authentication & Panel OAuth ACL mode')
        .addStringOption((o) =>
          o
            .setName('auth_mode')
            .setDescription('Authentication & ACL enforcement mode')
            .setRequired(true)
            .addChoices(
              { name: 'Consent Redirect Only (Default, Zero Panel Pre-Setup)', value: 'consent_only' },
              { name: 'Consent + Verify Panel OAuth Link', value: 'consent_verify_oauth' },
              { name: 'Panel OAuth Impersonation (Admin Key + Calagopus-User)', value: 'oauth_impersonate' },
            ),
        )
        .addStringOption((o) =>
          o.setName('provider_uuid').setDescription('Calagopus OAuth Provider UUID'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('audit-channel')
        .setDescription('Set or clear the Discord channel for Calagobot audit logs')
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Audit log channel (omit to disable)')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('language')
        .setDescription('Set the default Calagobot language for this Discord guild')
        .addStringOption((o) =>
          o
            .setName('locale')
            .setDescription('Default locale')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('limits')
        .setDescription('Toggle Private Thread console mode and custom panel overrides')
        .addBooleanOption((o) =>
          o.setName('allow_thread_console').setDescription('Allow /console open mode:thread'),
        )
        .addBooleanOption((o) =>
          o.setName('allow_custom_panels').setDescription('Allow per-user panel overrides'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('maintenance')
        .setDescription('Toggle guild maintenance mode')
        .addBooleanOption((o) => o.setName('enabled').setDescription('Enabled').setRequired(true)),
    ),

  async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    await autocompleteLocales(interaction);
  },

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const guildId = interaction.guildId;
      if (!guildId) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('common.errorTitle'), 'Guild config requires a Discord server.', true),
        );
        return;
      }

      const local = await ctx.acl.authorizeLocal({
        subject: extractSubject(interaction),
        capability: 'config.manage',
      });
      if (!local.allowed) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('auth.aclDeniedTitle'), tr('auth.discordAdminRequired'), true),
        );
        return;
      }

      const sub = interaction.options.getSubcommand(true);

      if (sub === 'view') {
        const guild = await ctx.repos.guilds.get(guildId);
        const maint = await ctx.repos.systemKv.get(`guild:${guildId}:maintenance`);
        const body = [
          `**Panel URL:** ${code(guild?.panelUrl ?? ctx.env.DEFAULT_PANEL_URL ?? 'Not set')}`,
          `**Auth Mode:** ${code(guild?.authMode ?? 'consent_only')}`,
          `**OAuth Provider:** ${code(guild?.oauthProviderUuid ?? ctx.env.DEFAULT_OAUTH_PROVIDER_UUID ?? 'None')}`,
          `**Admin Key:** ${guild?.adminApiKeyEncrypted ? 'Configured (encrypted)' : 'Not set'}`,
          `**Audit Channel:** ${guild?.auditChannelId ? `<#${guild.auditChannelId}>` : tr('common.disabled')}`,
          `**Default Locale:** ${code(guild?.defaultLocale ?? ctx.env.DEFAULT_LOCALE)}`,
          `**Thread Console:** ${guild?.allowThreadConsole || ctx.env.ENABLE_THREAD_CONSOLE ? tr('common.enabled') : tr('common.disabled')}`,
          `**Maintenance:** ${maint?.value === '1' ? tr('common.enabled') : tr('common.disabled')}`,
        ].join('\n');

        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('config.viewTitle'),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
            buttons: [
              new ButtonBuilder()
                .setCustomId(encodeCustomId('cfg', 'admkey'))
                .setLabel(tr('config.setAdminKeyButton'))
                .setStyle(ButtonStyle.Secondary),
            ],
          }),
        );
        return;
      }

      if (sub === 'panel') {
        const rawUrl = interaction.options.getString('url', true);
        let normalized: string;
        try {
          normalized = normalizePanelUrl(new URL(rawUrl).toString());
        } catch {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Invalid URL.', true),
          );
          return;
        }
        const allowCustomPanels = interaction.options.getBoolean('allow_custom_panels');
        await ctx.repos.guilds.upsert({
          guildId,
          panelUrl: normalized,
          ...(allowCustomPanels !== null ? { allowCustomPanels } : {}),
        });
        await audit(ctx, interaction, 'config.panel', { panelUrl: normalized });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('config.viewTitle'),
            tr('config.panelUpdated', { panel: normalized }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'oauth') {
        const authMode = interaction.options.getString('auth_mode', true) as GuildAuthMode;
        const providerUuid = interaction.options.getString('provider_uuid');
        await ctx.repos.guilds.upsert({
          guildId,
          authMode,
          ...(providerUuid !== null ? { oauthProviderUuid: providerUuid } : {}),
        });
        await audit(ctx, interaction, 'config.oauth', {
          details: { authMode, providerUuid },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('config.viewTitle'),
            tr('config.oauthUpdated', { mode: authMode }) +
              (authMode === 'oauth_impersonate'
                ? '\n\nSet a **Guild Admin Key** (with `oauth-providers.read` & `users.impersonate`) below.'
                : ''),
            {
              ephemeral: true,
              buttons:
                authMode === 'oauth_impersonate'
                  ? [
                      new ButtonBuilder()
                        .setCustomId(encodeCustomId('cfg', 'admkey'))
                        .setLabel(tr('config.setAdminKeyButton'))
                        .setStyle(ButtonStyle.Primary),
                    ]
                  : undefined,
            },
          ),
        );
        return;
      }

      if (sub === 'audit-channel') {
        const channel = interaction.options.getChannel('channel');
        await ctx.repos.guilds.upsert({
          guildId,
          auditChannelId: channel ? channel.id : null,
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('config.viewTitle'),
            tr('config.auditChannelUpdated', {
              channel: channel ? `<#${channel.id}>` : tr('common.disabled'),
            }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'language') {
        const requested = interaction.options.getString('locale', true);
        const normalized = normalizeLocaleCode(requested);
        if (!normalized || !isSupportedLocale(normalized)) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('language.title'), tr('language.invalid', { code: requested }), true),
          );
          return;
        }
        await ctx.repos.guilds.upsert({ guildId, defaultLocale: normalized });
        const meta = LOCALE_BY_CODE[normalized];
        const displayName =
          meta.nativeName === meta.englishName
            ? meta.nativeName
            : `${meta.nativeName} (${meta.englishName})`;
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('config.viewTitle'),
            tr('config.languageUpdated', {
              language: displayName,
              code: normalized,
            }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'limits') {
        const allowThreadConsole = interaction.options.getBoolean('allow_thread_console');
        const allowCustomPanels = interaction.options.getBoolean('allow_custom_panels');
        await ctx.repos.guilds.upsert({
          guildId,
          ...(allowThreadConsole !== null ? { allowThreadConsole } : {}),
          ...(allowCustomPanels !== null ? { allowCustomPanels } : {}),
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(tr, tr('config.viewTitle'), tr('config.limitsUpdated'), {
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'maintenance') {
        const enabled = interaction.options.getBoolean('enabled', true);
        await ctx.repos.systemKv.set(`guild:${guildId}:maintenance`, enabled ? '1' : '0');
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('config.viewTitle'),
            tr('config.maintenanceToggled', {
              state: enabled ? tr('common.enabled') : tr('common.disabled'),
            }),
            { ephemeral: true },
          ),
        );
      }
    });
  },

  async handleButton(
    interaction: ButtonInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (decoded.action !== 'admkey') return;
    await runCommand(interaction, ctx, async (tr) => {
      const local = await ctx.acl.authorizeLocal({
        subject: extractSubject(interaction),
        capability: 'config.manage',
      });
      if (!local.allowed) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('auth.aclDeniedTitle'), tr('auth.discordAdminRequired'), true),
        );
        return;
      }
      const modal = new ModalBuilder()
        .setCustomId(encodeCustomId('cfg', 'admkeymodal'))
        .setTitle('Set Guild Admin API Key')
        .addLabelComponents(
          new LabelBuilder()
            .setLabel('Calagopus Admin API Key (c7sp_...)')
            .setTextInputComponent(
              new TextInputBuilder()
                .setCustomId('api_key')
                .setStyle(TextInputStyle.Short)
                .setMinLength(48)
                .setMaxLength(48)
                .setPlaceholder('c7sp_...')
                .setRequired(true),
            ),
        );
      await interaction.showModal(modal);
    });
  },

  async handleModal(
    interaction: ModalSubmitInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (decoded.action !== 'admkeymodal' || !interaction.guildId) return;
    await runCommand(interaction, ctx, async (tr) => {
      await deferOnce(interaction, true);
      const guild = await ctx.repos.guilds.get(interaction.guildId!);
      const panelUrl = guild?.panelUrl ?? ctx.env.DEFAULT_PANEL_URL;
      if (!panelUrl) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('common.errorTitle'), tr('auth.panelNotConfigured'), true),
        );
        return;
      }
      const key = interaction.fields.getTextInputValue('api_key').trim();
      const testClient = new CalagopusClient({ baseUrl: panelUrl, apiKey: key });
      const profile = await testClient.account.getProfile();
      if (!profile.admin) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('common.errorTitle'), 'Provided key does not belong to a panel admin.', true),
        );
        return;
      }
      const encrypted = encryptSecret(
        key,
        ctx.env.ENCRYPTION_KEY,
        ADMIN_API_KEY_ENCRYPTION_CONTEXT,
      );
      await ctx.repos.guilds.upsert({
        guildId: interaction.guildId!,
        adminApiKeyEncrypted: encrypted,
      });
      await audit(ctx, interaction, 'config.admin_key.set', { panelUrl });
      await sendV2Response(
        interaction,
        buildSuccessCard(
          tr,
          tr('config.viewTitle'),
          `Encrypted guild admin key saved for **${profile.username}**.`,
          { ephemeral: true },
        ),
      );
    });
  },
};
