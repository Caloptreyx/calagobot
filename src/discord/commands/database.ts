import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from 'discord.js';
import type { PowerAction, QueryValue } from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import { autocompleteServers, sendV2Response, type BotContext } from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import {
  buildErrorCard,
  buildNoticeCard,
  buildSuccessCard,
  truncateTextDisplay,
  UI_ICONS,
} from '../ui/v2.js';
import {
  audit,
  code,
  deferOnce,
  mb,
  requiredServerOption,
  runCommand,
  textAttachment,
  withServerAccess,
} from './_shared.js';

function formatQueryValue(v: QueryValue): string {
  if (v.type === 'null') return 'NULL';
  return v.value.slice(0, 32);
}

export const databaseCommand: CommandModule = {
  customIdNamespaces: ['db'],
  data: new SlashCommandBuilder()
    .setName('database')
    .setDescription('Manage Calagopus databases, dedicated DB instances & SQL Explorer')
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('List server databases')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addBooleanOption((o) =>
          o.setName('show_passwords').setDescription('Include database passwords (ephemeral)'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Create a new database on a server')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) => o.setName('name').setDescription('Database name').setRequired(true))
        .addStringOption((o) => o.setName('host_uuid').setDescription('Optional database host UUID')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('rotate-password')
        .setDescription('Rotate a database password')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o.setName('database').setDescription('Database UUID').setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('delete')
        .setDescription('Delete a database')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o.setName('database').setDescription('Database UUID').setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('instances')
        .setDescription('Manage Calagopus dedicated database instances')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('action')
            .setDescription('Action (default: list)')
            .addChoices(
              { name: 'List', value: 'list' },
              { name: 'Start', value: 'start' },
              { name: 'Restart', value: 'restart' },
              { name: 'Stop', value: 'stop' },
              { name: 'Logs', value: 'logs' },
            ),
        )
        .addStringOption((o) => o.setName('instance').setDescription('Instance UUID')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('explorer')
        .setDescription('Inspect database schema or execute a read-only SQL query')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o.setName('database').setDescription('Database UUID').setRequired(true),
        )
        .addStringOption((o) =>
          o.setName('query').setDescription('Optional read-only SQL query (omit to inspect schema)'),
        )
        .addStringOption((o) =>
          o.setName('instance').setDescription('Optional dedicated instance UUID'),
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
        const includePassword = interaction.options.getBoolean('show_passwords') ?? false;
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'databases.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const page = await srv.access.client.databases.list(srv.server.uuid, {
          page: 1,
          perPage: 15,
          includePassword,
        });
        const body =
          page.data.length === 0
            ? tr('database.listEmpty')
            : page.data
                .map(
                  (d) =>
                    `• **${d.name}** (${code(d.type)}) — ${code(`${d.host}:${d.port}`)} · User ${code(d.username)}` +
                    (d.password ? ` · Pass ||${d.password}||` : '') +
                    ` · ${code(d.uuid)}`,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('database.listTitle', { server: srv.server.name }),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'create') {
        await deferOnce(interaction, true);
        const name = interaction.options.getString('name', true);
        let hostUuid = interaction.options.getString('host_uuid');
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'databases.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        if (!hostUuid) {
          const hosts = await srv.access.client.databases.listHosts(srv.server.uuid);
          const available = hosts.find((h) => !h.maintenance_enabled) ?? hosts[0];
          if (!available) {
            await sendV2Response(
              interaction,
              buildErrorCard(tr, tr('common.errorTitle'), 'No database hosts available.', true),
            );
            return;
          }
          hostUuid = available.uuid;
        }
        const db = await srv.access.client.databases.create(srv.server.uuid, hostUuid, name);
        await audit(ctx, interaction, 'database.create', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { databaseUuid: db.uuid, name: db.name },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('database.listTitle', { server: srv.server.name }),
            `${tr('database.created', { name: db.name, server: srv.server.name })}\n**Host:** ${code(`${db.host}:${db.port}`)} · **User:** ${code(db.username)} · **Password:** ||${db.password ?? '—'}||`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'rotate-password') {
        await deferOnce(interaction, true);
        const dbUuid = interaction.options.getString('database', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'databases.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const nextPw = await srv.access.client.databases.rotatePassword(srv.server.uuid, dbUuid);
        await audit(ctx, interaction, 'database.rotate_password', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { databaseUuid: dbUuid },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('database.listTitle', { server: srv.server.name }),
            `${tr('database.passwordRotated', { name: dbUuid.slice(0, 8) })}\n**New Password:** ||${nextPw ?? '—'}||`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'delete') {
        await deferOnce(interaction, true);
        const dbUuid = interaction.options.getString('database', true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'databases.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        await srv.access.client.databases.delete(srv.server.uuid, dbUuid);
        await audit(ctx, interaction, 'database.delete', {
          panelUrl: srv.access.panelUrl,
          serverUuid: srv.server.uuid,
          details: { databaseUuid: dbUuid },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('database.listTitle', { server: srv.server.name }),
            tr('database.deleted', { name: dbUuid.slice(0, 8) }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'instances') {
        await deferOnce(interaction, true);
        const action = interaction.options.getString('action') ?? 'list';
        const instanceUuid = interaction.options.getString('instance');
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          action === 'list' || action === 'logs' ? 'databases.read' : 'databases.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;

        if (action === 'list' || !instanceUuid) {
          const page = await srv.access.client.databases.listInstances(srv.server.uuid, 1, 15);
          const body =
            page.data.length === 0
              ? tr('database.instancesEmpty')
              : page.data
                  .map(
                    (i) =>
                      `• **${i.name}** (${code(i.type)}) — ${i.memory}MB RAM / ${mb(i.disk * 1024 * 1024)} Disk · ${code(i.uuid)}`,
                  )
                  .join('\n');
          const first = page.data[0];
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: tr('database.instancesTitle', { server: srv.server.name }),
              body,
              accentColor: BRANDING.colors.primary,
              tr,
              ephemeral: true,
              buttons: first
                ? [
                    new ButtonBuilder()
                      .setCustomId(encodeCustomId('db', 'ipwr', srv.server.uuid, first.uuid, 'start'))
                      .setLabel(`${tr('server.powerStart')} (${first.name.slice(0, 12)})`)
                      .setEmoji(UI_ICONS.start)
                      .setStyle(ButtonStyle.Success),
                    new ButtonBuilder()
                      .setCustomId(encodeCustomId('db', 'ipwr', srv.server.uuid, first.uuid, 'restart'))
                      .setLabel(tr('server.powerRestart'))
                      .setEmoji(UI_ICONS.restart)
                      .setStyle(ButtonStyle.Primary),
                    new ButtonBuilder()
                      .setCustomId(encodeCustomId('db', 'ipwr', srv.server.uuid, first.uuid, 'stop'))
                      .setLabel(tr('server.powerStop'))
                      .setEmoji(UI_ICONS.stop)
                      .setStyle(ButtonStyle.Danger),
                  ]
                : undefined,
            }),
          );
          return;
        }

        if (action === 'logs') {
          const logs = await srv.access.client.databases.getInstanceLogs(
            srv.server.uuid,
            instanceUuid,
            100,
          );
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: `${tr('database.instancesTitle', { server: srv.server.name })} — Logs`,
              body: `\`\`\`\n${truncateTextDisplay(logs.replace(/```/g, '`\u200b``'), 2500)}\n\`\`\``,
              accentColor: BRANDING.colors.primary,
              tr,
              fileAttachmentName: 'instance.log',
              files: [textAttachment(logs, 'instance.log')],
              ephemeral: true,
            }),
          );
          return;
        }

        await srv.access.client.databases.powerInstance(
          srv.server.uuid,
          instanceUuid,
          action as PowerAction,
        );
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('database.instancesTitle', { server: srv.server.name }),
            tr('database.instancePowerSent', { action, instance: instanceUuid.slice(0, 8) }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'explorer') {
        await deferOnce(interaction, true);
        const dbUuid = interaction.options.getString('database', true);
        const query = interaction.options.getString('query');
        const instanceUuid = interaction.options.getString('instance') ?? undefined;
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'databases.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const explorerTitle = tr('database.explorerTitle', { database: dbUuid.slice(0, 8) });

        if (!query) {
          const schema = await srv.access.client.databases.explorerSchema(
            srv.server.uuid,
            dbUuid,
            instanceUuid,
          );
          const body =
            schema.tables.length === 0
              ? tr('database.explorerNoRows')
              : schema.tables
                  .slice(0, 20)
                  .map(
                    (t) =>
                      `• **${t.schema ? `${t.schema}.` : ''}${t.name}** (${t.columns.length} cols${t.row_estimate !== null && t.row_estimate !== undefined ? `, ~${t.row_estimate} rows` : ''})`,
                  )
                  .join('\n');
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: explorerTitle,
              body,
              accentColor: BRANDING.colors.primary,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }

        const results = await srv.access.client.databases.explorerQuery(
          srv.server.uuid,
          dbUuid,
          query,
          { rows: 25, readOnly: true, instanceUuid },
        );
        const first = results[0];
        if (!first || first.rows.length === 0) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: explorerTitle,
              body: tr('database.explorerNoRows'),
              accentColor: BRANDING.colors.muted,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }

        const header = first.columns.map((c) => c.name).join(' | ');
        const rowsText = first.rows
          .slice(0, 15)
          .map((r) => r.map(formatQueryValue).join(' | '))
          .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: explorerTitle,
            body: `\`\`\`\n${truncateTextDisplay(`${header}\n${'-'.repeat(Math.min(60, header.length))}\n${rowsText}`, 2400)}\n\`\`\``,
            accentColor: BRANDING.colors.primary,
            tr,
            fileAttachmentName: 'query-result.json',
            files: [textAttachment(JSON.stringify(results, null, 2), 'query-result.json')],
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
    if (decoded.action !== 'ipwr') return;
    await runCommand(interaction, ctx, async (tr) => {
      const [serverUuid, instanceUuid, action] = decoded.args;
      if (!serverUuid || !instanceUuid || !action) return;
      await deferOnce(interaction, true);
      const srv = await withServerAccess(interaction, ctx, tr, 'databases.manage', serverUuid);
      if (!srv) return;
      await srv.access.client.databases.powerInstance(
        serverUuid,
        instanceUuid,
        action as PowerAction,
      );
      await sendV2Response(
        interaction,
        buildSuccessCard(
          tr,
          tr('database.instancesTitle', { server: srv.server.name }),
          tr('database.instancePowerSent', { action, instance: instanceUuid.slice(0, 8) }),
          { ephemeral: true },
        ),
      );
    });
  },
};
