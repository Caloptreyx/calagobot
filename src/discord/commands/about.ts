import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SectionBuilder,
  SlashCommandBuilder,
  ThumbnailBuilder,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { BRANDING } from '../../config/branding.js';
import { SUPPORTED_LOCALES } from '../../i18n/index.js';
import {
  resolvePanelUrlForInteraction,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import {
  addCardFooter,
  buildV2Payload,
  createCardContainer,
  SeparatorSpacingSize,
  UI_ICONS,
} from '../ui/v2.js';
import { code, deferOnce, runCommand } from './_shared.js';

const GITHUB_REPO_URL = 'https://github.com/Caloptreyx/calagobot';

function formatUptime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(' ');
}

export const aboutCommand: CommandModule = {
  data: new SlashCommandBuilder()
    .setName('about')
    .setDescription('Show Calagobot by Caloptreyx version, runtime stats, and OIDC status'),

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      await deferOnce(interaction, false);

      const uptimeSec = Math.max(0, Math.floor((Date.now() - ctx.startedAt) / 1000));
      const ping = Math.max(0, Math.round(ctx.client.ws.ping));
      const guilds = ctx.client.guilds.cache.size;
      const panelUrl = await resolvePanelUrlForInteraction(interaction, ctx);
      const avatarUrl = ctx.client.user?.displayAvatarURL({ size: 256 });

      const headerLines = [
        `## ${UI_ICONS.info} ${tr('help.aboutTitle')}`,
        tr('help.aboutDesc'),
        `-# v${BRANDING.version} · Made by ${BRANDING.author}`,
      ].join('\n');

      const container = createCardContainer(BRANDING.colors.primary);

      if (avatarUrl) {
        container.addSectionComponents(
          new SectionBuilder()
            .addTextDisplayComponents((t) => t.setContent(headerLines))
            .setThumbnailAccessory(
              new ThumbnailBuilder().setURL(avatarUrl).setDescription(BRANDING.name),
            ),
        );
      } else {
        container.addTextDisplayComponents((t) => t.setContent(headerLines));
      }

      container
        .addSeparatorComponents((s) =>
          s.setDivider(true).setSpacing(SeparatorSpacingSize.Small),
        )
        .addTextDisplayComponents((t) =>
          t.setContent(
            [
              `${UI_ICONS.stats} **${tr('help.aboutStatus')}**`,
              `╰ Ping ${code(`${ping}ms`)} · Uptime ${code(formatUptime(uptimeSec))} · Servers ${code(String(guilds))} · Languages ${code(String(SUPPORTED_LOCALES.length))}`,
              '',
              `${UI_ICONS.login} **${tr('help.aboutGettingStarted')}**`,
              `╰ ${tr('help.aboutGettingStartedText')}`,
            ].join('\n'),
          ),
        )
        .addSeparatorComponents((s) =>
          s.setDivider(true).setSpacing(SeparatorSpacingSize.Small),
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

      addCardFooter(container, tr, '/help • /language');

      await sendV2Response(interaction, buildV2Payload([container], { ephemeral: false }));
    });
  },
};
