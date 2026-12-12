import { fromJsx } from '@takumi-rs/helpers/jsx';
import { createElement } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ResourceHistoryPoint } from '../src/calagopus/types.js';
import {
  ACCOUNT_PROFILE_HEIGHT,
  ACCOUNT_PROFILE_WIDTH,
  BUNDLED_FONTS,
  CONSOLE_SNAPSHOT_HEIGHT,
  CONSOLE_SNAPSHOT_WIDTH,
  CardShell,
  ConsoleSnapshotCard,
  DISK_USAGE_HEIGHT,
  DISK_USAGE_WIDTH,
  NODE_MONITOR_HEIGHT,
  NODE_MONITOR_WIDTH,
  RESOURCE_HISTORY_HEIGHT,
  RESOURCE_HISTORY_WIDTH,
  RenderEngine,
  ResourceHistoryCard,
  SERVER_DASHBOARD_HEIGHT,
  SERVER_DASHBOARD_WIDTH,
  SERVER_LIST_HEIGHT,
  SERVER_LIST_WIDTH,
  ServerDashboardCard,
  THEME,
  formatBps,
  formatBytes,
  formatPercent,
  formatUptimeMs,
  getInitials,
  maskEmailAddress,
  type ServerDashboardCardProps,
} from '../src/render/index.js';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function assertValidPng(buf: Buffer, expectedWidth: number, expectedHeight: number): void {
  expect(Buffer.isBuffer(buf)).toBe(true);
  expect(buf.length).toBeGreaterThan(4 * 1024);
  expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  // IHDR chunk starts at byte 8 (4-byte length + 'IHDR' + 4-byte width + 4-byte height)
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  expect(width).toBe(expectedWidth);
  expect(height).toBe(expectedHeight);
}

function makeHistoryPoints(count = 24): ResourceHistoryPoint[] {
  const startMs = Date.UTC(2026, 10, 28, 12, 0, 0);
  return Array.from({ length: count }, (_, i) => ({
    start: new Date(startMs + i * 15 * 60 * 1000).toISOString(),
    states: { running: 900, starting: 0, stopping: 0, offline: 0 },
    sampled_seconds: 900,
    cpu_average: 25 + (i % 7) * 8,
    cpu_max: 45 + (i % 7) * 11,
    memory_average_bytes: (2.2 + (i % 5) * 0.25) * 1024 ** 3,
    memory_max_bytes: (2.6 + (i % 5) * 0.25) * 1024 ** 3,
    disk_bytes: 12 * 1024 ** 3,
    network_rx_bytes: (15 + i * 2) * 1024 ** 2,
    network_tx_bytes: (10 + i * 1.5) * 1024 ** 2,
  }));
}

function makeBaseDashboard(overrides: Partial<ServerDashboardCardProps> = {}): ServerDashboardCardProps {
  return {
    serverName: 'eu-prod-paper-01',
    serverId: '8f3a91c2',
    state: 'running',
    eggName: 'PaperMC 1.21.4',
    nodeName: 'fra-nvme-02',
    locationName: 'Frankfurt, DE',
    address: 'play.caloptreyx.net:25565',
    uptimeMs: 432_150_000,
    cpuAbsolute: 84.5,
    cpuLimit: 200,
    memoryBytes: 4.2 * 1024 ** 3,
    memoryLimitBytes: 8 * 1024 ** 3,
    diskBytes: 18.4 * 1024 ** 3,
    diskLimitBytes: 50 * 1024 ** 3,
    networkRxBytes: 8.4 * 1024 ** 3,
    networkTxBytes: 16.2 * 1024 ** 3,
    diskReadBytes: 2.1 * 1024 ** 3,
    diskWriteBytes: 5.7 * 1024 ** 3,
    cpuHistory: [24, 30, 38, 42, 48, 44, 51, 42.3],
    memoryHistory: [48, 49, 50, 51, 52, 52.5, 53, 52.5],
    timestamp: '2026-11-28 19:55 UTC',
    ...overrides,
  };
}

describe('Takumi RenderEngine', () => {
  const engine = new RenderEngine({ maxCacheEntries: 32, defaultCacheTtlMs: 10_000 });

  beforeAll(async () => {
    await engine.init();
  });

  it('registers all bundled fonts cleanly and is idempotent on repeated/concurrent init', async () => {
    expect(engine.isInitialized()).toBe(true);
    expect(engine.getRegisteredFonts().length).toBe(BUNDLED_FONTS.length);
    for (const spec of BUNDLED_FONTS) {
      expect(engine.getRegisteredFonts()).toContain(spec.file);
    }

    const fresh = new RenderEngine();
    await Promise.all([fresh.init(), fresh.init(), fresh.init()]);
    expect(fresh.isInitialized()).toBe(true);
    expect(fresh.getRegisteredFonts().length).toBe(BUNDLED_FONTS.length);
  });

  it('formats telemetry metrics safely', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.50 KB');
    expect(formatBytes(2.5 * 1024 ** 3, 1)).toBe('2.5 GB');

    expect(formatUptimeMs(0)).toBe('0s');
    expect(formatUptimeMs(45_000)).toBe('45s');
    expect(formatUptimeMs(125_000)).toBe('2m 05s');
    expect(formatUptimeMs((2 * 86400 + 5 * 3600 + 9 * 60) * 1000)).toBe('2d 05h 09m');

    expect(formatPercent(42.5)).toBe('42.5%');
    expect(formatPercent(100)).toBe('100%');
    expect(formatPercent(Number.NaN)).toBe('0%');

    expect(formatBps(0)).toBe('0 B/s');
    expect(formatBps(1024 * 1024 * 12.5)).toBe('12.5 MB/s');

    expect(maskEmailAddress('caloptreyx@example.com')).toBe('ca•••@example.com');
    expect(getInitials('Caloptreyx Ops')).toBe('CO');
  });

  it('renders ServerDashboardCard (960x540) to a valid PNG', async () => {
    const png = await engine.renderServerDashboard(makeBaseDashboard());
    assertValidPng(png, SERVER_DASHBOARD_WIDTH, SERVER_DASHBOARD_HEIGHT);
  });

  it('renders ResourceHistoryCard (1000x620) to a valid PNG', async () => {
    const png = await engine.renderResourceHistory({
      serverName: 'eu-prod-paper-01',
      serverId: '8f3a91c2',
      timeframe: '24h',
      points: makeHistoryPoints(24),
      cpuLimit: 200,
      memoryLimitBytes: 8 * 1024 ** 3,
      timestamp: '2026-11-28 19:55 UTC',
    });
    assertValidPng(png, RESOURCE_HISTORY_WIDTH, RESOURCE_HISTORY_HEIGHT);
  });

  it('renders ServerListCard (960x560) to a valid PNG', async () => {
    const png = await engine.renderServerList({
      page: 1,
      totalPages: 2,
      totalServers: 11,
      onlineCount: 8,
      servers: [
        {
          uuidShort: '8f3a91c2',
          name: 'eu-prod-paper-01',
          state: 'running',
          nodeName: 'fra-nvme-02',
          eggName: 'PaperMC',
          cpuPercent: 52,
          memoryPercent: 64,
          address: '185.21.44.10:25565',
        },
        {
          uuidShort: 'e44b08f1',
          name: 'rust-biweekly',
          state: 'starting',
          nodeName: 'fra-nvme-02',
          eggName: 'Rust',
          cpuPercent: 92,
          memoryPercent: 88,
          address: '185.21.44.10:28015',
        },
        {
          uuidShort: 'b602d114',
          name: 'staging-node',
          state: 'offline',
          nodeName: 'hel-ryzen-04',
          cpuPercent: 0,
          memoryPercent: 0,
        },
      ],
    });
    assertValidPng(png, SERVER_LIST_WIDTH, SERVER_LIST_HEIGHT);
  });

  it('renders ConsoleSnapshotCard (1040x640) with ANSI spans to a valid PNG', async () => {
    const png = await engine.renderConsoleSnapshot({
      serverName: 'eu-prod-paper-01',
      serverId: '8f3a91c2',
      state: 'running',
      timestamp: '2026-11-28 19:55 UTC',
      lines: [
        [{ text: '[19:55:00] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Server started successfully.' }],
        [{ text: '[19:55:01] ', fg: '#64748B' }, { text: '[WARN] ', fg: '#F59E0B', bold: true }, { text: 'High tick time detected', dim: true }],
        [{ text: '[19:55:02] ', fg: '#64748B' }, { text: ' ALERT ', fg: '#0B0F17', bg: '#EF4444', bold: true }, { text: ' Retrying upstream webhook...' }],
      ],
    });
    assertValidPng(png, CONSOLE_SNAPSHOT_WIDTH, CONSOLE_SNAPSHOT_HEIGHT);
  });

  it('renders NodeMonitorCard (1000x580) to a valid PNG', async () => {
    const png = await engine.renderNodeMonitor({
      totalNodes: 4,
      onlineNodes: 3,
      maintenanceNodes: 1,
      totalServers: 86,
      nodes: [
        {
          name: 'fra-nvme-01',
          fqdn: 'fra-01.wings.caloptreyx.net',
          locationName: 'Frankfurt',
          maintenance: false,
          online: true,
          memoryUsedBytes: 90 * 1024 ** 3,
          memoryTotalBytes: 128 * 1024 ** 3,
          diskUsedBytes: 1.2 * 1024 ** 4,
          diskTotalBytes: 2.0 * 1024 ** 4,
          cpuPercent: 48,
          cpuThreads: 32,
          serversOnline: 28,
          serversTotal: 32,
        },
        {
          name: 'ams-edge-01',
          fqdn: 'ams-01.wings.caloptreyx.net',
          locationName: 'Amsterdam',
          maintenance: true,
          online: true,
          memoryUsedBytes: 16 * 1024 ** 3,
          memoryTotalBytes: 64 * 1024 ** 3,
          diskUsedBytes: 200 * 1024 ** 3,
          diskTotalBytes: 1.0 * 1024 ** 4,
          cpuPercent: 10,
          cpuThreads: 16,
          serversOnline: 2,
          serversTotal: 12,
        },
      ],
    });
    assertValidPng(png, NODE_MONITOR_WIDTH, NODE_MONITOR_HEIGHT);
  });

  it('renders DiskUsageCard (960x520) to a valid PNG', async () => {
    const png = await engine.renderDiskUsage({
      serverName: 'eu-prod-paper-01',
      serverId: '8f3a91c2',
      path: '/',
      usedBytes: 34 * 1024 ** 3,
      limitBytes: 50 * 1024 ** 3,
      trashBytes: 1.5 * 1024 ** 3,
      entries: [
        { name: 'world', sizeBytes: 15 * 1024 ** 3, isDirectory: true },
        { name: 'world_nether', sizeBytes: 8 * 1024 ** 3, isDirectory: true },
        { name: 'plugins', sizeBytes: 6 * 1024 ** 3, isDirectory: true },
        { name: 'logs', sizeBytes: 2 * 1024 ** 3, isDirectory: true },
        { name: 'server.jar', sizeBytes: 80 * 1024 ** 2, isDirectory: false },
      ],
    });
    assertValidPng(png, DISK_USAGE_WIDTH, DISK_USAGE_HEIGHT);
  });

  it('renders AccountProfileCard (880x420) to a valid PNG', async () => {
    const png = await engine.renderAccountProfile({
      username: 'caloptreyx',
      fullName: 'Caloptreyx Admin',
      email: 'admin@caloptreyx.dev',
      maskEmail: true,
      roleName: 'Root Administrator',
      isAdmin: true,
      twoFactorEnabled: true,
      twoFactorMethods: ['totp', 'security_key'],
      oauthLinked: true,
      oauthProviderName: 'Discord OAuth2',
      panelHost: 'panel.caloptreyx.dev',
      language: 'en-US',
      permissionCounts: { user: 12, server: 44, admin: 30 },
    });
    assertValidPng(png, ACCOUNT_PROFILE_WIDTH, ACCOUNT_PROFILE_HEIGHT);
  });

  it('renders HelpBannerCard (880x220) to a valid PNG', async () => {
    const png = await engine.renderHelpBanner({
      version: '1.0.0',
      author: 'Caloptreyx',
    });
    assertValidPng(png, 880, 220);
  });

  it('renders multilingual smoke tests across English, Hinglish, Arabic RTL, Japanese, Traditional Chinese, Thai, and Russian', async () => {
    const locales: Array<{
      code: string;
      rtl?: boolean;
      serverName: string;
      stateLabel: string;
      eggName: string;
      nodeName: string;
      locationName: string;
      cpuLabel: string;
      ramLabel: string;
      diskLabel: string;
      uptimeLabel: string;
    }> = [
      {
        code: 'en',
        serverName: 'Production Node Alpha',
        stateLabel: 'RUNNING',
        eggName: 'PaperMC 1.21',
        nodeName: 'fra-01',
        locationName: 'Frankfurt',
        cpuLabel: 'CPU',
        ramLabel: 'RAM',
        diskLabel: 'DISK',
        uptimeLabel: 'UPTIME',
      },
      {
        code: 'hi-Latn',
        serverName: 'Mumbai SMP Dhamaka',
        stateLabel: 'CHALU HAI',
        eggName: 'PaperMC Server',
        nodeName: 'bom-03',
        locationName: 'Mumbai, India',
        cpuLabel: 'CPU LOAD',
        ramLabel: 'RAM USE',
        diskLabel: 'DISK SPACE',
        uptimeLabel: 'KITNA CHALA',
      },
      {
        code: 'ar',
        rtl: true,
        serverName: 'خادم الألعاب الرئيسي — الرياض',
        stateLabel: 'قيد التشغيل',
        eggName: 'ماينكرافت Paper',
        nodeName: 'عقدة-الرياض-01',
        locationName: 'الرياض، السعودية',
        cpuLabel: 'المعالج',
        ramLabel: 'الذاكرة',
        diskLabel: 'التخزين',
        uptimeLabel: 'مدة التشغيل',
      },
      {
        code: 'ja',
        serverName: '東京本番ゲームサーバー',
        stateLabel: '稼働中',
        eggName: 'ペーパーMC 1.21',
        nodeName: 'tyo-nvme-01',
        locationName: '東京・日本',
        cpuLabel: 'CPU負荷',
        ramLabel: 'メモリ',
        diskLabel: 'ディスク',
        uptimeLabel: '稼働時間',
      },
      {
        code: 'zh-TW',
        serverName: '台北正式環境伺服器',
        stateLabel: '運行中',
        eggName: 'PaperMC 核心',
        nodeName: 'tpe-nvme-02',
        locationName: '台灣台北',
        cpuLabel: '處理器',
        ramLabel: '記憶體',
        diskLabel: '儲存空間',
        uptimeLabel: '運作時間',
      },
      {
        code: 'th',
        serverName: 'เซิร์ฟเวอร์หลักกรุงเทพ',
        stateLabel: 'กำลังทำงาน',
        eggName: 'PaperMC ไทย',
        nodeName: 'bkk-01',
        locationName: 'กรุงเทพมหานคร',
        cpuLabel: 'ซีพียู',
        ramLabel: 'หน่วยความจำ',
        diskLabel: 'พื้นที่เก็บข้อมูล',
        uptimeLabel: 'เวลาทำงาน',
      },
      {
        code: 'ru',
        serverName: 'Игровой сервер Москва-01',
        stateLabel: 'РАБОТАЕТ',
        eggName: 'Ядро PaperMC',
        nodeName: 'msk-nvme-01',
        locationName: 'Москва, РФ',
        cpuLabel: 'ПРОЦЕССОР',
        ramLabel: 'ПАМЯТЬ',
        diskLabel: 'ДИСК',
        uptimeLabel: 'АПТАЙМ',
      },
    ];

    for (const loc of locales) {
      const png = await engine.renderServerDashboard(
        makeBaseDashboard({
          serverName: loc.serverName,
          stateLabel: loc.stateLabel,
          eggName: loc.eggName,
          nodeName: loc.nodeName,
          locationName: loc.locationName,
          rtl: loc.rtl,
          labels: {
            cpu: loc.cpuLabel,
            ram: loc.ramLabel,
            disk: loc.diskLabel,
            uptime: loc.uptimeLabel,
          },
        }),
        { lang: loc.code },
      );
      assertValidPng(png, SERVER_DASHBOARD_WIDTH, SERVER_DASHBOARD_HEIGHT);
    }
  });

  it('caches rendered PNG buffers with bounded LRU eviction', async () => {
    const cacheEngine = new RenderEngine({ maxCacheEntries: 2, defaultCacheTtlMs: 30_000 });
    await cacheEngine.init();

    const first = await cacheEngine.renderAccountProfile(
      {
        username: 'alpha',
        email: 'alpha@caloptreyx.dev',
        isAdmin: false,
        twoFactorEnabled: false,
        oauthLinked: false,
        panelHost: 'panel.example.com',
        language: 'en-US',
        permissionCounts: { user: 1, server: 2, admin: 0 },
      },
      { cacheKey: 'k1' },
    );
    const second = await cacheEngine.renderAccountProfile(
      {
        username: 'ignored-because-cached',
        email: 'ignored@caloptreyx.dev',
        isAdmin: false,
        twoFactorEnabled: false,
        oauthLinked: false,
        panelHost: 'panel.example.com',
        language: 'en-US',
        permissionCounts: { user: 1, server: 2, admin: 0 },
      },
      { cacheKey: 'k1' },
    );

    expect(second).toBe(first);
    expect(cacheEngine.cacheSize).toBe(1);

    await cacheEngine.renderAccountProfile(
      {
        username: 'beta',
        email: 'beta@caloptreyx.dev',
        isAdmin: false,
        twoFactorEnabled: true,
        oauthLinked: true,
        panelHost: 'panel.example.com',
        language: 'fr',
        permissionCounts: { user: 2, server: 3, admin: 0 },
      },
      { cacheKey: 'k2' },
    );
    await cacheEngine.renderAccountProfile(
      {
        username: 'gamma',
        email: 'gamma@caloptreyx.dev',
        isAdmin: true,
        twoFactorEnabled: true,
        oauthLinked: true,
        panelHost: 'panel.example.com',
        language: 'de',
        permissionCounts: { user: 5, server: 10, admin: 8 },
      },
      { cacheKey: 'k3' },
    );

    expect(cacheEngine.cacheSize).toBe(2);
    cacheEngine.clearCache();
    expect(cacheEngine.cacheSize).toBe(0);
  });

  it('handles empty/unlimited edge cases gracefully without throwing', async () => {
    const emptyHistory = await engine.renderResourceHistory({
      serverName: 'empty-metrics-srv',
      timeframe: '1h',
      points: [],
    });
    assertValidPng(emptyHistory, RESOURCE_HISTORY_WIDTH, RESOURCE_HISTORY_HEIGHT);

    const emptyList = await engine.renderServerList({
      page: 1,
      totalPages: 1,
      totalServers: 0,
      servers: [],
    });
    assertValidPng(emptyList, SERVER_LIST_WIDTH, SERVER_LIST_HEIGHT);

    const emptyConsole = await engine.renderConsoleSnapshot({
      serverName: 'quiet-srv',
      state: 'offline',
      lines: [],
    });
    assertValidPng(emptyConsole, CONSOLE_SNAPSHOT_WIDTH, CONSOLE_SNAPSHOT_HEIGHT);

    const unlimitedDisk = await engine.renderDiskUsage({
      serverName: 'unlimited-srv',
      usedBytes: 512 * 1024 ** 2,
      limitBytes: 0,
      entries: [],
    });
    assertValidPng(unlimitedDisk, DISK_USAGE_WIDTH, DISK_USAGE_HEIGHT);
  });

  it('omits default brand watermark from CardShell and cards unless explicitly passed', async () => {
    const shell = await fromJsx(
      createElement(
        CardShell,
        { width: 640, height: 320 },
        createElement('span', null, 'Telemetry Payload'),
      ),
    );
    const shellJson = JSON.stringify(shell.node);
    expect(shellJson).toContain('Telemetry Payload');
    expect(shellJson).not.toContain(THEME.footerText);
    expect(shellJson).not.toContain('Caloptreyx');
    expect(shellJson).not.toContain('CALAGOPUS TELEMETRY');

    const shellWithTimestamp = await fromJsx(
      createElement(
        CardShell,
        { width: 640, height: 320, footerMeta: '2026-11-28 19:55 UTC' },
        createElement('span', null, 'Timed Payload'),
      ),
    );
    const timedJson = JSON.stringify(shellWithTimestamp.node);
    expect(timedJson).toContain('2026-11-28 19:55 UTC');
    expect(timedJson).not.toContain(THEME.footerText);
    expect(timedJson).not.toContain('CALAGOPUS TELEMETRY');

    const dashboardTree = await fromJsx(createElement(ServerDashboardCard, makeBaseDashboard()));
    const dashboardJson = JSON.stringify(dashboardTree.node);
    expect(dashboardJson).not.toContain(THEME.footerText);
    expect(dashboardJson).not.toContain('CALAGOPUS TELEMETRY');
  });

  it('preserves ANSI span colors and console text and renders RTL / long-label charts cleanly', async () => {
    const ansiLines = [
      [{ text: '[19:55:00] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Server started successfully.' }],
      [{ text: '[19:55:02] ', fg: '#64748B' }, { text: ' ALERT ', fg: '#0B0F17', bg: '#EF4444', bold: true }, { text: ' Retrying upstream webhook...' }],
    ];
    const consoleTree = await fromJsx(
      createElement(ConsoleSnapshotCard, {
        serverName: 'eu-prod-paper-01',
        serverId: '8f3a91c2',
        state: 'running',
        lines: ansiLines,
      }),
    );
    const consoleJson = JSON.stringify(consoleTree.node);
    expect(consoleJson).toContain('Server started successfully.');
    expect(consoleJson).toContain('Retrying upstream webhook...');
    expect(consoleJson).toContain('#22D3EE');
    expect(consoleJson).toContain('#EF4444');

    const rtlHistoryTree = await fromJsx(
      createElement(ResourceHistoryCard, {
        serverName: 'خادم الألعاب الرئيسي — الرياض',
        serverId: '8f3a91c2',
        timeframe: '6h',
        timeframeLabel: 'نافذة 6 ساعات',
        points: makeHistoryPoints(24),
        cpuLimit: 200,
        memoryLimitBytes: 8 * 1024 ** 3,
        rtl: true,
        labels: {
          title: 'سجل استهلاك الموارد والشبكة عبر الزمن',
          cpuTitle: 'استهلاك المعالج (المتوسط والذروة)',
          cpuAvg: 'المتوسط',
          cpuMax: 'الذروة القصوى',
          memoryTitle: 'استهلاك الذاكرة العشوائية',
          networkTitle: 'حركة مرور الشبكة الواردة والصادرة',
          networkRx: 'استقبال البيانات',
          networkTx: 'إرسال البيانات',
        },
      }),
    );
    expect(JSON.stringify(rtlHistoryTree.node)).not.toContain(THEME.footerText);

    const rtlHistoryPng = await engine.renderResourceHistory(
      {
        serverName: 'خادم الألعاب الرئيسي — الرياض',
        serverId: '8f3a91c2',
        timeframe: '6h',
        timeframeLabel: '6 ساعات',
        points: makeHistoryPoints(24),
        cpuLimit: 200,
        memoryLimitBytes: 8 * 1024 ** 3,
        rtl: true,
        labels: {
          title: 'سجل استهلاك الموارد والشبكة',
          cpuTitle: 'حمل المعالج (المتوسط مقابل الذروة)',
          cpuAvg: 'المتوسط',
          cpuMax: 'الذروة',
          memoryTitle: 'استهلاك الذاكرة',
          networkTitle: 'حركة الشبكة',
          networkRx: 'استقبال',
          networkTx: 'إرسال',
          uptimeStrip: 'سجل الحالة',
          running: 'يعمل',
          starting: 'انتقال',
          offline: 'متوقف',
          onlineAvailability: 'متاح',
        },
      },
      { lang: 'ar' },
    );
    assertValidPng(rtlHistoryPng, RESOURCE_HISTORY_WIDTH, RESOURCE_HISTORY_HEIGHT);
  });
});
