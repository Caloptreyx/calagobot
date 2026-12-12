import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ResourceHistoryPoint } from '../calagopus/types.js';
import {
  renderEngine,
  type AccountProfileCardProps,
  type ConsoleSnapshotCardProps,
  type DiskUsageCardProps,
  type HelpBannerCardProps,
  type NodeMonitorCardProps,
  type ResourceHistoryCardProps,
  type ServerDashboardCardProps,
  type ServerListCardProps,
} from './index.js';

const OUTPUT_DIR = path.resolve(process.cwd(), 'preview-renders');

function buildSampleHistoryPoints(): ResourceHistoryPoint[] {
  const baseMs = Date.UTC(2026, 10, 28, 12, 0, 0);
  const points: ResourceHistoryPoint[] = [];
  for (let i = 0; i < 36; i++) {
    const start = new Date(baseMs + i * 10 * 60 * 1000).toISOString();
    const wave = Math.sin(i * 0.42) * 28 + Math.cos(i * 0.19) * 14;
    const cpuAvg = Math.max(8, Math.min(175, 64 + wave));
    const cpuMax = Math.min(198, cpuAvg + 18 + (i % 5) * 6);
    const memBase = 3.4 * 1024 ** 3 + Math.sin(i * 0.25) * 0.65 * 1024 ** 3 + i * 24 * 1024 ** 2;
    const rx = (22 + Math.abs(Math.sin(i * 0.35)) * 68) * 1024 ** 2;
    const tx = (14 + Math.abs(Math.cos(i * 0.3)) * 45) * 1024 ** 2;

    const states =
      i === 11
        ? { running: 280, starting: 220, stopping: 100, offline: 0 }
        : i === 10
          ? { running: 120, starting: 0, stopping: 80, offline: 400 }
          : { running: 600, starting: 0, stopping: 0, offline: 0 };

    points.push({
      start,
      states,
      sampled_seconds: 600,
      cpu_average: Number(cpuAvg.toFixed(1)),
      cpu_max: Number(cpuMax.toFixed(1)),
      memory_average_bytes: Math.round(memBase),
      memory_max_bytes: Math.round(memBase * 1.08),
      disk_bytes: Math.round(18.6 * 1024 ** 3),
      network_rx_bytes: Math.round(rx),
      network_tx_bytes: Math.round(tx),
    });
  }
  return points;
}

const sampleDashboard: ServerDashboardCardProps = {
  serverName: 'eu-prod-paper-01',
  serverId: '8f3a91c2',
  state: 'running',
  eggName: 'PaperMC 1.21.4',
  nodeName: 'fra-nvme-02',
  locationName: 'Frankfurt, DE',
  address: 'play.caloptreyx.net:25565',
  uptimeMs: (14 * 86400 + 6 * 3600 + 42 * 60) * 1000,
  cpuAbsolute: 118.4,
  cpuLimit: 200,
  memoryBytes: 5.42 * 1024 ** 3,
  memoryLimitBytes: 8 * 1024 ** 3,
  diskBytes: 22.8 * 1024 ** 3,
  diskLimitBytes: 50 * 1024 ** 3,
  networkRxBytes: 14.8 * 1024 ** 3,
  networkTxBytes: 31.4 * 1024 ** 3,
  diskReadBytes: 4.12 * 1024 ** 3,
  diskWriteBytes: 9.85 * 1024 ** 3,
  cpuHistory: [42, 48, 55, 51, 63, 71, 68, 60, 58, 64, 72, 66, 59, 62, 59.2],
  memoryHistory: [58, 59, 60, 61, 62, 63, 64, 65, 66, 65, 67, 68, 67, 68, 67.8],
  timestamp: '2026-11-28 19:55 UTC',
};

const sampleDashboardArabicRtl: ServerDashboardCardProps = {
  ...sampleDashboard,
  serverName: 'خادم الألعاب الرئيسي — الرياض',
  stateLabel: 'قيد التشغيل',
  eggName: 'ماينكرافت Paper 1.21',
  nodeName: 'عقدة-الرياض-01',
  locationName: 'الرياض، السعودية',
  rtl: true,
  labels: {
    cpu: 'المعالج',
    ram: 'الذاكرة',
    disk: 'التخزين',
    uptime: 'مدة التشغيل',
    network: 'حركة الشبكة',
    diskIo: 'قراءة وكتابة القرص',
    rx: 'استقبال',
    tx: 'إرسال',
    read: 'قراءة',
    write: 'كتابة',
    cpuTrend: 'اتجاه استهلاك المعالج',
    ramTrend: 'اتجاه استهلاك الذاكرة',
    peak: 'الذروة',
  },
};

const sampleDashboardHinglish: ServerDashboardCardProps = {
  ...sampleDashboard,
  serverName: 'mumbai-smp-dhamaka-01',
  stateLabel: 'CHALU HAI',
  eggName: 'PaperMC 1.21.4',
  nodeName: 'bom-epyc-03',
  locationName: 'Mumbai, IN',
  address: 'smp.caloptreyx.in:25565',
  labels: {
    cpu: 'CPU LOAD',
    ram: 'RAM USE',
    disk: 'DISK SPACE',
    uptime: 'KITNA CHALA',
    network: 'NETWORK SPEED / DATA',
    diskIo: 'DISK READ / WRITE',
    rx: 'AANE WALA',
    tx: 'JAANE WALA',
    read: 'PADHA',
    write: 'LIKHA',
    cpuTrend: 'CPU KA GRAPH (MAST CHAL RAHA)',
    ramTrend: 'RAM KA GRAPH (STEADY HAI)',
    peak: 'MAX',
  },
};

const sampleHistory: ResourceHistoryCardProps = {
  serverName: 'eu-prod-paper-01',
  serverId: '8f3a91c2',
  timeframe: '6h',
  timeframeLabel: '6h window',
  points: buildSampleHistoryPoints(),
  cpuLimit: 200,
  memoryLimitBytes: 8 * 1024 ** 3,
  timestamp: '2026-11-28 19:55 UTC',
};

const sampleHistoryArabicRtl: ResourceHistoryCardProps = {
  ...sampleHistory,
  serverName: 'خادم الألعاب الرئيسي — الرياض',
  timeframeLabel: 'آخر 6 ساعات',
  rtl: true,
  labels: {
    title: 'سجل استهلاك الموارد وحركة الشبكة',
    cpuTitle: 'حمل المعالج (المتوسط مقابل الذروة)',
    cpuAvg: 'المتوسط',
    cpuMax: 'الذروة',
    memoryTitle: 'استهلاك الذاكرة العشوائية',
    memoryAvg: 'المتوسط',
    memoryPeak: 'الأقصى',
    networkTitle: 'حركة مرور الشبكة',
    networkRx: 'استقبال',
    networkTx: 'إرسال',
    uptimeStrip: 'سجل الحالة',
    running: 'يعمل',
    starting: 'انتقال',
    offline: 'متوقف',
    onlineAvailability: 'متاح',
    samples: 'عينة',
  },
};

const sampleServerList: ServerListCardProps = {
  title: 'Production Fleet',
  subtitle: 'Live container status and resource load',
  page: 1,
  totalPages: 3,
  totalServers: 16,
  onlineCount: 13,
  servers: [
    {
      uuidShort: '8f3a91c2',
      name: 'eu-prod-paper-01',
      state: 'running',
      nodeName: 'fra-nvme-02',
      eggName: 'PaperMC 1.21',
      cpuPercent: 59.2,
      memoryPercent: 67.8,
      address: '185.21.44.10:25565',
    },
    {
      uuidShort: '3c7e19b0',
      name: 'proxy-velocity-edge',
      state: 'running',
      nodeName: 'ams-edge-01',
      eggName: 'Velocity 3.4',
      cpuPercent: 24.5,
      memoryPercent: 38.0,
      address: '185.21.44.11:25577',
    },
    {
      uuidShort: 'a91d42e7',
      name: 'valheim-nordic-realm',
      state: 'running',
      nodeName: 'hel-ryzen-04',
      eggName: 'Valheim Dedicated',
      cpuPercent: 81.4,
      memoryPercent: 74.2,
      address: '95.216.12.88:2456',
    },
    {
      uuidShort: 'e44b08f1',
      name: 'rust-biweekly-wipe',
      state: 'starting',
      nodeName: 'fra-nvme-02',
      eggName: 'Rust Oxide',
      cpuPercent: 93.8,
      memoryPercent: 91.5,
      address: '185.21.44.10:28015',
    },
    {
      uuidShort: '71f2c5a9',
      name: 'postgres-analytics-db',
      state: 'running',
      nodeName: 'lon-epyc-01',
      eggName: 'PostgreSQL 17',
      cpuPercent: 18.0,
      memoryPercent: 52.4,
      address: '10.42.0.14:5432',
    },
    {
      uuidShort: 'b602d114',
      name: 'staging-modpack-test',
      state: 'offline',
      nodeName: 'hel-ryzen-04',
      eggName: 'NeoForge 1.21',
      cpuPercent: 0,
      memoryPercent: 0,
      address: '95.216.12.88:25590',
    },
  ],
  timestamp: '2026-11-28 19:55 UTC',
};

const sampleConsole: ConsoleSnapshotCardProps = {
  serverName: 'eu-prod-paper-01',
  serverId: '8f3a91c2',
  state: 'running',
  timestamp: '2026-11-28 19:55:12 UTC',
  lineCountTotal: 1482,
  lines: [
    [{ text: '[19:54:40] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Starting minecraft server version 1.21.4 (Paper build #184)' }],
    [{ text: '[19:54:41] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Loading properties & Wings runtime environment...' }],
    [{ text: '[19:54:42] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Default game type: SURVIVAL | Max players: 120' }],
    [{ text: '[19:54:44] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#10B981', bold: true }, { text: '[Spark] Profiler attached (Linux perf_events enabled)' }],
    [{ text: '[19:54:46] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Preparing level "world_caloptreyx"' }],
    [{ text: '[19:54:47] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Preparing start region for dimension minecraft:overworld' }],
    [{ text: '[19:54:48] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#38BDF8' }, { text: 'Time elapsed: 1412 ms — 441 spawn chunks loaded' }],
    [{ text: '[19:54:49] ', fg: '#64748B' }, { text: '[WARN] ', fg: '#F59E0B', bold: true }, { text: 'Chunk [14, -22] entity count exceeded soft limit (184/160)' }],
    [{ text: '[19:54:51] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#10B981', bold: true }, { text: 'Done (4.821s)! For help, type "help"' }],
    [{ text: '[19:54:53] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Starting remote query listener on 0.0.0.0:25565' }],
    [{ text: '[19:54:58] ', fg: '#64748B' }, { text: '[JOIN] ', fg: '#10B981', bold: true }, { text: 'Caloptreyx', fg: '#F8FAFC', bold: true }, { text: ' logged in with entity id 482 at (-124.5, 72.0, 318.2)' }],
    [{ text: '[19:55:01] ', fg: '#64748B' }, { text: '[JOIN] ', fg: '#10B981', bold: true }, { text: 'LumiDev', fg: '#F8FAFC', bold: true }, { text: ' logged in via Velocity modern forwarding' }],
    [{ text: '[19:55:03] ', fg: '#64748B' }, { text: '[CHAT] ', fg: '#94A3B8' }, { text: '<Caloptreyx> ', fg: '#22D3EE', bold: true }, { text: 'TPS looking rock solid at 20.0!' }],
    [{ text: '[19:55:05] ', fg: '#64748B' }, { text: '[PERF] ', fg: '#10B981', bold: true }, { text: 'TPS 1m/5m/15m: ' }, { text: '20.0, 20.0, 19.98', fg: '#10B981', bold: true }, { text: ' | MSPT: 11.4ms' }],
    [{ text: '[19:55:07] ', fg: '#64748B' }, { text: '[WARN] ', fg: '#F59E0B', bold: true }, { text: 'Can\'t keep up? No — GC pause 28ms (G1GC Young Gen)', dim: true }],
    [{ text: '[19:55:09] ', fg: '#64748B' }, { text: '[ERR!] ', fg: '#0B0F17', bg: '#EF4444', bold: true }, { text: ' Webhook retry #1 for metrics-sink (timeout 1500ms) -> recovered', fg: '#FCA5A5' }],
    [{ text: '[19:55:10] ', fg: '#64748B' }, { text: '[INFO] ', fg: '#22D3EE', bold: true }, { text: 'Automatic incremental snapshot completed in 1.94s (418 MB)' }],
    [{ text: '[19:55:12] ', fg: '#64748B' }, { text: '> ', fg: '#22D3EE', bold: true }, { text: 'spark tps --compact', fg: '#F8FAFC' }],
  ],
};

const sampleNodeMonitor: NodeMonitorCardProps = {
  totalNodes: 6,
  onlineNodes: 5,
  maintenanceNodes: 1,
  totalServers: 142,
  page: 1,
  totalPages: 1,
  timestamp: '2026-11-28 19:55 UTC',
  nodes: [
    {
      name: 'fra-nvme-01',
      fqdn: 'fra-01.wings.caloptreyx.net',
      locationName: 'Frankfurt',
      maintenance: false,
      online: true,
      memoryUsedBytes: 98 * 1024 ** 3,
      memoryTotalBytes: 128 * 1024 ** 3,
      diskUsedBytes: 1.42 * 1024 ** 4,
      diskTotalBytes: 2.0 * 1024 ** 4,
      cpuPercent: 54,
      cpuThreads: 32,
      serversOnline: 29,
      serversTotal: 34,
    },
    {
      name: 'fra-nvme-02',
      fqdn: 'fra-02.wings.caloptreyx.net',
      locationName: 'Frankfurt',
      maintenance: false,
      online: true,
      memoryUsedBytes: 116 * 1024 ** 3,
      memoryTotalBytes: 128 * 1024 ** 3,
      diskUsedBytes: 1.71 * 1024 ** 4,
      diskTotalBytes: 2.0 * 1024 ** 4,
      cpuPercent: 84,
      cpuThreads: 32,
      serversOnline: 31,
      serversTotal: 36,
    },
    {
      name: 'hel-ryzen-04',
      fqdn: 'hel-04.wings.caloptreyx.net',
      locationName: 'Helsinki',
      maintenance: false,
      online: true,
      memoryUsedBytes: 42 * 1024 ** 3,
      memoryTotalBytes: 64 * 1024 ** 3,
      diskUsedBytes: 610 * 1024 ** 3,
      diskTotalBytes: 1.0 * 1024 ** 4,
      cpuPercent: 39,
      cpuThreads: 16,
      serversOnline: 18,
      serversTotal: 22,
    },
    {
      name: 'ams-edge-01',
      fqdn: 'ams-01.wings.caloptreyx.net',
      locationName: 'Amsterdam',
      maintenance: true,
      online: true,
      memoryUsedBytes: 18 * 1024 ** 3,
      memoryTotalBytes: 64 * 1024 ** 3,
      diskUsedBytes: 280 * 1024 ** 3,
      diskTotalBytes: 1.0 * 1024 ** 4,
      cpuPercent: 12,
      cpuThreads: 16,
      serversOnline: 4,
      serversTotal: 14,
    },
    {
      name: 'nyc-epyc-01',
      fqdn: 'nyc-01.wings.caloptreyx.net',
      locationName: 'New York',
      maintenance: false,
      online: true,
      memoryUsedBytes: 152 * 1024 ** 3,
      memoryTotalBytes: 256 * 1024 ** 3,
      diskUsedBytes: 2.24 * 1024 ** 4,
      diskTotalBytes: 4.0 * 1024 ** 4,
      cpuPercent: 61,
      cpuThreads: 64,
      serversOnline: 24,
      serversTotal: 26,
    },
    {
      name: 'sgp-arm-01',
      fqdn: 'sgp-01.wings.caloptreyx.net',
      locationName: 'Singapore',
      maintenance: false,
      online: false,
      memoryUsedBytes: 0,
      memoryTotalBytes: 64 * 1024 ** 3,
      diskUsedBytes: 340 * 1024 ** 3,
      diskTotalBytes: 1.0 * 1024 ** 4,
      cpuPercent: 0,
      cpuThreads: 16,
      serversOnline: 0,
      serversTotal: 10,
    },
  ],
};

const sampleDiskUsage: DiskUsageCardProps = {
  serverName: 'eu-prod-paper-01',
  serverId: '8f3a91c2',
  path: '/home/container',
  usedBytes: 36.4 * 1024 ** 3,
  limitBytes: 50 * 1024 ** 3,
  trashBytes: 1.85 * 1024 ** 3,
  timestamp: '2026-11-28 19:55 UTC',
  entries: [
    { name: 'world_caloptreyx', sizeBytes: 14.2 * 1024 ** 3, isDirectory: true },
    { name: 'world_nether', sizeBytes: 6.8 * 1024 ** 3, isDirectory: true },
    { name: 'plugins/BlueMap', sizeBytes: 5.4 * 1024 ** 3, isDirectory: true },
    { name: 'world_the_end', sizeBytes: 3.9 * 1024 ** 3, isDirectory: true },
    { name: 'backups/manual', sizeBytes: 2.6 * 1024 ** 3, isDirectory: true },
    { name: 'logs', sizeBytes: 1.4 * 1024 ** 3, isDirectory: true },
    { name: 'plugins/CoreProtect.db', sizeBytes: 1.18 * 1024 ** 3, isDirectory: false },
    { name: 'paper-1.21.4-184.jar', sizeBytes: 54 * 1024 ** 2, isDirectory: false },
  ],
};

const sampleAccountProfile: AccountProfileCardProps = {
  username: 'caloptreyx',
  fullName: 'Caloptreyx Ops',
  email: 'ops@caloptreyx.dev',
  maskEmail: true,
  roleName: 'Infrastructure Architect',
  isAdmin: true,
  twoFactorEnabled: true,
  twoFactorMethods: ['totp', 'security_key'],
  oauthLinked: true,
  oauthProviderName: 'Discord OAuth2 • Verified',
  panelHost: 'panel.caloptreyx.dev',
  language: 'en-US',
  permissionCounts: {
    user: 14,
    server: 48,
    admin: 32,
  },
  timestamp: '2026-11-28 19:55 UTC',
};

const sampleHelpBanner: HelpBannerCardProps = {
  version: '1.0.0',
  author: 'Caloptreyx',
};

const sampleDashboardThaiLive: ServerDashboardCardProps = {
  ...sampleDashboard,
  timestamp: undefined,
  serverName: 'เซิร์ฟเวอร์หลักกรุงเทพ-01',
  stateLabel: 'กำลังทำงาน',
  eggName: 'PaperMC 1.21.4',
  nodeName: 'bkk-nvme-01',
  locationName: 'กรุงเทพมหานคร',
  labels: {
    cpu: 'ซีพียู',
    ram: 'หน่วยความจำ',
    disk: 'พื้นที่เก็บข้อมูล',
    uptime: 'เวลาทำงาน',
    network: 'ทราฟฟิกเครือข่าย',
    diskIo: 'การอ่านและเขียนดิสก์',
    rx: 'รับข้อมูล',
    tx: 'ส่งข้อมูล',
    read: 'อ่าน',
    write: 'เขียน',
    cpuTrend: 'แนวโน้มการใช้ซีพียู',
    ramTrend: 'แนวโน้มการใช้หน่วยความจำ',
    peak: 'สูงสุด',
  },
};

async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  await renderEngine.init();

  const jobs: Array<{ name: string; render: () => Promise<Buffer> }> = [
    { name: '01-server-dashboard.png', render: () => renderEngine.renderServerDashboard(sampleDashboard) },
    { name: '02-resource-history.png', render: () => renderEngine.renderResourceHistory(sampleHistory) },
    { name: '03-server-list.png', render: () => renderEngine.renderServerList(sampleServerList) },
    { name: '04-console-snapshot.png', render: () => renderEngine.renderConsoleSnapshot(sampleConsole) },
    { name: '05-node-monitor.png', render: () => renderEngine.renderNodeMonitor(sampleNodeMonitor) },
    { name: '06-disk-usage.png', render: () => renderEngine.renderDiskUsage(sampleDiskUsage) },
    { name: '07-account-profile.png', render: () => renderEngine.renderAccountProfile(sampleAccountProfile) },
    { name: '08-server-dashboard-ar-rtl.png', render: () => renderEngine.renderServerDashboard(sampleDashboardArabicRtl, { lang: 'ar' }) },
    { name: '09-server-dashboard-hi-latn.png', render: () => renderEngine.renderServerDashboard(sampleDashboardHinglish, { lang: 'hi-Latn' }) },
    { name: '10-help-banner.png', render: () => renderEngine.renderHelpBanner(sampleHelpBanner) },
    { name: '11-resource-history-ar-rtl.png', render: () => renderEngine.renderResourceHistory(sampleHistoryArabicRtl, { lang: 'ar' }) },
    { name: '12-server-dashboard-th.png', render: () => renderEngine.renderServerDashboard(sampleDashboardThaiLive, { lang: 'th' }) },
  ];

  console.log(`Loaded ${renderEngine.getRegisteredFonts().length} fonts into Takumi Renderer.`);

  for (const job of jobs) {
    const t0 = performance.now();
    const png = await job.render();
    const dt = (performance.now() - t0).toFixed(1);
    const outPath = path.join(OUTPUT_DIR, job.name);
    await writeFile(outPath, png);
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    console.log(`  ✓ ${job.name} (${width}x${height}, ${(png.length / 1024).toFixed(1)} KB, ${dt} ms)`);
  }

  console.log(`All ${jobs.length} preview cards written to ${OUTPUT_DIR}`);
}

main().catch((err) => {
  console.error('Preview render failed:', err);
  process.exitCode = 1;
});
