import { BRANDING } from '../config/branding.js';
import type { CreateOAuthProviderPayload } from './types.js';

const MIN_API_KEY_NAME_LENGTH = 3;
const MAX_API_KEY_NAME_LENGTH = 31;

/**
 * Strips trailing slashes and surrounding whitespace from a panel or base URL.
 */
export function normalizePanelUrl(panelUrl: string): string {
  return panelUrl.trim().replace(/\/+$/, '');
}

function clampApiKeyName(appName?: string): string {
  const trimmed = (appName ?? BRANDING.appNameForPanel).trim();
  const base = trimmed.length > 0 ? trimmed : BRANDING.appNameForPanel;

  if (base.length < MIN_API_KEY_NAME_LENGTH) {
    return base.padEnd(MIN_API_KEY_NAME_LENGTH, '_');
  }

  if (base.length > MAX_API_KEY_NAME_LENGTH) {
    const truncated = base.slice(0, MAX_API_KEY_NAME_LENGTH).trimEnd();
    return truncated.length >= MIN_API_KEY_NAME_LENGTH
      ? truncated
      : base.slice(0, MAX_API_KEY_NAME_LENGTH);
  }

  return base;
}

function appendPermissionParam(
  params: URLSearchParams,
  key: string,
  permissions?: readonly string[],
): void {
  if (!permissions || permissions.length === 0) {
    return;
  }

  const normalized = permissions
    .map((permission) => permission.trim())
    .filter((permission) => permission.length > 0);

  if (normalized.length > 0) {
    params.set(key, normalized.join(','));
  }
}

export interface CreateKeyUrlOptions {
  panelUrl: string;
  appName?: string;
  userPermissions?: readonly string[];
  serverPermissions?: readonly string[];
  adminPermissions?: readonly string[];
  callbackUrl: string;
}

/**
 * Builds the Calagopus interactive API key creation URL (`/account/api-keys/create`).
 */
export function buildCreateKeyUrl(options: CreateKeyUrlOptions): string {
  const url = new URL(`${normalizePanelUrl(options.panelUrl)}/account/api-keys/create`);
  url.searchParams.set('name', clampApiKeyName(options.appName));
  appendPermissionParam(url.searchParams, 'user_permissions', options.userPermissions);
  appendPermissionParam(url.searchParams, 'server_permissions', options.serverPermissions);
  appendPermissionParam(url.searchParams, 'admin_permissions', options.adminPermissions);
  url.searchParams.set('callback_url', options.callbackUrl);
  return url.toString();
}

export interface UpdateKeyUrlOptions {
  panelUrl: string;
  keyStart: string;
  userPermissions?: readonly string[];
  serverPermissions?: readonly string[];
  adminPermissions?: readonly string[];
  mode?: 'merge' | 'replace';
  callbackUrl: string;
}

/**
 * Builds the Calagopus interactive API key update URL (`/account/api-keys/update`).
 */
export function buildUpdateKeyUrl(options: UpdateKeyUrlOptions): string {
  const url = new URL(`${normalizePanelUrl(options.panelUrl)}/account/api-keys/update`);
  url.searchParams.set('key_start', options.keyStart);
  appendPermissionParam(url.searchParams, 'user_permissions', options.userPermissions);
  appendPermissionParam(url.searchParams, 'server_permissions', options.serverPermissions);
  appendPermissionParam(url.searchParams, 'admin_permissions', options.adminPermissions);
  if (options.mode === 'replace') {
    url.searchParams.set('mode', 'replace');
  }
  url.searchParams.set('callback_url', options.callbackUrl);
  return url.toString();
}

/**
 * Builds the Calagopus OAuth redirect URL for a configured provider UUID.
 */
export function buildOAuthRedirectUrl(panelUrl: string, oauthProviderUuid: string): string {
  return `${normalizePanelUrl(panelUrl)}/api/auth/oauth/redirect/${encodeURIComponent(oauthProviderUuid)}`;
}

export interface DiscordOAuthProviderOptions {
  clientId: string;
  clientSecret?: string | null;
  guildId?: string | null;
  name?: string;
  apiLinkable?: boolean;
}

/**
 * Builds an Admin OAuth provider payload matching Calagopus's official `discord.yml` template.
 */
export function buildDiscordOAuthProviderPayload(
  options: DiscordOAuthProviderOptions,
): CreateOAuthProviderPayload {
  const trimmedGuildId = options.guildId?.trim() || null;
  const scopes = trimmedGuildId
    ? ['email', 'identify', 'guilds.members.read']
    : ['email', 'identify'];

  const payload: CreateOAuthProviderPayload = {
    name: options.name ?? 'Discord',
    description: null,
    icon: null,
    enabled: true,
    login_viewable: true,
    login_only: false,
    login_bypass_two_factor: false,
    link_viewable: true,
    api_linkable: options.apiLinkable ?? false,
    user_manageable: true,
    basic_auth: false,
    pkce: true,
    client_id: options.clientId,
    client_secret: options.clientSecret ?? null,
    auth_url: 'https://discord.com/oauth2/authorize',
    token_url: 'https://discord.com/api/oauth2/token',
    info_url: 'https://discord.com/api/users/@me',
    scopes,
    identifier_path: '$.id',
    email_path: '$.email',
    username_path: '$.username',
    name_first_path: null,
    name_last_path: null,
    avatar_url_template: 'https://cdn.discordapp.com/avatars/{$.id}/{$.avatar}.png',
    avatar_overwrite: false,
  };

  if (trimmedGuildId) {
    payload.info_urls = {
      member: `https://discord.com/api/users/@me/guilds/${encodeURIComponent(trimmedGuildId)}/member`,
    };
  }

  return payload;
}

export interface CalagobotOidcProviderOptions {
  publicBaseUrl: string;
  clientId: string;
  clientSecret: string;
  name?: string;
  apiLinkable?: boolean;
}

/**
 * Builds an Admin OAuth provider payload targeting Calagobot's built-in OIDC identity provider.
 */
export function buildCalagobotOidcProviderPayload(
  options: CalagobotOidcProviderOptions,
): CreateOAuthProviderPayload {
  const base = normalizePanelUrl(options.publicBaseUrl);

  return {
    name: options.name ?? BRANDING.name,
    description: `Discord OIDC provider by ${BRANDING.name} (${BRANDING.author})`,
    icon: null,
    enabled: true,
    login_viewable: true,
    login_only: false,
    login_bypass_two_factor: false,
    link_viewable: true,
    api_linkable: options.apiLinkable ?? false,
    user_manageable: true,
    basic_auth: false,
    pkce: true,
    client_id: options.clientId,
    client_secret: options.clientSecret,
    auth_url: `${base}/oauth/authorize`,
    token_url: `${base}/oauth/token`,
    info_url: `${base}/oauth/userinfo`,
    scopes: ['openid', 'profile', 'email', 'discord.roles'],
    identifier_path: '$.sub',
    email_path: '$.email',
    username_path: '$.preferred_username',
    name_first_path: null,
    name_last_path: null,
    avatar_url_template: '{$.picture}',
    avatar_overwrite: false,
  };
}
