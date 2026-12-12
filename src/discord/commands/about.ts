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
} from '../ui/v2.js';
import { code, deferOnce, runCommand } from './_shared.js';

const GITHUB_REPO_URL = 'https://github.com/Caloptreyx/calagobot';
const TOTAL_COMMAND_GROUPS = 13;
const TOTAL_COMMAND_ACTIONS = 81;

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
      const activeConsoles = ctx.consoles.listAllSessions().length;
      const panelUrl = await resolvePanelUrlForInteraction(interaction, ctx);
      const avatarUrl = ctx.client.user?.displayAvatarURL({ size: 256 });

      const headerLines = [
        `## ${tr('help.aboutTitle')}`,
        tr('help.aboutDesc'),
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

      container.addTextDisplayComponents((t) =>
        t.setContent(
          [
            `**${tr('help.aboutStatus')}:** Version ${code(`v${BRANDING.version}`)} · Ping ${code(`${ping}ms`)} · ${tr('common.uptime')} ${code(formatUptime(uptimeSec))}`,
            `**Runtime:** Guilds ${code(String(guilds))} · Consoles ${code(String(activeConsoles))} · Command groups ${code(String(TOTAL_COMMAND_GROUPS))} (${code(String(TOTAL_COMMAND_ACTIONS))} actions) · Languages ${code(String(SUPPORTED_LOCALES.length))}`,
            `**${tr('help.aboutGettingStarted')}:** ${tr('help.aboutGettingStartedText')}`,
          ].join('\n'),
        ),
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

      addCardFooter(container, tr, `${tr('brand.madeBy')} · /help · /language`);

      await sendV2Response(interaction, buildV2Payload([container], { ephemeral: false }));
    });
  },
};
