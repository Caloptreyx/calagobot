import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  FileUploadBuilder,
  LabelBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import type { CalagopusClient, DirectoryEntry } from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import { truncateForDiscord } from '../../i18n/discord-localizations.js';
import type { Translator } from '../../i18n/index.js';
import { autocompleteServers, sendV2Response, type BotContext } from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import {
  buildErrorCard,
  buildNoticeCard,
  buildSuccessCard,
  buildV2Payload,
  createCardContainer,
  truncateTextDisplay,
  UI_ICONS,
  type V2MessagePayload,
} from '../ui/v2.js';
import {
  TokenStore,
  audit,
  code,
  deferOnce,
  mb,
  pngAttachment,
  requiredServerOption,
  runCommand,
  textAttachment,
  withServerAccess,
} from './_shared.js';

interface FileNavState {
  serverUuid: string;
  directory: string;
  page: number;
  selectedFile?: string;
}

const navTokens = new TokenStore<FileNavState>(30 * 60 * 1000);

function normalizeDir(dir: string | null | undefined): string {
  const cleaned = (dir ?? '/').trim().replace(/\/+/g, '/');
  if (!cleaned.startsWith('/')) return `/${cleaned}`;
  return cleaned.length > 1 && cleaned.endsWith('/') ? cleaned.slice(0, -1) : cleaned;
}

function joinPath(dir: string, name: string): string {
  const base = normalizeDir(dir);
  return base === '/' ? `/${name}` : `${base}/${name}`;
}

function parentDir(dir: string): string {
  const clean = normalizeDir(dir);
  if (clean === '/') return '/';
  const idx = clean.lastIndexOf('/');
  return idx <= 0 ? '/' : clean.slice(0, idx);
}

async function renderBrowsePayload(
  client: CalagopusClient,
  tr: Translator,
  serverUuid: string,
  serverName: string,
  directory: string,
  pageNum: number,
  ephemeral = true,
): Promise<V2MessagePayload> {
  const dir = normalizeDir(directory);
  const res = await client.files.list(serverUuid, dir, pageNum, 15, 'name_asc');
  const entries = res.entries.data;
  const totalPages = Math.max(1, Math.ceil(res.entries.total / res.entries.per_page));

  const lines =
    entries.length === 0
      ? tr('files.emptyDir')
      : entries
          .map(
            (e) =>
              `${e.directory ? '📁' : e.symlink ? '🔗' : '📄'} ${code(e.name)} — ${e.directory ? 'DIR' : mb(e.size)}`,
          )
          .join('\n');

  const navToken = navTokens.put({ serverUuid, directory: dir, page: res.entries.page });

  const container = createCardContainer(BRANDING.colors.primary)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${tr('files.browseTitle', { server: serverName, path: dir })}\n` +
          `-# ${tr('common.pageOf', { page: res.entries.page, total: totalPages })}\n\n` +
          truncateTextDisplay(lines, 2800),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId('file', 'up', navToken))
          .setLabel(tr('files.upButton'))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(dir === '/'),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('file', 'prev', navToken))
          .setLabel(tr('common.previous'))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(res.entries.page <= 1),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('file', 'next', navToken))
          .setLabel(tr('common.next'))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(res.entries.page >= totalPages),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('file', 'upmodal', navToken))
          .setLabel(tr('files.uploadButton'))
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId('file', 'mkdir', navToken))
          .setLabel(tr('files.newFolderButton'))
          .setStyle(ButtonStyle.Secondary),
      ),
    );

  if (entries.length > 0) {
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(encodeCustomId('file', 'open', navToken))
          .setPlaceholder(tr('files.browsePlaceholder'))
          .addOptions(
            entries.slice(0, 25).map((e: DirectoryEntry) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`${e.directory ? '📁 ' : '📄 '}${e.name}`.slice(0, 100))
                .setDescription(e.directory ? 'Directory' : `${mb(e.size)} • ${e.mime}`.slice(0, 100))
                .setValue(e.name.slice(0, 100)),
            ),
          ),
      ),
    );
  }

  return buildV2Payload([container], { ephemeral });
}

export const filesCommand: CommandModule = {
  customIdNamespaces: ['file'],
  data: new SlashCommandBuilder()
    .setName('files')
    .setDescription('Browse, read, edit, upload, search & analyze Calagopus server files')
    .addSubcommand((sub) =>
      sub
        .setName('browse')
        .setDescription('Interactive Components V2 file manager')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('directory').setDescription('Directory path (default: /)'))
        .addIntegerOption((o) => o.setName('page').setDescription('Page number').setMinValue(1)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('read')
        .setDescription('Read a file from the server')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('path').setDescription('File path').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('edit')
        .setDescription('Edit a text/config file directly inside a Modal V2')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('path').setDescription('File path').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('upload')
        .setDescription('Upload a file directly to the server via Modal V2 FileUpload')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('directory').setDescription('Target directory (default: /)')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('search')
        .setDescription('Search files by name or content')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('query').setDescription('Search pattern or text').setRequired(true))
        .addStringOption((o) => o.setName('directory').setDescription('Root directory (default: /)'))
        .addBooleanOption((o) => o.setName('content').setDescription('Search inside file contents')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('trash')
        .setDescription('View, restore, or empty the server trash bin')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('revisions')
        .setDescription('View file revision history')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('path').setDescription('File path').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('disk-usage')
        .setDescription('Render a Disk & Trash Breakdown PNG card')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('directory').setDescription('Directory (default: /)')),
    ),

  async autocomplete(interaction: AutocompleteInteraction, ctx: BotContext): Promise<void> {
    await autocompleteServers(interaction, ctx);
  },

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const sub = interaction.options.getSubcommand(true);

      if (sub === 'browse') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const dir = interaction.options.getString('directory') ?? '/';
        const page = interaction.options.getInteger('page') ?? 1;
        await sendV2Response(
          interaction,
          await renderBrowsePayload(srv.access.client, tr, srv.server.uuid, srv.server.name, dir, page),
        );
        return;
      }

      if (sub === 'read') {
        await deferOnce(interaction, true);
        const path = interaction.options.getString('path', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const content = await srv.access.client.files.getContents(srv.server.uuid, path);
        const fileName = path.split('/').pop() || 'file.txt';
        const tok = navTokens.put({ serverUuid: srv.server.uuid, directory: path, page: 1, selectedFile: path });
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('files.readTitle', { path }),
            body: `\`\`\`\n${truncateTextDisplay(content.replace(/```/g, '`\u200b``'), 2600)}\n\`\`\``,
            accentColor: BRANDING.colors.primary,
            tr,
            fileAttachmentName: fileName,
            files: [textAttachment(content, fileName)],
            ephemeral: true,
            buttons: [
              new ButtonBuilder()
                .setCustomId(encodeCustomId('file', 'editbtn', tok))
                .setLabel(tr('files.editButton'))
                .setStyle(ButtonStyle.Primary),
            ],
          }),
        );
        return;
      }

      if (sub === 'edit') {
        const path = interaction.options.getString('path', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.write',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const existing = await srv.access.client.files.getContents(srv.server.uuid, path).catch(() => '');
        if (existing.length > 4000) {
          await sendV2Response(
            interaction,
            buildErrorCard(
              tr,
              tr('common.errorTitle'),
              tr('files.tooLarge', { path, size: mb(Buffer.byteLength(existing, 'utf8')) }),
              true,
            ),
          );
          return;
        }
        const tok = navTokens.put({ serverUuid: srv.server.uuid, directory: path, page: 1, selectedFile: path });
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('file', 'editmodal', tok))
          .setTitle(truncateForDiscord(tr('files.editModalTitle'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(`${tr('files.editContentLabel')} (${path})`, 45))
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('content')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(existing)
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (sub === 'upload') {
        const dir = normalizeDir(interaction.options.getString('directory') ?? '/');
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.write',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const tok = navTokens.put({ serverUuid: srv.server.uuid, directory: dir, page: 1 });
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('file', 'upSubmit', tok))
          .setTitle(truncateForDiscord(tr('files.uploadModalTitle'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(`${tr('files.uploadLabel')} → ${dir}`, 45))
              .setFileUploadComponent(
                new FileUploadBuilder().setCustomId('upload_file').setMaxValues(1).setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (sub === 'search') {
        await deferOnce(interaction, true);
        const query = interaction.options.getString('query', true);
        const dir = normalizeDir(interaction.options.getString('directory') ?? '/');
        const searchContent = interaction.options.getBoolean('content') ?? false;
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;

        const res = await srv.access.client.files.search(srv.server.uuid, {
          root: dir,
          ...(searchContent
            ? {
                content_filter: {
                  query,
                  max_search_size: 2 * 1024 * 1024,
                  include_unmatched: false,
                  case_insensitive: true,
                },
              }
            : {
                path_filter: {
                  include: [`*${query}*`],
                  exclude: [],
                  case_insensitive: true,
                },
              }),
        });

        const lines =
          res.entries.length === 0
            ? tr('files.searchEmpty', { query })
            : res.entries
                .slice(0, 20)
                .map((e) => `${e.directory ? '📁' : '📄'} ${code(e.name)} (${mb(e.size)})`)
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: `${tr('files.searchTitle', { server: srv.server.name })} — ${code(query)}`,
            body: lines,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'trash') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const page = await srv.access.client.files.listTrash(srv.server.uuid, 1, 15);
        const trashTitle = tr('files.trashTitle', { server: srv.server.name });
        if (page.data.length === 0) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: trashTitle,
              body: tr('files.trashEmpty'),
              accentColor: BRANDING.colors.muted,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        const tok = navTokens.put({ serverUuid: srv.server.uuid, directory: '/', page: 1 });
        const container = createCardContainer(BRANDING.colors.warning)
          .addTextDisplayComponents((t) =>
            t.setContent(
              `## ${trashTitle}\n` +
                page.data
                  .map((e) => {
                    const entryPath =
                      e.path === e.name || e.path.endsWith(`/${e.name}`)
                        ? e.path
                        : `${e.path.replace(/\/+$/, '')}/${e.name}`;
                    return `• ${code(entryPath)} (${mb(e.size)})`;
                  })
                  .join('\n'),
            ),
          )
          .addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('file', 'resttrash', tok))
                .setPlaceholder(tr('files.restoreTrashPlaceholder'))
                .addOptions(
                  page.data.slice(0, 25).map((e) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(e.name.slice(0, 100))
                      .setDescription(`${e.path} (${mb(e.size)})`.slice(0, 100))
                      .setValue(e.uuid),
                  ),
                ),
            ),
          )
          .addActionRowComponents(
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setCustomId(encodeCustomId('file', 'emptytrash', tok))
                .setLabel(tr('files.emptyTrashButton'))
                .setEmoji(UI_ICONS.trash)
                .setStyle(ButtonStyle.Danger),
            ),
          );
        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'revisions') {
        await deferOnce(interaction, true);
        const path = interaction.options.getString('path', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const revs = await srv.access.client.files.getRevisions(srv.server.uuid, path);
        const body =
          revs.length === 0
            ? tr('common.none')
            : revs
                .slice(0, 15)
                .map(
                  (r) =>
                    `• Rev #${r.id} — ${mb(r.size)} · ${r.user?.username ?? 'System'}${r.is_snapshot ? ' `[Snapshot]`' : ''}`,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('files.revisionsTitle', { path }),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'disk-usage') {
        await deferOnce(interaction, false);
        const dir = normalizeDir(interaction.options.getString('directory') ?? '/');
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'files.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const [sizes, resources, largest] = await Promise.all([
          srv.access.client.files.getDirectorySizes(srv.server.uuid, dir, 2),
          srv.access.client.servers.getResources(srv.server.uuid),
          srv.access.client.files.getLargestDirectories(srv.server.uuid, dir).catch(() => []),
        ]);

        const rawChildren =
          sizes.children.length > 0
            ? sizes.children.map((c) => ({ name: c.name, sizeBytes: c.size, isDirectory: true }))
            : largest.map((e) => ({ name: e.name, sizeBytes: e.size, isDirectory: e.directory }));

        const png = await ctx.render.renderDiskUsage({
          serverName: srv.server.name,
          serverId: srv.server.uuid_short,
          path: dir,
          usedBytes: resources.disk_bytes || sizes.size,
          limitBytes: srv.server.limits.disk * 1024 * 1024,
          trashBytes: resources.trash_bytes ?? 0,
          entries: rawChildren.sort((a, b) => b.sizeBytes - a.sizeBytes).slice(0, 8),
          rtl: tr.rtl,
          labels: {
            title: tr('render.diskBreakdown'),
            trash: tr('render.trashSize'),
          },
        });

        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('files.diskUsageTitle', { server: srv.server.name }),
            body: `**Path:** ${code(dir)} · **Used:** ${code(mb(resources.disk_bytes || sizes.size))}`,
            accentColor: BRANDING.colors.primary,
            tr,
            imageAttachmentName: 'disk.png',
            files: [pngAttachment(png, 'disk.png')],
            clearAttachments: true,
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
      const tok = decoded.args[0];
      const state = tok ? navTokens.get(tok) : null;
      if (!state) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('common.errorTitle'), 'Navigation session expired. Re-run `/files browse`.', true),
        );
        return;
      }

      if (decoded.action === 'up' || decoded.action === 'prev' || decoded.action === 'next') {
        await interaction.deferUpdate();
        const srv = await withServerAccess(interaction, ctx, tr, 'files.read', state.serverUuid);
        if (!srv) return;
        const nextDir = decoded.action === 'up' ? parentDir(state.directory) : state.directory;
        const nextPage =
          decoded.action === 'up'
            ? 1
            : decoded.action === 'prev'
              ? Math.max(1, state.page - 1)
              : state.page + 1;
        const payload = await renderBrowsePayload(
          srv.access.client,
          tr,
          srv.server.uuid,
          srv.server.name,
          nextDir,
          nextPage,
          true,
        );
        await interaction.editReply({
          components: payload.components,
        } as Parameters<ButtonInteraction['editReply']>[0]);
        return;
      }

      if (decoded.action === 'upmodal') {
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('file', 'upSubmit', tok!))
          .setTitle(truncateForDiscord(tr('files.uploadModalTitle'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(`${tr('files.uploadLabel')} → ${state.directory}`, 45))
              .setFileUploadComponent(
                new FileUploadBuilder().setCustomId('upload_file').setMaxValues(1).setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'mkdir') {
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('file', 'mkdirmodal', tok!))
          .setTitle('Create Directory')
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(`Folder name inside ${state.directory}`, 45))
              .setTextInputComponent(
                new TextInputBuilder().setCustomId('name').setStyle(TextInputStyle.Short).setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'editbtn' && state.selectedFile) {
        const srv = await withServerAccess(interaction, ctx, tr, 'files.write', state.serverUuid);
        if (!srv) return;
        const existing = await srv.access.client.files
          .getContents(srv.server.uuid, state.selectedFile)
          .catch(() => '');
        if (existing.length > 4000) {
          await sendV2Response(
            interaction,
            buildErrorCard(
              tr,
              tr('common.errorTitle'),
              tr('files.tooLarge', {
                path: state.selectedFile,
                size: mb(Buffer.byteLength(existing, 'utf8')),
              }),
              true,
            ),
          );
          return;
        }
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('file', 'editmodal', tok!))
          .setTitle(truncateForDiscord(tr('files.editModalTitle'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(truncateForDiscord(state.selectedFile, 45))
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('content')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(existing)
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
        return;
      }

      if (decoded.action === 'dlbtn' && state.selectedFile) {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'files.read', state.serverUuid);
        if (!srv) return;
        const dir = parentDir(state.selectedFile);
        const name = state.selectedFile.split('/').pop() ?? state.selectedFile;
        const url = await srv.access.client.files.getDownloadUrl(srv.server.uuid, dir, [name], false);
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('files.readTitle', { path: state.selectedFile }),
            body: tr('files.downloadReady', { path: state.selectedFile }),
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
            buttons: [
              new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(tr('files.downloadButton')).setURL(url),
            ],
          }),
        );
        return;
      }

      if (decoded.action === 'delbtn' && state.selectedFile) {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'files.write', state.serverUuid);
        if (!srv) return;
        const dir = parentDir(state.selectedFile);
        const name = state.selectedFile.split('/').pop() ?? state.selectedFile;
        await srv.access.client.files.delete(srv.server.uuid, dir, [name], false);
        await audit(ctx, interaction, 'files.delete', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { path: state.selectedFile },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('files.browseTitle', { server: srv.server.name, path: dir }),
            tr('files.deletedSuccess', { path: state.selectedFile, server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'emptytrash') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'files.write', state.serverUuid);
        if (!srv) return;
        const res = await srv.access.client.files.emptyTrash(srv.server.uuid);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('files.trashTitle', { server: srv.server.name }),
            `${tr('files.trashEmpty')} (${res.deleted})`,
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
    if (!interaction.isStringSelectMenu()) return;
    await runCommand(interaction, ctx, async (tr) => {
      const tok = decoded.args[0];
      const state = tok ? navTokens.get(tok) : null;
      const val = interaction.values[0];
      if (!state || !val) return;

      if (decoded.action === 'resttrash') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'files.write', state.serverUuid);
        if (!srv) return;
        await srv.access.client.files.restoreTrash(srv.server.uuid, [{ uuid: val, path: '/' }], false);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('files.trashTitle', { server: srv.server.name }),
            tr('files.trashRestored', { path: val.slice(0, 8) }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'open') {
        await interaction.deferUpdate();
        const srv = await withServerAccess(interaction, ctx, tr, 'files.read', state.serverUuid);
        if (!srv) return;
        const list = await srv.access.client.files.list(
          srv.server.uuid,
          state.directory,
          state.page,
          15,
          'name_asc',
        );
        const entry = list.entries.data.find((e) => e.name === val);
        const fullPath = joinPath(state.directory, val);
        if (entry?.directory) {
          const payload = await renderBrowsePayload(
            srv.access.client,
            tr,
            srv.server.uuid,
            srv.server.name,
            fullPath,
            1,
            true,
          );
          await interaction.editReply({
            components: payload.components,
          } as Parameters<AnySelectMenuInteraction['editReply']>[0]);
          return;
        }

        const fileTok = navTokens.put({
          serverUuid: srv.server.uuid,
          directory: state.directory,
          page: state.page,
          selectedFile: fullPath,
        });
        const preview = await srv.access.client.files
          .getContents(srv.server.uuid, fullPath)
          .catch(() => '');
        const card = buildNoticeCard({
          title: tr('files.readTitle', { path: fullPath }),
          body: preview
            ? `\`\`\`\n${truncateTextDisplay(preview.replace(/```/g, '`\u200b``'), 2200)}\n\`\`\``
            : `*Binary or empty file (${mb(entry?.size ?? 0)})*`,
          accentColor: BRANDING.colors.primary,
          tr,
          ephemeral: true,
          buttons: [
            new ButtonBuilder()
              .setCustomId(encodeCustomId('file', 'editbtn', fileTok))
              .setLabel('Edit')
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setCustomId(encodeCustomId('file', 'dlbtn', fileTok))
              .setLabel('Download URL')
              .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
              .setCustomId(encodeCustomId('file', 'delbtn', fileTok))
              .setLabel('Delete')
              .setEmoji(UI_ICONS.trash)
              .setStyle(ButtonStyle.Danger),
          ],
        });
        await interaction.followUp(card as Parameters<AnySelectMenuInteraction['followUp']>[0]);
      }
    });
  },

  async handleModal(
    interaction: ModalSubmitInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const tok = decoded.args[0];
      const state = tok ? navTokens.get(tok) : null;
      if (!state) return;
      await deferOnce(interaction, true);
      const srv = await withServerAccess(interaction, ctx, tr, 'files.write', state.serverUuid);
      if (!srv) return;

      if (decoded.action === 'editmodal' && state.selectedFile) {
        const content = interaction.fields.getTextInputValue('content');
        await srv.access.client.files.write(srv.server.uuid, state.selectedFile, content);
        await audit(ctx, interaction, 'files.write', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { path: state.selectedFile },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('files.readTitle', { path: state.selectedFile }),
            tr('files.savedSuccess', { path: state.selectedFile, server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'mkdirmodal') {
        const name = interaction.fields.getTextInputValue('name').trim();
        await srv.access.client.files.createDirectory(srv.server.uuid, state.directory, name);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('files.browseTitle', { server: srv.server.name, path: state.directory }),
            `Created folder ${code(joinPath(state.directory, name))}.`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'upSubmit') {
        const files = interaction.fields.getUploadedFiles('upload_file', true);
        const attachment = files.first();
        if (!attachment) return;
        const downloaded = await fetch(attachment.url);
        if (!downloaded.ok) {
          throw new Error(`Failed to fetch Discord upload (${downloaded.status})`);
        }
        const buf = Buffer.from(await downloaded.arrayBuffer());
        const uploadUrl = await srv.access.client.files.getUploadUrl(srv.server.uuid);
        const targetUrl = new URL(uploadUrl);
        targetUrl.searchParams.set('directory', state.directory);

        const form = new FormData();
        form.append('files', new Blob([buf]), attachment.name);
        const uploadRes = await fetch(targetUrl.toString(), { method: 'POST', body: form });
        if (!uploadRes.ok) {
          throw new Error(`Wings upload failed with HTTP ${uploadRes.status}`);
        }
        await audit(ctx, interaction, 'files.upload', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { directory: state.directory, name: attachment.name, size: buf.length },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('files.uploadModalTitle'),
            tr('files.uploadedSuccess', {
              path: joinPath(state.directory, attachment.name),
              server: srv.server.name,
            }),
            { ephemeral: true },
          ),
        );
      }
    });
  },
};
