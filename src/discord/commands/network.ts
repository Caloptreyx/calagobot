import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  CheckboxGroupBuilder,
  CheckboxGroupOptionBuilder,
  LabelBuilder,
  ModalBuilder,
  RadioGroupBuilder,
  RadioGroupOptionBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import type { FirewallRule, FirewallRuleAction, FirewallRuleProtocol } from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import { truncateForDiscord } from '../../i18n/discord-localizations.js';
import { autocompleteServers, sendV2Response, type BotContext } from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import { buildErrorCard, buildNoticeCard, buildSuccessCard } from '../ui/v2.js';
import {
  audit,
  code,
  deferOnce,
  requiredServerOption,
  runCommand,
  withServerAccess,
} from './_shared.js';

export const networkCommand: CommandModule = {
  customIdNamespaces: ['net'],
  data: new SlashCommandBuilder()
    .setName('network')
    .setDescription('Manage Calagopus allocations, firewall rules & Tundra private tunnels')
    .addSubcommand((sub) =>
      sub
        .setName('allocations')
        .setDescription('List, assign, set primary, annotate, or delete allocations')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('action')
            .setDescription('Allocation action (default: list)')
            .addChoices(
              { name: 'List', value: 'list' },
              { name: 'Assign New', value: 'assign' },
              { name: 'Set Primary', value: 'set-primary' },
              { name: 'Set Note', value: 'note' },
              { name: 'Delete', value: 'delete' },
            ),
        )
        .addStringOption((o) => o.setName('allocation').setDescription('Allocation UUID'))
        .addStringOption((o) => o.setName('note').setDescription('Note text')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('firewall')
        .setDescription('View and add Calagopus server firewall rules')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('tunnel')
        .setDescription('View, create, or delete Calagopus Tundra private mesh tunnel')
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('action')
            .setDescription('Tunnel action (default: status)')
            .addChoices(
              { name: 'Status', value: 'status' },
              { name: 'Create', value: 'create' },
              { name: 'Delete', value: 'delete' },
            ),
        )
        .addStringOption((o) => o.setName('name').setDescription('Tunnel name (for create)')),
    ),

  async autocomplete(interaction: AutocompleteInteraction, ctx: BotContext): Promise<void> {
    await autocompleteServers(interaction, ctx);
  },

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const sub = interaction.options.getSubcommand(true);

      if (sub === 'allocations') {
        await deferOnce(interaction, true);
        const action = interaction.options.getString('action') ?? 'list';
        const allocUuid = interaction.options.getString('allocation');
        const note = interaction.options.getString('note');
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          action === 'list' ? 'network.read' : 'network.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;

        if (action === 'list') {
          const page = await srv.access.client.network.listAllocations(srv.server.uuid, 1, 20);
          const body =
            page.data.length === 0
              ? tr('common.none')
              : page.data
                  .map(
                    (a) =>
                      `• ${code(`${a.ip_alias || a.ip}:${a.port}`)}${a.is_primary ? ' **(primary)**' : ''}` +
                      (a.notes ? ` — ${a.notes}` : '') +
                      ` (${code(a.uuid.slice(0, 8))})`,
                  )
                  .join('\n');
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: tr('network.allocationsTitle', { server: srv.server.name }),
              body,
              accentColor: BRANDING.colors.primary,
              tr,
              ephemeral: true,
              buttons: [
                new ButtonBuilder()
                  .setCustomId(encodeCustomId('net', 'assign', srv.server.uuid))
                  .setLabel(tr('network.assignAllocation'))
                  .setStyle(ButtonStyle.Primary),
              ],
            }),
          );
          return;
        }

        if (action === 'assign') {
          const created = await srv.access.client.network.createAllocation(srv.server.uuid);
          const addr = `${created.ip_alias || created.ip}:${created.port}`;
          await audit(ctx, interaction, 'network.allocation.create', {
            panelUrl: srv.access.panelUrl,
            serverUuid: srv.server.uuid,
            details: { allocationUuid: created.uuid },
          });
          await sendV2Response(
            interaction,
            buildSuccessCard(
              tr,
              tr('network.allocationsTitle', { server: srv.server.name }),
              tr('network.allocationCreated', { address: addr, server: srv.server.name }),
              { ephemeral: true },
            ),
          );
          return;
        }

        if (!allocUuid) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Please provide `allocation` UUID.', true),
          );
          return;
        }

        if (action === 'set-primary') {
          await srv.access.client.network.updateAllocation(srv.server.uuid, allocUuid, {
            primary: true,
          });
          await sendV2Response(
            interaction,
            buildSuccessCard(
              tr,
              tr('network.allocationsTitle', { server: srv.server.name }),
              tr('network.allocationPrimarySet', {
                address: allocUuid.slice(0, 8),
                server: srv.server.name,
              }),
              { ephemeral: true },
            ),
          );
          return;
        }

        if (action === 'note') {
          await srv.access.client.network.updateAllocation(srv.server.uuid, allocUuid, {
            notes: note ?? null,
          });
          await sendV2Response(
            interaction,
            buildSuccessCard(
              tr,
              tr('network.allocationsTitle', { server: srv.server.name }),
              `${tr('common.ok')} — ${code(allocUuid.slice(0, 8))}`,
              { ephemeral: true },
            ),
          );
          return;
        }

        if (action === 'delete') {
          await srv.access.client.network.deleteAllocation(srv.server.uuid, allocUuid);
          await sendV2Response(
            interaction,
            buildSuccessCard(
              tr,
              tr('network.allocationsTitle', { server: srv.server.name }),
              tr('network.allocationDeleted', {
                address: allocUuid.slice(0, 8),
                server: srv.server.name,
              }),
              { ephemeral: true },
            ),
          );
        }
        return;
      }

      if (sub === 'firewall') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          'network.read',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const fw = await srv.access.client.network.getFirewall(srv.server.uuid);
        const firewallTitle = tr('network.firewallTitle', { server: srv.server.name });
        if (fw.supported === false) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, firewallTitle, tr('network.firewallUnsupported'), true),
          );
          return;
        }
        const rulesText =
          fw.rules.length === 0
            ? tr('common.none')
            : fw.rules
                .map(
                  (r, i) =>
                    `${i + 1}. **${r.action.toUpperCase()}** ${(r.protocols ?? ['tcp', 'udp']).join('/')} · ports ${code((r.ports ?? []).join(',') || '*')} · sources ${code((r.sources ?? []).join(',') || '*')}`,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: firewallTitle,
            body: `**Allocation Ports:** ${code(fw.allocation_ports.join(', ') || 'None')}\n\n${rulesText}`,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
            buttons: [
              new ButtonBuilder()
                .setCustomId(encodeCustomId('net', 'fwadd', srv.server.uuid))
                .setLabel(tr('network.addFirewallRule'))
                .setStyle(ButtonStyle.Primary),
            ],
          }),
        );
        return;
      }

      if (sub === 'tunnel') {
        await deferOnce(interaction, true);
        const action = interaction.options.getString('action') ?? 'status';
        const srv = await withServerAccess(
          interaction,
          ctx,
          tr,
          action === 'status' ? 'network.read' : 'network.manage',
          requiredServerOption(interaction),
        );
        if (!srv) return;
        const tunnelTitle = tr('network.tunnelTitle', { server: srv.server.name });

        if (action === 'status') {
          const tun = await srv.access.client.network.getTunnel(srv.server.uuid);
          if (!tun.supported) {
            await sendV2Response(
              interaction,
              buildErrorCard(tr, tunnelTitle, tr('network.tunnelUnsupported'), true),
            );
            return;
          }
          const body = tun.tunnel
            ? [
                `**Tunnel:** ${tun.tunnel.name} (${code(tun.tunnel.alias)})`,
                `**Address:** ${code(tun.tunnel.address ?? 'Pending')}`,
                `**Exposed Ports:** \`${tun.ports.length}\` · **Outgoing:** \`${tun.outgoing.length}\` · **Incoming:** \`${tun.incoming.length}\``,
              ].join('\n')
            : 'No Tundra tunnel active on this server.';
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: tunnelTitle,
              body,
              accentColor: BRANDING.colors.primary,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }

        if (action === 'create') {
          const name = interaction.options.getString('name');
          const created = await srv.access.client.network.createTunnel(srv.server.uuid, name);
          await sendV2Response(
            interaction,
            buildSuccessCard(
              tr,
              tunnelTitle,
              tr('network.tunnelCreated', {
                tunnel: `${created.name} (${created.alias})`,
                server: srv.server.name,
              }),
              { ephemeral: true },
            ),
          );
          return;
        }

        await srv.access.client.network.deleteTunnel(srv.server.uuid);
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tunnelTitle,
            tr('network.tunnelDeleted', { tunnel: srv.server.name }),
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
    await runCommand(interaction, ctx, async (tr) => {
      const serverUuid = decoded.args[0];
      if (!serverUuid) return;

      if (decoded.action === 'assign') {
        await deferOnce(interaction, true);
        const srv = await withServerAccess(interaction, ctx, tr, 'network.manage', serverUuid);
        if (!srv) return;
        const created = await srv.access.client.network.createAllocation(serverUuid);
        const addr = `${created.ip_alias || created.ip}:${created.port}`;
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('network.allocationsTitle', { server: srv.server.name }),
            tr('network.allocationCreated', { address: addr, server: srv.server.name }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (decoded.action === 'fwadd') {
        const modal = new ModalBuilder()
          .setCustomId(encodeCustomId('net', 'fwmodal', serverUuid))
          .setTitle(truncateForDiscord(tr('network.addFirewallRule'), 45))
          .addLabelComponents(
            new LabelBuilder()
              .setLabel('Action')
              .setRadioGroupComponent(
                new RadioGroupBuilder()
                  .setCustomId('action')
                  .setRequired(true)
                  .addOptions(
                    new RadioGroupOptionBuilder().setLabel('Allow').setValue('allow').setDefault(true),
                    new RadioGroupOptionBuilder().setLabel('Deny').setValue('deny'),
                  ),
              ),
            new LabelBuilder()
              .setLabel('Protocols')
              .setCheckboxGroupComponent(
                new CheckboxGroupBuilder()
                  .setCustomId('protocols')
                  .setMinValues(1)
                  .setMaxValues(2)
                  .addOptions(
                    new CheckboxGroupOptionBuilder().setLabel('TCP').setValue('tcp').setDefault(true),
                    new CheckboxGroupOptionBuilder().setLabel('UDP').setValue('udp'),
                  ),
              ),
            new LabelBuilder()
              .setLabel('Ports (comma-separated, optional)')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('ports')
                  .setStyle(TextInputStyle.Short)
                  .setPlaceholder('25565, 19132')
                  .setRequired(false),
              ),
            new LabelBuilder()
              .setLabel('Sources (CIDR/IP comma-separated)')
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId('sources')
                  .setStyle(TextInputStyle.Short)
                  .setPlaceholder('0.0.0.0/0')
                  .setRequired(true),
              ),
          );
        await interaction.showModal(modal);
      }
    });
  },

  async handleModal(
    interaction: ModalSubmitInteraction,
    decoded: DecodedCustomId,
    ctx: BotContext,
  ): Promise<void> {
    if (decoded.action !== 'fwmodal') return;
    await runCommand(interaction, ctx, async (tr) => {
      const serverUuid = decoded.args[0];
      if (!serverUuid) return;
      await deferOnce(interaction, true);
      const srv = await withServerAccess(interaction, ctx, tr, 'network.manage', serverUuid);
      if (!srv) return;

      const action = interaction.fields.getRadioGroup('action', true) as FirewallRuleAction;
      const protocols = interaction.fields.getCheckboxGroup('protocols') as FirewallRuleProtocol[];
      const portsRaw = interaction.fields.getTextInputValue('ports').trim();
      const sourcesRaw = interaction.fields.getTextInputValue('sources').trim();

      const ports = portsRaw
        ? portsRaw
            .split(',')
            .map((p) => Number(p.trim()))
            .filter((n) => Number.isInteger(n) && n > 0 && n <= 65535)
        : null;
      const sources = sourcesRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const current = await srv.access.client.network.getFirewall(serverUuid);
      const nextRule: FirewallRule = {
        action,
        protocols,
        sources,
        ...(ports && ports.length > 0 ? { ports } : {}),
      };
      await srv.access.client.network.updateFirewall(serverUuid, [...current.rules, nextRule]);
      await audit(ctx, interaction, 'network.firewall.add', {
        panelUrl: srv.access.panelUrl,
        serverUuid,
        details: { action, protocols, sources },
      });
      await sendV2Response(
        interaction,
        buildSuccessCard(
          tr,
          tr('network.firewallTitle', { server: srv.server.name }),
          tr('network.firewallUpdated', { server: srv.server.name }),
          { ephemeral: true },
        ),
      );
    });
  },
};
