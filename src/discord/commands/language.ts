import {
  ActionRowBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type AnySelectMenuInteraction,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { BRANDING } from '../../config/branding.js';
import {
  LOCALE_BY_CODE,
  SUPPORTED_LOCALES,
  getTranslator,
  isSupportedLocale,
  normalizeLocaleCode,
  type LocaleMetadata,
} from '../../i18n/index.js';
import {
  autocompleteLocales,
  getTranslatorForInteraction,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import {
  addCardFooter,
  buildErrorCard,
  buildSuccessCard,
  buildV2Payload,
  createCardContainer,
} from '../ui/v2.js';
import { runCommand } from './_shared.js';

const FEATURED_LOCALES = [
  'en',
  'hi-Latn',
  'ar',
  'es-ES',
  'fr',
  'de',
  'pt-BR',
  'ru',
  'ja',
  'zh-TW',
  'tr',
  'pl',
  'nl',
  'it',
  'vi',
  'th',
  'uk',
  'en-PT',
] as const;

function formatLocaleDisplayName(meta: LocaleMetadata): string {
  return meta.nativeName === meta.englishName
    ? meta.nativeName
    : `${meta.nativeName} (${meta.englishName})`;
}

export const languageCommand: CommandModule = {
  customIdNamespaces: ['lang'],
  data: new SlashCommandBuilder()
    .setName('language')
    .setDescription('Change your preferred Calagobot language (37 locales incl. Hinglish)')
    .addStringOption((opt) =>
      opt
        .setName('locale')
        .setDescription('Target language (type to search all 37 locales)')
        .setAutocomplete(true),
    ),

  async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    await autocompleteLocales(interaction);
  },

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const requested = interaction.options.getString('locale');
      if (requested) {
        const normalized = normalizeLocaleCode(requested);
        if (!normalized || !isSupportedLocale(normalized)) {
          await sendV2Response(
            interaction,
            buildErrorCard(
              tr,
              tr('language.title'),
              tr('language.invalid', { code: requested }),
              true,
            ),
          );
          return;
        }
        await ctx.repos.preferences.setLocale(interaction.user.id, normalized);
        const nextTr = getTranslator(normalized);
        const meta = LOCALE_BY_CODE[normalized];
        await sendV2Response(
          interaction,
          buildSuccessCard(
            nextTr,
            nextTr('language.title'),
            nextTr('language.updated', {
              language: formatLocaleDisplayName(meta),
              code: meta.code,
            }),
            { ephemeral: true },
          ),
        );
        return;
      }

      const currentMeta = LOCALE_BY_CODE[tr.locale];
      const container = createCardContainer(BRANDING.colors.primary)
        .addTextDisplayComponents((t) =>
          t.setContent(
            `## ${tr('language.title')}\n` +
              `${tr('language.current', { language: formatLocaleDisplayName(currentMeta), code: currentMeta.code })}\n\n` +
              `${tr('language.listHint')}`,
          ),
        )
        .addActionRowComponents(
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(encodeCustomId('lang', 'pick'))
              .setPlaceholder(`${currentMeta.nativeName} (${currentMeta.code})`)
              .addOptions(
                FEATURED_LOCALES.map((code) => {
                  const meta = LOCALE_BY_CODE[code];
                  return new StringSelectMenuOptionBuilder()
                    .setLabel(`${meta.nativeName} (${meta.code})`)
                    .setDescription(meta.englishName)
                    .setValue(meta.code)
                    .setDefault(meta.code === tr.locale);
                }),
              ),
          ),
        );

      addCardFooter(container, tr, `${SUPPORTED_LOCALES.length} locales`);
      await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
    });
  },

  async handleSelect(
    interaction: AnySelectMenuInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (!interaction.isStringSelectMenu() || decoded.action !== 'pick') return;
    const selected = interaction.values[0];
    if (!selected || !isSupportedLocale(selected)) return;

    await ctx.repos.preferences.setLocale(interaction.user.id, selected);
    const nextTr = getTranslator(selected);
    const meta = LOCALE_BY_CODE[selected];
    const card = buildSuccessCard(
      nextTr,
      nextTr('language.title'),
      nextTr('language.updated', {
        language: formatLocaleDisplayName(meta),
        code: meta.code,
      }),
      { ephemeral: true },
    );
    await interaction.update({
      components: card.components,
    } as Parameters<AnySelectMenuInteraction['update']>[0]);
  },
};
