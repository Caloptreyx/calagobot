import type { Context, Hono } from 'hono';
import type {
  ApiErrorBody,
  ApiFullUser,
  ApiUserApiKey,
  ApiUserOAuthLink,
  Paginated,
} from '../../calagopus/types.js';
import { BRANDING } from '../../config/branding.js';
import type { AuthStateRecord, Repositories, UserAccountRecord } from '../../db/index.js';
import { decryptSecret, encryptSecret, verifySignedState } from '../../lib/crypto.js';
import { type Logger, logger as rootLogger } from '../../lib/logger.js';
import {
  HTML_SECURITY_HEADERS,
  type RenderStatusPageOptions,
  renderStatusPage,
} from '../views/layout.js';

export const CALAGOPUS_API_KEY_REGEX = /^c7sp_[A-Za-z0-9]{43}$/;
export const API_KEY_ENCRYPTION_CONTEXT = 'calagobot:api-key:v1';

const OAUTH_LINK_PAGE_SIZE = 100;
const MAX_OAUTH_LINK_PAGES = 10;

export class CalagopusVerifierError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'CalagopusVerifierError';
    this.statusCode = statusCode;
  }
}

export interface CalagopusAuthVerifier {
  getAccount(panelUrl: string, apiKey: string): Promise<ApiFullUser>;
  getApiKeyByIdentifier(
    panelUrl: string,
    apiKey: string,
    identifier: string,
  ): Promise<ApiUserApiKey>;
  listOAuthLinks(
    panelUrl: string,
    apiKey: string,
    page?: number,
    perPage?: number,
  ): Promise<Paginated<ApiUserOAuthLink>>;
}

export interface AuthCompletedEvent {
  flowType: 'key_create' | 'key_update';
  state: AuthStateRecord;
  account: UserAccountRecord;
  user?: ApiFullUser;
  apiKeyInfo: ApiUserApiKey;
}

export type OnAuthCompletedCallback = (event: AuthCompletedEvent) => void | Promise<void>;

export interface AuthCallbackRouteOptions {
  repos: Repositories;
  encryptionKey: string;
  calagopusVerifier?: CalagopusAuthVerifier;
  onAuthCompleted?: OnAuthCompletedCallback;
  logger?: Logger;
}

function normalizePanelUrl(panelUrl: string): string {
  return panelUrl.trim().replace(/\/+$/, '');
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as Partial<ApiErrorBody> | null;
    if (body && Array.isArray(body.errors) && body.errors.length > 0) {
      const first = body.errors.find((entry) => typeof entry === 'string' && entry.length > 0);
      if (first) return first;
    }
  } catch {
    // Ignore JSON parse errors on error bodies
  }
  return `Panel responded with HTTP ${response.status}`;
}

export function createDefaultCalagopusVerifier(
  fetchImpl: typeof fetch = fetch,
): CalagopusAuthVerifier {
  async function requestJson<T>(panelUrl: string, path: string, apiKey: string): Promise<T> {
    const url = `${normalizePanelUrl(panelUrl)}${path}`;
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'User-Agent': BRANDING.userAgent,
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error';
      throw new CalagopusVerifierError(`Failed to reach Calagopus panel: ${reason}`, 502);
    }

    if (!response.ok) {
      const message = await parseErrorMessage(response);
      throw new CalagopusVerifierError(message, response.status);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new CalagopusVerifierError('Invalid JSON response from Calagopus panel', 502);
    }
  }

  return {
    async getAccount(panelUrl: string, apiKey: string): Promise<ApiFullUser> {
      const payload = await requestJson<{ user?: ApiFullUser } & Partial<ApiFullUser>>(
        panelUrl,
        '/api/client/account',
        apiKey,
      );
      const user = payload.user ?? (typeof payload.uuid === 'string' ? (payload as ApiFullUser) : null);
      if (!user || typeof user.uuid !== 'string' || typeof user.username !== 'string') {
        throw new CalagopusVerifierError('Unexpected /api/client/account response shape', 502);
      }
      return user;
    },

    async getApiKeyByIdentifier(
      panelUrl: string,
      apiKey: string,
      identifier: string,
    ): Promise<ApiUserApiKey> {
      const encoded = encodeURIComponent(identifier);
      const payload = await requestJson<{ api_key?: ApiUserApiKey } & Partial<ApiUserApiKey>>(
        panelUrl,
        `/api/client/account/api-keys/identifier/${encoded}`,
        apiKey,
      );
      const keyInfo =
        payload.api_key ?? (typeof payload.uuid === 'string' ? (payload as ApiUserApiKey) : null);
      if (!keyInfo || typeof keyInfo.uuid !== 'string' || !Array.isArray(keyInfo.server_permissions)) {
        throw new CalagopusVerifierError(
          'Unexpected /api/client/account/api-keys/identifier response shape',
          502,
        );
      }
      return keyInfo;
    },

    async listOAuthLinks(
      panelUrl: string,
      apiKey: string,
      page = 1,
      perPage = OAUTH_LINK_PAGE_SIZE,
    ): Promise<Paginated<ApiUserOAuthLink>> {
      const query = new URLSearchParams({
        page: String(page),
        per_page: String(perPage),
      });
      const payload = await requestJson<
        { oauth_links?: Paginated<ApiUserOAuthLink> } & Partial<Paginated<ApiUserOAuthLink>>
      >(panelUrl, `/api/client/account/oauth-links?${query.toString()}`, apiKey);

      const paginated =
        payload.oauth_links ??
        (Array.isArray(payload.data) ? (payload as Paginated<ApiUserOAuthLink>) : null);
      if (!paginated || !Array.isArray(paginated.data)) {
        throw new CalagopusVerifierError('Unexpected /api/client/account/oauth-links response shape', 502);
      }
      return paginated;
    },
  };
}

function sendHtmlPage(
  c: Context,
  status: 200 | 400 | 403 | 404 | 500 | 502,
  options: RenderStatusPageOptions,
): Response {
  for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
    c.header(header, value);
  }
  return c.html(renderStatusPage(options), status);
}

function formatPermissionSummary(apiKeyInfo: ApiUserApiKey): string {
  const srvCount = apiKeyInfo.server_permissions.length;
  const userCount = apiKeyInfo.user_permissions.length;
  const adminCount = apiKeyInfo.admin_permissions.length;
  return `${srvCount} server • ${userCount} user • ${adminCount} admin`;
}

async function hasMatchingDiscordOAuthLink(
  verifier: CalagopusAuthVerifier,
  panelUrl: string,
  apiKey: string,
  oauthProviderUuid: string,
  discordUserId: string,
): Promise<boolean> {
  for (let page = 1; page <= MAX_OAUTH_LINK_PAGES; page += 1) {
    const result = await verifier.listOAuthLinks(panelUrl, apiKey, page, OAUTH_LINK_PAGE_SIZE);
    const matched = result.data.some(
      (link) =>
        link.oauth_provider?.uuid === oauthProviderUuid && link.identifier === discordUserId,
    );
    if (matched) return true;
    const fetched = result.page * result.per_page;
    if (result.data.length === 0 || fetched >= result.total) {
      break;
    }
  }
  return false;
}

export function registerAuthCallbackRoutes(app: Hono, options: AuthCallbackRouteOptions): void {
  const { repos, encryptionKey, onAuthCompleted } = options;
  const verifier = options.calagopusVerifier ?? createDefaultCalagopusVerifier();
  const log = (options.logger ?? rootLogger).child('http:auth-callback');

  app.get('/auth/start', async (c) => {
    const rawState = c.req.query('state')?.trim();
    if (!rawState) {
      return sendHtmlPage(c, 400, {
        title: 'Missing Authorization State',
        subtitle: 'No state parameter was provided.',
        status: 'error',
        actionNote: 'Return to Discord and run /account login again.',
      });
    }

    const nonce = verifySignedState(rawState, encryptionKey);
    if (!nonce) {
      return sendHtmlPage(c, 400, {
        title: 'Invalid Authorization State',
        subtitle: 'The login link signature is invalid.',
        status: 'error',
        actionNote: 'Return to Discord and run /account login again.',
      });
    }

    const stateRecord = await repos.authStates.get(nonce);
    if (!stateRecord) {
      return sendHtmlPage(c, 400, {
        title: 'Expired Authorization Session',
        subtitle: 'This login link has expired or was already used.',
        status: 'error',
        actionNote: 'Return to Discord and run /account login again.',
      });
    }

    const targetUrl = stateRecord.payload.targetUrl;
    if (typeof targetUrl !== 'string' || !/^https?:\/\//i.test(targetUrl)) {
      return sendHtmlPage(c, 400, {
        title: 'Invalid Redirect Target',
        subtitle: 'This authorization session does not contain a valid panel URL.',
        status: 'error',
      });
    }

    return c.redirect(targetUrl, 302);
  });

  app.get('/auth/callback', async (c) => {
    const rawState = c.req.query('state')?.trim();
    const rawKey = c.req.query('key')?.trim();

    if (!rawState) {
      return sendHtmlPage(c, 400, {
        title: 'Missing Authorization State',
        subtitle: 'This callback request is missing the required security state token.',
        status: 'error',
        actionNote: 'Return to Discord and run /account login to generate a fresh authorization link.',
      });
    }

    const nonce = verifySignedState(rawState, encryptionKey);
    if (!nonce) {
      log.warn('Rejected auth callback with invalid state signature');
      return sendHtmlPage(c, 400, {
        title: 'Invalid Authorization State',
        subtitle: 'The authorization state signature could not be verified.',
        status: 'error',
        actionNote: 'Return to Discord and run /account login to generate a fresh authorization link.',
      });
    }

    const stateRecord = await repos.authStates.consume(nonce);
    if (!stateRecord) {
      log.warn('Rejected auth callback with expired or already consumed state');
      return sendHtmlPage(c, 400, {
        title: 'Authorization Link Expired',
        subtitle: 'This authorization link has expired or was already used.',
        status: 'error',
        actionNote: 'Single-use links cannot be replayed. Run /account login in Discord to start again.',
      });
    }

    if (
      (stateRecord.flowType !== 'key_create' && stateRecord.flowType !== 'key_update') ||
      !stateRecord.discordUserId ||
      !stateRecord.panelUrl
    ) {
      log.warn('Rejected auth callback with malformed state record', {
        flowType: stateRecord.flowType,
      });
      return sendHtmlPage(c, 400, {
        title: 'Invalid Authorization Flow',
        subtitle: 'The authorization state does not match a valid Calagopus key flow.',
        status: 'error',
        actionNote: 'Return to Discord and restart the connection flow.',
      });
    }

    const panelUrl = normalizePanelUrl(stateRecord.panelUrl);
    const discordUserId = stateRecord.discordUserId;

    if (stateRecord.flowType === 'key_create') {
      if (!rawKey || !CALAGOPUS_API_KEY_REGEX.test(rawKey)) {
        await repos.audit.log({
          guildId: stateRecord.guildId,
          channelId: stateRecord.channelId,
          discordUserId,
          panelUrl,
          action: 'account.login',
          status: 'error',
          details: { reason: 'invalid_key_format' },
        });
        return sendHtmlPage(c, 400, {
          title: 'Invalid Calagopus API Key',
          subtitle: 'The API key returned by the panel does not match the expected 48-character c7sp_ format.',
          status: 'error',
          details: [{ label: 'Target Panel', value: panelUrl }],
          actionNote: 'Run /account login in Discord and authorize a new API key from your panel.',
        });
      }

      const keyIdentifier = rawKey.slice(0, 16);
      let user: ApiFullUser;
      let apiKeyInfo: ApiUserApiKey;

      try {
        [user, apiKeyInfo] = await Promise.all([
          verifier.getAccount(panelUrl, rawKey),
          verifier.getApiKeyByIdentifier(panelUrl, rawKey, keyIdentifier),
        ]);
      } catch (err) {
        const statusCode =
          err instanceof CalagopusVerifierError && err.statusCode >= 400 && err.statusCode < 500
            ? 400
            : 502;
        log.warn('Calagopus API key verification failed', {
          panelUrl,
          discordUserId,
          keyIdentifier,
          err,
        });
        await repos.audit.log({
          guildId: stateRecord.guildId,
          channelId: stateRecord.channelId,
          discordUserId,
          panelUrl,
          action: 'account.login',
          status: 'error',
          details: {
            reason: 'panel_verification_failed',
            keyIdentifier,
            upstreamStatus: err instanceof CalagopusVerifierError ? err.statusCode : null,
          },
        });
        return sendHtmlPage(c, statusCode, {
          title: 'Panel Verification Failed',
          subtitle: 'Calagobot could not verify the issued API key with your Calagopus panel.',
          status: 'error',
          details: [
            { label: 'Target Panel', value: panelUrl },
            { label: 'Key Prefix', value: keyIdentifier },
          ],
          actionNote: 'Ensure the API key is active on your panel and try /account login again.',
        });
      }

      if (!apiKeyInfo.enabled) {
        await repos.audit.log({
          guildId: stateRecord.guildId,
          channelId: stateRecord.channelId,
          discordUserId,
          panelUrl,
          action: 'account.login',
          status: 'denied',
          details: { reason: 'api_key_disabled', keyIdentifier },
        });
        return sendHtmlPage(c, 400, {
          title: 'API Key Disabled',
          subtitle: 'The API key returned by the panel is currently disabled.',
          status: 'error',
          details: [
            { label: 'Target Panel', value: panelUrl },
            { label: 'Key Prefix', value: keyIdentifier },
          ],
          actionNote: 'Enable the API key on your panel or create a new one via /account login.',
        });
      }

      let oauthVerified = false;
      const guildConfig = stateRecord.guildId
        ? await repos.guilds.get(stateRecord.guildId)
        : null;

      if (guildConfig?.authMode === 'consent_verify_oauth' && guildConfig.oauthProviderUuid) {
        let linkMatched = false;
        try {
          linkMatched = await hasMatchingDiscordOAuthLink(
            verifier,
            panelUrl,
            rawKey,
            guildConfig.oauthProviderUuid,
            discordUserId,
          );
        } catch (err) {
          log.warn('Failed to query Calagopus OAuth links during login verification', {
            panelUrl,
            discordUserId,
            guildId: stateRecord.guildId,
            err,
          });
          await repos.audit.log({
            guildId: stateRecord.guildId,
            channelId: stateRecord.channelId,
            discordUserId,
            panelUrl,
            action: 'account.login',
            status: 'error',
            details: {
              reason: 'oauth_links_fetch_failed',
              oauthProviderUuid: guildConfig.oauthProviderUuid,
            },
          });
          return sendHtmlPage(c, 502, {
            title: 'OAuth Verification Unavailable',
            subtitle: 'Could not query your Discord OAuth link on the Calagopus panel.',
            status: 'error',
            details: [{ label: 'Target Panel', value: panelUrl }],
            actionNote: 'Confirm your API key includes account OAuth read permissions and try /account login again.',
          });
        }

        if (!linkMatched) {
          await repos.audit.log({
            guildId: stateRecord.guildId,
            channelId: stateRecord.channelId,
            discordUserId,
            panelUrl,
            action: 'account.login',
            status: 'denied',
            details: {
              reason: 'oauth_link_missing',
              oauthProviderUuid: guildConfig.oauthProviderUuid,
              calagopusUsername: user.username,
            },
          });
          return sendHtmlPage(c, 403, {
            title: 'Discord Account Link Required',
            subtitle:
              'This Discord server requires your Calagopus account to be linked with your Discord identity before connecting.',
            status: 'error',
            details: [
              { label: 'Panel', value: panelUrl },
              { label: 'Panel User', value: user.username },
              { label: 'Required Discord ID', value: discordUserId },
            ],
            actionNote: `Link your Discord account inside ${panelUrl} (Account → OAuth Links) first, then run /account login in Discord again.`,
          });
        }

        oauthVerified = true;
      }

      const apiKeyEncrypted = encryptSecret(rawKey, encryptionKey, API_KEY_ENCRYPTION_CONTEXT);
      const now = Date.now();
      const account = await repos.userAccounts.upsert({
        discordUserId,
        panelUrl,
        apiKeyEncrypted,
        apiKeyIdentifier: keyIdentifier,
        calagopusUserUuid: user.uuid,
        calagopusUsername: user.username,
        calagopusEmail: user.email,
        isAdmin: Boolean(user.admin),
        oauthVerified,
        userPermissions: apiKeyInfo.user_permissions,
        serverPermissions: apiKeyInfo.server_permissions,
        adminPermissions: apiKeyInfo.admin_permissions,
        lastVerifiedAt: now,
      });

      await repos.audit.log({
        guildId: stateRecord.guildId,
        channelId: stateRecord.channelId,
        discordUserId,
        panelUrl,
        action: 'account.login',
        status: 'success',
        details: {
          flowType: 'key_create',
          calagopusUserUuid: user.uuid,
          calagopusUsername: user.username,
          apiKeyIdentifier: keyIdentifier,
          isAdmin: Boolean(user.admin),
          oauthVerified,
          userPermissionCount: apiKeyInfo.user_permissions.length,
          serverPermissionCount: apiKeyInfo.server_permissions.length,
          adminPermissionCount: apiKeyInfo.admin_permissions.length,
        },
      });

      if (onAuthCompleted) {
        try {
          await onAuthCompleted({
            flowType: 'key_create',
            state: stateRecord,
            account,
            user,
            apiKeyInfo,
          });
        } catch (err) {
          log.warn('onAuthCompleted callback failed after key_create', {
            discordUserId,
            panelUrl,
            err,
          });
        }
      }

      const roleLabel = user.role?.name ?? (user.admin ? 'Administrator' : 'Member');
      const requestedPreset =
        typeof stateRecord.payload.preset === 'string' ? stateRecord.payload.preset : null;
      const adminDowngraded =
        requestedPreset === 'admin' && (!user.admin || apiKeyInfo.admin_permissions.length === 0);

      const details = [
        { label: 'Panel', value: panelUrl },
        { label: 'Username', value: user.username },
        { label: 'Role', value: roleLabel },
        {
          label: 'Verification',
          value: oauthVerified ? 'Discord OAuth Verified' : 'Direct Consent Key',
        },
        { label: 'Granted Permissions', value: formatPermissionSummary(apiKeyInfo) },
      ];
      if (adminDowngraded) {
        details.push({
          label: 'Scope Notice',
          value: 'Admin scopes were omitted because this Calagopus account is not a Panel Admin.',
        });
      }

      return sendHtmlPage(c, 200, {
        title: 'Calagopus Account Connected',
        subtitle: `Your panel account is now linked to ${BRANDING.name}.`,
        status: 'success',
        details,
        actionNote: adminDowngraded
          ? 'Connected with your actual user & server permissions. You can safely close this tab and return to Discord.'
          : 'You can safely close this browser tab and return to Discord.',
      });
    }

    // Flow: key_update (no `key` query param required)
    const existingAccount = await repos.userAccounts.getByDiscordAndPanel(discordUserId, panelUrl);
    if (!existingAccount) {
      await repos.audit.log({
        guildId: stateRecord.guildId,
        channelId: stateRecord.channelId,
        discordUserId,
        panelUrl,
        action: 'account.permissions_sync',
        status: 'error',
        details: { reason: 'account_not_found' },
      });
      return sendHtmlPage(c, 404, {
        title: 'Connected Account Not Found',
        subtitle: 'No linked Calagopus account was found for this panel.',
        status: 'error',
        details: [{ label: 'Panel', value: panelUrl }],
        actionNote: 'Run /account login in Discord to link your Calagopus account first.',
      });
    }

    let decryptedKey: string;
    try {
      decryptedKey = decryptSecret(
        existingAccount.apiKeyEncrypted,
        encryptionKey,
        API_KEY_ENCRYPTION_CONTEXT,
      );
    } catch (err) {
      log.error('Failed to decrypt stored Calagopus API key during key_update', {
        discordUserId,
        panelUrl,
        err,
      });
      return sendHtmlPage(c, 500, {
        title: 'Credential Decryption Error',
        subtitle: 'Unable to read your stored panel credentials.',
        status: 'error',
        actionNote: 'Run /account login in Discord to reconnect your panel account.',
      });
    }

    const keyIdentifier = existingAccount.apiKeyIdentifier ?? decryptedKey.slice(0, 16);
    let apiKeyInfo: ApiUserApiKey;

    try {
      apiKeyInfo = await verifier.getApiKeyByIdentifier(panelUrl, decryptedKey, keyIdentifier);
    } catch (err) {
      const statusCode =
        err instanceof CalagopusVerifierError && err.statusCode >= 400 && err.statusCode < 500
          ? 400
          : 502;
      log.warn('Failed to refresh API key permissions during key_update', {
        discordUserId,
        panelUrl,
        keyIdentifier,
        err,
      });
      await repos.audit.log({
        guildId: stateRecord.guildId,
        channelId: stateRecord.channelId,
        discordUserId,
        panelUrl,
        action: 'account.permissions_sync',
        status: 'error',
        details: {
          reason: 'key_lookup_failed',
          keyIdentifier,
          upstreamStatus: err instanceof CalagopusVerifierError ? err.statusCode : null,
        },
      });
      return sendHtmlPage(c, statusCode, {
        title: 'Permission Sync Failed',
        subtitle: 'Calagobot could not fetch the updated API key permissions from your panel.',
        status: 'error',
        details: [
          { label: 'Panel', value: panelUrl },
          { label: 'Key Prefix', value: keyIdentifier },
        ],
        actionNote: 'Verify that the API key still exists on your panel, or run /account login to issue a new key.',
      });
    }

    const updatedAccount = await repos.userAccounts.updatePermissions(existingAccount.id, {
      userPermissions: apiKeyInfo.user_permissions,
      serverPermissions: apiKeyInfo.server_permissions,
      adminPermissions: apiKeyInfo.admin_permissions,
      lastVerifiedAt: Date.now(),
    });

    const finalAccount = updatedAccount ?? existingAccount;

    await repos.audit.log({
      guildId: stateRecord.guildId,
      channelId: stateRecord.channelId,
      discordUserId,
      panelUrl,
      action: 'account.permissions_sync',
      status: 'success',
      details: {
        flowType: 'key_update',
        apiKeyIdentifier: keyIdentifier,
        userPermissionCount: apiKeyInfo.user_permissions.length,
        serverPermissionCount: apiKeyInfo.server_permissions.length,
        adminPermissionCount: apiKeyInfo.admin_permissions.length,
      },
    });

    if (onAuthCompleted) {
      try {
        await onAuthCompleted({
          flowType: 'key_update',
          state: stateRecord,
          account: finalAccount,
          apiKeyInfo,
        });
      } catch (err) {
        log.warn('onAuthCompleted callback failed after key_update', {
          discordUserId,
          panelUrl,
          err,
        });
      }
    }

    return sendHtmlPage(c, 200, {
      title: 'API Key Permissions Synced',
      subtitle: 'Your updated Calagopus API key permissions are now active in Discord.',
      status: 'success',
      details: [
        { label: 'Panel', value: panelUrl },
        { label: 'Username', value: finalAccount.calagopusUsername ?? discordUserId },
        { label: 'Key Prefix', value: keyIdentifier },
        { label: 'Synced Permissions', value: formatPermissionSummary(apiKeyInfo) },
      ],
      actionNote: 'You can safely close this browser tab and return to Discord.',
    });
  });
}
