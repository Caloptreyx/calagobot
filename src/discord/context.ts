import {
  GuildMember,
  PermissionsBitField,
  type AutocompleteInteraction,
  type Client,
  type Interaction,
  type RepliableInteraction,
} from 'discord.js';
import type {
  AccessRequest,
  AccessResult,
  AccessSubject,
  AclEngine,
  AuditService,
  BotCapability,
} from '../acl/index.js';
import {
  CalagopusApiError,
  CalagopusClient,
  PERMISSION_PRESETS,
  buildCreateKeyUrl,
  buildOAuthRedirectUrl,
  buildUpdateKeyUrl,
  normalizePanelUrl,
  type ApiServer,
  type PermissionPresetName,
} from '../calagopus/index.js';
import type { AppEnv } from '../config/env.js';
import type { CalagobotDatabase, Repositories } from '../db/index.js';
import {
  SUPPORTED_LOCALES,
  getTranslator,
  resolveLocale,
  type Translator,
} from '../i18n/index.js';
import { createSignedState } from '../lib/crypto.js';
import type { Logger } from '../lib/logger.js';
import type { RenderEngine } from '../render/index.js';
import type { LiveConsoleManager } from '../runtime/console-manager.js';
import type { PanelRefresher } from '../runtime/panel-refresher.js';
import {
  buildAccessDeniedCard,
  buildErrorCard,
  type V2MessagePayload,
} from './ui/v2.js';

const AUTH_STATE_TTL_MS = 10 * 60 * 1000;

export interface BotContext {
  readonly env: AppEnv;
  readonly db: CalagobotDatabase;
  readonly repos: Repositories;
  readonly acl: AclEngine<CalagopusClient>;
  readonly audit: AuditService;
  readonly render: RenderEngine;
  readonly consoles: LiveConsoleManager;
  readonly panelRefresher: PanelRefresher;
  readonly client: Client;
  readonly logger: Logger;
  readonly startedAt: number;
}

export type AuthorizedAccess = Extract<AccessResult<CalagopusClient>, { allowed: true }>;

export function extractSubject(interaction: Interaction): AccessSubject {
  const member = interaction.member;
  let roleIds: string[] = [];
  let isDiscordGuildAdmin = false;

  if (member instanceof GuildMember) {
    roleIds = [...member.roles.cache.keys()];
    isDiscordGuildAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
  } else if (member && 'roles' in member) {
    if (Array.isArray(member.roles)) {
      roleIds = member.roles;
    }
    if ('permissions' in member && typeof member.permissions === 'string') {
      try {
        const bits = new PermissionsBitField(BigInt(member.permissions));
        isDiscordGuildAdmin = bits.has(PermissionsBitField.Flags.Administrator);
      } catch {
        isDiscordGuildAdmin = false;
      }
    }
  }

  return {
    discordUserId: interaction.user.id,
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    roleIds,
    isDiscordGuildAdmin,
  };
}

export async function getTranslatorForInteraction(
  interaction: Interaction,
  ctx: BotContext,
): Promise<Translator> {
  const [prefs, guild] = await Promise.all([
    ctx.repos.preferences.get(interaction.user.id),
    interaction.guildId ? ctx.repos.guilds.get(interaction.guildId) : Promise.resolve(null),
  ]);
  const locale = resolveLocale({
    userLocale: prefs?.locale,
    discordLocale: interaction.locale,
    guildLocale: guild?.defaultLocale,
    defaultLocale: ctx.env.DEFAULT_LOCALE,
  });
  return getTranslator(locale);
}

export async function resolvePanelUrlForInteraction(
  interaction: Interaction,
  ctx: BotContext,
  override?: string | null,
): Promise<string | null> {
  if (override && override.trim().length > 0) {
    return normalizePanelUrl(override);
  }
  if (interaction.guildId) {
    const guild = await ctx.repos.guilds.get(interaction.guildId);
    if (guild?.panelUrl) {
      return normalizePanelUrl(guild.panelUrl);
    }
  }
  if (ctx.env.DEFAULT_PANEL_URL) {
    return normalizePanelUrl(ctx.env.DEFAULT_PANEL_URL);
  }
  const prefs = await ctx.repos.preferences.get(interaction.user.id);
  return prefs?.defaultPanelUrl ? normalizePanelUrl(prefs.defaultPanelUrl) : null;
}

export async function createLoginUrl(
  ctx: BotContext,
  options: {
    discordUserId: string;
    guildId: string | null;
    channelId: string | null;
    interactionToken?: string | null;
    panelUrl: string;
    preset: PermissionPresetName;
  },
): Promise<string> {
  const { nonce, signed } = createSignedState(ctx.env.ENCRYPTION_KEY);
  const normalizedPanel = normalizePanelUrl(options.panelUrl);
  const callbackUrl = new URL(`${ctx.env.PUBLIC_BASE_URL}/auth/callback`);
  callbackUrl.searchParams.set('state', signed);

  const preset = PERMISSION_PRESETS[options.preset];
  const targetUrl = buildCreateKeyUrl({
    panelUrl: normalizedPanel,
    userPermissions: preset.userPermissions,
    serverPermissions: preset.serverPermissions,
    adminPermissions: preset.adminPermissions,
    callbackUrl: callbackUrl.toString(),
  });

  await ctx.repos.authStates.create({
    nonce,
    flowType: 'key_create',
    discordUserId: options.discordUserId,
    guildId: options.guildId,
    channelId: options.channelId,
    panelUrl: normalizedPanel,
    interactionToken: options.interactionToken ?? null,
    payload: { preset: options.preset, targetUrl },
    expiresAt: Date.now() + AUTH_STATE_TTL_MS,
  });

  // Short bounce URL keeps Discord Link buttons well under the 512-char API limit.
  const startUrl = new URL(`${ctx.env.PUBLIC_BASE_URL}/auth/start`);
  startUrl.searchParams.set('state', signed);
  return startUrl.toString();
}

export async function createScopeUpgradeUrl(
  ctx: BotContext,
  options: {
    discordUserId: string;
    guildId: string | null;
    channelId: string | null;
    interactionToken?: string | null;
    panelUrl: string;
    keyStart: string;
    userPermissions?: readonly string[];
    serverPermissions?: readonly string[];
    adminPermissions?: readonly string[];
    mode?: 'merge' | 'replace';
  },
): Promise<string> {
  const { nonce, signed } = createSignedState(ctx.env.ENCRYPTION_KEY);
  const normalizedPanel = normalizePanelUrl(options.panelUrl);
  const callbackUrl = new URL(`${ctx.env.PUBLIC_BASE_URL}/auth/callback`);
  callbackUrl.searchParams.set('state', signed);

  const targetUrl = buildUpdateKeyUrl({
    panelUrl: normalizedPanel,
    keyStart: options.keyStart,
    userPermissions: options.userPermissions,
    serverPermissions: options.serverPermissions,
    adminPermissions: options.adminPermissions,
    mode: options.mode ?? 'merge',
    callbackUrl: callbackUrl.toString(),
  });

  await ctx.repos.authStates.create({
    nonce,
    flowType: 'key_update',
    discordUserId: options.discordUserId,
    guildId: options.guildId,
    channelId: options.channelId,
    panelUrl: normalizedPanel,
    interactionToken: options.interactionToken ?? null,
    payload: { keyStart: options.keyStart, targetUrl },
    expiresAt: Date.now() + AUTH_STATE_TTL_MS,
  });

  const startUrl = new URL(`${ctx.env.PUBLIC_BASE_URL}/auth/start`);
  startUrl.searchParams.set('state', signed);
  return startUrl.toString();
}

/**
 * Safely replies or edits an interaction with a strict Components V2 payload.
 */
export async function sendV2Response(
  interaction: RepliableInteraction,
  payload: V2MessagePayload,
): Promise<void> {
  if (interaction.deferred || interaction.replied) {
    // editReply cannot change ephemeral flag, strip ephemeral bit on edit
    const { flags, ...rest } = payload;
    await interaction.editReply({
      ...rest,
      flags: flags & ~64,
    } as Parameters<RepliableInteraction['editReply']>[0]);
  } else {
    await interaction.reply(payload as Parameters<RepliableInteraction['reply']>[0]);
  }
}

/**
 * Runs multi-layer ACL authorization and automatically sends a localized Components V2
 * remediation card (with 1-click Login, Upgrade Scopes, or OAuth Link button) if denied.
 */
export async function authorizeInteraction(
  interaction: RepliableInteraction,
  ctx: BotContext,
  tr: Translator,
  options: {
    capability: BotCapability;
    serverUuid?: string;
    panelId?: string;
    panelOwnerDiscordId?: string;
    panelUrlOverride?: string;
    serverPermissions?: readonly string[];
  },
): Promise<AuthorizedAccess | null> {
  const subject = extractSubject(interaction);
  const req: AccessRequest = {
    subject,
    capability: options.capability,
    serverUuid: options.serverUuid,
    panelId: options.panelId,
    panelOwnerDiscordId: options.panelOwnerDiscordId,
    panelUrlOverride: options.panelUrlOverride,
    serverPermissions: options.serverPermissions,
  };

  const result = await ctx.acl.authorize(req);
  if (result.allowed) {
    return result;
  }

  let loginUrl: string | undefined;
  let upgradeUrl: string | undefined;
  let oauthRedirectUrl: string | undefined;

  if (result.reason === 'not_linked' && result.panelUrl) {
    loginUrl = await createLoginUrl(ctx, {
      discordUserId: interaction.user.id,
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      interactionToken: interaction.token,
      panelUrl: result.panelUrl,
      preset: options.capability.startsWith('admin.') ? 'admin' : 'standard',
    });
  } else if (result.reason === 'missing_panel_scopes' && result.panelUrl && result.keyStart) {
    upgradeUrl = await createScopeUpgradeUrl(ctx, {
      discordUserId: interaction.user.id,
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      interactionToken: interaction.token,
      panelUrl: result.panelUrl,
      keyStart: result.keyStart,
      userPermissions: result.missingPermissions?.user,
      serverPermissions: result.missingPermissions?.server,
      adminPermissions: result.missingPermissions?.admin,
    });
  } else if (
    (result.reason === 'oauth_link_required' || result.reason === 'oauth_user_not_found') &&
    result.panelUrl &&
    result.oauthProviderUuid
  ) {
    oauthRedirectUrl = buildOAuthRedirectUrl(result.panelUrl, result.oauthProviderUuid);
  }

  await ctx.audit.logAccessDenied(req, result);

  const deniedPayload = buildAccessDeniedCard(result, tr, {
    action: req.capability,
    loginUrl,
    upgradeUrl,
    oauthRedirectUrl,
  });
  await sendV2Response(interaction, deniedPayload);
  return null;
}

/**
 * Resolves a server by UUID, short UUID, or search name.
 */
export async function resolveServer(
  client: CalagopusClient,
  serverInput: string,
): Promise<ApiServer | null> {
  const trimmed = serverInput.trim();
  if (!trimmed) return null;

  // UUID v4 pattern — fetch directly first
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    try {
      return await client.servers.get(trimmed);
    } catch {
      return null;
    }
  }

  const page = await client.servers.list({ page: 1, perPage: 25, search: trimmed });
  const exact = page.data.find(
    (s) =>
      s.uuid.toLowerCase() === trimmed.toLowerCase() ||
      s.uuid_short.toLowerCase() === trimmed.toLowerCase() ||
      s.name.toLowerCase() === trimmed.toLowerCase(),
  );
  if (exact) return exact;
  return page.data[0] ?? null;
}

/**
 * Shared autocomplete provider for selecting a user's Calagopus servers.
 */
export async function autocompleteServers(
  interaction: AutocompleteInteraction,
  ctx: BotContext,
): Promise<void> {
  try {
    const subject = extractSubject(interaction);
    const access = await ctx.acl.authorize({ subject, capability: 'server.view' });
    if (!access.allowed) {
      await interaction.respond([]);
      return;
    }
    const focused = interaction.options.getFocused().trim();
    const list = await access.client.servers.list({
      page: 1,
      perPage: 25,
      search: focused.length > 0 ? focused : undefined,
    });
    const choices = list.data.slice(0, 25).map((s) => ({
      name: `${s.name} (${s.uuid_short}) — ${s.node_name}`.slice(0, 100),
      value: s.uuid,
    }));
    await interaction.respond(choices);
  } catch {
    await interaction.respond([]).catch(() => {});
  }
}

/**
 * Shared autocomplete provider across all 37 supported locales.
 */
export async function autocompleteLocales(
  interaction: AutocompleteInteraction,
): Promise<void> {
  const query = interaction.options.getFocused().trim().toLowerCase();
  const filtered = SUPPORTED_LOCALES.filter(
    (l) =>
      query.length === 0 ||
      l.code.toLowerCase().includes(query) ||
      l.englishName.toLowerCase().includes(query) ||
      l.nativeName.toLowerCase().includes(query),
  );
  await interaction.respond(
    filtered.slice(0, 25).map((l) => ({
      name: `${l.nativeName} — ${l.englishName} (${l.code})`.slice(0, 100),
      value: l.code,
    })),
  );
}

/**
 * Formats any command error (including CalagopusApiError) into a localized V2 error card.
 */
export async function handleCommandError(
  interaction: RepliableInteraction,
  tr: Translator,
  error: unknown,
  logger: Logger,
): Promise<void> {
  if (error instanceof CalagopusApiError) {
    const details = error.errors.length > 0 ? error.errors.join('\n') : error.message;
    logger.warn('Calagopus API error during interaction', {
      status: error.status,
      path: error.path,
      errors: error.errors,
    });
    const payload = buildErrorCard(
      tr,
      tr('common.errorTitle'),
      tr('common.apiError', { status: error.status, message: details }),
      true,
    );
    await sendV2Response(interaction, payload).catch(() => {});
    return;
  }

  logger.error('Unexpected error during interaction', { error });
  const payload = buildErrorCard(
    tr,
    tr('common.errorTitle'),
    tr('common.unexpectedError'),
    true,
  );
  await sendV2Response(interaction, payload).catch(() => {});
}
