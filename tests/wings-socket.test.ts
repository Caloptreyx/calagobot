import { once } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketServer, type WebSocket as WsSocket } from 'ws';
import type { ServerState, WingsStatsPayload } from '../src/calagopus/types.js';
import { WingsSocketClient } from '../src/calagopus/wings-socket.js';
import { createDatabase, type CalagobotDatabase } from '../src/db/index.js';
import {
  formatConsoleViewport,
  normalizeForDiscordAnsi,
  parseAnsiLine,
  stripAnsi,
} from '../src/discord/ui/ansi.js';
import {
  ConsoleLimitError,
  LiveConsoleManager,
  type ConsoleSessionView,
} from '../src/runtime/console-manager.js';
import { PanelRefresher } from '../src/runtime/panel-refresher.js';

interface RecordedFrame {
  event: string;
  args?: string[];
}

interface MockWingsHarness {
  url: string;
  wss: WebSocketServer;
  connections: Array<{
    socket: WsSocket;
    origin: string | undefined;
    frames: RecordedFrame[];
  }>;
  sendToLatest(event: string, args?: unknown[]): void;
  waitForConnection(index: number): Promise<MockWingsHarness['connections'][number]>;
  waitForFrame(
    connIndex: number,
    predicate: (frame: RecordedFrame) => boolean,
    timeoutMs?: number,
  ): Promise<RecordedFrame>;
  close(): Promise<void>;
}

async function createMockWingsServer(): Promise<MockWingsHarness> {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(wss, 'listening');
  const addr = wss.address() as AddressInfo;
  const url = `ws://127.0.0.1:${addr.port}/api/servers/srv-1/ws`;

  const connections: MockWingsHarness['connections'] = [];
  const connWaiters: Array<{
    index: number;
    resolve: (conn: MockWingsHarness['connections'][number]) => void;
  }> = [];
  const frameWaiters: Array<{
    connIndex: number;
    predicate: (frame: RecordedFrame) => boolean;
    resolve: (frame: RecordedFrame) => void;
  }> = [];

  wss.on('connection', (socket: WsSocket, req: IncomingMessage) => {
    const connIndex = connections.length;
    const entry: MockWingsHarness['connections'][number] = {
      socket,
      origin: req.headers.origin,
      frames: [],
    };
    connections.push(entry);

    for (let i = connWaiters.length - 1; i >= 0; i -= 1) {
      const waiter = connWaiters[i];
      if (waiter && waiter.index === connIndex) {
        connWaiters.splice(i, 1);
        waiter.resolve(entry);
      }
    }

    socket.on('message', (data) => {
      const parsed = JSON.parse(data.toString('utf8')) as RecordedFrame;
      entry.frames.push(parsed);

      for (let i = frameWaiters.length - 1; i >= 0; i -= 1) {
        const waiter = frameWaiters[i];
        if (waiter && waiter.connIndex === connIndex && waiter.predicate(parsed)) {
          frameWaiters.splice(i, 1);
          waiter.resolve(parsed);
        }
      }
    });
  });

  return {
    url,
    wss,
    connections,
    sendToLatest(event: string, args: unknown[] = []) {
      const latest = connections[connections.length - 1];
      if (!latest) throw new Error('No active Wings connection');
      latest.socket.send(JSON.stringify({ event, args }));
    },
    waitForConnection(index: number) {
      const existing = connections[index];
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve) => {
        connWaiters.push({ index, resolve });
      });
    },
    waitForFrame(connIndex, predicate, timeoutMs = 3_000) {
      const existing = connections[connIndex]?.frames.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for Wings frame on connection ${connIndex}`));
        }, timeoutMs);
        frameWaiters.push({
          connIndex,
          predicate,
          resolve: (frame) => {
            clearTimeout(timer);
            resolve(frame);
          },
        });
      });
    },
    async close() {
      for (const conn of connections) {
        if (conn.socket.readyState === conn.socket.OPEN) {
          conn.socket.terminate();
        }
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('WingsSocketClient', () => {
  let wings: MockWingsHarness;
  const activeClients: WingsSocketClient[] = [];

  beforeEach(async () => {
    wings = await createMockWingsServer();
  });

  afterEach(async () => {
    for (const c of activeClients.splice(0)) {
      c.close();
    }
    await wings.close();
  });

  it('sends exact Origin header, authenticates, requests logs & stats, and exposes permissions', async () => {
    const client = new WingsSocketClient({
      serverUuid: 'srv-1234-5678',
      panelOrigin: 'https://panel.caloptreyx.dev/servers/srv-1234/',
      getCredentials: async () => ({
        url: wings.url,
        token: 'jwt-initial-token',
      }),
    });
    activeClients.push(client);

    const readyPromise = once(client, 'ready') as Promise<[string[]]>;
    await client.connect();

    const conn = await wings.waitForConnection(0);
    expect(conn.origin).toBe('https://panel.caloptreyx.dev');

    const authFrame = await wings.waitForFrame(0, (f) => f.event === 'auth');
    expect(authFrame.args).toEqual(['jwt-initial-token']);

    wings.sendToLatest('auth success', ['control.console', 'control.start', 'control.stop']);

    const [granted] = await readyPromise;
    expect(granted).toEqual(['control.console', 'control.start', 'control.stop']);
    expect(client.isConnected).toBe(true);
    expect(client.permissions).toEqual(['control.console', 'control.start', 'control.stop']);

    const sendLogs = await wings.waitForFrame(0, (f) => f.event === 'send logs');
    const sendStats = await wings.waitForFrame(0, (f) => f.event === 'send stats');
    expect(sendLogs.args).toEqual([]);
    expect(sendStats.args).toEqual([]);
  });

  it('parses double-encoded JSON stats (uptime ms, disk I/O, trash_bytes), object stats, console output, and status', async () => {
    const client = new WingsSocketClient({
      serverUuid: 'srv-stats',
      panelOrigin: 'https://panel.example.com',
      getCredentials: async () => ({ url: wings.url, token: 'tok-1' }),
    });
    activeClients.push(client);

    const receivedStats: WingsStatsPayload[] = [];
    const receivedConsole: string[] = [];
    const receivedStatuses: ServerState[] = [];
    const daemonMessages: string[] = [];
    const daemonErrors: string[] = [];

    client.on('stats', (s) => receivedStats.push(s));
    client.on('console', (line) => receivedConsole.push(line));
    client.on('status', (st) => receivedStatuses.push(st));
    client.on('daemonMessage', (m) => daemonMessages.push(m));
    client.on('daemonError', (m) => daemonErrors.push(m));

    const readyPromise = once(client, 'ready');
    await client.connect();
    await wings.waitForFrame(0, (f) => f.event === 'auth');
    wings.sendToLatest('auth success', ['control.console']);
    await readyPromise;

    const doubleEncodedPayload = JSON.stringify({
      memory_bytes: 536_870_912,
      memory_limit_bytes: 2_147_483_648,
      cpu_absolute: 42.5,
      cpu_limit_absolute: 200,
      disk_bytes: 1_073_741_824,
      trash_bytes: 4_194_304,
      network: {
        rx_bytes: 120_000,
        rx_packets: 850,
        tx_bytes: 95_000,
        tx_packets: 710,
      },
      disk: {
        read_bytes: 2_048_000,
        read_ops: 320,
        write_bytes: 512_000,
        write_ops: 90,
      },
      state: 'running',
      uptime: 3_600_500,
    });

    const firstStatsPromise = once(client, 'stats');
    wings.sendToLatest('stats', [doubleEncodedPayload]);
    await firstStatsPromise;

    // Also test direct object payload
    const secondStatsPromise = once(client, 'stats');
    wings.sendToLatest('stats', [
      {
        memory_bytes: 100,
        memory_limit_bytes: 1000,
        cpu_absolute: 5.2,
        disk_bytes: 500,
        network: { rx_bytes: 10, tx_bytes: 20 },
        state: 'starting',
        uptime: 1_250,
      },
    ]);
    await secondStatsPromise;

    const statusPromise = once(client, 'status');
    wings.sendToLatest('status', ['stopping']);
    await statusPromise;

    const consolePromise = new Promise<void>((resolve) => {
      let seen = 0;
      client.on('console', () => {
        seen += 1;
        if (seen >= 2) resolve();
      });
    });
    wings.sendToLatest('console output', ['[INFO] Server ready on :25565']);
    wings.sendToLatest('install output', ['Installing PaperMC build #42']);
    await consolePromise;

    const dmPromise = once(client, 'daemonMessage');
    const dePromise = once(client, 'daemonError');
    wings.sendToLatest('daemon message', ['Container started']);
    wings.sendToLatest('daemon error', ['Allocation warning']);
    await Promise.all([dmPromise, dePromise]);

    expect(receivedStats).toHaveLength(2);
    expect(receivedStats[0]).toEqual({
      memory_bytes: 536_870_912,
      memory_limit_bytes: 2_147_483_648,
      cpu_absolute: 42.5,
      cpu_limit_absolute: 200,
      disk_bytes: 1_073_741_824,
      trash_bytes: 4_194_304,
      network: {
        rx_bytes: 120_000,
        rx_packets: 850,
        tx_bytes: 95_000,
        tx_packets: 710,
      },
      disk: {
        read_bytes: 2_048_000,
        read_ops: 320,
        write_bytes: 512_000,
        write_ops: 90,
      },
      state: 'running',
      uptime: 3_600_500,
    });
    expect(receivedStats[1]?.state).toBe('starting');
    expect(receivedStats[1]?.uptime).toBe(1_250);
    expect(receivedStatuses).toEqual(['stopping']);
    expect(receivedConsole).toEqual([
      '[INFO] Server ready on :25565',
      'Installing PaperMC build #42',
    ]);
    expect(daemonMessages).toEqual(['Container started']);
    expect(daemonErrors).toEqual(['Allocation warning']);
  });

  it('refreshes JWT in-band on token expiring (deduplicated) and queues outbound commands during token expired gap', async () => {
    let credCalls = 0;
    let resolveExpiredRefresh: (() => void) | null = null;

    const client = new WingsSocketClient({
      serverUuid: 'srv-refresh',
      panelOrigin: 'https://panel.example.com',
      getCredentials: async () => {
        credCalls += 1;
        if (credCalls === 1) {
          return { url: wings.url, token: 'jwt-1' };
        }
        if (credCalls === 2) {
          // Small delay to ensure concurrent `token expiring` events deduplicate
          await sleep(30);
          return { url: wings.url, token: 'jwt-2-proactive' };
        }
        // Hold third refresh open until test queues outbound commands during expired window
        await new Promise<void>((resolve) => {
          resolveExpiredRefresh = resolve;
        });
        return { url: wings.url, token: 'jwt-3-post-expired' };
      },
    });
    activeClients.push(client);

    const readyPromise = once(client, 'ready');
    await client.connect();
    await wings.waitForFrame(0, (f) => f.event === 'auth' && f.args?.[0] === 'jwt-1');
    wings.sendToLatest('auth success', ['control.console', 'control.restart']);
    await readyPromise;

    // Wait for initial send logs & send stats so we can verify they are NOT resent on refresh
    await wings.waitForFrame(0, (f) => f.event === 'send stats');
    const initialSendLogsCount = wings.connections[0]!.frames.filter(
      (f) => f.event === 'send logs',
    ).length;

    // Fire TWO concurrent `token expiring` notifications — must deduplicate to ONE getCredentials call!
    const refreshed1 = once(client, 'tokenRefreshed');
    wings.sendToLatest('token expiring', []);
    wings.sendToLatest('token expiring', []);

    const proactiveAuth = await wings.waitForFrame(
      0,
      (f) => f.event === 'auth' && f.args?.[0] === 'jwt-2-proactive',
    );
    expect(proactiveAuth.args).toEqual(['jwt-2-proactive']);
    expect(credCalls).toBe(2);
    expect(wings.connections).toHaveLength(1); // Existing open socket reused!

    wings.sendToLatest('auth success', ['control.console', 'control.restart']);
    await refreshed1;

    // Must not re-send `send logs` on token refresh
    expect(wings.connections[0]!.frames.filter((f) => f.event === 'send logs')).toHaveLength(
      initialSendLogsCount,
    );

    // Now simulate `token expired` gap!
    wings.sendToLatest('token expired', []);
    // Wait until getCredentials #3 is invoked and holding
    while (!resolveExpiredRefresh) {
      await sleep(5);
    }

    expect(client.isConnected).toBe(false);

    // Queue commands while token is expired
    expect(client.sendCommand('say queued-1')).toBe(true);
    expect(client.sendCommand('say queued-2')).toBe(true);
    expect(client.setPowerState('restart')).toBe(true);

    await sleep(25);
    // NONE of the queued commands should have reached Wings before fresh auth!
    const framesBeforeAuth = wings.connections[0]!.frames;
    expect(framesBeforeAuth.some((f) => f.event === 'send command')).toBe(false);
    expect(framesBeforeAuth.some((f) => f.event === 'set state')).toBe(false);

    // Release fresh JWT #3
    const refreshed2 = once(client, 'tokenRefreshed');
    (resolveExpiredRefresh as () => void)();

    await wings.waitForFrame(0, (f) => f.event === 'auth' && f.args?.[0] === 'jwt-3-post-expired');
    wings.sendToLatest('auth success', ['control.console', 'control.restart']);
    await refreshed2;

    // Wait for the final queued command (`set state`) to arrive
    await wings.waitForFrame(0, (f) => f.event === 'set state' && f.args?.[0] === 'restart');

    const postAuthIdx = wings.connections[0]!.frames.findIndex(
      (f) => f.event === 'auth' && f.args?.[0] === 'jwt-3-post-expired',
    );
    const flushedAfterAuth = wings.connections[0]!.frames.slice(postAuthIdx + 1);
    expect(flushedAfterAuth).toEqual([
      { event: 'send command', args: ['say queued-1'] },
      { event: 'send command', args: ['say queued-2'] },
      { event: 'set state', args: ['restart'] },
    ]);
    expect(wings.connections).toHaveLength(1);
    expect(client.isConnected).toBe(true);
  });

  it('tears down immediately without reconnecting on close reason "permission revoked"', async () => {
    let credCalls = 0;
    const client = new WingsSocketClient({
      serverUuid: 'srv-revoked',
      panelOrigin: 'https://panel.example.com',
      initialBackoffMs: 20,
      maxBackoffMs: 50,
      maxReconnectAttempts: 5,
      getCredentials: async () => {
        credCalls += 1;
        return { url: wings.url, token: `tok-${credCalls}` };
      },
    });
    activeClients.push(client);

    const reconnectingSpy = vi.fn();
    client.on('reconnecting', reconnectingSpy);

    const readyPromise = once(client, 'ready');
    await client.connect();
    await wings.waitForFrame(0, (f) => f.event === 'auth');
    wings.sendToLatest('auth success', ['control.console']);
    await readyPromise;

    const revokedPromise = once(client, 'revoked') as Promise<[string]>;
    const closedPromise = once(client, 'closed') as Promise<[number, string]>;
    wings.connections[0]!.socket.close(4003, 'Permission revoked for user');

    const [revokedReason] = await revokedPromise;
    const [closeCode, closeReason] = await closedPromise;
    expect(closeCode).toBe(4003);
    expect(closeReason).toBe('Permission revoked for user');
    expect(revokedReason).toBe('Permission revoked for user');
    expect(client.isRevoked).toBe(true);
    expect(client.isReconnecting).toBe(false);
    expect(client.isConnected).toBe(false);

    // Wait well past backoff window to confirm zero reconnect attempts
    await sleep(100);
    expect(reconnectingSpy).not.toHaveBeenCalled();
    expect(credCalls).toBe(1);
    expect(wings.connections).toHaveLength(1);
  });

  it('reconnects with bounded exponential backoff on transient disconnect', async () => {
    let credCalls = 0;
    const client = new WingsSocketClient({
      serverUuid: 'srv-reconnect',
      panelOrigin: 'https://panel.example.com',
      initialBackoffMs: 25,
      maxBackoffMs: 60,
      maxReconnectAttempts: 3,
      getCredentials: async () => {
        credCalls += 1;
        return { url: wings.url, token: `tok-${credCalls}` };
      },
    });
    activeClients.push(client);

    const reconnectingEvents: Array<{ attempt: number; delayMs: number }> = [];
    client.on('reconnecting', (attempt, delayMs) => {
      reconnectingEvents.push({ attempt, delayMs });
    });

    const firstReady = once(client, 'ready');
    await client.connect();
    await wings.waitForFrame(0, (f) => f.event === 'auth');
    wings.sendToLatest('auth success', ['control.console']);
    await firstReady;

    // Simulate transient Wings daemon restart
    const secondReady = once(client, 'ready');
    wings.connections[0]!.socket.close(1012, 'Daemon restarting');

    const conn2 = await wings.waitForConnection(1);
    expect(conn2.origin).toBe('https://panel.example.com');
    const auth2 = await wings.waitForFrame(1, (f) => f.event === 'auth');
    expect(auth2.args).toEqual(['tok-2']);
    wings.sendToLatest('auth success', ['control.console']);
    await secondReady;

    expect(reconnectingEvents).toHaveLength(1);
    expect(reconnectingEvents[0]!.attempt).toBe(1);
    expect(reconnectingEvents[0]!.delayMs).toBeLessThanOrEqual(60);
    expect(client.isConnected).toBe(true);
  });
});

describe('LiveConsoleManager', () => {
  let wings: MockWingsHarness;
  let manager: LiveConsoleManager;

  beforeEach(async () => {
    wings = await createMockWingsServer();
  });

  afterEach(async () => {
    if (manager) {
      await manager.closeAll('test_cleanup');
    }
    await wings.close();
  });

  it('coalesces rapid log bursts with single-flight flushing and caps ring buffer at maxLines', async () => {
    manager = new LiveConsoleManager({
      maxPerUser: 3,
      flushIntervalMs: 30,
      maxLines: 80,
      idleTimeoutMs: 60_000,
      maxDurationMs: 120_000,
    });

    let activeFlushes = 0;
    let maxConcurrentFlushes = 0;
    const flushedSnapshots: ConsoleSessionView[] = [];
    const closedReasons: string[] = [];

    await manager.openSession({
      panelId: 'panel-burst',
      serverUuid: 'srv-burst',
      serverName: 'Survival SMP',
      panelUrl: 'https://panel.example.com',
      ownerDiscordId: 'user-1',
      guildId: 'guild-1',
      channelId: 'chan-1',
      messageId: 'msg-1',
      threadId: 'thread-1',
      getCredentials: async () => ({ url: wings.url, token: 'tok-burst' }),
      hooks: {
        async onFlush(view) {
          activeFlushes += 1;
          maxConcurrentFlushes = Math.max(maxConcurrentFlushes, activeFlushes);
          flushedSnapshots.push(view);
          // Deliberately slower than flushIntervalMs (30ms) to verify single-flight lock!
          await sleep(75);
          activeFlushes -= 1;
        },
        async onClosed(_view, reason) {
          closedReasons.push(reason);
        },
      },
    });

    await wings.waitForFrame(0, (f) => f.event === 'auth');
    wings.sendToLatest('auth success', ['control.console', 'control.start']);

    // Flood 120 lines rapidly into the console
    for (let i = 1; i <= 120; i += 1) {
      wings.sendToLatest('console output', [`[LOG] Line #${i}`]);
    }

    // Wait long enough for multiple flush ticks and completion of coalesced flushes
    await sleep(220);

    expect(maxConcurrentFlushes).toBe(1);
    expect(flushedSnapshots.length).toBeGreaterThanOrEqual(1);
    expect(flushedSnapshots.length).toBeLessThanOrEqual(4);

    const latestView = manager.getSession('panel-burst');
    expect(latestView).not.toBeNull();
    expect(latestView!.lines).toHaveLength(80);
    expect(latestView!.lines[0]).toBe('[LOG] Line #41');
    expect(latestView!.lines[79]).toBe('[LOG] Line #120');

    // Thread lookup & Takumi snapshot tail helper
    expect(manager.getSessionByThreadId('thread-1')?.panelId).toBe('panel-burst');
    const snapshot = manager.getSnapshotLines('panel-burst', 5);
    expect(snapshot).toEqual([
      '[LOG] Line #116',
      '[LOG] Line #117',
      '[LOG] Line #118',
      '[LOG] Line #119',
      '[LOG] Line #120',
    ]);

    // Sending command & power updates Wings and touches activity
    expect(manager.sendCommand('panel-burst', 'list')).toBe(true);
    expect(manager.sendPower('panel-burst', 'restart')).toBe(true);
    const cmdFrame = await wings.waitForFrame(0, (f) => f.event === 'send command');
    const pwrFrame = await wings.waitForFrame(0, (f) => f.event === 'set state');
    expect(cmdFrame.args).toEqual(['list']);
    expect(pwrFrame.args).toEqual(['restart']);

    await manager.closeSession('panel-burst', 'user_closed');
    expect(closedReasons).toEqual(['user_closed']);
    expect(manager.getSession('panel-burst')).toBeNull();
    expect(manager.getSessionByThreadId('thread-1')).toBeNull();
  });

  it('enforces per-user maxPerUser limit and triggers ephemeral expiry warning + touchActivity reset', async () => {
    manager = new LiveConsoleManager({
      maxPerUser: 2,
      flushIntervalMs: 500,
      idleTimeoutMs: 60_000,
      maxDurationMs: 120_000,
      ephemeralWarningMs: 60,
    });

    const expiringCalls: string[] = [];
    const baseHooks = {
      onFlush: async () => {},
      onClosed: async () => {},
      onExpiringSoon: async (view: ConsoleSessionView) => {
        expiringCalls.push(view.panelId);
      },
    };

    const makeCredProvider = (tok: string) => ({
      getWebsocket: async () => ({ url: wings.url, token: tok }),
    });

    await manager.openSession({
      panelId: 'p-1',
      serverUuid: 's-1',
      serverName: 'Srv 1',
      panelUrl: 'https://panel.example.com',
      ownerDiscordId: 'alice',
      channelId: 'c-1',
      messageId: 'm-1',
      isEphemeral: true,
      credentialsProvider: makeCredProvider('t-1'),
      hooks: baseHooks,
    });

    await manager.openSession({
      panelId: 'p-2',
      serverUuid: 's-2',
      serverName: 'Srv 2',
      panelUrl: 'https://panel.example.com',
      ownerDiscordId: 'alice',
      channelId: 'c-1',
      messageId: 'm-2',
      credentialsProvider: makeCredProvider('t-2'),
      hooks: baseHooks,
    });

    // 3rd session for Alice must throw ConsoleLimitError
    await expect(
      manager.openSession({
        panelId: 'p-3',
        serverUuid: 's-3',
        serverName: 'Srv 3',
        panelUrl: 'https://panel.example.com',
        ownerDiscordId: 'alice',
        channelId: 'c-1',
        messageId: 'm-3',
        credentialsProvider: makeCredProvider('t-3'),
        hooks: baseHooks,
      }),
    ).rejects.toBeInstanceOf(ConsoleLimitError);

    // Bob is unaffected by Alice's limit
    await manager.openSession({
      panelId: 'p-bob',
      serverUuid: 's-4',
      serverName: 'Bob Srv',
      panelUrl: 'https://panel.example.com',
      ownerDiscordId: 'bob',
      channelId: 'c-2',
      messageId: 'm-4',
      credentialsProvider: makeCredProvider('t-4'),
      hooks: baseHooks,
    });

    expect(manager.listSessionsByOwner('alice')).toHaveLength(2);
    expect(manager.listAllSessions()).toHaveLength(3);

    // Touch activity on p-1 at 35ms to reset its 60ms ephemeral warning timer
    await sleep(35);
    expect(expiringCalls).toEqual([]);
    expect(manager.touchActivity('p-1')).toBe(true);

    // At 35ms after touch (70ms total), still should NOT have fired yet
    await sleep(35);
    expect(expiringCalls).toEqual([]);

    // After another 45ms (80ms since touch), warning fires once
    await sleep(45);
    expect(expiringCalls).toEqual(['p-1']);

    // Closing one of Alice's sessions frees the slot
    await manager.closeSession('p-2');
    expect(manager.listSessionsByOwner('alice')).toHaveLength(1);
    await manager.openSession({
      panelId: 'p-3-retry',
      serverUuid: 's-3',
      serverName: 'Srv 3',
      panelUrl: 'https://panel.example.com',
      ownerDiscordId: 'alice',
      channelId: 'c-1',
      messageId: 'm-3-retry',
      credentialsProvider: makeCredProvider('t-3b'),
      hooks: baseHooks,
    });
    expect(manager.listSessionsByOwner('alice')).toHaveLength(2);
  });
});

describe('PanelRefresher', () => {
  let db: CalagobotDatabase;

  beforeEach(async () => {
    db = await createDatabase('sqlite::memory:');
  });

  afterEach(async () => {
    await db.close();
  });

  it('refreshes active server_control and node_monitor panels single-flight, honors intervals, and deactivates on delete', async () => {
    const controlPanel = await db.repos.panels.create({
      panelType: 'server_control',
      guildId: 'g-1',
      channelId: 'c-1',
      messageId: 'm-control',
      ownerDiscordId: 'u-1',
      panelUrl: 'https://panel.example.com',
      serverUuid: 'srv-1',
      refreshIntervalSeconds: 60,
    });

    const nodePanel = await db.repos.panels.create({
      panelType: 'node_monitor',
      guildId: 'g-1',
      channelId: 'c-1',
      messageId: 'm-node',
      ownerDiscordId: 'u-1',
      panelUrl: 'https://panel.example.com',
      nodeUuid: 'node-1',
      refreshIntervalSeconds: 60,
    });

    // Live consoles must be ignored by PanelRefresher
    await db.repos.panels.create({
      panelType: 'live_console',
      guildId: 'g-1',
      channelId: 'c-1',
      messageId: 'm-console',
      ownerDiscordId: 'u-1',
      panelUrl: 'https://panel.example.com',
      serverUuid: 'srv-1',
    });

    const seenById = new Map<string, number>();
    let releaseControl!: () => void;
    const controlGate = new Promise<void>((resolve) => {
      releaseControl = resolve;
    });

    const refresher = new PanelRefresher({
      panels: db.repos.panels,
      tickIntervalMs: 5_000,
      refreshPanel: async (panel) => {
        seenById.set(panel.id, (seenById.get(panel.id) ?? 0) + 1);
        if (panel.id === controlPanel.id) {
          await controlGate;
          return 'ok';
        }
        if (panel.id === nodePanel.id) {
          // Simulate Discord 10008 Unknown Message
          return 'delete';
        }
        return 'skip';
      },
    });

    // Trigger two overlapping ticks while controlPanel is still in-flight
    const tick1 = refresher.tick();
    await sleep(15);
    const tick2 = refresher.tick();
    releaseControl();
    await Promise.all([tick1, tick2]);

    // Single-flight enforced: each managed panel ran exactly once; live_console never touched
    expect(seenById.get(controlPanel.id)).toBe(1);
    expect(seenById.get(nodePanel.id)).toBe(1);
    expect(seenById.size).toBe(2);

    // nodePanel was automatically deactivated on 'delete'
    const refreshedControl = await db.repos.panels.getById(controlPanel.id);
    const deactivatedNode = await db.repos.panels.getById(nodePanel.id);
    expect(refreshedControl?.active).toBe(true);
    expect(refreshedControl?.lastRefreshedAt).not.toBeNull();
    expect(deactivatedNode?.active).toBe(false);

    // Subsequent tick within refreshIntervalSeconds (60s) must NOT re-run controlPanel
    await refresher.tick();
    expect(seenById.get(controlPanel.id)).toBe(1);
  });
});

describe('ANSI utilities (src/discord/ui/ansi.ts)', () => {
  it('stripAnsi removes CSI, OSC, SGR, cursor codes, and resolves carriage-return overwrites', () => {
    const dirty =
      '\x1b]0;Minecraft Console\x07\x1b[?25l\x1b[2K\x1b[1;38;2;34;211;238mLoading 10%\x1b[0m\r\x1b[2K\x1b[32mDone!\x1b[0m\r\nNext line\r';
    expect(stripAnsi(dirty)).toBe('Done!\nNext line');
  });

  it('normalizeForDiscordAnsi down-maps bright/256/truecolor SGR to Discord subset and prevents backtick breakouts', () => {
    const input =
      '\x1b[?25l\x1b]0;Title\x07\x1b[1;38;2;255;30;30mCRITICAL\x1b[39m \x1b[96mInfo\x1b[0m \x1b[38;5;46mOK\x1b[0m ```js\nalert(1)\n``` ``\x1b[0m`';
    const out = normalizeForDiscordAnsi(input);

    // No cursor/OSC artifacts remain
    expect(out).not.toContain('\x1b[?25l');
    expect(out).not.toContain('\x1b]0;');

    // Never contains unescaped triple backticks — even across stripped SGR sequences!
    expect(out).not.toContain('```');
    expect(out).toContain('`\u200b`\u200b`');

    // Every remaining SGR code is strictly within Discord's supported set: 0, 1, 4, 30-37, 40-47
    const sgrMatches = [...out.matchAll(/\x1b\[([0-9;]*)m/g)];
    expect(sgrMatches.length).toBeGreaterThan(0);
    for (const m of sgrMatches) {
      const codes = (m[1] ?? '').split(';').map((n) => Number.parseInt(n, 10));
      for (const code of codes) {
        const supported =
          code === 0 ||
          code === 1 ||
          code === 4 ||
          (code >= 30 && code <= 37) ||
          (code >= 40 && code <= 47);
        expect(supported).toBe(true);
      }
    }

    // Semantic color accuracy checks: pure red -> 31, bright cyan -> 36, bright green 256(46) -> 32
    expect(out).toContain('\x1b[1;31mCRITICAL');
    expect(out).toContain('\x1b[36mInfo');
    expect(out).toContain('\x1b[32mOK');
  });

  it('parseAnsiLine extracts truecolor, 256-color, bright, bold/dim/underline spans with hex colors', () => {
    const raw =
      '\x1b[1;38;2;34;211;238m[Calago]\x1b[0m \x1b[91;4mERR\x1b[0m \x1b[2;38;5;244mdim\x1b[0m \x1b[48;2;17;24;39mBG\x1b[0m';
    const parsed = parseAnsiLine(raw);

    expect(parsed.raw).toBe(raw);
    expect(parsed.plain).toBe('[Calago] ERR dim BG');
    expect(parsed.spans).toEqual([
      { text: '[Calago]', fg: '#22D3EE', bold: true },
      { text: ' ' },
      { text: 'ERR', fg: '#F87171', underline: true },
      { text: ' ' },
      { text: 'dim', fg: '#808080', dim: true },
      { text: ' ' },
      { text: 'BG', bg: '#111827' },
    ]);
  });

  it('formatConsoleViewport keeps tail lines cleanly wrapped in ```ansi under maxChars', () => {
    const lines = Array.from({ length: 50 }, (_, i) => `\x1b[32mLine ${i + 1}: ${'x'.repeat(80)}\x1b[0m`);
    const viewport = formatConsoleViewport(lines, 600);

    expect(viewport.truncated).toBe(true);
    expect(viewport.lineCount).toBeGreaterThan(0);
    expect(viewport.ansiBlock.length).toBeLessThanOrEqual(600);
    expect(viewport.ansiBlock.startsWith('```ansi\n')).toBe(true);
    expect(viewport.ansiBlock.endsWith('\n```')).toBe(true);
    // Contains the newest line (Line 50), not Line 1
    expect(viewport.ansiBlock).toContain('Line 50:');
    expect(viewport.ansiBlock).not.toContain('Line 1:');

    // Oversized single line with injection attempt is safely truncated without breaking block
    const huge = formatConsoleViewport([`\x1b[31m${'```'.repeat(40)}${'A'.repeat(400)}\x1b[0m`], 120);
    expect(huge.truncated).toBe(true);
    expect(huge.lineCount).toBe(1);
    expect(huge.ansiBlock.length).toBeLessThanOrEqual(120);
    const inner = huge.ansiBlock.slice('```ansi\n'.length, -'\n```'.length);
    expect(inner).not.toContain('```');
  });
});
