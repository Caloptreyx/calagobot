import {
  ActionRowBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type AnySelectMenuInteraction,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
} from 'discord.js';
import {
  BOT_CAPABILITIES,
  type BotCapability,
} from '../../acl/index.js';
import type {
  OAuthProviderMappingMatcher,
  OAuthProviderMappingType,
} from '../../calagopus/index.js';
import { BRANDING } from '../../config/branding.js';
import type { AclEffect, AclScopeType } from '../../db/index.js';
import {
  authorizeInteraction,
  autocompleteServers,
  extractSubject,
  sendV2Response,
  type BotContext,
} from '../context.js';
import type { CommandModule } from '../types.js';
import { encodeCustomId, type DecodedCustomId } from '../ui/custom-id.js';
import {
  addCardFooter,
  buildErrorCard,
  buildNoticeCard,
  buildSuccessCard,
  buildV2Payload,
  createCardContainer,
  truncateTextDisplay,
} from '../ui/v2.js';
import { audit, code, deferOnce, runCommand } from './_shared.js';

export const aclCommand: CommandModule = {
  customIdNamespaces: ['acl'],
  data: new SlashCommandBuilder()
    .setName('acl')
    .setDescription('Manage Discord Role/User ACLs and Calagopus Panel OAuth Mappings')
    .addSubcommand((sub) =>
      sub
        .setName('grant')
        .setDescription('Add a Discord ACL allow or deny rule in the bot database')
        .addStringOption((o) =>
          o
            .setName('scope')
            .setDescription('ACL scope')
            .setRequired(true)
            .addChoices(
              { name: 'Guild-wide', value: 'guild' },
              { name: 'Channel', value: 'channel' },
              { name: 'Server', value: 'server' },
              { name: 'Control Panel', value: 'panel' },
            ),
        )
        .addStringOption((o) =>
          o
            .setName('action_pattern')
            .setDescription('Capability or wildcard (e.g. server.power, server.*, *)')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('effect')
            .setDescription('Allow or Deny')
            .addChoices({ name: 'Allow', value: 'allow' }, { name: 'Deny', value: 'deny' }),
        )
        .addRoleOption((o) => o.setName('role').setDescription('Target Discord role'))
        .addUserOption((o) => o.setName('user').setDescription('Target Discord user'))
        .addStringOption((o) =>
          o.setName('server').setDescription('Target server UUID (for server scope)').setAutocomplete(true),
        )
        .addChannelOption((o) => o.setName('channel').setDescription('Target channel (for channel scope)'))
        .addStringOption((o) => o.setName('panel_id').setDescription('Panel ID (for panel scope)'))
        .addIntegerOption((o) => o.setName('priority').setDescription('Rule priority (higher wins)'))
        .addStringOption((o) => o.setName('note').setDescription('Optional note')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('revoke')
        .setDescription('Delete a Discord ACL rule by ID')
        .addStringOption((o) => o.setName('rule_id').setDescription('Rule ID').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('List active Discord ACL rules in this guild')
        .addStringOption((o) =>
          o
            .setName('scope')
            .setDescription('Filter by scope')
            .addChoices(
              { name: 'Guild', value: 'guild' },
              { name: 'Channel', value: 'channel' },
              { name: 'Server', value: 'server' },
              { name: 'Panel', value: 'panel' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('check')
        .setDescription('Inspect effective multi-layer ACL & Calagopus permissions for a user')
        .addUserOption((o) => o.setName('user').setDescription('Discord user (defaults to you)'))
        .addStringOption((o) =>
          o.setName('server').setDescription('Optional server UUID').setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('mapping-list')
        .setDescription('List OAuth Provider role/subuser mappings on the Calagopus panel')
        .addStringOption((o) =>
          o.setName('provider_uuid').setDescription('OAuth Provider UUID (defaults to guild config)'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('mapping-add')
        .setDescription('Map a Discord Role to a Calagopus Role or Server Subuser via Panel OAuth')
        .addRoleOption((o) => o.setName('role').setDescription('Discord role').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('target_type')
            .setDescription('Calagopus target type')
            .setRequired(true)
            .addChoices(
              { name: 'Panel Role', value: 'role' },
              { name: 'Server Subuser', value: 'server_subuser' },
            ),
        )
        .addStringOption((o) =>
          o.setName('target_uuid').setDescription('Calagopus Role UUID or Server UUID').setRequired(true),
        )
        .addStringOption((o) =>
          o.setName('permissions').setDescription('Comma-separated server permissions (for server_subuser)'),
        )
        .addStringOption((o) =>
          o
            .setName('matcher_mode')
            .setDescription('OAuth claim source')
            .addChoices(
              { name: 'Calagobot OIDC ($.discord_roles.<guild>)', value: 'calagobot_oidc' },
              { name: 'Discord OAuth Member Info (member:$.roles)', value: 'discord_member' },
            ),
        )
        .addBooleanOption((o) =>
          o.setName('revoke_unmatched').setDescription('Revoke access if role removed (default: true)'),
        )
        .addStringOption((o) =>
          o.setName('provider_uuid').setDescription('OAuth Provider UUID (defaults to guild config)'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('mapping-remove')
        .setDescription('Delete a Panel OAuth Provider mapping')
        .addStringOption((o) => o.setName('mapping_uuid').setDescription('Mapping UUID').setRequired(true))
        .addStringOption((o) =>
          o.setName('provider_uuid').setDescription('OAuth Provider UUID (defaults to guild config)'),
        ),
    ),

  async autocomplete(interaction: AutocompleteInteraction, ctx: BotContext): Promise<void> {
    const focused = interaction.options.getFocused(true);
    if (focused.name === 'action_pattern') {
      const q = focused.value.toLowerCase();
      const candidates = ['*', 'server.*', 'files.*', 'backups.*', 'databases.*', 'network.*', 'admin.*', ...BOT_CAPABILITIES];
      await interaction.respond(
        candidates
          .filter((c) => c.toLowerCase().includes(q))
          .slice(0, 25)
          .map((c) => ({ name: c, value: c })),
      );
      return;
    }
    await autocompleteServers(interaction, ctx);
  },

  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void> {
    await runCommand(interaction, ctx, async (tr) => {
      const sub = interaction.options.getSubcommand(true);
      const guildId = interaction.guildId;
      if (!guildId) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('common.errorTitle'), 'ACL commands require a Discord server.', true),
        );
        return;
      }

      const subject = extractSubject(interaction);

      if (sub === 'grant') {
        const local = await ctx.acl.authorizeLocal({ subject, capability: 'acl.manage' });
        if (!local.allowed) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.aclDeniedTitle'), tr('auth.discordAdminRequired'), true),
          );
          return;
        }
        const scope = interaction.options.getString('scope', true) as AclScopeType;
        const actionPattern = interaction.options.getString('action_pattern', true);
        const effect = (interaction.options.getString('effect') as AclEffect | null) ?? 'allow';
        const role = interaction.options.getRole('role');
        const user = interaction.options.getUser('user');
        const server = interaction.options.getString('server');
        const channel = interaction.options.getChannel('channel');
        const panelId = interaction.options.getString('panel_id');
        const priority = interaction.options.getInteger('priority') ?? 10;
        const note = interaction.options.getString('note');

        if (!role && !user) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), 'Provide either `role` or `user`.', true),
          );
          return;
        }

        const scopeId =
          scope === 'guild'
            ? guildId
            : scope === 'channel'
              ? channel?.id ?? interaction.channelId
              : scope === 'server'
                ? server
                : panelId;

        if (!scopeId) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), `Missing target ID for scope \`${scope}\`.`, true),
          );
          return;
        }

        const rule = await ctx.repos.acl.createRule({
          guildId,
          scopeType: scope,
          scopeId,
          subjectType: role ? 'role' : 'user',
          subjectId: (role?.id ?? user?.id)!,
          actionPattern,
          effect,
          priority,
          createdByDiscordId: interaction.user.id,
          note,
        });
        await audit(ctx, interaction, 'acl.rule.create', {
          details: { ruleId: rule.id, scope, effect, actionPattern },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('acl.listTitle'),
            tr('acl.ruleCreated', {
              effect: effect.toUpperCase(),
              id: rule.id,
              target: rule.subjectId,
              action: actionPattern,
            }),
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'revoke') {
        const local = await ctx.acl.authorizeLocal({ subject, capability: 'acl.manage' });
        if (!local.allowed) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.aclDeniedTitle'), tr('auth.discordAdminRequired'), true),
          );
          return;
        }
        const ruleId = interaction.options.getString('rule_id', true);
        const deleted = await ctx.repos.acl.deleteRule(ruleId, guildId);
        if (!deleted) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('common.errorTitle'), `Rule ${code(ruleId)} not found.`, true),
          );
          return;
        }
        await audit(ctx, interaction, 'acl.rule.delete', { details: { ruleId } });
        await sendV2Response(
          interaction,
          buildSuccessCard(tr, tr('acl.listTitle'), tr('acl.ruleDeleted', { id: ruleId }), {
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'list') {
        const local = await ctx.acl.authorizeLocal({ subject, capability: 'acl.manage' });
        if (!local.allowed) {
          await sendV2Response(
            interaction,
            buildErrorCard(tr, tr('auth.aclDeniedTitle'), tr('auth.discordAdminRequired'), true),
          );
          return;
        }
        const scope = interaction.options.getString('scope') as AclScopeType | null;
        const rules = await ctx.repos.acl.listRules(guildId, scope ? { scopeType: scope } : undefined);
        if (rules.length === 0) {
          await sendV2Response(
            interaction,
            buildNoticeCard({
              title: tr('acl.listTitle'),
              body: tr('acl.listEmpty'),
              accentColor: BRANDING.colors.muted,
              tr,
              ephemeral: true,
            }),
          );
          return;
        }
        const lines = rules
          .slice(0, 20)
          .map(
            (r) =>
              `• ${code(r.id.slice(0, 8))} **${r.effect.toUpperCase()}** ${code(r.actionPattern)} → ${r.subjectType === 'role' ? `<@&${r.subjectId}>` : `<@${r.subjectId}>`} (${r.scopeType} • p=${r.priority})`,
          )
          .join('\n');

        const container = createCardContainer(BRANDING.colors.primary)
          .addTextDisplayComponents((t) =>
            t.setContent(`## ${tr('acl.listTitle')}\n${truncateTextDisplay(lines, 2900)}`),
          )
          .addActionRowComponents(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId(encodeCustomId('acl', 'del'))
                .setPlaceholder(tr('acl.revokePlaceholder'))
                .addOptions(
                  rules.slice(0, 25).map((r) =>
                    new StringSelectMenuOptionBuilder()
                      .setLabel(`${r.effect.toUpperCase()} ${r.actionPattern} (${r.scopeType})`.slice(0, 100))
                      .setDescription(`ID: ${r.id}`.slice(0, 100))
                      .setValue(r.id),
                  ),
                ),
            ),
          );
        addCardFooter(container, tr);
        await sendV2Response(interaction, buildV2Payload([container], { ephemeral: true }));
        return;
      }

      if (sub === 'check') {
        await deferOnce(interaction, true);
        const targetUser = interaction.options.getUser('user');
        const serverUuid = interaction.options.getString('server') ?? undefined;
        let targetSubject = subject;
        if (targetUser && targetUser.id !== interaction.user.id) {
          const member = await interaction.guild?.members.fetch(targetUser.id).catch(() => null);
          targetSubject = {
            discordUserId: targetUser.id,
            guildId,
            channelId: interaction.channelId,
            roleIds: member ? [...member.roles.cache.keys()] : [],
            isDiscordGuildAdmin: member ? member.permissions.has('Administrator') : false,
          };
        }

        const report = await ctx.acl.inspectEffectiveAccess(targetSubject, guildId, serverUuid);
        const allowedList = report.allowedCapabilities
          .map((c: BotCapability) => code(c))
          .join(' ');
        const deniedList = report.deniedCapabilities
          .slice(0, 10)
          .map((c: BotCapability) => `${code(c)} (${report.capabilities[c].reason ?? 'denied'})`)
          .join(', ');

        const body = [
          `**User:** <@${targetSubject.discordUserId}>`,
          `**Auth Mode:** ${code(report.authMode)} • **Panel:** ${code(report.panelUrl ?? 'None')}`,
          `**Linked:** ${report.accountLinked ? tr('common.yes') : tr('common.no')} • **OAuth Verified:** ${report.oauthVerified ? tr('common.yes') : tr('common.no')} • **Impersonated:** ${report.impersonated ? tr('common.yes') : tr('common.no')}`,
          `**Calagopus User:** ${code(report.calagopusUsername ?? '—')}`,
          `**Matching DB Rules:** \`${report.matchingRules.length}\``,
          '',
          `**Allowed Capabilities (${report.allowedCapabilities.length}):**\n${allowedList || tr('common.none')}`,
          deniedList
            ? `\n**Denied Capabilities (${report.deniedCapabilities.length}):**\n${deniedList}`
            : '',
        ]
          .filter(Boolean)
          .join('\n');

        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('acl.checkTitle'),
            body,
            accentColor: BRANDING.colors.primary,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      // Panel OAuth Provider Mappings (mapping-list / mapping-add / mapping-remove)
      await deferOnce(interaction, true);
      const access = await authorizeInteraction(interaction, ctx, tr, {
        capability: 'admin.oauth',
      });
      if (!access) return;

      const guild = await ctx.repos.guilds.get(guildId);
      const providerUuid =
        interaction.options.getString('provider_uuid') ??
        guild?.oauthProviderUuid ??
        ctx.env.DEFAULT_OAUTH_PROVIDER_UUID;

      if (!providerUuid) {
        await sendV2Response(
          interaction,
          buildErrorCard(
            tr,
            tr('common.errorTitle'),
            'No OAuth Provider UUID configured. Run `/admin oauth-setup` or `/config oauth` first.',
            true,
          ),
        );
        return;
      }

      if (sub === 'mapping-list') {
        const page = await access.client.admin.listOAuthMappings(providerUuid, 1, 20);
        const body =
          page.data.length === 0
            ? tr('common.none')
            : page.data
                .map(
                  (m) =>
                    `• **${m.name ?? 'Unnamed'}** (${code(m.uuid.slice(0, 8))}) — \`${m.matcher.type}\` → \`${m.mapping.type}\``,
                )
                .join('\n');
        await sendV2Response(
          interaction,
          buildNoticeCard({
            title: tr('acl.mappingListTitle'),
            body,
            accentColor: BRANDING.colors.admin,
            tr,
            ephemeral: true,
          }),
        );
        return;
      }

      if (sub === 'mapping-add') {
        const role = interaction.options.getRole('role', true);
        const targetType = interaction.options.getString('target_type', true) as
          | 'role'
          | 'server_subuser';
        const targetUuid = interaction.options.getString('target_uuid', true);
        const permsRaw = interaction.options.getString('permissions') ?? 'control.read-console,control.start';
        const matcherMode = interaction.options.getString('matcher_mode') ?? 'calagobot_oidc';
        const revokeUnmatched = interaction.options.getBoolean('revoke_unmatched') ?? true;

        const matcher: OAuthProviderMappingMatcher =
          matcherMode === 'discord_member'
            ? { type: 'field_contains', source: 'member', path: '$.roles', contains: role.id }
            : {
                type: 'field_contains',
                path: `$.discord_roles.${guildId}`,
                contains: role.id,
              };

        const mapping: OAuthProviderMappingType =
          targetType === 'role'
            ? { type: 'role', role_uuid: targetUuid, revoke_unmatched: revokeUnmatched }
            : {
                type: 'server_subuser',
                server_uuid: targetUuid,
                permissions: permsRaw
                  .split(',')
                  .map((p) => p.trim())
                  .filter(Boolean),
                ignored_files: [],
                revoke_unmatched: revokeUnmatched,
              };

        const created = await access.client.admin.createOAuthMapping(providerUuid, {
          name: `Discord ${role.name}`,
          matcher,
          mapping,
        });
        await audit(ctx, interaction, 'acl.oauth_mapping.create', {
          panelUrl: access.panelUrl,
          details: { providerUuid, mappingUuid: created.uuid, roleId: role.id, targetType, targetUuid },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('acl.mappingListTitle'),
            `${tr('acl.mappingCreated', { role: `<@&${role.id}>`, panelRole: targetUuid })} (${code(created.uuid)})`,
            { ephemeral: true },
          ),
        );
        return;
      }

      if (sub === 'mapping-remove') {
        const mappingUuid = interaction.options.getString('mapping_uuid', true);
        await access.client.admin.deleteOAuthMapping(providerUuid, mappingUuid);
        await audit(ctx, interaction, 'acl.oauth_mapping.delete', {
          panelUrl: access.panelUrl,
          details: { providerUuid, mappingUuid },
        });
        await sendV2Response(
          interaction,
          buildSuccessCard(
            tr,
            tr('acl.mappingListTitle'),
            tr('acl.mappingDeleted', { id: mappingUuid }),
            {
              ephemeral: true,
            },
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
    if (!interaction.isStringSelectMenu() || decoded.action !== 'del') return;
    await runCommand(interaction, ctx, async (tr) => {
      const ruleId = interaction.values[0];
      if (!ruleId || !interaction.guildId) return;
      const local = await ctx.acl.authorizeLocal({
        subject: extractSubject(interaction),
        capability: 'acl.manage',
      });
      if (!local.allowed) {
        await sendV2Response(
          interaction,
          buildErrorCard(tr, tr('auth.aclDeniedTitle'), tr('auth.discordAdminRequired'), true),
        );
        return;
      }
      await ctx.repos.acl.deleteRule(ruleId, interaction.guildId);
      await audit(ctx, interaction, 'acl.rule.delete', { details: { ruleId } });
      await sendV2Response(
        interaction,
        buildSuccessCard(tr, tr('acl.listTitle'), tr('acl.ruleDeleted', { id: ruleId }), {
          ephemeral: true,
        }),
      );
    });
  },
};
