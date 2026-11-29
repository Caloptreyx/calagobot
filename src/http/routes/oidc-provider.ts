import type { Context, Hono } from 'hono';
import { BRANDING } from '../../config/branding.js';
import type { OidcKeyRecord, Repositories } from '../../db/index.js';
import {
  type RsaKeyPairJwk,
  buildRsaKeyPairInfo,
  createSignedState,
  decryptSecret,
  encryptSecret,
  generateRsaOidcKeyPair,
  randomToken,
  safeEqualString,
  sha256Hex,
  signJwtRs256,
  verifyPkceS256,
  verifySignedState,
} from '../../lib/crypto.js';
import { type Logger, logger as rootLogger } from '../../lib/logger.js';
import {
  HTML_SECURITY_HEADERS,
  type RenderStatusPageOptions,
  renderStatusPage,
} from '../views/layout.js';

export const OIDC_RSA_KEYPAIR_KV_KEY = 'oidc:rsa_keypair:v1';
const OIDC_RSA_KEY_ENCRYPTION_CONTEXT = 'calagobot:oidc-rsa-key:v1';
const OIDC_STATE_CONTEXT = 'calagobot:oidc-state:v1';

const AUTH_STATE_TTL_MS = 10 * 60 * 1000;
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TOKEN_TTL_SECONDS = 3600;

const SUPPORTED_SCOPES = ['openid', 'profile', 'email', 'discord.roles'] as const;
const SUPPORTED_CLAIMS = [
  'sub',
  'preferred_username',
  'name',
  'email',
  'email_verified',
  'picture',
  'discord_guilds',
  'discord_roles',
  'calagobot_acl_groups',
] as const;

export interface DiscordOAuthUser {
  id: string;
  username: string;
  globalName?: string | null;
  email?: string | null;
  verified?: boolean;
  avatar?: string | null;
  avatarUrl?: string | null;
}

export interface DiscordOAuthAdapter {
  exchangeCodeForUser(params: {
    code: string;
    redirectUri: string;
  }): Promise<DiscordOAuthUser>;
}

export interface MemberRolesAndGroups {
  discordGuilds: string[];
  discordRoles: string[] | Record<string, string[]>;
  calagobotAclGroups: string[];
}

export type GetMemberRolesAndGroupsHook = (
  discordUserId: string,
  context: { clientId: string; guildId: string | null },
) => Promise<MemberRolesAndGroups> | MemberRolesAndGroups;

export interface OidcProviderOptions {
  repos: Repositories;
  encryptionKey: string;
  publicBaseUrl: string;
  discordOAuthClientId?: string;
  discordOAuthClientSecret?: string;
  discordOAuthAdapter?: DiscordOAuthAdapter;
  getMemberRolesAndGroups?: GetMemberRolesAndGroupsHook;
  logger?: Logger;
}

interface DiscordTokenResponse {
  access_token?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface DiscordMeResponse {
  id?: string;
  username?: string;
  global_name?: string | null;
  email?: string | null;
  verified?: boolean;
  avatar?: string | null;
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function buildDiscordAvatarUrl(userId: string, avatarHash?: string | null): string | null {
  if (!avatarHash) return null;
  const ext = avatarHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${encodeURIComponent(userId)}/${encodeURIComponent(avatarHash)}.${ext}?size=256`;
}

export function createDefaultDiscordOAuthAdapter(options: {
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
}): DiscordOAuthAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async exchangeCodeForUser({ code, redirectUri }): Promise<DiscordOAuthUser> {
      const formBody = new URLSearchParams({
        client_id: options.clientId,
        client_secret: options.clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      });

      const tokenResp = await fetchImpl('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': BRANDING.userAgent,
        },
        body: formBody.toString(),
        signal: AbortSignal.timeout(15_000),
      });

      if (!tokenResp.ok) {
        throw new Error(`Discord token exchange failed with HTTP ${tokenResp.status}`);
      }

      const tokenData = (await tokenResp.json()) as DiscordTokenResponse;
      if (!tokenData.access_token) {
        throw new Error('Discord token response did not include an access_token');
      }

      const userResp = await fetchImpl('https://discord.com/api/users/@me', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/json',
          'User-Agent': BRANDING.userAgent,
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (!userResp.ok) {
        throw new Error(`Discord user profile fetch failed with HTTP ${userResp.status}`);
      }

      const me = (await userResp.json()) as DiscordMeResponse;
      if (!me.id || !me.username) {
        throw new Error('Discord /users/@me response missing id or username');
      }

      return {
        id: me.id,
        username: me.username,
        globalName: me.global_name ?? null,
        email: me.email ?? null,
        verified: Boolean(me.verified),
        avatar: me.avatar ?? null,
        avatarUrl: buildDiscordAvatarUrl(me.id, me.avatar),
      };
    },
  };
}

function sendErrorHtml(
  c: Context,
  status: 400 | 500 | 503,
  options: RenderStatusPageOptions,
): Response {
  for (const [header, value] of Object.entries(HTML_SECURITY_HEADERS)) {
    c.header(header, value);
  }
  return c.html(renderStatusPage(options), status);
}

function buildRedirectWithParams(
  redirectUri: string,
  params: Record<string, string | null | undefined>,
): string {
  const target = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value.length > 0) {
      target.searchParams.set(key, value);
    }
  }
  return target.toString();
}

function safeDecodeFormComponent(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function parseBasicAuthHeader(
  header: string | undefined,
): { clientId: string; clientSecret: string } | null {
  if (!header) return null;
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(header.trim());
  if (!match?.[1]) return null;
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const sep = decoded.indexOf(':');
  if (sep < 0) return null;
  return {
    clientId: safeDecodeFormComponent(decoded.slice(0, sep)),
    clientSecret: safeDecodeFormComponent(decoded.slice(sep + 1)),
  };
}

async function parseTokenRequestBody(c: Context): Promise<Record<string, string>> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    try {
      const parsed = (await c.req.json()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
      }
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') {
          out[k] = v;
        }
      }
      return out;
    } catch {
      return {};
    }
  }

  const rawText = await c.req.text();
  const params = new URLSearchParams(rawText);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    if (!(k in out)) {
      out[k] = v;
    }
  }
  return out;
}

function tokenError(
  c: Context,
  status: 400 | 401,
  error: string,
  description: string,
  wwwAuthenticate?: string,
): Response {
  c.header('Cache-Control', 'no-store');
  c.header('Pragma', 'no-cache');
  if (wwwAuthenticate) {
    c.header('WWW-Authenticate', wwwAuthenticate);
  }
  return c.json({ error, error_description: description }, status);
}

function readPayloadString(payload: Record<string, unknown>, key: string): string | null {
  const val = payload[key];
  return typeof val === 'string' && val.length > 0 ? val : null;
}

export function registerOidcProviderRoutes(app: Hono, options: OidcProviderOptions): void {
  const { repos, encryptionKey, discordOAuthClientId, discordOAuthClientSecret } = options;
  const issuer = normalizeBaseUrl(options.publicBaseUrl);
  const log = (options.logger ?? rootLogger).child('http:oidc');

  const discordAdapter: DiscordOAuthAdapter | null =
    options.discordOAuthAdapter ??
    (discordOAuthClientId && discordOAuthClientSecret
      ? createDefaultDiscordOAuthAdapter({
          clientId: discordOAuthClientId,
          clientSecret: discordOAuthClientSecret,
        })
      : null);

  let cachedKeyPair: RsaKeyPairJwk | null = null;
  let keyPairInitPromise: Promise<RsaKeyPairJwk> | null = null;

  async function getOrCreateSigningKeyPair(): Promise<RsaKeyPairJwk> {
    if (cachedKeyPair) return cachedKeyPair;
    if (keyPairInitPromise) return keyPairInitPromise;

    keyPairInitPromise = (async () => {
      const existing = await repos.systemKv.get(OIDC_RSA_KEYPAIR_KV_KEY);
      if (existing) {
        try {
          const parsed = JSON.parse(existing.value) as OidcKeyRecord;
          if (
            typeof parsed.kid === 'string' &&
            typeof parsed.privateKeyEncrypted === 'string' &&
            typeof parsed.publicKeyPem === 'string'
          ) {
            const privateKeyPem = decryptSecret(
              parsed.privateKeyEncrypted,
              encryptionKey,
              OIDC_RSA_KEY_ENCRYPTION_CONTEXT,
            );
            const rebuilt = buildRsaKeyPairInfo(privateKeyPem, parsed.publicKeyPem);
            cachedKeyPair = rebuilt;
            return rebuilt;
          }
        } catch (err) {
          log.warn('Stored OIDC RSA keypair could not be loaded; regenerating', { err });
        }
      }

      const generated = generateRsaOidcKeyPair();
      const record: OidcKeyRecord = {
        kid: generated.kid,
        privateKeyEncrypted: encryptSecret(
          generated.privateKeyPem,
          encryptionKey,
          OIDC_RSA_KEY_ENCRYPTION_CONTEXT,
        ),
        publicKeyPem: generated.publicKeyPem,
        createdAt: Date.now(),
      };
      await repos.systemKv.set(OIDC_RSA_KEYPAIR_KV_KEY, JSON.stringify(record));
      log.info('Generated and persisted OIDC RS256 signing keypair', { kid: generated.kid });
      cachedKeyPair = generated;
      return generated;
    })();

    try {
      return await keyPairInitPromise;
    } finally {
      keyPairInitPromise = null;
    }
  }

  async function resolveRolesAndGroups(
    discordUserId: string,
    clientId: string,
    guildId: string | null,
  ): Promise<MemberRolesAndGroups> {
    if (options.getMemberRolesAndGroups) {
      return await options.getMemberRolesAndGroups(discordUserId, { clientId, guildId });
    }

    const aclGroups: string[] = [];
    if (guildId) {
      const rules = await repos.acl.listRules(guildId, {
        subjectType: 'user',
        subjectId: discordUserId,
      });
      const seen = new Set<string>();
      for (const rule of rules) {
        const label = `${rule.effect}:${rule.scopeType}:${rule.actionPattern}`;
        if (!seen.has(label)) {
          seen.add(label);
          aclGroups.push(label);
        }
      }
    }

    return {
      discordGuilds: [],
      discordRoles: [],
      calagobotAclGroups: aclGroups,
    };
  }

  // 1. OIDC Discovery Document
  app.get('/.well-known/openid-configuration', (c) => {
    c.header('Cache-Control', 'public, max-age=300');
    return c.json({
      issuer,
      authorization_endpoint: `${issuer}/oauth/authorize`,
      token_endpoint: `${issuer}/oauth/token`,
      userinfo_endpoint: `${issuer}/oauth/userinfo`,
      jwks_uri: `${issuer}/.well-known/jwks.json`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      scopes_supported: [...SUPPORTED_SCOPES],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'none'],
      code_challenge_methods_supported: ['S256'],
      claims_supported: [...SUPPORTED_CLAIMS],
    });
  });

  // 2. JSON Web Key Set
  app.get('/.well-known/jwks.json', async (c) => {
    const keyPair = await getOrCreateSigningKeyPair();
    c.header('Cache-Control', 'public, max-age=300');
    return c.json({
      keys: [keyPair.publicJwk],
    });
  });

  // 3. Authorization Endpoint
  app.get('/oauth/authorize', async (c) => {
    const responseType = c.req.query('response_type')?.trim();
    const clientId = c.req.query('client_id')?.trim();
    const redirectUri = c.req.query('redirect_uri')?.trim();
    const rawScope = c.req.query('scope')?.trim() || 'openid';
    const clientState = c.req.query('state')?.trim();
    const oidcNonce = c.req.query('nonce')?.trim();
    const codeChallenge = c.req.query('code_challenge')?.trim();
    const codeChallengeMethod = c.req.query('code_challenge_method')?.trim();

    if (!clientId || !redirectUri) {
      return sendErrorHtml(c, 400, {
        title: 'Invalid OIDC Request',
        subtitle: 'Both client_id and redirect_uri parameters are required.',
        status: 'error',
      });
    }

    const client = await repos.oidc.getClient(clientId);
    if (!client) {
      return sendErrorHtml(c, 400, {
        title: 'Unknown OAuth Client',
        subtitle: 'The requested client_id is not registered with this Calagobot instance.',
        status: 'error',
        details: [{ label: 'Client ID', value: clientId }],
      });
    }

    if (!client.redirectUris.includes(redirectUri)) {
      log.warn('Rejected OIDC authorize request with unregistered redirect_uri', {
        clientId,
        redirectUri,
      });
      return sendErrorHtml(c, 400, {
        title: 'Unregistered Redirect URI',
        subtitle: 'The provided redirect_uri does not exactly match any URI registered for this client.',
        status: 'error',
        details: [{ label: 'Client', value: client.name }],
      });
    }

    // Client and redirect_uri are verified — subsequent protocol errors redirect back per RFC 6749
    if (responseType !== 'code') {
      c.header('Cache-Control', 'no-store');
      return c.redirect(
        buildRedirectWithParams(redirectUri, {
          error: 'unsupported_response_type',
          error_description: 'Only response_type=code is supported',
          state: clientState,
        }),
        302,
      );
    }

    if (codeChallenge && codeChallengeMethod && codeChallengeMethod !== 'S256') {
      c.header('Cache-Control', 'no-store');
      return c.redirect(
        buildRedirectWithParams(redirectUri, {
          error: 'invalid_request',
          error_description: 'Only code_challenge_method=S256 is supported',
          state: clientState,
        }),
        302,
      );
    }

    if (codeChallengeMethod && !codeChallenge) {
      c.header('Cache-Control', 'no-store');
      return c.redirect(
        buildRedirectWithParams(redirectUri, {
          error: 'invalid_request',
          error_description: 'code_challenge is required when code_challenge_method is specified',
          state: clientState,
        }),
        302,
      );
    }

    const requestedScopes = [...new Set(rawScope.split(/\s+/).filter((s) => s.length > 0))];
    const allowedSet = new Set<string>(client.allowedScopes);
    const supportedSet = new Set<string>(SUPPORTED_SCOPES);

    if (
      requestedScopes.length === 0 ||
      requestedScopes.some((scope) => !supportedSet.has(scope) || !allowedSet.has(scope))
    ) {
      log.warn('Rejected OIDC authorize request due to disallowed scope', {
        clientId,
        requestedScopes,
        allowedScopes: client.allowedScopes,
      });
      c.header('Cache-Control', 'no-store');
      return c.redirect(
        buildRedirectWithParams(redirectUri, {
          error: 'invalid_scope',
          error_description: 'One or more requested scopes are not allowed for this client',
          state: clientState,
        }),
        302,
      );
    }

    if (!discordOAuthClientId) {
      return sendErrorHtml(c, 503, {
        title: 'Discord OAuth Not Configured',
        subtitle:
          'This Calagobot instance does not have DISCORD_OAUTH_CLIENT_ID configured for OIDC sign-in.',
        status: 'error',
      });
    }

    const { nonce: stateNonce, signed } = createSignedState(encryptionKey, OIDC_STATE_CONTEXT);
    await repos.authStates.create({
      nonce: stateNonce,
      flowType: 'oidc_discord',
      guildId: client.guildId,
      panelUrl: client.panelUrl,
      payload: {
        clientId: client.clientId,
        redirectUri,
        scope: requestedScopes.join(' '),
        clientState: clientState ?? null,
        oidcNonce: oidcNonce ?? null,
        codeChallenge: codeChallenge ?? null,
        codeChallengeMethod: codeChallenge ? 'S256' : null,
      },
      expiresAt: Date.now() + AUTH_STATE_TTL_MS,
    });

    const discordScopes = requestedScopes.includes('email') ? 'identify email' : 'identify';
    const discordAuthorizeUrl = new URL('https://discord.com/oauth2/authorize');
    discordAuthorizeUrl.searchParams.set('client_id', discordOAuthClientId);
    discordAuthorizeUrl.searchParams.set('redirect_uri', `${issuer}/oauth/discord/callback`);
    discordAuthorizeUrl.searchParams.set('response_type', 'code');
    discordAuthorizeUrl.searchParams.set('scope', discordScopes);
    discordAuthorizeUrl.searchParams.set('state', signed);

    c.header('Cache-Control', 'no-store');
    return c.redirect(discordAuthorizeUrl.toString(), 302);
  });

  // 4. Discord Upstream OAuth Callback
  app.get('/oauth/discord/callback', async (c) => {
    const rawState = c.req.query('state')?.trim();
    const discordCode = c.req.query('code')?.trim();
    const discordError = c.req.query('error')?.trim();
    const discordErrorDesc = c.req.query('error_description')?.trim();

    if (!rawState) {
      return sendErrorHtml(c, 400, {
        title: 'Missing OIDC State',
        subtitle: 'The Discord OAuth callback did not include a state parameter.',
        status: 'error',
      });
    }

    const stateNonce = verifySignedState(rawState, encryptionKey, OIDC_STATE_CONTEXT);
    if (!stateNonce) {
      return sendErrorHtml(c, 400, {
        title: 'Invalid OIDC State',
        subtitle: 'The OIDC state signature could not be verified.',
        status: 'error',
      });
    }

    const stateRecord = await repos.authStates.consume(stateNonce);
    if (!stateRecord || stateRecord.flowType !== 'oidc_discord') {
      return sendErrorHtml(c, 400, {
        title: 'OIDC Session Expired',
        subtitle: 'This OIDC authorization session has expired or was already completed.',
        status: 'error',
        actionNote: 'Return to your Calagopus panel and initiate login again.',
      });
    }

    const clientId = readPayloadString(stateRecord.payload, 'clientId');
    const redirectUri = readPayloadString(stateRecord.payload, 'redirectUri');
    const scope = readPayloadString(stateRecord.payload, 'scope') ?? 'openid';
    const clientState = readPayloadString(stateRecord.payload, 'clientState');
    const oidcNonce = readPayloadString(stateRecord.payload, 'oidcNonce');
    const codeChallenge = readPayloadString(stateRecord.payload, 'codeChallenge');
    const codeChallengeMethod = readPayloadString(stateRecord.payload, 'codeChallengeMethod');

    if (!clientId || !redirectUri) {
      return sendErrorHtml(c, 400, {
        title: 'Corrupted OIDC Session',
        subtitle: 'Stored OIDC authorization metadata is incomplete.',
        status: 'error',
      });
    }

    if (discordError) {
      c.header('Cache-Control', 'no-store');
      return c.redirect(
        buildRedirectWithParams(redirectUri, {
          error: discordError === 'access_denied' ? 'access_denied' : 'server_error',
          error_description: discordErrorDesc ?? 'Discord authorization was declined',
          state: clientState,
        }),
        302,
      );
    }

    if (!discordCode) {
      c.header('Cache-Control', 'no-store');
      return c.redirect(
        buildRedirectWithParams(redirectUri, {
          error: 'server_error',
          error_description: 'Discord callback did not return an authorization code',
          state: clientState,
        }),
        302,
      );
    }

    if (!discordAdapter) {
      return sendErrorHtml(c, 503, {
        title: 'Discord OAuth Not Configured',
        subtitle: 'DISCORD_OAUTH_CLIENT_ID and DISCORD_OAUTH_CLIENT_SECRET must be configured.',
        status: 'error',
      });
    }

    let discordUser: DiscordOAuthUser;
    try {
      discordUser = await discordAdapter.exchangeCodeForUser({
        code: discordCode,
        redirectUri: `${issuer}/oauth/discord/callback`,
      });
    } catch (err) {
      log.warn('Failed to exchange Discord OAuth code for user profile', { clientId, err });
      c.header('Cache-Control', 'no-store');
      return c.redirect(
        buildRedirectWithParams(redirectUri, {
          error: 'server_error',
          error_description: 'Failed to retrieve Discord identity',
          state: clientState,
        }),
        302,
      );
    }

    const avatarUrl =
      discordUser.avatarUrl ?? buildDiscordAvatarUrl(discordUser.id, discordUser.avatar);
    const authCode = randomToken(32);

    await repos.oidc.createToken({
      tokenHash: sha256Hex(authCode),
      tokenType: 'authorization_code',
      clientId,
      discordUserId: discordUser.id,
      discordUsername: discordUser.username,
      discordGlobalName: discordUser.globalName ?? null,
      discordEmail: discordUser.email ?? null,
      discordEmailVerified: Boolean(discordUser.verified),
      discordAvatarUrl: avatarUrl,
      scope,
      redirectUri,
      nonce: oidcNonce,
      codeChallenge,
      codeChallengeMethod,
      expiresAt: Date.now() + AUTH_CODE_TTL_MS,
    });

    await repos.audit.log({
      guildId: stateRecord.guildId,
      discordUserId: discordUser.id,
      panelUrl: stateRecord.panelUrl,
      action: 'oidc.authorize',
      status: 'success',
      details: { clientId, scope },
    });

    c.header('Cache-Control', 'no-store');
    return c.redirect(
      buildRedirectWithParams(redirectUri, {
        code: authCode,
        state: clientState,
      }),
      302,
    );
  });

  // 5. Token Endpoint
  app.post('/oauth/token', async (c) => {
    const body = await parseTokenRequestBody(c);
    const basicCreds = parseBasicAuthHeader(c.req.header('authorization'));

    if (basicCreds && body.client_id && basicCreds.clientId !== body.client_id) {
      return tokenError(
        c,
        400,
        'invalid_request',
        'Conflicting client_id values between Authorization header and request body',
      );
    }

    const grantType = body.grant_type;
    if (grantType !== 'authorization_code') {
      return tokenError(
        c,
        400,
        'unsupported_grant_type',
        'Only grant_type=authorization_code is supported',
      );
    }

    const code = body.code?.trim();
    const redirectUri = body.redirect_uri?.trim();
    const codeVerifier = body.code_verifier?.trim();
    const clientId = basicCreds?.clientId ?? body.client_id?.trim();
    const clientSecret = basicCreds?.clientSecret ?? body.client_secret;

    if (!code || !clientId) {
      return tokenError(c, 400, 'invalid_request', 'Missing required code or client_id parameter');
    }

    const client = await repos.oidc.getClient(clientId);
    if (!client) {
      return tokenError(
        c,
        401,
        'invalid_client',
        'Unknown OAuth client',
        basicCreds ? 'Basic realm="calagobot-oidc"' : undefined,
      );
    }

    const isConfidentialClient = client.clientSecretHash.length > 0;
    if (isConfidentialClient) {
      if (!clientSecret || !safeEqualString(sha256Hex(clientSecret), client.clientSecretHash)) {
        return tokenError(
          c,
          401,
          'invalid_client',
          'Invalid client credentials',
          basicCreds ? 'Basic realm="calagobot-oidc"' : undefined,
        );
      }
    } else if (clientSecret && clientSecret.length > 0) {
      return tokenError(
        c,
        401,
        'invalid_client',
        'Public client must not authenticate with a client_secret',
      );
    }

    const codeRecord = await repos.oidc.consumeCode(sha256Hex(code));
    if (!codeRecord) {
      return tokenError(
        c,
        400,
        'invalid_grant',
        'Authorization code is invalid, expired, or has already been used',
      );
    }

    if (codeRecord.clientId !== client.clientId) {
      return tokenError(
        c,
        400,
        'invalid_grant',
        'Authorization code was not issued for this client',
      );
    }

    if (codeRecord.redirectUri && codeRecord.redirectUri !== redirectUri) {
      return tokenError(c, 400, 'invalid_grant', 'redirect_uri does not match authorization request');
    }

    if (codeRecord.codeChallenge) {
      if (!codeVerifier || !verifyPkceS256(codeVerifier, codeRecord.codeChallenge)) {
        return tokenError(c, 400, 'invalid_grant', 'PKCE code_verifier verification failed');
      }
    } else if (!isConfidentialClient) {
      return tokenError(
        c,
        400,
        'invalid_grant',
        'PKCE code_challenge is required for public clients',
      );
    }

    const nowMs = Date.now();
    const accessToken = randomToken(32);

    await repos.oidc.createToken({
      tokenHash: sha256Hex(accessToken),
      tokenType: 'access_token',
      clientId: client.clientId,
      discordUserId: codeRecord.discordUserId,
      discordUsername: codeRecord.discordUsername,
      discordGlobalName: codeRecord.discordGlobalName,
      discordEmail: codeRecord.discordEmail,
      discordEmailVerified: codeRecord.discordEmailVerified,
      discordAvatarUrl: codeRecord.discordAvatarUrl,
      scope: codeRecord.scope,
      expiresAt: nowMs + ACCESS_TOKEN_TTL_SECONDS * 1000,
    });

    const keyPair = await getOrCreateSigningKeyPair();
    const iat = Math.floor(nowMs / 1000);
    const exp = iat + ACCESS_TOKEN_TTL_SECONDS;
    const scopes = new Set(codeRecord.scope.split(/\s+/).filter(Boolean));

    const idTokenPayload: Record<string, unknown> = {
      iss: issuer,
      sub: codeRecord.discordUserId,
      aud: client.clientId,
      iat,
      exp,
      auth_time: Math.floor(codeRecord.createdAt / 1000),
      preferred_username: codeRecord.discordUsername,
      name: codeRecord.discordGlobalName ?? codeRecord.discordUsername,
    };

    if (codeRecord.nonce) {
      idTokenPayload.nonce = codeRecord.nonce;
    }
    if (codeRecord.discordAvatarUrl) {
      idTokenPayload.picture = codeRecord.discordAvatarUrl;
    }
    if (scopes.has('email') && codeRecord.discordEmail) {
      idTokenPayload.email = codeRecord.discordEmail;
      idTokenPayload.email_verified = codeRecord.discordEmailVerified;
    }

    const idToken = signJwtRs256(idTokenPayload, keyPair.privateKeyPem, keyPair.kid);

    await repos.audit.log({
      guildId: client.guildId,
      discordUserId: codeRecord.discordUserId,
      panelUrl: client.panelUrl,
      action: 'oidc.token_issued',
      status: 'success',
      details: { clientId: client.clientId, scope: codeRecord.scope },
    });

    c.header('Cache-Control', 'no-store');
    c.header('Pragma', 'no-cache');
    return c.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      scope: codeRecord.scope,
      id_token: idToken,
    });
  });

  // 6. UserInfo Endpoint (GET and POST per OIDC Core 1.0 §5.3.1)
  async function handleUserInfo(c: Context): Promise<Response> {
    const authHeader = c.req.header('authorization');
    const match = authHeader ? /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim()) : null;
    const bearerToken = match?.[1];

    if (!bearerToken) {
      c.header('Cache-Control', 'no-store');
      c.header('WWW-Authenticate', 'Bearer realm="calagobot-oidc", error="invalid_token"');
      return c.json(
        { error: 'invalid_token', error_description: 'Missing Bearer access token' },
        401,
      );
    }

    const tokenRecord = await repos.oidc.getAccessToken(sha256Hex(bearerToken));
    if (!tokenRecord) {
      c.header('Cache-Control', 'no-store');
      c.header('WWW-Authenticate', 'Bearer realm="calagobot-oidc", error="invalid_token"');
      return c.json(
        { error: 'invalid_token', error_description: 'Invalid or expired access token' },
        401,
      );
    }

    const client = await repos.oidc.getClient(tokenRecord.clientId);
    const scopes = new Set(tokenRecord.scope.split(/\s+/).filter(Boolean));
    const roleData = await resolveRolesAndGroups(
      tokenRecord.discordUserId,
      tokenRecord.clientId,
      client?.guildId ?? null,
    );

    const claims: Record<string, unknown> = {
      sub: tokenRecord.discordUserId,
      preferred_username: tokenRecord.discordUsername,
      name: tokenRecord.discordGlobalName ?? tokenRecord.discordUsername,
      discord_guilds: roleData.discordGuilds,
      discord_roles: roleData.discordRoles,
      calagobot_acl_groups: roleData.calagobotAclGroups,
    };

    if (tokenRecord.discordAvatarUrl) {
      claims.picture = tokenRecord.discordAvatarUrl;
    }

    if (scopes.has('email') && tokenRecord.discordEmail) {
      claims.email = tokenRecord.discordEmail;
      claims.email_verified = tokenRecord.discordEmailVerified;
    }

    c.header('Cache-Control', 'no-store');
    return c.json(claims, 200);
  }

  app.get('/oauth/userinfo', handleUserInfo);
  app.post('/oauth/userinfo', handleUserInfo);
}
