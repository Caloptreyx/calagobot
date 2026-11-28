import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Events,
  PermissionsBitField,
  type Client,
  type Guild,
  type GuildBasedChannel,
  type GuildTextBasedChannel,
  type Interaction,
} from 'discord.js';
import { BRANDING } from '../config/branding.js';
import { getTranslator, resolveLocale } from '../i18n/index.js';
import { ALL_COMMANDS } from './commands/index.js';
import { handleConsoleThreadMessage } from './commands/console.js';
import type { BotContext } from './context.js';
import type { CommandModule } from './types.js';
import { decodeCustomId } from './ui/custom-id.js';
import {
  addCardFooter,
  buildV2Payload,
  createCardContainer,
  SeparatorSpacingSize,
  UI_ICONS,
} from './ui/v2.js';

const GITHUB_REPO_URL = 'https://github.com/Caloptreyx/calagobot';

function findWelcomeChannel(guild: Guild): GuildTextBasedChannel | null {
  const me = guild.members.me;
  if (!me) return null;

  const canSend = (ch: GuildBasedChannel | null | undefined): ch is GuildTextBasedChannel => {
    if (!ch || ch.isThread()) return false;
    if (ch.type !== ChannelType.GuildText && ch.type !== ChannelType.GuildAnnouncement) {
      return false;
    }
    const perms = ch.permissionsFor(me);
    return Boolean(
      perms?.has([
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
      ]),
    );
  };

  if (canSend(guild.systemChannel)) {
    return guild.systemChannel;
  }

  const textChannels = [...guild.channels.cache.values()]
    .filter((ch): ch is GuildTextBasedChannel => canSend(ch))
    .sort((a, b) => ('position' in a && 'position' in b ? a.position - b.position : 0));

  const preferred = textChannels.find((ch) =>
    /^(general|welcome|bot|chat|lobby)/i.test(ch.name),
  );
  return preferred ?? textChannels[0] ?? null;
}

export async function sendGuildWelcome(guild: Guild, ctx: BotContext): Promise<void> {
  if (!guild.members.me) {
    await guild.members.fetchMe().catch(() => null);
  }
  const channel = findWelcomeChannel(guild);
  ctx.logger.info('Joined new guild', {
    guildId: guild.id,
    guildName: guild.name,
    memberCount: guild.memberCount,
    welcomeChannelId: channel?.id ?? null,
  });
  if (!channel) return;

  const locale = resolveLocale({
    discordLocale: guild.preferredLocale,
    defaultLocale: ctx.env.DEFAULT_LOCALE,
  });
  const tr = getTranslator(locale);
  const defaultPanel = ctx.env.DEFAULT_PANEL_URL;

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.console} Thanks for adding ${BRANDING.name}!\n` +
          `Manage your Calagopus game servers, live consoles, files, backups & more right from Discord.`,
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) =>
      t.setContent(
        [
          `${UI_ICONS.settings} **Quick Setup**`,
          `1. **Panel URL (Admins):** Run \`/config panel\` to set this server's Calagopus panel${defaultPanel ? ` (currently defaults to \`${defaultPanel}\`)` : ''}.`,
          `2. **Connect Account:** Run \`/account login\` to link your panel account via 1-click browser login.`,
          `3. **Manage Servers:** Use \`/server list\`, \`/server control\`, or \`/console open\` to control your servers.`,
          `4. **Optional:** Configure \`/config audit-channel\`, \`/config language\`, or \`/acl grant\` for role permissions.`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel('GitHub')
          .setEmoji(UI_ICONS.oauth)
          .setURL(GITHUB_REPO_URL),
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel('Terms')
          .setEmoji(UI_ICONS.file)
          .setURL(`${ctx.env.PUBLIC_BASE_URL}/tos`),
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel('Privacy')
          .setEmoji(UI_ICONS.lock)
          .setURL(`${ctx.env.PUBLIC_BASE_URL}/privacy`),
      ),
    );

  addCardFooter(container, tr, '/help • /config view • /about');

  const payload = buildV2Payload([container], { ephemeral: false });
  await channel.send(payload as Parameters<GuildTextBasedChannel['send']>[0]);
}

export function registerDiscordHandlers(client: Client, ctx: BotContext): void {
  const byCommandName = new Map<string, CommandModule>();
  const byNamespace = new Map<string, CommandModule>();

  for (const mod of ALL_COMMANDS) {
    byCommandName.set(mod.data.name, mod);
    for (const ns of mod.customIdNamespaces ?? []) {
      byNamespace.set(ns, mod);
    }
  }

  client.on(Events.InteractionCreate, async (interaction: Interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        const mod = byCommandName.get(interaction.commandName);
        if (mod) {
          await mod.execute(interaction, ctx);
        }
        return;
      }

      if (interaction.isAutocomplete()) {
        const mod = byCommandName.get(interaction.commandName);
        if (mod?.autocomplete) {
          await mod.autocomplete(interaction, ctx);
        }
        return;
      }

      if (interaction.isButton()) {
        const decoded = decodeCustomId(interaction.customId);
        if (!decoded) return;
        const mod = byNamespace.get(decoded.namespace);
        if (mod?.handleButton) {
          await mod.handleButton(interaction, decoded, ctx);
        }
        return;
      }

      if (interaction.isAnySelectMenu()) {
        const decoded = decodeCustomId(interaction.customId);
        if (!decoded) return;
        const mod = byNamespace.get(decoded.namespace);
        if (mod?.handleSelect) {
          await mod.handleSelect(interaction, decoded, ctx);
        }
        return;
      }

      if (interaction.isModalSubmit()) {
        const decoded = decodeCustomId(interaction.customId);
        if (!decoded) return;
        const mod = byNamespace.get(decoded.namespace);
        if (mod?.handleModal) {
          await mod.handleModal(interaction, decoded, ctx);
        }
      }
    } catch (err) {
      ctx.logger.error('Unhandled Discord interaction dispatch error', { err });
    }
  });

  if (ctx.env.ENABLE_THREAD_CONSOLE) {
    client.on(Events.MessageCreate, async (message) => {
      await handleConsoleThreadMessage(message, ctx).catch((err) => {
        ctx.logger.warn('Console thread message handler failed', { err });
      });
    });
  }

  client.on(Events.MessageDelete, async (message) => {
    const panel = await ctx.repos.panels.getByMessageId(message.id).catch(() => null);
    if (!panel) return;
    await ctx.consoles.closeSession(panel.id, 'message_deleted').catch(() => {});
    await ctx.repos.panels.deactivate(panel.id).catch(() => {});
  });

  client.on(Events.GuildCreate, async (guild) => {
    await sendGuildWelcome(guild, ctx).catch((err) => {
      ctx.logger.warn('Failed to send guild welcome message', {
        guildId: guild.id,
        err,
      });
    });
  });

  client.on(Events.ThreadDelete, async (thread) => {
    const panel = await ctx.repos.panels.getByThreadId(thread.id).catch(() => null);
    if (!panel) return;
    await ctx.consoles.closeSession(panel.id, 'thread_deleted').catch(() => {});
    await ctx.repos.panels.deactivate(panel.id).catch(() => {});
  });
}
