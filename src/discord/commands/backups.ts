import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  CheckboxBuilder,
  LabelBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type AnySelectMenuInteraction,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import type { StreamableArchiveFormat } from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import { truncateForDiscord } from '../../i18n/discord-localizations.js';
import { autocompleteServers, sendV2Response, type BotContext } from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import {
  buildNoticeCard,
  buildSuccessCard,
  buildV2Payload,
  createCardContainer,
  UI_ICONS,
} from '../ui/v2.js';
import {
  audit,
  code,
  deferOnce,
  discordTimestamp,
  mb,
  requiredServerOption,
  runCommand,
  withServerAccess,
} from './_shared.js';

export const backupsCommand: CommandModule = {
  customIdNamespaces: ['bkp'],
  data: new SlashCommandBuilder()
    .setName('backups')
    .setDescription('Create, lock, download, restore & manage Calagopus server backups')
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('List server backups and usage')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addIntegerOption((o) => o.setName('page').setDescription('Page number').setMinValue(1)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Create a new server backup')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('name').setDescription('Backup name'))
        .addStringOption((o) =>
          o.setName('ignored_files').setDescription('Comma-separated ignored paths/globs'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('restore')
        .setDescription('Restore a backup with Modal V2 options')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('backup').setDescription('Backup UUID').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('lock')
        .setDescription('Lock or unlock a backup against deletion')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('backup').setDescription('Backup UUID').setRequired(true))
        .addBooleanOption((o) => o.setName('locked').setDescription('Locked state').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('download')
        .setDescription('Get a signed download URL for a backup')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('backup').setDescription('Backup UUID').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('format')
            .setDescription('Archive format for streaming backups')
            .addChoices({ name: 'tar.gz', value: 'tar_gz' }, { name: 'zip', value: 'zip' }),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('delete')
        .setDescription('Delete a server backup')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('backup').setDescription('Backup UUID').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('groups')
        .setDescription('List backup groups and retention policies')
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
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'backups.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const pageNum = interaction.options.getInteger('page') ?? 1;
        const [page, usage] = await Promise.all([
          srv.access.client.backups.list(srv.server.uuid, { page: pageNum, perPage: 10 }),
          srv.access.client.backups.getUsage(srv.server.uuid).catch(() => null),
        ]);
        const lines =
          page.data.length === 0
            ? tr('backups.listEmpty')
            : page.data
                .map(
                  (b) =>
                    `• **${b.name}**${b.is_locked ? ' 🔒 (locked)' : ''}${b.is_successful ? '' : ' · pending'} — ${mb(b.bytes)} · ${code(b.uuid.slice(0, 8))} · ${discordTimestamp(b.created)}`,
                )
                .join('\n');

        const container = createCardContainer(BRANDING.colors.primary)
          .addTextDisplayComponents((t) =>
            t.setContent(
              `## ${tr('backups.listTitle', { server: srv.server.name })}\n` +
                (usage ? `**Total Usage:** ${code(mb(usage.server + usage.database_instance))}\n\n` : '') +
                lines,
            ),
          )
          .addActionRowComponents(
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setCustomId(encodeCustomId('bkp', 'create', srv.server.uuid))
                .setLabel('Create Backup')
                .setStyle(ButtonStyle.Primary),
            ),
          );
        if (page.data.length > 0) {
          container.addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('bkp', 'sel', srv.server.uuid))
                .setPlaceholder('Select backup for actions...')
                .addOptions(
                  page.data.slice(0, 25).map((b) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(`${b.name}${b.is_locked ? ' [Locked]' : ''}`.slice(0, 100))
                      .setDescription(`${mb(b.bytes)} • ${b.uuid}`)
                      .setValue(b.uuid),
                  ),
                ),
            ),
          );
        }
        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'create') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'backups.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const name = interaction.options.getString('name') ?? undefined;
        const ignored =
          interaction.options
            .getString('ignored_files')
            ?.split(',')
            .map((s) => s.trim())
            .filter(Boolean) ?? [];
        const bkp = await srv.access.client.backups.create(srv.server.uuid, {
          name,
          ignored_files: ignored,
        });
        await audit(ctx, interaction, 'backups.create', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { backupUuid: bkp.uuid, name: bkp.name },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('backups.listTitle', { server: srv.server.name }),
            `${tr('backups.created', { name: bkp.name, server: srv.server.name })} (${code(bkp.uuid)})`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'restore') {
        const backupUuid = interaction.options.getString('backup', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'backups.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('bkp', 'restmodal', srv.server.uuid, backupUuid))
          .setTitle(truncateForDiscord(tr('backups.restoreModalTitle'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(tr('backups.restoreTruncate'), 45))
              .setCheckboxComponent(new CheckboxBuilder().setCustomId('truncate').setDefault(false)),
            new LabelBuilder()
              .setLabel(truncateForDiscord(tr('backups.restoreStartup'), 45))
              .setCheckboxComponent(new CheckboxBuilder().setCustomId('startup').setDefault(false)),
          );
        await interaction.showModal(modal);
        return;
      }

      if (sub === 'lock') {
        await deferOnce(interaction, true);
        const backupUuid = interaction.options.getString('backup', true);
        const locked = interaction.options.getBoolean('locked', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'backups.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        await srv.access.client.backups.update(srv.server.uuid, backupUuid, { locked });
        await audit(ctx, interaction, 'backups.lock', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { backupUuid, locked },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('backups.listTitle', { server: srv.server.name }),
            locked
              ? tr('backups.locked', { name: backupUuid.slice(0, 8) })
              : tr('backups.unlocked', { name: backupUuid.slice(0, 8) }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'download') {
        await deferOnce(interaction, true);
        const backupUuid = interaction.options.getString('backup', true);
        const format =
          (interaction.options.getString('format') as StreamableArchiveFormat | null) ?? 'tar_gz';
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'backups.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const url = await srv.access.client.backups.getDownloadUrl(
          srv.server.uuid,
          backupUuid,
          format,
        );
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('backups.listTitle', { server: srv.server.name }),
            body: `${tr('backups.downloadReady', { name: backupUuid.slice(0, 8) })}\n${code(backupUuid)}`,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
            buttons: [
              new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Download').setURL(url),
            ],
          }),
        );
        return;
      }

      if (sub === 'delete') {
        await deferOnce(interaction, true);
        const backupUuid = interaction.options.getString('backup', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'backups.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        await srv.access.client.backups.delete(srv.server.uuid, backupUuid);
        await audit(ctx, interaction, 'backups.delete', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { backupUuid },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('backups.listTitle', { server: srv.server.name }),
            tr('backups.deleted', { name: backupUuid.slice(0, 8) }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'groups') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'backups.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const groups = await srv.access.client.backups.listGroups(srv.server.uuid);
        const body =
          groups.length === 0
            ? tr('common.none')
            : groups
                .map(
                  (g) =>
                    `• **${g.name}** — ${g.total_backups} backups (${g.usable_unlocked_backups} unlocked)`,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('backups.groupsTitle', { server: srv.server.name }),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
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
      const serverUuid = decoded.args[0];
      const backupUuid = decoded.args[1];
      if (!serverUuid) return;

      if (decoded.action === 'create') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'backups.manage', serverUuid);
        if (!srv) return;
        const bkp = await srv.access.client.backups.create(serverUuid, {});
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('backups.listTitle', { server: srv.server.name }),
            `${tr('backups.created', { name: bkp.name, server: srv.server.name })} (${code(bkp.uuid)})`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (!backupUuid) return;

      if (decoded.action === 'dl') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'backups.read', serverUuid);
        if (!srv) return;
        const url = await srv.access.client.backups.getDownloadUrl(serverUuid, backupUuid, 'tar_gz');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('backups.listTitle', { server: srv.server.name }),
            body: `${tr('backups.downloadReady', { name: backupUuid.slice(0, 8) })}\n${code(backupUuid)}`,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
            buttons: [
              new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Download').setURL(url),
            ],
          }),
        );
        return;
      }

      if (decoded.action === 'lock' || decoded.action === 'unlock') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'backups.manage', serverUuid);
        if (!srv) return;
        const locked = decoded.action === 'lock';
        await srv.access.client.backups.update(serverUuid, backupUuid, { locked });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('backups.listTitle', { server: srv.server.name }),
            locked
              ? tr('backups.locked', { name: backupUuid.slice(0, 8) })
              : tr('backups.unlocked', { name: backupUuid.slice(0, 8) }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'rest') {
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('bkp', 'restmodal', serverUuid, backupUuid))
          .setTitle(truncateForDiscord(tr('backups.restoreModalTitle'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(tr('backups.restoreTruncate'), 45))
              .setCheckboxComponent(new CheckboxBuilder().setCustomId('truncate').setDefault(false)),
            new LabelBuilder()
              .setLabel(truncateForDiscord(tr('backups.restoreStartup'), 45))
              .setCheckboxComponent(new CheckboxBuilder().setCustomId('startup').setDefault(false)),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'del') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'backups.manage', serverUuid);
        if (!srv) return;
        await srv.access.client.backups.delete(serverUuid, backupUuid);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('backups.listTitle', { server: srv.server.name }),
            tr('backups.deleted', { name: backupUuid.slice(0, 8) }),
            { ephemeral: true },
          ),
        );
      }
    });
  },

  async handleSelect(
    interaction: AnySelectMenuInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (!interaction.isStringSelectMenu() || decoded.action !== 'sel') return;
    await runCommand(interaction, ctx, async (tr) => {
      const serverUuid = decoded.args[0];
      const backupUuid = interaction.values[0];
      if (!serverUuid || !backupUuid) return;
      await deferOnce(interaction, true);
      const srv = await withServerAccess(interaction, ctx, tr, 'backups.read', serverUuid);
      if (!srv) return;
      const bkp = await srv.access.client.backups.get(serverUuid, backupUuid);
      await sendV2Response(
        interaction,
        buildNoticeCard({
          title: bkp.name,
          body:
            `**UUID:** ${code(bkp.uuid)}\n` +
            `**Size:** ${code(mb(bkp.bytes))} · **Files:** \`${bkp.files}\`\n` +
            `**Locked:** ${bkp.is_locked ? tr('common.yes') : tr('common.no')}`,
          accentColor: BRANDING.colors.primary,
          tr,
          ephemeral: true,
          buttons: [
            new ButtonBuilder()
              .setCustomId(encodeCustomId('bkp', 'dl', serverUuid, backupUuid))
              .setLabel('Download')
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setCustomId(encodeCustomId('bkp', bkp.is_locked ? 'unlock' : 'lock', serverUuid, backupUuid))
              .setLabel(bkp.is_locked ? 'Unlock' : 'Lock')
              .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
              .setCustomId(encodeCustomId('bkp', 'rest', serverUuid, backupUuid))
              .setLabel('Restore')
              .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
              .setCustomId(encodeCustomId('bkp', 'del', serverUuid, backupUuid))
              .setLabel('Delete')
              .setEmoji(UI_ICONS.trash)
              .setStyle(ButtonStyle.Danger)
              .setDisabled(bkp.is_locked),
          ],
        }),
      );
    });
  },

  async handleModal(
    interaction: ModalSubmitInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (decoded.action !== 'restmodal') return;
    await runCommand(interaction, ctx, async (tr) => {
      const serverUuid = decoded.args[0];
      const backupUuid = decoded.args[1];
      if (!serverUuid || !backupUuid) return;
      await deferOnce(interaction, true);
      const srv = await withServerAccess(interaction, ctx, tr, 'backups.manage', serverUuid);
      if (!srv) return;
      const truncateDirectory = interaction.fields.getCheckbox('truncate');
      const restoreStartup = interaction.fields.getCheckbox('startup');
      await srv.access.client.backups.restore(serverUuid, backupUuid, {
        truncate_directory: truncateDirectory,
        restore_startup: restoreStartup,
      });
      await audit(ctx, interaction, 'backups.restore', {
        panelUrl: srv.access.panelUrl,
        serverUuid,
        details: { backupUuid, truncateDirectory, restoreStartup },
      });
      await sendV2Response(
        interaction,
        buildSuccessCard(
          tr,
          tr('backups.listTitle', { server: srv.server.name }),
          tr('backups.restored', { name: backupUuid.slice(0, 8), server: srv.server.name }),
          { ephemeral: true },
        ),
      );
    });
  },
};
