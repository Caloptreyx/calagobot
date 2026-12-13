import { ComponentType, MessageFlags } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { getTranslator, loadCatalog, SUPPORTED_LOCALES } from '../src/i18n/index.js';
import { decodeCustomId } from '../src/discord/ui/custom-id.js';
import { inspectV2Metrics, type V2MessagePayload, type V2TopLevelComponent } from '../src/discord/ui/v2.js';
import { ALL_COMMANDS } from '../src/discord/commands/index.js';
import { aboutCommand } from '../src/discord/commands/about.js';
import { accountCommand } from '../src/discord/commands/account.js';
import { aclCommand } from '../src/discord/commands/acl.js';
import { adminCommand, buildNodeMonitorPayload } from '../src/discord/commands/admin.js';
import { backupsCommand } from '../src/discord/commands/backups.js';
import { configCommand } from '../src/discord/commands/config.js';
import { buildLiveConsolePayload, consoleCommand } from '../src/discord/commands/console.js';
import { databaseCommand } from '../src/discord/commands/database.js';
import { filesCommand } from '../src/discord/commands/files.js';
import { helpCommand } from '../src/discord/commands/help.js';
import { languageCommand } from '../src/discord/commands/language.js';
import { networkCommand } from '../src/discord/commands/network.js';
import { buildServerControlPayload, serverCommand } from '../src/discord/commands/server.js';
import type { BotContext } from '../src/discord/context.js';
import type { PersistentPanelRecord } from '../src/db/index.js';
import type { ConsoleSessionView } from '../src/runtime/console-manager.js';

interface SerializedNode {
  type?: number;
  content?: string;
  custom_id?: string;
  label?: string;
  url?: string;
  style?: number;
  placeholder?: string;
  options?: Array<{
    label: string;
    value: string;
    description?: string;
    default?: boolean;
  }>;
  components?: SerializedNode[];
  accessory?: SerializedNode;
}

function serializeComponents(components: readonly V2TopLevelComponent[]): SerializedNode[] {
  return components.map((c) =>
    'toJSON' in c && typeof c.toJSON === 'function'
      ? (c.toJSON() as unknown as SerializedNode)
      : (c as unknown as SerializedNode),
  );
}

function collectNodes(nodes: readonly SerializedNode[]): SerializedNode[] {
  const out: SerializedNode[] = [];
  const visit = (node: SerializedNode | undefined) => {
    if (!node || typeof node !== 'object') return;
    out.push(node);
    if (Array.isArray(node.components)) {
      for (const child of node.components) visit(child);
    }
    if (node.accessory) visit(node.accessory);
  };
  for (const n of nodes) visit(n);
  return out;
}

function extractAllText(components: readonly V2TopLevelComponent[]): string {
  return collectNodes(serializeComponents(components))
    .filter((n) => n.type === ComponentType.TextDisplay && typeof n.content === 'string')
    .map((n) => n.content!)
    .join('\n');
}

function countMarkdownHeadings(text: string): number {
  const stripped = text.replace(/```[\s\S]*?```/g, '');
  return stripped
    .split('\n')
    .filter((line) => /^#{1,3}\s+\S/.test(line.trim())).length;
}

function validateHelpOverviewPayload(components: readonly V2TopLevelComponent[]): {
  ok: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  const text = extractAllText(components);
  const allNodes = collectNodes(serializeComponents(components));

  if (!text.includes('`/account login`')) reasons.push('missing /account login');
  if (!text.includes('`/server list`')) reasons.push('missing /server list');
  if (countMarkdownHeadings(text) !== 1) {
    reasons.push(`expected 1 heading, got ${countMarkdownHeadings(text)}`);
  }
  if (/\bguilds\b/i.test(text) || /\blive consoles\b/i.test(text) || /Made by/i.test(text)) {
    reasons.push('contains legacy runtime/credit strip');
  }

  const select = allNodes.find((n) => n.type === ComponentType.StringSelect);
  if (!select?.options?.some((o) => o.value === 'overview')) {
    reasons.push('missing overview category option');
  }
  if (select?.options?.some((o) => /bot stats/i.test(o.description ?? ''))) {
    reasons.push('overview select description still mentions bot stats');
  }

  const links = allNodes
    .filter((n) => n.type === ComponentType.Button && typeof n.url === 'string')
    .map((n) => n.url!);
  for (const expectedUrl of [
    'https://panel.example.com',
    'https://github.com/Caloptreyx/calagobot',
    'https://bot.example.com/tos',
    'https://bot.example.com/privacy',
  ]) {
    if (!links.includes(expectedUrl)) reasons.push(`missing link ${expectedUrl}`);
  }

  return { ok: reasons.length === 0, reasons };
}

function createMockBotContext(overrides: Partial<BotContext> = {}): BotContext {
  const base = {
    env: {
      PUBLIC_BASE_URL: 'https://bot.example.com',
      DEFAULT_PANEL_URL: 'https://panel.example.com',
      DEFAULT_LOCALE: 'en',
      DEFAULT_OAUTH_PROVIDER_UUID: undefined,
      ALLOW_CUSTOM_PANEL_URL: false,
      ENABLE_THREAD_CONSOLE: false,
      MAX_CONSOLES_PER_USER: 3,
      CONSOLE_IDLE_TIMEOUT_SECONDS: 900,
      CONSOLE_MAX_DURATION_SECONDS: 3600,
      PANEL_REFRESH_INTERVAL_SECONDS: 60,
      ENCRYPTION_KEY: '0'.repeat(64),
    },
    startedAt: Date.now() - 3_725_000,
    client: {
      ws: { ping: 24 },
      guilds: { cache: { size: 12 } },
      user: {
        displayAvatarURL: () => 'https://cdn.example.com/avatar.png',
      },
    },
    consoles: {
      listAllSessions: () => [
        {
          panelId: 'con-1',
          serverUuid: 'srv-uuid-1',
          serverName: 'Survival',
          panelUrl: 'https://panel.example.com',
          ownerDiscordId: 'user-1',
          guildId: 'guild-1',
          channelId: 'chan-1',
          messageId: 'msg-1',
          threadId: null,
          isEphemeral: false,
          state: 'running',
          latestStats: null,
          lines: [],
          startedAt: Date.now(),
          lastActivityAt: Date.now(),
          connected: true,
          permissions: ['*'],
        },
      ],
      listSessionsByOwner: () => [],
    },
    repos: {
      preferences: {
        get: async () => null,
        setLocale: async () => {},
      },
      guilds: {
        get: async () => ({
          guildId: 'guild-1',
          panelUrl: 'https://panel.example.com',
          authMode: 'consent_only',
          oauthProviderUuid: null,
          adminApiKeyEncrypted: null,
          auditChannelId: null,
          defaultLocale: 'en',
          allowThreadConsole: false,
          allowCustomPanels: false,
        }),
      },
      userAccounts: {
        listByDiscordUser: async () => [],
        getByDiscordAndPanel: async () => null,
      },
      acl: {
        listRules: async () => [],
      },
      systemKv: {
        get: async () => null,
      },
    },
    acl: {
      authorizeLocal: async () => ({ allowed: true }),
    },
    audit: {
      log: async () => {},
    },
    render: {
      renderServerList: async () => Buffer.from('PNG_LIST'),
      renderServerDashboard: async () => Buffer.from('PNG_DASH'),
      renderNodeMonitor: async () => Buffer.from('PNG_NODES'),
    },
    logger: {
      info: () => {},
      warn: () => {},
      error: () => {},
      debug: () => {},
    },
  };

  return { ...base, ...overrides } as unknown as BotContext;
}

function createChatInputMock(opts: {
  subcommand?: string;
  strings?: Record<string, string | null>;
  booleans?: Record<string, boolean | null>;
  integers?: Record<string, number | null>;
} = {}) {
  let captured: V2MessagePayload | null = null;
  let shownModal: { toJSON(): Record<string, unknown> } | null = null;

  const interaction = {
    id: '123456789012345678',
    guildId: 'guild-1',
    channelId: 'chan-1',
    locale: 'en-US',
    guildLocale: 'en-US',
    deferred: false,
    replied: false,
    user: {
      id: 'user-1',
      displayAvatarURL: () => 'https://cdn.example.com/user.png',
    },
    memberPermissions: {
      has: () => true,
    },
    member: {
      roles: { cache: new Map() },
      permissions: { has: () => true },
    },
    options: {
      getSubcommand: () => opts.subcommand ?? '',
      getString: (name: string) => opts.strings?.[name] ?? null,
      getBoolean: (name: string) => opts.booleans?.[name] ?? null,
      getInteger: (name: string) => opts.integers?.[name] ?? null,
      getRole: () => null,
      getUser: () => null,
      getChannel: () => null,
    },
    deferReply: vi.fn(async () => {
      interaction.deferred = true;
    }),
    editReply: vi.fn(async (payload: V2MessagePayload) => {
      captured = payload;
      interaction.replied = true;
      return { id: 'reply-1', url: 'https://discord.com/channels/guild-1/chan-1/reply-1' };
    }),
    reply: vi.fn(async (payload: V2MessagePayload) => {
      captured = payload;
      interaction.replied = true;
      return { id: 'reply-1', url: 'https://discord.com/channels/guild-1/chan-1/reply-1' };
    }),
    showModal: vi.fn(async (modal: { toJSON(): Record<string, unknown> }) => {
      shownModal = modal;
    }),
  };

  return {
    interaction,
    getCaptured: () => captured,
    getShownModal: () => shownModal,
  };
}

describe('/help and /about redesigned layouts', () => {
  it('renders /help overview with getting-started commands, category select, links, and no runtime strip', async () => {
    const ctx = createMockBotContext();
    const { interaction, getCaptured } = createChatInputMock();

    await helpCommand.execute(interaction as never, ctx);
    const payload = getCaptured();
    expect(payload).not.toBeNull();
    expect((payload!.flags & MessageFlags.IsComponentsV2) !== 0).toBe(true);

    const metrics = inspectV2Metrics(payload!.components);
    expect(metrics.withinLimits).toBe(true);

    const check = validateHelpOverviewPayload(payload!.components);
    expect(check).toEqual({ ok: true, reasons: [] });

    const text = extractAllText(payload!.components);
    expect(text).toContain('/language');
    expect(text).toContain('/about');
    expect(text).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
  });

  it('rejects the legacy /help payload shape that had a runtime strip and lacked getting-started commands', () => {
    const legacyPayloadComponents = [
      {
        type: ComponentType.Container,
        components: [
          {
            type: ComponentType.TextDisplay,
            content:
              '## 🖥️ Welcome to Calagobot!\n' +
              'Your Calagopus server wingman — manage servers, consoles & files right from Discord.\n' +
              '-# v1.0.0 · Made by Caloptreyx · 🌐 **12** guilds · 🖥️ **1** live consoles · 📁 **13** commands · 🗣️ **37** languages',
          },
          {
            type: ComponentType.TextDisplay,
            content: '### Calagobot Command Reference\n🖥️ **Server & Runtime**',
          },
        ],
      },
    ] as unknown as V2TopLevelComponent[];

    const check = validateHelpOverviewPayload(legacyPayloadComponents);
    expect(check.ok).toBe(false);
    expect(check.reasons).toContain('missing /account login');
    expect(check.reasons).toContain('missing /server list');
    expect(check.reasons).toContain('contains legacy runtime/credit strip');
  });

  it('navigates /help categories via select menu while preserving overview option and link destinations', async () => {
    const ctx = createMockBotContext();
    let editedComponents: V2TopLevelComponent[] | null = null;

    const selectInteraction = {
      id: 'sel-1',
      guildId: 'guild-1',
      channelId: 'chan-1',
      locale: 'en-US',
      guildLocale: 'en-US',
      values: ['server'],
      user: { id: 'user-1' },
      isStringSelectMenu: () => true,
      deferUpdate: vi.fn(async () => {}),
      editReply: vi.fn(async (data: { components: V2TopLevelComponent[] }) => {
        editedComponents = data.components;
      }),
    };

    const decoded = decodeCustomId('cb:v1:help:cat')!;
    await helpCommand.handleSelect!(selectInteraction as never, decoded, ctx);

    expect(editedComponents).not.toBeNull();
    expect(inspectV2Metrics(editedComponents!).withinLimits).toBe(true);

    const text = extractAllText(editedComponents!);
    expect(countMarkdownHeadings(text)).toBe(1);
    expect(text).toContain('`/server list`');
    expect(text).toContain('`/server control`');
    expect(text).not.toMatch(/\bguilds\b/i);
    expect(text).not.toMatch(/\blive consoles\b/i);

    const nodes = collectNodes(serializeComponents(editedComponents!));
    const select = nodes.find((n) => n.type === ComponentType.StringSelect);
    expect(select?.options?.map((o) => o.value)).toEqual([
      'overview',
      'account',
      'server',
      'console',
      'files',
      'backups',
      'database',
      'network',
      'acl',
      'admin',
    ]);
    expect(select?.options?.find((o) => o.value === 'server')?.default).toBe(true);
    expect(select?.options?.find((o) => o.value === 'overview')?.default).toBe(false);
  });

  it('moves runtime counts and version metadata to /about', async () => {
    const ctx = createMockBotContext();
    const { interaction, getCaptured } = createChatInputMock();

    await aboutCommand.execute(interaction as never, ctx);
    const payload = getCaptured();
    expect(payload).not.toBeNull();
    expect(inspectV2Metrics(payload!.components).withinLimits).toBe(true);

    const text = extractAllText(payload!.components);
    expect(countMarkdownHeadings(text)).toBe(1);
    expect(text).toContain('v1.0.0');
    expect(text).toContain('24ms');
    expect(text).toContain('12'); // guilds count
    expect(text).toContain('1'); // active live consoles count
    expect(text).toContain('Command groups `13`');
    expect(text).toContain('`81` actions');
    expect(text).toContain(String(SUPPORTED_LOCALES.length)); // 37 languages
    expect(text).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    const links = collectNodes(serializeComponents(payload!.components))
      .filter((n) => n.type === ComponentType.Button && typeof n.url === 'string')
      .map((n) => n.url!);
    expect(links).toEqual([
      'https://panel.example.com',
      'https://github.com/Caloptreyx/calagobot',
      'https://bot.example.com/tos',
      'https://bot.example.com/privacy',
    ]);
  });
});

describe('Custom command payloads, confirmation targets, verbatim console & Discord limits', () => {
  it.each([[1, 1], [1, 3], [2, 3], [3, 3]])(
    'keeps server list button IDs unique on page %i of %i, including disabled buttons',
    async (page, pages) => {
      const servers = {
        list: async () => ({
          page, total: pages * 6, per_page: 6,
          data: [{ uuid: 'abc', uuid_short: 'abc', name: 'Test', node_name: 'Node',
            limits: { cpu: 100, memory: 512 }, egg: { name: 'Paper' } }],
        }),
        getResources: async () => null,
      };
      const ctx = createMockBotContext({
        acl: { authorize: async () => ({ allowed: true, client: { servers } }) } as never,
      });
      const call = createChatInputMock({ subcommand: 'list', integers: { page } });
      await serverCommand.execute(call.interaction as never, ctx);
      const ids = collectNodes(serializeComponents(call.getCaptured()!.components))
        .filter(n => n.type === ComponentType.Button).map(n => n.custom_id);
      expect(new Set(ids).size).toBe(3);
      expect(ids.map(id => Number(id?.split(':')[4]))).toEqual([
        Math.max(1, page - 1), page, Math.min(pages, page + 1),
      ]);
    },
  );

  const tr = getTranslator('en');

  it('preserves verbatim ANSI console lines, explicit state, and clean controls in buildLiveConsolePayload', async () => {
    const rawLine = '\x1b[32m[12:00:00 INFO]: Done (2.412s)! For help, type "help"\x1b[0m';
    const session: ConsoleSessionView = {
      panelId: 'panel-abc12345',
      serverUuid: '00000000-0000-0000-0000-000000000001',
      serverName: 'Survival SMP',
      panelUrl: 'https://panel.example.com',
      ownerDiscordId: 'user-1',
      guildId: 'guild-1',
      channelId: 'chan-1',
      messageId: 'msg-1',
      threadId: null,
      isEphemeral: true,
      state: 'running',
      latestStats: {
        memory_bytes: 1_073_741_824,
        memory_limit_bytes: 4_294_967_296,
        cpu_absolute: 37.4,
        disk_bytes: 5_368_709_120,
        network: { rx_bytes: 1024, tx_bytes: 2048 },
        state: 'running',
        uptime: 60_000,
      },
      lines: [rawLine],
      startedAt: Date.now(),
      lastActivityAt: Date.now(),
      connected: true,
      permissions: ['*'],
    };

    const active = buildLiveConsolePayload(session, tr, {
      expiringSoon: true,
      snippets: [{ uuid: 'snip-1', name: 'Save All', command: 'save-all' } as never],
    });
    expect(inspectV2Metrics(active.components).withinLimits).toBe(true);
    const activeText = extractAllText(active.components);
    expect(countMarkdownHeadings(activeText)).toBe(1);
    expect(activeText).toContain('Survival SMP');
    expect(activeText).toContain('Online');
    expect(activeText).toContain('Done (2.412s)! For help, type "help"');
    expect(activeText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    const timeouts = { CONSOLE_IDLE_TIMEOUT_SECONDS: 450, CONSOLE_MAX_DURATION_SECONDS: 5400 };
    const closed = buildLiveConsolePayload(session, tr, { closedReason: 'idle_timeout', timeouts });
    expect(inspectV2Metrics(closed.components).withinLimits).toBe(true);
    const closedText = extractAllText(closed.components);
    expect(closedText).toContain('7.5m');
    const expired = buildLiveConsolePayload(session, tr, { closedReason: 'max_duration', timeouts });
    expect(extractAllText(expired.components)).toContain('90m');
    expect(closedText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    const emptyCloseCtx = createMockBotContext({
      consoles: {
        listAllSessions: () => [],
        listSessionsByOwner: () => [],
        getSession: () => null,
      } as never,
    });
    const emptyClose = createChatInputMock({ subcommand: 'close' });
    await consoleCommand.execute(emptyClose.interaction as never, emptyCloseCtx);
    expect(extractAllText(emptyClose.getCaptured()!.components)).toContain(
      'You have no active live console sessions.',
    );

    let openedEphemeral: boolean | undefined;
    const reconnCtx = createMockBotContext({
      repos: {
        ...createMockBotContext().repos,
        panels: {
          getById: async () => ({
            id: 'panel-1',
            panelType: 'live_console',
            guildId: 'guild-1',
            channelId: 'chan-1',
            messageId: 'msg-1',
            threadId: null,
            ownerDiscordId: 'user-1',
            panelUrl: 'https://panel.example.com',
            serverUuid: '11111111-2222-3333-4444-555555555555',
            nodeUuid: null,
            refreshIntervalSeconds: 2,
            active: false,
            config: {},
            lastRefreshedAt: null,
            expiresAt: null,
            createdAt: 0,
            updatedAt: 0,
          }),
          create: async () => {
            throw new Error('should not create channel panel for ephemeral reconnect');
          },
        } as never,
      } as never,
      acl: {
        authorizeLocal: async () => ({ allowed: true }),
        authorize: async () => ({
          allowed: true,
          panelUrl: 'https://panel.example.com',
          client: {
            servers: {
              get: async () => ({
                uuid: '11111111-2222-3333-4444-555555555555',
                uuid_short: '11111111',
                name: 'Survival SMP',
                is_owner: true,
                permissions: ['*'],
              }),
              getEggCommandSnippets: async () => [],
            },
          },
        }),
      } as never,
      consoles: {
        listAllSessions: () => [],
        listSessionsByOwner: () => [],
        openSession: async (opts: { isEphemeral: boolean }) => {
          openedEphemeral = opts.isEphemeral;
        },
      } as never,
    });
    const reconnBtn = createChatInputMock();
    await consoleCommand.handleButton!(
      reconnBtn.interaction as never,
      { namespace: 'con', action: 'reconn', args: ['panel-1'], raw: 'cb:v1:con:reconn:panel-1' },
      reconnCtx,
    );
    expect(openedEphemeral).toBe(true);
  });

  it('builds server control and node monitor persistent payloads without placeholder leaks', async () => {
    let dashboardProps: Record<string, unknown> | null = null;
    const ctx = createMockBotContext({
      render: {
        renderServerDashboard: async (props: Record<string, unknown>) => {
          dashboardProps = props;
          return Buffer.from('PNG_DASH');
        },
        renderNodeMonitor: async () => Buffer.from('PNG_NODES'),
      } as never,
    });
    const panel: PersistentPanelRecord = {
      id: 'pnl_1234567890',
      panelType: 'server_control',
      guildId: 'guild-1',
      channelId: 'chan-1',
      messageId: 'msg-1',
      threadId: null,
      ownerDiscordId: 'user-1',
      panelUrl: 'https://panel.example.com',
      serverUuid: '11111111-2222-3333-4444-555555555555',
      nodeUuid: null,
      refreshIntervalSeconds: 60,
      active: true,
      config: { showIp: true, showButtons: true },
      lastRefreshedAt: null,
      expiresAt: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const mockClient = {
      servers: {
        get: async () => ({
          uuid: panel.serverUuid,
          uuid_short: '11111111',
          name: 'Proxy Velocity',
          node_name: 'EU-Node-1',
          location_name: 'Frankfurt',
          is_suspended: false,
          node_maintenance_enabled: false,
          egg: { name: 'Velocity', docker_images: {} },
          limits: { cpu: 200, memory: 2048, disk: 10240 },
          allocation: { ip: '203.0.113.10', ip_alias: 'play.example.com', port: 25577 },
        }),
        getResources: async () => ({
          state: 'running',
          uptime: 120_000,
          cpu_absolute: 14.2,
          cpu_limit_absolute: 200,
          memory_bytes: 512 * 1024 * 1024,
          memory_limit_bytes: 2048 * 1024 * 1024,
          disk_bytes: 1024 * 1024 * 1024,
          network: { rx_bytes: 4096, tx_bytes: 8192 },
        }),
        getResourcesHistory: async () => ({ points: [] }),
        getEggCommandSnippets: async () => [],
      },
      admin: {
        listNodes: async () => ({
          total: 1,
          page: 1,
          per_page: 25,
          data: [
            {
              uuid: 'node-1',
              name: 'EU-Node-1',
              url: 'https://node1.example.com',
              public_url: 'https://node1.example.com',
              maintenance_enabled: false,
              memory: 65536,
              disk: 1024000,
              location: { name: 'Frankfurt' },
            },
          ],
        }),
        getGeneralStats: async () => ({ servers: 42 }),
        getNodeSystemStats: async () => ({
          cpu: { used: 22.5, threads: 16 },
          memory: { used: 16 * 1024 ** 3, total: 64 * 1024 ** 3 },
          disk: { used: 100 * 1024 ** 3, total: 1000 * 1024 ** 3 },
        }),
      },
    };

    const controlPayload = await buildServerControlPayload({
      panel,
      client: mockClient as never,
      ctx,
      tr,
    });
    expect((dashboardProps?.labels as Record<string, unknown> | undefined)?.footer).toBeUndefined();
    expect(inspectV2Metrics(controlPayload.components).withinLimits).toBe(true);
    const controlText = extractAllText(controlPayload.components);
    expect(countMarkdownHeadings(controlText)).toBe(1);
    expect(controlText).toContain('Proxy Velocity');
    expect(controlText).toContain('Online');
    expect(controlText).toContain('play.example.com:25577');
    expect(controlText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    const buttonLabels = collectNodes(serializeComponents(controlPayload.components))
      .filter((n) => n.type === ComponentType.Button && typeof n.label === 'string')
      .map((n) => n.label!);
    for (const label of buttonLabels) {
      expect(label).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
      expect(label.length).toBeLessThanOrEqual(80);
    }

    const nodePayload = await buildNodeMonitorPayload({
      panel,
      client: mockClient as never,
      ctx,
      tr,
    });
    expect(inspectV2Metrics(nodePayload.components).withinLimits).toBe(true);
    expect(extractAllText(nodePayload.components)).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
  });

  it('exercises representative replies across language, config, acl, account, backups, files, database, and network within V2 budgets', async () => {
    const mockServer = {
      uuid: '11111111-2222-3333-4444-555555555555',
      uuid_short: '11111111',
      name: 'Creative Plot Server With Very Long Display Name For Modal Clamping',
      is_owner: true,
      permissions: ['*'],
      node_name: 'Node-1',
      location_name: 'US',
      is_suspended: false,
      node_maintenance_enabled: false,
      sftp_host: 'sftp.example.com',
      sftp_port: 2022,
      startup: 'java -jar server.jar',
      image: 'ghcr.io/calagopus/java:21',
      auto_start_behavior: 'unless_stopped',
      auto_kill: { enabled: false, seconds: 0 },
      timezone: 'UTC',
      egg: { name: 'Paper', docker_images: {} },
      limits: { cpu: 100, memory: 4096, disk: 20480 },
      allocation: { ip: '198.51.100.5', ip_alias: null, port: 25565 },
    };

    const authorizedClient = {
      servers: {
        get: async () => mockServer,
        list: async () => ({ data: [mockServer], total: 1, page: 1, per_page: 25 }),
      },
      backups: {
        list: async () => ({
          data: [
            {
              uuid: 'bkp-uuid-12345678',
              name: 'Nightly Backup',
              is_locked: true,
              is_successful: true,
              bytes: 104_857_600,
              files: 420,
              created: '2026-12-12T00:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          per_page: 10,
        }),
        getUsage: async () => ({ server: 104_857_600, database_instance: 0 }),
      },
      files: {
        list: async () => ({
          entries: {
            data: [
              { name: 'server.properties', directory: false, symlink: false, size: 1240, mime: 'text/plain' },
              { name: 'plugins', directory: true, symlink: false, size: 0, mime: 'inode/directory' },
            ],
            total: 2,
            page: 1,
            per_page: 15,
          },
        }),
      },
      databases: {
        list: async () => ({
          data: [
            {
              uuid: 'db-uuid-12345678',
              name: 's1_luckperms',
              type: 'mysql',
              host: 'db.example.com',
              port: 3306,
              username: 'u1_abc',
            },
          ],
          total: 1,
          page: 1,
          per_page: 15,
        }),
      },
      network: {
        listAllocations: async () => ({
          data: [
            {
              uuid: 'alloc-uuid-12345678',
              ip: '198.51.100.5',
              ip_alias: 'mc.example.com',
              port: 25565,
              is_primary: true,
              notes: 'Main',
            },
          ],
          total: 1,
          page: 1,
          per_page: 20,
        }),
      },
    };

    const ctx = createMockBotContext({
      acl: {
        authorizeLocal: async () => ({ allowed: true }),
        authorize: async () => ({
          allowed: true,
          panelUrl: 'https://panel.example.com',
          client: authorizedClient,
        }),
      } as never,
    });

    // /language (default view + set en vs ja: no "English (English)" double naming, valid /language locale: hint)
    const langCall = createChatInputMock();
    await languageCommand.execute(langCall.interaction as never, ctx);
    expect(inspectV2Metrics(langCall.getCaptured()!.components).withinLimits).toBe(true);
    const langText = extractAllText(langCall.getCaptured()!.components);
    expect(langText).toContain('**English** (`en`)');
    expect(langText).not.toContain('English (English)');
    expect(langText).toContain('`/language locale:en`');
    expect(langText).not.toContain('/language set');
    expect(langText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    const langSetJa = createChatInputMock({ strings: { locale: 'ja' } });
    await languageCommand.execute(langSetJa.interaction as never, ctx);
    expect(extractAllText(langSetJa.getCaptured()!.components)).toContain('日本語 (Japanese)');

    // /config view & /config panel
    const cfgView = createChatInputMock({ subcommand: 'view' });
    await configCommand.execute(cfgView.interaction as never, ctx);
    expect(inspectV2Metrics(cfgView.getCaptured()!.components).withinLimits).toBe(true);
    expect(extractAllText(cfgView.getCaptured()!.components)).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    // /acl list (empty)
    const aclList = createChatInputMock({ subcommand: 'list' });
    await aclCommand.execute(aclList.interaction as never, ctx);
    expect(inspectV2Metrics(aclList.getCaptured()!.components).withinLimits).toBe(true);

    // /account logout (already logged out)
    const acctLogout = createChatInputMock({ subcommand: 'logout' });
    await accountCommand.execute(acctLogout.interaction as never, ctx);
    expect(inspectV2Metrics(acctLogout.getCaptured()!.components).withinLimits).toBe(true);

    // /backups list & /backups restore modal (must serialize without 45-char Label crash!)
    const bkpList = createChatInputMock({
      subcommand: 'list',
      strings: { server: mockServer.uuid },
    });
    await backupsCommand.execute(bkpList.interaction as never, ctx);
    expect(inspectV2Metrics(bkpList.getCaptured()!.components).withinLimits).toBe(true);
    const bkpText = extractAllText(bkpList.getCaptured()!.components);
    expect(bkpText).toContain('Nightly Backup');
    expect(bkpText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    const bkpRestore = createChatInputMock({
      subcommand: 'restore',
      strings: { server: mockServer.uuid, backup: 'bkp-uuid-12345678' },
    });
    await backupsCommand.execute(bkpRestore.interaction as never, ctx);
    expect(bkpRestore.getShownModal()).not.toBeNull();
    expect(() => bkpRestore.getShownModal()!.toJSON()).not.toThrow();

    // /files browse
    const filesBrowse = createChatInputMock({
      subcommand: 'browse',
      strings: { server: mockServer.uuid, directory: '/plugins' },
    });
    await filesCommand.execute(filesBrowse.interaction as never, ctx);
    expect(inspectV2Metrics(filesBrowse.getCaptured()!.components).withinLimits).toBe(true);
    const filesText = extractAllText(filesBrowse.getCaptured()!.components);
    expect(filesText).toContain('/plugins');
    expect(filesText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    // /database list
    const dbList = createChatInputMock({
      subcommand: 'list',
      strings: { server: mockServer.uuid },
    });
    await databaseCommand.execute(dbList.interaction as never, ctx);
    expect(inspectV2Metrics(dbList.getCaptured()!.components).withinLimits).toBe(true);
    const dbText = extractAllText(dbList.getCaptured()!.components);
    expect(dbText).toContain('s1_luckperms');
    expect(dbText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    // /network allocations
    const netList = createChatInputMock({
      subcommand: 'allocations',
      strings: { server: mockServer.uuid },
    });
    await networkCommand.execute(netList.interaction as never, ctx);
    expect(inspectV2Metrics(netList.getCaptured()!.components).withinLimits).toBe(true);
    const netText = extractAllText(netList.getCaptured()!.components);
    expect(netText).toContain('mc.example.com:25565');
    expect(netText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    // Command registration intact across all 13 command modules (81 executable actions)
    expect(ALL_COMMANDS).toHaveLength(13);
    expect(adminCommand.data.toJSON().options).toHaveLength(11);
  });

  it('exercises hand-built account, server, files, and admin cards with confirmation targets and verbatim output', async () => {
    const mockServer = {
      uuid: '11111111-2222-3333-4444-555555555555',
      uuid_short: '11111111',
      name: 'Survival Realm',
      is_owner: true,
      permissions: ['*'],
      node_name: 'Node-1',
      location_name: 'US',
      is_suspended: false,
      node_maintenance_enabled: false,
      sftp_host: 'sftp.example.com',
      sftp_port: 2022,
      startup: 'java -Xms128M -Xmx4096M -jar server.jar',
      image: 'ghcr.io/calagopus/java:21',
      auto_start_behavior: 'unless_stopped',
      auto_kill: { enabled: true, seconds: 30 },
      timezone: 'UTC',
      egg: { name: 'Paper', docker_images: { 'Java 21': 'ghcr.io/calagopus/java:21' } },
      limits: { cpu: 100, memory: 4096, disk: 20480 },
      allocation: { ip: '198.51.100.5', ip_alias: null, port: 25565 },
    };

    const linkedAccount = {
      id: 'acc-1',
      discordUserId: 'user-1',
      panelUrl: 'https://panel.example.com',
      calagopusUserUuid: 'u-uuid-12345678',
      calagopusUsername: 'lumi_ops',
      calagopusEmail: 'lumi@example.com',
      apiKeyIdentifier: 'c7sp_abcdefgh',
      oauthVerified: true,
      isAdmin: true,
      userPermissions: ['account.infos', 'ssh-keys.read'],
      serverPermissions: ['control.console', 'control.start'],
      adminPermissions: ['nodes.read'],
    };

    const authorizedClient = {
      account: {
        getProfile: async () => ({
          uuid: 'u-uuid-12345678',
          username: 'lumi_ops',
          email: 'lumi@example.com',
          name_first: 'Lumi',
          name_last: 'Ops',
          admin: true,
          totp_enabled: true,
          email_two_factor_enabled: false,
          two_factor_methods: ['totp'],
          avatar: 'https://cdn.example.com/avatar.png',
        }),
        getOAuthLinks: async () => ({ data: [{ oauth_provider: { name: 'Discord' } }] }),
        getSessions: async () => ({
          data: [
            {
              uuid: 'sess-1',
              ip: '203.0.113.42',
              user_agent: 'Mozilla/5.0',
              is_using: true,
              last_used: '2026-12-12T00:00:00.000Z',
            },
          ],
        }),
        getSshKeys: async () => ({
          data: [
            {
              uuid: 'ssh-1',
              name: 'Laptop Ed25519',
              fingerprint: 'SHA256:abcd1234',
              created: '2026-12-12T00:00:00.000Z',
            },
          ],
        }),
        getCommandSnippets: async () => ({
          data: [{ uuid: 'snip-1', name: 'Whitelist Reload', command: 'whitelist reload' }],
        }),
      },
      servers: {
        get: async () => mockServer,
        list: async () => ({ data: [mockServer], total: 1, page: 1, per_page: 25 }),
        getLogs: async () => '[12:01:02 INFO]: Preparing spawn area: 97%\n[12:01:03 INFO]: Done!',
        getCrashes: async () => [
          {
            id: 7,
            exit_code: 137,
            oom_killed: true,
            bytes: 8192,
            lines: 120,
            timestamp: '2026-12-12T00:00:00.000Z',
          },
        ],
        getActivity: async () => ({
          data: [],
          total: 0,
          page: 1,
          per_page: 12,
        }),
      },
      startup: {
        listVariables: async () => [
          {
            name: 'Server Jar File',
            env_variable: 'SERVER_JARFILE',
            value: 'server.jar',
            is_editable: true,
            is_secret: false,
          },
        ],
      },
      schedules: {
        list: async () => ({
          data: [{ uuid: 'sch-1', name: 'Daily Restart', enabled: true, last_run: '2026-12-12T00:00:00.000Z' }],
        }),
      },
      subusers: {
        list: async () => ({
          data: [
            {
              user: { uuid: 'sub-1', username: 'helper_mod' },
              permissions: ['control.start'],
              ignored_files: [],
            },
          ],
        }),
      },
      files: {
        getContents: async () => 'motd=A Calagopus Minecraft Server\nserver-port=25565',
        listTrash: async () => ({
          data: [
            { uuid: 'tr-1', path: '/logs', name: 'old.log', size: 2048 },
            { uuid: 'tr-2', path: 'calagobot-test.txt', name: 'calagobot-test.txt', size: 20 },
          ],
        }),
      },
      admin: {
        getGeneralStats: async () => ({
          users: 10,
          servers: 25,
          nodes: 3,
          locations: 2,
          nest_eggs: 14,
          roles: 4,
          database_hosts: 2,
        }),
        getBackupStats: async () => ({
          all_time: { successful: 98, total: 100, successful_bytes: 1024 ** 3 },
          today: { successful: 5, total: 5, successful_bytes: 50 * 1024 ** 2 },
        }),
        listOAuthProviders: async () => ({
          data: [
            {
              uuid: 'prov-uuid-1',
              name: 'Discord',
              enabled: true,
              pkce: true,
              api_linkable: true,
            },
          ],
        }),
      },
    };

    const ctx = createMockBotContext({
      repos: {
        ...createMockBotContext().repos,
        userAccounts: {
          listByDiscordUser: async () => [linkedAccount],
          getByDiscordAndPanel: async () => linkedAccount,
        },
      } as never,
      acl: {
        authorizeLocal: async () => ({ allowed: true }),
        authorize: async () => ({
          allowed: true,
          panelUrl: 'https://panel.example.com',
          account: linkedAccount,
          client: authorizedClient,
        }),
      } as never,
    });

    // Account views
    for (const sub of ['profile', 'sessions', 'ssh-keys', 'snippets'] as const) {
      const call = createChatInputMock({ subcommand: sub });
      await accountCommand.execute(call.interaction as never, ctx);
      const payload = call.getCaptured()!;
      expect(inspectV2Metrics(payload.components).withinLimits).toBe(true);
      const text = extractAllText(payload.components);
      expect(countMarkdownHeadings(text)).toBe(1);
      expect(text).not.toContain('╰');
      expect(text).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
    }

    const missing = createChatInputMock({ subcommand: 'logs', strings: { server: 'Missing Realm' } });
    const originalList = authorizedClient.servers.list;
    authorizedClient.servers.list = async () => ({ data: [], total: 0, page: 1, per_page: 25 });
    await serverCommand.execute(missing.interaction as never, ctx);
    authorizedClient.servers.list = originalList;
    expect(extractAllText(missing.getCaptured()!.components)).toContain('`Missing Realm`');

    // Server views (verbatim logs, crashes, startup, schedules, subusers, settings, sftp)
    const srvLogs = createChatInputMock({
      subcommand: 'logs',
      strings: { server: mockServer.uuid },
    });
    await serverCommand.execute(srvLogs.interaction as never, ctx);
    const logsText = extractAllText(srvLogs.getCaptured()!.components);
    expect(inspectV2Metrics(srvLogs.getCaptured()!.components).withinLimits).toBe(true);
    expect(logsText).toContain('Preparing spawn area: 97%');
    expect(logsText).toContain('Survival Realm');
    expect(logsText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    for (const sub of ['crashes', 'startup', 'schedules', 'subusers', 'settings', 'sftp'] as const) {
      const call = createChatInputMock({
        subcommand: sub,
        strings: { server: mockServer.uuid },
      });
      await serverCommand.execute(call.interaction as never, ctx);
      const payload = call.getCaptured()!;
      expect(inspectV2Metrics(payload.components).withinLimits).toBe(true);
      const text = extractAllText(payload.components);
      expect(countMarkdownHeadings(text)).toBe(1);
      expect(text).toContain('Survival Realm');
      expect(text).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
    }

    const srvActivity = createChatInputMock({
      subcommand: 'activity',
      strings: { server: mockServer.uuid },
    });
    await serverCommand.execute(srvActivity.interaction as never, ctx);
    const activityText = extractAllText(srvActivity.getCaptured()!.components);
    expect(activityText).toContain('Server Activity — Survival Realm');
    expect(activityText).not.toContain('Recent Account Activity');

    const tmpPreview = await buildServerControlPayload({
      panel: {
        id: 'tmp_158100000000',
        panelType: 'server_control',
        guildId: 'guild-1',
        channelId: 'chan-1',
        messageId: 'ephemeral',
        threadId: null,
        ownerDiscordId: 'user-1',
        panelUrl: 'https://panel.example.com',
        serverUuid: mockServer.uuid,
        nodeUuid: null,
        refreshIntervalSeconds: 60,
        active: false,
        config: { showIp: false, showButtons: false },
        lastRefreshedAt: null,
        expiresAt: null,
        createdAt: 0,
        updatedAt: 0,
      },
      client: {
        servers: {
          get: async () => mockServer,
          getResources: async () => ({
            state: 'running',
            is_suspended: false,
            cpu_absolute: 12,
            cpu_limit_absolute: 100,
            memory_bytes: 1024 ** 3,
            memory_limit_bytes: 2 * 1024 ** 3,
            disk_bytes: 1024 ** 3,
            network: { rx_bytes: 10, tx_bytes: 20 },
            uptime: 1000,
          }),
          getResourcesHistory: async () => ({ points: [] }),
          getEggCommandSnippets: async () => [],
        },
        account: { getCommandSnippets: async () => ({ data: [] }) },
      } as never,
      ctx,
      tr,
    });
    expect(extractAllText(tmpPreview.components)).not.toContain('Panel tmp_');

    // Files read (verbatim file content) & trash
    const fileRead = createChatInputMock({
      subcommand: 'read',
      strings: { server: mockServer.uuid, path: '/server.properties' },
    });
    await filesCommand.execute(fileRead.interaction as never, ctx);
    const fileReadText = extractAllText(fileRead.getCaptured()!.components);
    expect(inspectV2Metrics(fileRead.getCaptured()!.components).withinLimits).toBe(true);
    expect(fileReadText).toContain('motd=A Calagopus Minecraft Server');
    expect(fileReadText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    const fileTrash = createChatInputMock({
      subcommand: 'trash',
      strings: { server: mockServer.uuid },
    });
    await filesCommand.execute(fileTrash.interaction as never, ctx);
    expect(inspectV2Metrics(fileTrash.getCaptured()!.components).withinLimits).toBe(true);
    const trashText = extractAllText(fileTrash.getCaptured()!.components);
    expect(trashText).toContain('/logs/old.log');
    expect(trashText).toContain('`calagobot-test.txt`');
    expect(trashText).not.toContain('calagobot-test.txt/calagobot-test.txt');
    expect(trashText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    // Admin stats & oauth-providers (explicit Enabled/Disabled text instead of emoji-only)
    const admOAuth = createChatInputMock({ subcommand: 'oauth-providers' });
    await adminCommand.execute(admOAuth.interaction as never, ctx);
    const admOAuthText = extractAllText(admOAuth.getCaptured()!.components);
    expect(inspectV2Metrics(admOAuth.getCaptured()!.components).withinLimits).toBe(true);
    expect(admOAuthText).toContain('Enabled');
    expect(admOAuthText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);

    // Localized /help in Arabic (RTL) and Hinglish (hi-Latn)
    for (const loc of ['ar', 'hi']) {
      const locCall = createChatInputMock();
      locCall.interaction.locale = loc;
      await helpCommand.execute(locCall.interaction as never, ctx);
      const locPayload = locCall.getCaptured()!;
      expect(inspectV2Metrics(locPayload.components).withinLimits).toBe(true);
      const locText = extractAllText(locPayload.components);
      expect(locText).toContain('`/account login`');
      expect(locText).toContain('`/server list`');
      if (loc === 'hi') {
        expect(/[\u0900-\u097F]/.test(locText)).toBe(false);
      }
    }
  });

  it('validates translated UI labels, placeholders, and modal labels against Discord limits across all 37 locales', () => {
    const buttonKeys = [
      'common.refresh',
      'common.previous',
      'common.next',
      'common.close',
      'common.back',
      'auth.loginButton',
      'auth.oauthLinkButton',
      'auth.upgradeScopesButton',
      'auth.logoutButton',
      'auth.cancelPendingLogin',
      'auth.openDmButton',
      'auth.customPanelButton',
      'auth.useCustomPanelButton',
      'auth.revokeOtherSessions',
      'auth.addSshKeyButton',
      'auth.importProviderButton',
      'auth.newSnippetButton',
      'help.btnPanel',
      'help.btnGitHub',
      'help.btnTerms',
      'help.btnPrivacy',
      'help.catConsole',
      'server.powerStart',
      'server.powerStop',
      'server.powerRestart',
      'server.powerKill',
      'server.showIp',
      'server.hideIp',
      'console.sendCommand',
      'console.snapshot',
      'console.disconnect',
      'console.reconnect',
      'console.extendSession',
      'files.upButton',
      'files.uploadButton',
      'files.newFolderButton',
      'files.editButton',
      'files.downloadButton',
      'files.deleteButton',
      'files.emptyTrashButton',
      'network.assignAllocation',
      'network.addFirewallRule',
      'config.setAdminKeyButton',
      'render.resourceHistory',
    ];
    const selectOptionKeys = [
      'help.overviewLabel',
      'help.overviewDesc',
      'help.catAccount',
      'help.catServer',
      'help.catConsole',
      'help.catFiles',
      'help.catBackups',
      'help.catDatabase',
      'help.catNetwork',
      'help.catAcl',
      'help.catAdmin',
      'auth.loginPresetStandard',
      'auth.loginPresetOperator',
      'auth.loginPresetAdmin',
    ];
    const placeholderKeys = [
      'auth.selectAccountPlaceholder',
      'auth.selectLogoutPlaceholder',
      'auth.presetPlaceholder',
      'auth.deleteSshKeyPlaceholder',
      'auth.deleteSnippetPlaceholder',
      'help.browsePlaceholder',
      'server.selectPlaceholder',
      'server.snippetPlaceholder',
      'files.browsePlaceholder',
      'files.restoreTrashPlaceholder',
      'acl.revokePlaceholder',
    ];
    const modalShortKeys = [
      'server.commandModalTitle',
      'server.commandInputLabel',
      'files.editModalTitle',
      'files.editContentLabel',
      'files.uploadModalTitle',
      'files.uploadLabel',
      'backups.restoreModalTitle',
      'backups.restoreTruncate',
      'backups.restoreStartup',
    ];

    for (const meta of SUPPORTED_LOCALES) {
      const catalog = loadCatalog(meta.code);
      for (const key of buttonKeys) {
        expect((catalog[key] ?? '').length, `[${meta.code}] button ${key} > 80`).toBeLessThanOrEqual(80);
      }
      for (const key of selectOptionKeys) {
        expect((catalog[key] ?? '').length, `[${meta.code}] select ${key} > 100`).toBeLessThanOrEqual(100);
      }
      for (const key of placeholderKeys) {
        expect((catalog[key] ?? '').length, `[${meta.code}] placeholder ${key} > 150`).toBeLessThanOrEqual(150);
      }
      for (const key of modalShortKeys) {
        expect((catalog[key] ?? '').length, `[${meta.code}] modal ${key} > 45`).toBeLessThanOrEqual(45);
      }
      // Verify /help getting-started commands and valid /language locale:... hint across every locale
      expect(catalog['help.welcomeSubtitle'], `[${meta.code}] missing /account login`).toContain('/account login');
      expect(catalog['help.welcomeSubtitle'], `[${meta.code}] missing /server list`).toContain('/server list');
      expect(catalog['language.listHint'], `[${meta.code}] invalid /language set`).not.toContain('/language set');
      expect(catalog['language.listHint'], `[${meta.code}] missing /language locale:`).toContain('/language locale:');
    }
  });
});
