import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type ChatInputCommandInteraction,
  type Interaction,
  type RepliableInteraction,
} from 'discord.js';
import type { BotCapability } from '../../acl/index.js';
import type { ApiServer, Paginated, ServerState } from '../../calagopus/index.js';
import type { AuditLogStatus } from '../../db/index.js';
import type { Translator } from '../../i18n/index.js';
import {
  authorizeInteraction,
  getTranslatorForInteraction,
  handleCommandError,
  resolveServer,
  sendV2Response,
  type AuthorizedAccess,
  type BotContext,
} from '../context.js';
import { encodeCustomId } from '../ui/custom-id.js';
import {
  addCardFooter,
  buildErrorCard,
  buildNoticeCard,
  buildV2Payload,
  createCardContainer,
  SeparatorSpacingSize,
  truncateTextDisplay,
  UI_ICONS,
  type V2MessagePayload,
} from '../ui/v2.js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Defers a repliable interaction once (ephemeral by default). */
export async function deferOnce(
  interaction: RepliableInteraction,
  ephemeral = true,
): Promise<void> {
  if (interaction.deferred || interaction.replied) return;
  await interaction.deferReply(ephemeral ? { flags: MessageFlags.Ephemeral } : {});
}

export function pngAttachment(buffer: Buffer, name: string): AttachmentBuilder {
  return new AttachmentBuilder(buffer, { name });
}

export function textAttachment(content: string, name: string): AttachmentBuilder {
  return new AttachmentBuilder(Buffer.from(content, 'utf8'), { name });
}

export function stateLabel(tr: Translator, state: ServerState | string | null | undefined): string {
  switch (state) {
    case 'running':
      return tr('common.online');
    case 'starting':
      return tr('common.starting');
    case 'stopping':
      return tr('common.stopping');
    case 'offline':
      return tr('common.offline');
    default:
      return tr('common.unknown');
  }
}

export function stateEmoji(state: ServerState | string | null | undefined): string {
  switch (state) {
    case 'running':
      return '🟢';
    case 'starting':
    case 'stopping':
      return '🟡';
    case 'offline':
      return '🔴';
    default:
      return '⚪';
  }
}

export function discordTimestamp(iso: string | number | null | undefined, style: 'R' | 'f' | 'd' = 'R'): string {
  if (iso === null || iso === undefined) return '—';
  const ms = typeof iso === 'number' ? iso : Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

export function mb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 100 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

/** Escapes Discord inline-code content. */
export function code(value: string): string {
  return `\`${value.replace(/`/g, 'ˋ')}\``;
}

export function serverAddress(server: ApiServer): string | undefined {
  if (!server.allocation) return undefined;
  const host = server.allocation.ip_alias || server.allocation.ip;
  return `${host}:${server.allocation.port}`;
}

/** Effective server permission list for Layer 3 checks. */
export function effectiveServerPermissions(server: ApiServer): string[] {
  return server.is_owner ? ['*'] : server.permissions;
}

export async function audit(
  ctx: BotContext,
  interaction: Interaction,
  action: string,
  opts: {
    panelUrl?: string | null;
    serverUuid?: string | null;
    status?: AuditLogStatus;
    details?: Record<string, unknown>;
  } = {},
): Promise<void> {
  await ctx.audit.log({
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    discordUserId: interaction.user.id,
    panelUrl: opts.panelUrl ?? null,
    serverUuid: opts.serverUuid ?? null,
    action,
    status: opts.status ?? 'success',
    details: opts.details ?? {},
  });
}

export interface ServerAccess {
  access: AuthorizedAccess;
  server: ApiServer;
}

/**
 * Authorizes a capability, resolves the target server (UUID, short id or name), then re-authorizes
 * with server scope + live server permissions so server-scoped ACL rules and Layer 3 checks apply.
 * Sends a localized error / remediation card and returns null on failure.
 */
export async function withServerAccess(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  capability: BotCapability,
  serverInput: string,
  panelScope: { panelId?: string; panelOwnerDiscordId?: string } = {},
): Promise<ServerAccess | null> {
  const first = await authorizeInteraction(interaction, ctx, tr, { capability, ...panelScope });
  if (!first) return null;

  const server = await resolveServer(first.client, serverInput);
  if (!server) {
    await sendV2Response(interaction, buildErrorCard(tr, tr('common.errorTitle'), tr('server.notFound')));
    return null;
  }

  const scoped = await authorizeInteraction(interaction, ctx, tr, {
    capability,
    serverUuid: server.uuid,
    serverPermissions: effectiveServerPermissions(server),
    ...panelScope,
  });
  if (!scoped) return null;
  return { access: scoped, server };
}

/**
 * Wraps a command body with locale resolution + uniform error handling.
 */
export async function runCommand(
  interaction: RepliableInteraction,
  ctx: BotContext,
  body: (tr: Translator) => Promise<void>,
): Promise<void> {
  const tr = await getTranslatorForInteraction(interaction, ctx);
  try {
    await body(tr);
  } catch (error) {
    await handleCommandError(interaction, tr, error, ctx.logger);
  }
}

export function requiredServerOption(interaction: ChatInputCommandInteraction): string {
  return interaction.options.getString('server', true);
}

/** Simple in-memory TTL store for long values referenced from short custom IDs. */
export class TokenStore<T> {
  private readonly map = new Map<string, { value: T; expiresAt: number }>();

  constructor(private readonly ttlMs = 15 * 60 * 1000, private readonly maxEntries = 5000) {}

  put(value: T): string {
    this.prune();
    const token = Math.random().toString(36).slice(2, 10);
    this.map.set(token, { value, expiresAt: Date.now() + this.ttlMs });
    if (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    return token;
  }

  get(token: string): T | null {
    const entry = this.map.get(token);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(token);
      return null;
    }
    return entry.value;
  }

  private prune(): void {
    const now = Date.now();
    for (const [k, v] of this.map) {
      if (v.expiresAt < now) this.map.delete(k);
    }
  }
}

export interface ActivityEntry {
  event: string;
  data: unknown;
  is_api: boolean;
  created: string;
  user?: { username: string } | null;
  impersonator?: { username: string } | null;
}

export function buildActivityCardPayload(opts: {
  title: string;
  subtitle: string;
  accentColor: number;
  namespace: string;
  pageAction: string;
  detailAction: string;
  targetArg: string;
  page: Paginated<ActivityEntry>;
  tr: Translator;
  emptyText: string;
  activityCache: TokenStore<{ title: string; events: ActivityEntry[] }>;
}): V2MessagePayload {
  const {
    title,
    subtitle,
    accentColor,
    namespace,
    pageAction,
    detailAction,
    targetArg,
    page,
    tr,
    emptyText,
    activityCache,
  } = opts;
  const totalPages = Math.max(1, Math.ceil(page.total / Math.max(1, page.per_page)));
  const currentPage = Math.min(Math.max(1, page.page), totalPages);

  const body =
    page.data.length === 0
      ? `> *${emptyText}*`
      : page.data
          .map((a, idx) => {
            const source = a.is_api ? '`API`' : '`Web`';
            const actorPart = a.user?.username ? ` · by **${a.user.username}**` : '';
            const impPart = a.impersonator?.username
              ? ` *(imp: ${a.impersonator.username})*`
              : '';
            return `${idx + 1}. ${code(a.event)} · ${source}${actorPart}${impPart} — ${discordTimestamp(a.created)}`;
          })
          .join('\n');

  const container = createCardContainer(accentColor)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `## ${UI_ICONS.stats} ${title}\n` +
          `-# ${subtitle} · ${tr('common.pageOf', { page: String(currentPage), total: String(totalPages) })}`,
      ),
    )
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(truncateTextDisplay(body, 3000)))
    .addSeparatorComponents((s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeCustomId(namespace, pageAction, 'p', targetArg, currentPage - 1))
          .setLabel(tr('common.previous'))
          .setEmoji(UI_ICONS.prev)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage <= 1),
        new ButtonBuilder()
          .setCustomId(encodeCustomId(namespace, pageAction, 'r', targetArg, currentPage))
          .setLabel(tr('common.refresh'))
          .setEmoji(UI_ICONS.refresh)
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(encodeCustomId(namespace, pageAction, 'n', targetArg, currentPage + 1))
          .setLabel(tr('common.next'))
          .setEmoji(UI_ICONS.next)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage >= totalPages),
      ),
    );

  if (page.data.length > 0) {
    const tok = activityCache.put({ title, events: page.data });
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(encodeCustomId(namespace, detailAction, tok))
          .setPlaceholder('Inspect activity details...')
          .addOptions(
            page.data.slice(0, 25).map((a, idx) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`${idx + 1}. ${a.event}`.slice(0, 100))
                .setDescription(
                  `${a.is_api ? 'API' : 'Web'}${a.user?.username ? ` • ${a.user.username}` : ''} • ${new Date(a.created).toLocaleDateString()}`.slice(
                    0,
                    100,
                  ),
                )
                .setEmoji(UI_ICONS.stats)
                .setValue(String(idx)),
            ),
          ),
      ),
    );
  }

  addCardFooter(container, tr);
  return buildV2Payload([container], { ephemeral: true });
}

export function buildActivityDetailCard(
  item: ActivityEntry,
  accentColor: number,
  tr: Translator,
): V2MessagePayload {
  const jsonText = JSON.stringify(item.data ?? {}, null, 2);
  return buildNoticeCard({
    title: `${UI_ICONS.stats} Activity Details`,
    body: [
      `**Event:** ${code(item.event)}`,
      `**Source:** ${item.is_api ? '`API`' : '`Web`'}${item.user?.username ? ` · **User:** ${code(item.user.username)}` : ''}`,
      ...(item.impersonator?.username
        ? [`**Impersonator:** ${code(item.impersonator.username)}`]
        : []),
      `**Time:** ${discordTimestamp(item.created, 'f')}`,
      '',
      '```json',
      truncateTextDisplay(jsonText, 2400),
      '```',
    ].join('\n'),
    accentColor,
    tr,
    ephemeral: true,
  });
}
