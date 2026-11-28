import { describe, expect, it, vi } from 'vitest';
import {
  BRANDING,
} from '../src/config/branding.js';
import {
  CalagopusApiError,
  CalagopusClient,
  buildCalagobotOidcProviderPayload,
  buildCreateKeyUrl,
  buildDiscordOAuthProviderPayload,
  buildOAuthRedirectUrl,
  buildUpdateKeyUrl,
  type AdminApiNodeSystemOverview,
  type AdminApiNodeSystemStats,
  type AdminApiOAuthProviderMapping,
  type AdminApiUserOAuthLink,
  type AdminBackupStats,
  type AdminGeneralStats,
  type ApiFullUser,
  type ApiServer,
  type ApiServerBackup,
  type ApiUserApiKey,
  type AsyncOperationResponse,
  type DirectoryEntry,
  type Paginated,
  type PublicSettingsResponse,
  type ResourceUsage,
} from '../src/calagopus/index.js';

interface RecordedCall {
  url: string;
  parsedUrl: URL;
  method: string;
  headers: Headers;
  body: string | null;
}

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

function textResponse(body: string, status = 200, headers?: Record<string, string>): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain',
      ...headers,
    },
  });
}

function createMockFetch(
  handler: (call: RecordedCall, index: number) => Response | Promise<Response>,
) {
  const calls: RecordedCall[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === 'string' ? init.body : null;
    const call: RecordedCall = {
      url,
      parsedUrl: new URL(url),
      method,
      headers,
      body,
    };
    const index = calls.length;
    calls.push(call);
    return handler(call, index);
  }) as unknown as typeof fetch;

  return { fetchFn, calls };
}

function paginated<T>(data: T[], page = 1, perPage = 25): Paginated<T> {
  return {
    total: data.length,
    page,
    per_page: perPage,
    data,
  };
}

describe('Calagopus auth URL builders & OAuth provider payloads', () => {
  it('builds /account/api-keys/create with default branding name and omits empty permissions', () => {
    const rawUrl = buildCreateKeyUrl({
      panelUrl: 'https://panel.example.com///',
      userPermissions: ['account.infos', 'servers.read'],
      serverPermissions: ['control.start', 'control.stop'],
      adminPermissions: [],
      callbackUrl: 'https://bot.example.com/callback?state=abc123',
    });

    const parsed = new URL(rawUrl);
    expect(parsed.origin).toBe('https://panel.example.com');
    expect(parsed.pathname).toBe('/account/api-keys/create');
    expect(parsed.searchParams.get('name')).toBe(BRANDING.appNameForPanel);
    expect(parsed.searchParams.get('user_permissions')).toBe('account.infos,servers.read');
    expect(parsed.searchParams.get('server_permissions')).toBe('control.start,control.stop');
    expect(parsed.searchParams.has('admin_permissions')).toBe(false);
    expect(parsed.searchParams.get('callback_url')).toBe(
      'https://bot.example.com/callback?state=abc123',
    );
  });

  it('clamps appName in buildCreateKeyUrl to 3..31 characters', () => {
    const tooLong = buildCreateKeyUrl({
      panelUrl: 'https://panel.example.com',
      appName: 'A Very Long Application Name That Exceeds Thirty One Characters',
      callbackUrl: 'https://bot.example.com/cb',
    });
    const longName = new URL(tooLong).searchParams.get('name') ?? '';
    expect(longName.length).toBeGreaterThanOrEqual(3);
    expect(longName.length).toBeLessThanOrEqual(31);

    const tooShort = buildCreateKeyUrl({
      panelUrl: 'https://panel.example.com',
      appName: 'ab',
      callbackUrl: 'https://bot.example.com/cb',
    });
    const shortName = new URL(tooShort).searchParams.get('name') ?? '';
    expect(shortName.length).toBe(3);
    expect(shortName.startsWith('ab')).toBe(true);

    const blank = buildCreateKeyUrl({
      panelUrl: 'https://panel.example.com',
      appName: '   ',
      callbackUrl: 'https://bot.example.com/cb',
    });
    expect(new URL(blank).searchParams.get('name')).toBe(BRANDING.appNameForPanel);
  });

  it('builds /account/api-keys/update with merge default omitted and replace mode explicit', () => {
    const mergeUrl = new URL(
      buildUpdateKeyUrl({
        panelUrl: 'https://panel.example.com/',
        keyStart: 'ptlc_abc12345',
        serverPermissions: ['files.read', 'files.write'],
        mode: 'merge',
        callbackUrl: 'https://bot.example.com/cb',
      }),
    );

    expect(mergeUrl.pathname).toBe('/account/api-keys/update');
    expect(mergeUrl.searchParams.get('key_start')).toBe('ptlc_abc12345');
    expect(mergeUrl.searchParams.get('server_permissions')).toBe('files.read,files.write');
    expect(mergeUrl.searchParams.has('mode')).toBe(false);
    expect(mergeUrl.searchParams.has('user_permissions')).toBe(false);
    expect(mergeUrl.searchParams.get('callback_url')).toBe('https://bot.example.com/cb');

    const replaceUrl = new URL(
      buildUpdateKeyUrl({
        panelUrl: 'https://panel.example.com',
        keyStart: 'ptlc_xyz98765',
        adminPermissions: ['nodes.read'],
        mode: 'replace',
        callbackUrl: 'https://bot.example.com/cb',
      }),
    );

    expect(replaceUrl.searchParams.get('mode')).toBe('replace');
    expect(replaceUrl.searchParams.get('admin_permissions')).toBe('nodes.read');
  });

  it('builds OAuth redirect URL', () => {
    expect(
      buildOAuthRedirectUrl('https://panel.example.com/', '550e8400-e29b-41d4-a716-446655440000'),
    ).toBe(
      'https://panel.example.com/api/auth/oauth/redirect/550e8400-e29b-41d4-a716-446655440000',
    );
  });

  it('builds official Discord OAuth provider payload with and without guildId', () => {
    const basic = buildDiscordOAuthProviderPayload({
      clientId: '1234567890',
      clientSecret: 'discord-secret',
    });

    expect(basic).toMatchObject({
      name: 'Discord',
      client_id: '1234567890',
      client_secret: 'discord-secret',
      auth_url: 'https://discord.com/oauth2/authorize',
      token_url: 'https://discord.com/api/oauth2/token',
      info_url: 'https://discord.com/api/users/@me',
      scopes: ['email', 'identify'],
      identifier_path: '$.id',
      email_path: '$.email',
      username_path: '$.username',
      avatar_url_template: 'https://cdn.discordapp.com/avatars/{$.id}/{$.avatar}.png',
      pkce: true,
      basic_auth: false,
      api_linkable: false,
    });
    expect(basic.info_urls).toBeUndefined();

    const withGuild = buildDiscordOAuthProviderPayload({
      clientId: '1234567890',
      guildId: '987654321098765432',
      name: 'Guild Discord',
      apiLinkable: true,
    });

    expect(withGuild.name).toBe('Guild Discord');
    expect(withGuild.api_linkable).toBe(true);
    expect(withGuild.scopes).toEqual(['email', 'identify', 'guilds.members.read']);
    expect(withGuild.info_urls).toEqual({
      member: 'https://discord.com/api/users/@me/guilds/987654321098765432/member',
    });
  });

  it('builds Calagobot OIDC provider payload pointing to Calagobot OAuth endpoints', () => {
    const payload = buildCalagobotOidcProviderPayload({
      publicBaseUrl: 'https://calagobot.example.com///',
      clientId: 'oidc-client-id',
      clientSecret: 'oidc-client-secret',
      apiLinkable: true,
    });

    expect(payload).toMatchObject({
      name: BRANDING.name,
      client_id: 'oidc-client-id',
      client_secret: 'oidc-client-secret',
      auth_url: 'https://calagobot.example.com/oauth/authorize',
      token_url: 'https://calagobot.example.com/oauth/token',
      info_url: 'https://calagobot.example.com/oauth/userinfo',
      scopes: ['openid', 'profile', 'email', 'discord.roles'],
      identifier_path: '$.sub',
      email_path: '$.email',
      username_path: '$.preferred_username',
      avatar_url_template: '{$.picture}',
      pkce: true,
      basic_auth: false,
      api_linkable: true,
    });
  });
});

describe('CalagopusClient core HTTP behavior', () => {
  it('always sends Authorization: Bearer, User-Agent, Accept, and optional Calagopus-User', async () => {
    const { fetchFn, calls } = createMockFetch(() =>
      jsonResponse({
        user: {
          uuid: 'user-1',
          username: 'caloptreyx',
          email: 'dev@caloptreyx.dev',
          admin: true,
        } as ApiFullUser,
      }),
    );

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com/',
      apiKey: 'cal_secret_token_123',
      impersonateUserUuid: 'target-user-uuid',
      fetchFn,
    });

    const profile = await client.account.getProfile();
    expect(profile.username).toBe('caloptreyx');
    expect(calls).toHaveLength(1);

    const first = calls[0]!;
    expect(first.method).toBe('GET');
    expect(first.parsedUrl.pathname).toBe('/api/client/account');
    expect(first.headers.get('Authorization')).toBe('Bearer cal_secret_token_123');
    expect(first.headers.get('Calagopus-User')).toBe('target-user-uuid');
    expect(first.headers.get('User-Agent')).toBe(BRANDING.userAgent);
    expect(first.headers.get('Accept')).toBe('application/json');
  });

  it('omits Authorization and Calagopus-User when unauthenticated and supports withImpersonation', async () => {
    const { fetchFn, calls } = createMockFetch((call) => {
      if (call.parsedUrl.pathname === '/api/settings') {
        return jsonResponse({ time: '2026-11-28T00:00:00Z' } as Partial<PublicSettingsResponse>);
      }
      return jsonResponse({ user: { uuid: 'u2', username: 'alice' } });
    });

    const anon = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      fetchFn,
    });
    await anon.public.getSettings();

    expect(calls[0]!.headers.get('Authorization')).toBeNull();
    expect(calls[0]!.headers.get('Calagopus-User')).toBeNull();

    const adminClient = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'admin-key',
      fetchFn,
    });
    const impersonated = adminClient.withImpersonation('u2');
    await impersonated.account.getProfile();

    expect(calls[1]!.headers.get('Authorization')).toBe('Bearer admin-key');
    expect(calls[1]!.headers.get('Calagopus-User')).toBe('u2');
  });

  it('parses ApiErrorBody { errors: string[] } into CalagopusApiError', async () => {
    const { fetchFn } = createMockFetch(() =>
      jsonResponse(
        { errors: ['Invalid API key', 'Token has expired'] },
        401,
      ),
    );

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'bad-key',
      fetchFn,
    });

    await expect(client.account.getProfile()).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(CalagopusApiError);
      const apiErr = err as CalagopusApiError;
      expect(apiErr.status).toBe(401);
      expect(apiErr.errors).toEqual(['Invalid API key', 'Token has expired']);
      expect(apiErr.method).toBe('GET');
      expect(apiErr.path).toBe('/api/client/account');
      expect(apiErr.message).toContain('Invalid API key');
      return true;
    });
  });

  it('falls back cleanly when a non-2xx error body is plain text', async () => {
    const { fetchFn } = createMockFetch(() => textResponse('Bad Gateway from proxy', 502));

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      fetchFn,
      retryDelayMs: 0,
    });

    await expect(client.public.getLanguages()).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(CalagopusApiError);
      const apiErr = err as CalagopusApiError;
      expect(apiErr.status).toBe(502);
      expect(apiErr.errors).toEqual(['Bad Gateway from proxy']);
      return true;
    });
  });

  it('retries idempotent GETs on 429/502/503 up to 2 retries and never retries POSTs', async () => {
    const { fetchFn, calls } = createMockFetch((call, idx) => {
      if (call.method === 'GET') {
        if (idx === 0) {
          return jsonResponse({ errors: ['Rate limited'] }, 429, { 'Retry-After': '0' });
        }
        if (idx === 1) {
          return jsonResponse({ errors: ['Service unavailable'] }, 503);
        }
        return jsonResponse({ languages: ['en', 'fr'] });
      }
      return jsonResponse({ errors: ['Gateway failure'] }, 502);
    });

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'k',
      fetchFn,
      retryDelayMs: 0,
    });

    const languages = await client.public.getLanguages();
    expect(languages).toEqual(['en', 'fr']);
    expect(calls).toHaveLength(3);

    await expect(client.servers.power('srv-1', 'restart')).rejects.toBeInstanceOf(
      CalagopusApiError,
    );
    // Only 1 additional attempt for POST (no retries)
    expect(calls).toHaveLength(4);
  });
});

describe('CalagopusClient server, power, plaintext, and async 202 endpoints', () => {
  it('sends POST /api/client/servers/{uuid}/power with { action } payload', async () => {
    const { fetchFn, calls } = createMockFetch(() => jsonResponse({}));
    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'key',
      fetchFn,
    });

    await client.servers.power('srv-uuid-123', 'restart');
    await client.servers.sendCommand('srv-uuid-123', 'say hello world');

    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.parsedUrl.pathname).toBe('/api/client/servers/srv-uuid-123/power');
    expect(calls[0]!.headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(calls[0]!.body ?? '{}')).toEqual({ action: 'restart' });

    expect(calls[1]!.method).toBe('POST');
    expect(calls[1]!.parsedUrl.pathname).toBe('/api/client/servers/srv-uuid-123/command');
    expect(JSON.parse(calls[1]!.body ?? '{}')).toEqual({ command: 'say hello world' });
  });

  it('handles text/plain GET and POST endpoints accurately', async () => {
    const { fetchFn, calls } = createMockFetch((call) => {
      if (call.parsedUrl.pathname.includes('/databases/instances/')) {
        return textResponse('db log line 1');
      }
      if (call.parsedUrl.pathname.endsWith('/logs')) {
        return textResponse('[INFO] Server started\n[INFO] Done!');
      }
      if (call.parsedUrl.pathname.includes('/logs/crashes/')) {
        return textResponse('java.lang.OutOfMemoryError');
      }
      if (call.parsedUrl.pathname.endsWith('/files/contents')) {
        return textResponse('motd=Calagobot Server\nmax-players=20\n');
      }
      if (call.parsedUrl.pathname.includes('/files/revisions/')) {
        return textResponse('motd=Old Config\n');
      }
      if (call.parsedUrl.pathname.endsWith('/files/write')) {
        return jsonResponse({});
      }
      return textResponse('db log line 1');
    });

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'key',
      fetchFn,
    });

    const logs = await client.servers.getLogs('srv-1', 50);
    expect(logs).toBe('[INFO] Server started\n[INFO] Done!');
    expect(calls[0]!.headers.get('Accept')).toBe('text/plain');
    expect(calls[0]!.parsedUrl.searchParams.get('lines')).toBe('50');

    const crash = await client.servers.getCrashLog('srv-1', 7);
    expect(crash).toBe('java.lang.OutOfMemoryError');
    expect(calls[1]!.parsedUrl.pathname).toBe('/api/client/servers/srv-1/logs/crashes/7');
    expect(calls[1]!.headers.get('Accept')).toBe('text/plain');

    const content = await client.files.getContents('srv-1', '/server.properties');
    expect(content).toContain('motd=Calagobot Server');
    expect(calls[2]!.headers.get('Accept')).toBe('text/plain');
    expect(calls[2]!.parsedUrl.searchParams.get('file')).toBe('/server.properties');

    const revContent = await client.files.getRevisionContent('srv-1', '/server.properties', 3);
    expect(revContent).toBe('motd=Old Config\n');
    expect(calls[3]!.parsedUrl.pathname).toBe('/api/client/servers/srv-1/files/revisions/3');
    expect(calls[3]!.parsedUrl.searchParams.get('file')).toBe('/server.properties');

    await client.files.write('srv-1', '/server.properties', 'motd=Updated\n');
    expect(calls[4]!.method).toBe('POST');
    expect(calls[4]!.parsedUrl.pathname).toBe('/api/client/servers/srv-1/files/write');
    expect(calls[4]!.parsedUrl.searchParams.get('file')).toBe('/server.properties');
    expect(calls[4]!.headers.get('Content-Type')).toBe('text/plain');
    expect(calls[4]!.body).toBe('motd=Updated\n');

    const dbLogs = await client.databases.getInstanceLogs('srv-1', 'inst-9', 200);
    expect(dbLogs).toBe('db log line 1');
    expect(calls[5]!.parsedUrl.pathname).toBe(
      '/api/client/servers/srv-1/databases/instances/inst-9/logs',
    );
    expect(calls[5]!.headers.get('Accept')).toBe('text/plain');
    expect(calls[5]!.parsedUrl.searchParams.get('lines')).toBe('200');
  });

  it('handles 202 async operation responses and 200 synchronous responses for file ops', async () => {
    const sampleEntry: DirectoryEntry = {
      name: 'archive.tar.gz',
      mode: '-rw-r--r--',
      mode_bits: '0644',
      size: 2048,
      size_physical: 4096,
      editable: false,
      inner_editable: false,
      directory: false,
      file: true,
      symlink: false,
      virtual: false,
      mime: 'application/gzip',
      created: '2026-11-28T00:00:00Z',
      modified: '2026-11-28T00:00:00Z',
    };

    const { fetchFn, calls } = createMockFetch((call) => {
      if (call.parsedUrl.pathname.endsWith('/files/compress')) {
        return jsonResponse({ identifier: 'op-compress-1' } satisfies AsyncOperationResponse, 202);
      }
      if (call.parsedUrl.pathname.endsWith('/files/copy')) {
        return jsonResponse({ entry: sampleEntry }, 200);
      }
      if (call.parsedUrl.pathname.endsWith('/files/decompress')) {
        return jsonResponse({ identifier: 'op-decompress-2' }, 202);
      }
      if (call.parsedUrl.pathname.endsWith('/files/pull')) {
        return jsonResponse({ identifier: 'op-pull-3' }, 202);
      }
      if (call.parsedUrl.pathname.endsWith('/settings/install')) {
        return jsonResponse({}, 202);
      }
      return jsonResponse({}, 202);
    });

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'key',
      fetchFn,
    });

    const compressRes = await client.files.compress('srv-1', {
      format: 'tar_gz',
      root: '/',
      files: ['world'],
    });
    expect(compressRes).toEqual({ identifier: 'op-compress-1' });

    const copyRes = await client.files.copy('srv-1', '/config.yml', '/config.bak.yml', true, true);
    expect(copyRes).toEqual({ entry: sampleEntry });

    const decompressRes = await client.files.decompress('srv-1', '/', 'archive.tar.gz', false);
    expect(decompressRes).toEqual({ identifier: 'op-decompress-2' });

    const pullRes = await client.files.pull('srv-1', {
      root: '/plugins',
      url: 'https://example.com/plugin.jar',
    });
    expect(pullRes).toEqual({ identifier: 'op-pull-3' });

    await client.backups.delete('srv-1', 'bkp-1');
    await client.settings.reinstall('srv-1', true, true);

    expect(calls[5]!.parsedUrl.pathname).toBe('/api/client/servers/srv-1/settings/install');
    expect(JSON.parse(calls[5]!.body ?? '{}')).toEqual({
      truncate_directory: true,
      start_on_completion: true,
    });
  });

  it('encodes multi-value download params and TrashSelector correctly', async () => {
    const { fetchFn, calls } = createMockFetch((call) => {
      if (call.parsedUrl.pathname.endsWith('/files/download')) {
        return jsonResponse({ url: 'https://node.example.com/download/token' });
      }
      return jsonResponse({ deleted: 3 });
    });

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'key',
      fetchFn,
    });

    const downloadUrl = await client.files.getDownloadUrl(
      'srv-1',
      '/logs',
      ['latest.log', 'crash.log'],
      false,
      'zip',
    );
    expect(downloadUrl).toBe('https://node.example.com/download/token');
    expect(calls[0]!.parsedUrl.searchParams.get('root')).toBe('/logs');
    expect(calls[0]!.parsedUrl.searchParams.getAll('files')).toEqual(['latest.log', 'crash.log']);
    expect(calls[0]!.parsedUrl.searchParams.get('directory')).toBe('false');
    expect(calls[0]!.parsedUrl.searchParams.get('archive_format')).toBe('zip');

    const emptyAll = await client.files.emptyTrash('srv-1');
    expect(emptyAll).toEqual({ deleted: 3 });
    expect(calls[1]!.method).toBe('DELETE');
    expect(JSON.parse(calls[1]!.body ?? '{}')).toEqual({ selector: { type: 'all' } });

    await client.files.emptyTrash('srv-1', ['uuid-1', 'uuid-2']);
    expect(JSON.parse(calls[2]!.body ?? '{}')).toEqual({
      selector: { type: 'uuids', uuids: ['uuid-1', 'uuid-2'] },
    });
  });
});

describe('CalagopusClient sub-clients coverage', () => {
  it('routes database explorer for both standard databases and managed instances', async () => {
    const { fetchFn, calls } = createMockFetch((call) => {
      if (call.parsedUrl.pathname.endsWith('/explorer/schema')) {
        return jsonResponse({ tables: [], truncated: false });
      }
      return jsonResponse({ results: [{ columns: [], rows: [], rows_affected: 1, truncated: false }] });
    });

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'key',
      fetchFn,
    });

    await client.databases.explorerSchema('srv-1', 'db-1');
    await client.databases.explorerSchema('srv-1', 'db-1', 'inst-1');
    await client.databases.explorerQuery('srv-1', 'db-1', 'SELECT 1', {
      rows: 50,
      readOnly: true,
    });
    await client.databases.explorerQuery('srv-1', 'db-1', 'SELECT 2', {
      rows: 10,
      readOnly: false,
      instanceUuid: 'inst-1',
    });

    expect(calls[0]!.parsedUrl.pathname).toBe(
      '/api/client/servers/srv-1/databases/db-1/explorer/schema',
    );
    expect(calls[1]!.parsedUrl.pathname).toBe(
      '/api/client/servers/srv-1/databases/instances/inst-1/databases/db-1/explorer/schema',
    );
    expect(calls[2]!.parsedUrl.pathname).toBe(
      '/api/client/servers/srv-1/databases/db-1/explorer/query',
    );
    expect(JSON.parse(calls[2]!.body ?? '{}')).toEqual({
      query: 'SELECT 1',
      rows: 50,
      read_only: true,
    });
    expect(calls[3]!.parsedUrl.pathname).toBe(
      '/api/client/servers/srv-1/databases/instances/inst-1/databases/db-1/explorer/query',
    );
  });

  it('calls network, startup, schedules, subusers, backups, mounts, devices, and account routes accurately', async () => {
    const { fetchFn, calls } = createMockFetch((call) => {
      const p = call.parsedUrl.pathname;
      if (p.endsWith('/account/api-keys/identifier/cal_1234')) {
        return jsonResponse({
          api_key: {
            uuid: 'key-uuid',
            name: 'Calagobot by Caloptreyx',
            key_start: 'cal_1234',
          } as ApiUserApiKey,
        });
      }
      if (p.endsWith('/account/sessions') && call.method === 'DELETE') {
        return jsonResponse({ deleted: 2 });
      }
      if (p.endsWith('/servers')) {
        return jsonResponse({ servers: paginated<ApiServer>([]) });
      }
      if (p.endsWith('/resources')) {
        return jsonResponse({
          resources: {
            memory_bytes: 1024,
            memory_limit_bytes: 4096,
            disk_bytes: 512,
            state: 'running',
            network: { rx_bytes: 10, tx_bytes: 20 },
            cpu_absolute: 12.5,
            uptime: 60_000,
          } satisfies ResourceUsage,
        });
      }
      if (p.endsWith('/backups') && call.method === 'POST') {
        return jsonResponse({ backup: { uuid: 'bkp-1', name: 'nightly' } as ApiServerBackup });
      }
      if (p.endsWith('/backups/usage')) {
        return jsonResponse({ usage: { server: 2, database_instance: 1 } });
      }
      if (p.endsWith('/settings/timezone') && call.method === 'GET') {
        return jsonResponse({ default_timezone: 'Europe/Paris' });
      }
      return jsonResponse({});
    });

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'key',
      fetchFn,
    });

    const apiKey = await client.account.getApiKeyByIdentifier('cal_1234');
    expect(apiKey.uuid).toBe('key-uuid');

    const revoked = await client.account.revokeOtherSessions();
    expect(revoked).toEqual({ deleted: 2 });

    await client.servers.list({ page: 2, perPage: 10, search: 'mc', other: true });
    expect(calls[2]!.parsedUrl.searchParams.get('page')).toBe('2');
    expect(calls[2]!.parsedUrl.searchParams.get('per_page')).toBe('10');
    expect(calls[2]!.parsedUrl.searchParams.get('search')).toBe('mc');
    expect(calls[2]!.parsedUrl.searchParams.get('other')).toBe('true');

    const resources = await client.servers.getResources('srv-1');
    expect(resources.state).toBe('running');

    const backup = await client.backups.create('srv-1', { name: 'nightly' });
    expect(backup.uuid).toBe('bkp-1');
    expect(JSON.parse(calls[4]!.body ?? '{}')).toEqual({
      name: 'nightly',
      ignored_files: [],
    });

    expect(await client.backups.getUsage('srv-1')).toEqual({ server: 2, database_instance: 1 });

    await client.network.connectTunnel('srv-1', 'srv-2');
    expect(calls[6]!.parsedUrl.pathname).toBe('/api/client/servers/srv-1/tunnel/connections');
    expect(JSON.parse(calls[6]!.body ?? '{}')).toEqual({ server: 'srv-2' });

    await client.network.disconnectTunnel('srv-1', 'conn-1', true);
    expect(calls[7]!.method).toBe('DELETE');
    expect(calls[7]!.parsedUrl.pathname).toBe('/api/client/servers/srv-1/tunnel/connections/conn-1');
    expect(calls[7]!.parsedUrl.searchParams.get('incoming')).toBe('true');

    await client.startup.updateCommand('srv-1', 'java -jar server.jar');
    expect(calls[8]!.method).toBe('PUT');
    expect(JSON.parse(calls[8]!.body ?? '{}')).toEqual({ command: 'java -jar server.jar' });

    await client.schedules.trigger('srv-1', 'sched-1', true);
    expect(JSON.parse(calls[9]!.body ?? '{}')).toEqual({ skip_condition: true });

    expect(await client.settings.getTimezone('srv-1')).toBe('Europe/Paris');

    await client.mounts.attach('srv-1', 'mnt-1');
    expect(JSON.parse(calls[11]!.body ?? '{}')).toEqual({ mount_uuid: 'mnt-1' });

    await client.devices.attach('srv-1', 'dev-1');
    expect(JSON.parse(calls[12]!.body ?? '{}')).toEqual({ device_uuid: 'dev-1' });
  });

  it('calls admin stats, nodes, servers, users, and OAuth lookup/mapping endpoints accurately', async () => {
    const mockGeneralStats: AdminGeneralStats = {
      users: 10,
      servers: 25,
      locations: 2,
      nodes: 4,
      nest_eggs: 12,
      database_hosts: 2,
      backup_configurations: 1,
      roles: 3,
    };

    const period = {
      total: 10,
      successful: 9,
      successful_bytes: 1024,
      failed: 1,
      deleted: 0,
      deleted_bytes: 0,
    };
    const mockBackupStats: AdminBackupStats = {
      all_time: period,
      today: period,
      week: period,
      month: period,
    };

    const mockOverview: AdminApiNodeSystemOverview = {
      version: '1.0.0',
      local_time: '2026-11-28T00:00:00Z',
      container_type: 'official',
      cpu: {
        name: 'EPYC',
        brand: 'AMD EPYC',
        vendor_id: 'AuthenticAMD',
        frequency_mhz: 3200,
        cpu_count: 16,
      },
      memory: {
        total_bytes: 64_000_000_000,
        free_bytes: 32_000_000_000,
        used_bytes: 32_000_000_000,
        used_bytes_process: 500_000_000,
      },
      servers: { total: 10, online: 7, offline: 3 },
      architecture: 'x86_64',
      kernel_version: '6.11.0',
    };

    const mockNodeStats: AdminApiNodeSystemStats = {
      cpu: { used: 22.5, threads: 16, model: 'AMD EPYC' },
      network: {
        received: 1,
        received_packets: 1,
        receiving_rate: 1,
        received_packets_rate: 1,
        sent: 2,
        sent_packets: 2,
        sending_rate: 2,
        sending_packets_rate: 2,
      },
      memory: { used: 10, used_process: 2, total: 64 },
      disk: { used: 100, total: 500, read: 1, reading_rate: 0, written: 2, writing_rate: 0 },
    };

    const mockOAuthLink = {
      uuid: 'link-1',
      identifier: '123456789012345678',
      created: '2026-11-28T00:00:00Z',
      user: { uuid: 'user-uuid-1', username: 'caloptreyx' },
    } as AdminApiUserOAuthLink;

    const mockMapping: AdminApiOAuthProviderMapping = {
      uuid: 'map-1',
      name: 'Admin Discord Role',
      matcher: {
        type: 'field_contains',
        source: 'member',
        path: '$.roles',
        contains: '999999999',
      },
      mapping: {
        type: 'role',
        role_uuid: 'role-uuid-1',
        revoke_unmatched: true,
      },
      created: '2026-11-28T00:00:00Z',
    };

    const { fetchFn, calls } = createMockFetch((call) => {
      const p = call.parsedUrl.pathname;
      if (p === '/api/admin/stats/general') return jsonResponse({ stats: mockGeneralStats });
      if (p === '/api/admin/stats/backups') return jsonResponse(mockBackupStats);
      if (p === '/api/admin/nodes/node-1/system/overview') return jsonResponse(mockOverview);
      if (p === '/api/admin/nodes/node-1/system/stats') return jsonResponse({ stats: mockNodeStats });
      if (p === '/api/admin/nodes/node-1/bandwidth') {
        return jsonResponse({ enabled: true, ready: true, reason: null });
      }
      if (p === '/api/admin/oauth-providers/prov-1/users/identifier/123456789012345678') {
        return jsonResponse({ user_oauth_link: mockOAuthLink });
      }
      if (p === '/api/admin/oauth-providers/prov-1/mappings' && call.method === 'GET') {
        return jsonResponse({ oauth_mappings: paginated([mockMapping]) });
      }
      if (p === '/api/admin/oauth-providers/prov-1/mappings' && call.method === 'POST') {
        return jsonResponse({ oauth_mapping: mockMapping });
      }
      if (p === '/api/admin/activity') {
        return jsonResponse({ activities: paginated([]) });
      }
      return jsonResponse({});
    });

    const client = new CalagopusClient({
      baseUrl: 'https://panel.example.com',
      apiKey: 'admin-key',
      fetchFn,
    });

    expect(await client.admin.getGeneralStats()).toEqual(mockGeneralStats);
    expect(await client.admin.getBackupStats()).toEqual(mockBackupStats);
    expect(await client.admin.getNodeSystemOverview('node-1')).toEqual(mockOverview);
    expect(await client.admin.getNodeSystemStats('node-1')).toEqual(mockNodeStats);
    expect(await client.admin.getNodeBandwidth('node-1')).toEqual({
      enabled: true,
      ready: true,
      reason: null,
    });

    const foundLink = await client.admin.lookupOAuthUser('prov-1', '123456789012345678');
    expect(foundLink.uuid).toBe('link-1');
    expect(foundLink.user.uuid).toBe('user-uuid-1');

    const mappings = await client.admin.listOAuthMappings('prov-1', 1, 10);
    expect(mappings.data).toEqual([mockMapping]);

    const createdMapping = await client.admin.createOAuthMapping('prov-1', {
      name: mockMapping.name,
      matcher: mockMapping.matcher,
      mapping: mockMapping.mapping,
    });
    expect(createdMapping.uuid).toBe('map-1');

    await client.admin.deleteOAuthMapping('prov-1', 'map-1');
    const deleteMapCall = calls.find(
      (c) => c.method === 'DELETE' && c.parsedUrl.pathname.endsWith('/mappings/map-1'),
    );
    expect(deleteMapCall).toBeDefined();

    await client.admin.deleteServer('srv-99', true);
    const deleteServerCall = calls.find(
      (c) => c.method === 'DELETE' && c.parsedUrl.pathname === '/api/admin/servers/srv-99',
    );
    expect(JSON.parse(deleteServerCall?.body ?? '{}')).toEqual({ force: true });

    await client.admin.getActivity(1, 20, 'login', 'user-uuid-1');
    const actCall = calls.find((c) => c.parsedUrl.pathname === '/api/admin/activity');
    expect(actCall?.parsedUrl.searchParams.get('user')).toBe('user-uuid-1');
    expect(actCall?.parsedUrl.searchParams.get('search')).toBe('login');
  });
});
