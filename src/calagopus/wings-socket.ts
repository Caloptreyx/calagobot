import { EventEmitter } from 'node:events';
import WebSocket, { type RawData } from 'ws';
import { logger, type Logger } from '../lib/logger.js';
import type {
  PowerAction,
  ResourceUsageDisk,
  ResourceUsageNetwork,
  ServerState,
  WebsocketCredentials,
  WingsClientEvent,
  WingsStatsPayload,
} from './types.js';

const DEFAULT_MAX_RECONNECT_ATTEMPTS = 8;
const DEFAULT_INITIAL_BACKOFF_MS = 1_000;
const DEFAULT_MAX_BACKOFF_MS = 30_000;
const MAX_OUTBOUND_QUEUE = 50;

/**
 * Minimal credential provider interface so WingsSocketClient stays decoupled
 * from the HTTP CalagopusClient implementation.
 */
export interface WebsocketCredentialProvider {
  getWebsocket(serverUuid: string): Promise<WebsocketCredentials>;
}

export interface WingsSocketOptions {
  serverUuid: string;
  panelOrigin: string;
  getCredentials: () => Promise<WebsocketCredentials>;
  maxReconnectAttempts?: number;
  initialBackoffMs?: number;
  maxBackoffMs?: number;
  wsFactory?: (url: string, opts: { headers: Record<string, string> }) => WebSocket;
}

export type WingsSocketEventMap = {
  ready: [permissions: string[]];
  console: [line: string];
  status: [state: ServerState];
  stats: [stats: WingsStatsPayload];
  daemonMessage: [msg: string];
  daemonError: [msg: string];
  tokenRefreshed: [];
  revoked: [reason: string];
  reconnecting: [attempt: number, delayMs: number];
  error: [err: Error];
  closed: [code: number, reason: string];
};

interface OutboundFrame {
  event: WingsClientEvent;
  args: string[];
}

interface RawWingsEnvelope {
  event?: unknown;
  args?: unknown;
}

function normalizeOrigin(origin: string): string {
  try {
    return new URL(origin).origin;
  } catch {
    return origin.trim().replace(/\/+$/, '');
  }
}

function rawDataToString(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asOptionalFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asServerState(value: unknown): ServerState {
  if (value === 'running' || value === 'starting' || value === 'stopping' || value === 'offline') {
    return value;
  }
  return 'offline';
}

function normalizeStatsPayload(rawArg: unknown): WingsStatsPayload | null {
  let obj: unknown = rawArg;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return null;
  }

  const rec = obj as Record<string, unknown>;
  const rawNet =
    rec.network && typeof rec.network === 'object' && !Array.isArray(rec.network)
      ? (rec.network as Record<string, unknown>)
      : {};

  const network: ResourceUsageNetwork = {
    rx_bytes: asFiniteNumber(rawNet.rx_bytes, 0),
    tx_bytes: asFiniteNumber(rawNet.tx_bytes, 0),
  };
  const rxPackets = asOptionalFiniteNumber(rawNet.rx_packets);
  const txPackets = asOptionalFiniteNumber(rawNet.tx_packets);
  if (rxPackets !== undefined) network.rx_packets = rxPackets;
  if (txPackets !== undefined) network.tx_packets = txPackets;

  let disk: ResourceUsageDisk | undefined;
  if (rec.disk && typeof rec.disk === 'object' && !Array.isArray(rec.disk)) {
    const rawDisk = rec.disk as Record<string, unknown>;
    disk = {
      read_bytes: asFiniteNumber(rawDisk.read_bytes, 0),
      read_ops: asFiniteNumber(rawDisk.read_ops, 0),
      write_bytes: asFiniteNumber(rawDisk.write_bytes, 0),
      write_ops: asFiniteNumber(rawDisk.write_ops, 0),
    };
  }

  const payload: WingsStatsPayload = {
    memory_bytes: asFiniteNumber(rec.memory_bytes, 0),
    memory_limit_bytes: asFiniteNumber(rec.memory_limit_bytes, 0),
    cpu_absolute: asFiniteNumber(rec.cpu_absolute, 0),
    disk_bytes: asFiniteNumber(rec.disk_bytes, 0),
    network,
    state: asServerState(rec.state),
    uptime: asFiniteNumber(rec.uptime, 0),
  };

  const cpuLimit = asOptionalFiniteNumber(rec.cpu_limit_absolute);
  if (cpuLimit !== undefined) payload.cpu_limit_absolute = cpuLimit;

  const trashBytes = asOptionalFiniteNumber(rec.trash_bytes);
  if (trashBytes !== undefined) payload.trash_bytes = trashBytes;

  if (disk !== undefined) payload.disk = disk;

  return payload;
}

/**
 * Calagopus Wings WebSocket client with Origin enforcement, in-band JWT refresh,
 * command queuing across token expiry gaps, permission revocation handling,
 * and bounded exponential-backoff reconnection.
 */
export class WingsSocketClient extends EventEmitter<WingsSocketEventMap> {
  private readonly serverUuid: string;
  private readonly panelOrigin: string;
  private readonly getCredentials: () => Promise<WebsocketCredentials>;
  private readonly maxReconnectAttempts: number;
  private readonly initialBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly wsFactory: (url: string, opts: { headers: Record<string, string> }) => WebSocket;
  private readonly log: Logger;

  private ws: WebSocket | null = null;
  private authenticated = false;
  private hasCompletedInitialAuth = false;
  private grantedPermissions: string[] = [];
  private outboundQueue: OutboundFrame[] = [];

  private isRefreshing = false;
  private awaitingTokenRefresh = false;
  private manuallyClosed = false;
  private revokedFlag = false;
  private reconnectingFlag = false;

  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectInFlight: Promise<void> | null = null;

  constructor(options: WingsSocketOptions) {
    super();
    this.serverUuid = options.serverUuid;
    this.panelOrigin = normalizeOrigin(options.panelOrigin);
    this.getCredentials = options.getCredentials;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS;
    this.initialBackoffMs = options.initialBackoffMs ?? DEFAULT_INITIAL_BACKOFF_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    this.wsFactory = options.wsFactory ?? ((url, opts) => new WebSocket(url, opts));
    this.log = logger.child(`wings:${this.serverUuid.slice(0, 8)}`);
  }

  get isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN && this.authenticated;
  }

  get isReconnecting(): boolean {
    return this.reconnectingFlag;
  }

  get isRevoked(): boolean {
    return this.revokedFlag;
  }

  get permissions(): readonly string[] {
    return [...this.grantedPermissions];
  }

  /**
   * Obtains fresh WebSocket credentials and opens the connection to Wings.
   * Resolves once the WebSocket handshake completes (and the initial `auth` frame has been sent).
   */
  async connect(): Promise<void> {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return this.connectInFlight ?? Promise.resolve();
    }

    this.manuallyClosed = false;
    this.revokedFlag = false;
    this.reconnectingFlag = false;
    this.clearReconnectTimer();

    const promise = this.openSocket();
    this.connectInFlight = promise;
    try {
      await promise;
    } finally {
      if (this.connectInFlight === promise) {
        this.connectInFlight = null;
      }
    }
  }

  sendCommand(command: string): boolean {
    return this.sendOrQueue({ event: 'send command', args: [command] });
  }

  setPowerState(action: PowerAction): boolean {
    return this.sendOrQueue({ event: 'set state', args: [action] });
  }

  requestLogs(): boolean {
    return this.sendOrQueue({ event: 'send logs', args: [] });
  }

  requestStats(): boolean {
    return this.sendOrQueue({ event: 'send stats', args: [] });
  }

  close(code = 1000, reason = 'Client closed'): void {
    this.manuallyClosed = true;
    this.reconnectingFlag = false;
    this.authenticated = false;
    this.isRefreshing = false;
    this.awaitingTokenRefresh = false;
    this.outboundQueue = [];
    this.clearReconnectTimer();

    const active = this.ws;
    if (!active) return;

    if (active.readyState === WebSocket.CONNECTING) {
      active.terminate();
    } else if (active.readyState === WebSocket.OPEN) {
      active.close(code, reason);
    }
  }

  private async openSocket(): Promise<void> {
    const creds = await this.getCredentials();
    if (this.manuallyClosed) {
      return;
    }

    const socket = this.wsFactory(creds.url, {
      headers: {
        Origin: this.panelOrigin,
      },
    });
    this.ws = socket;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const settleResolve = (): void => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const settleReject = (err: Error): void => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      socket.on('open', () => {
        if (this.ws !== socket) return;
        this.reconnectAttempt = 0;
        this.reconnectingFlag = false;
        this.authenticated = false;
        this.hasCompletedInitialAuth = false;
        this.isRefreshing = false;
        this.awaitingTokenRefresh = false;

        this.sendRaw(socket, { event: 'auth', args: [creds.token] });
        settleResolve();
      });

      socket.on('message', (data: RawData) => {
        if (this.ws !== socket) return;
        this.handleMessage(socket, data);
      });

      socket.on('error', (err: Error) => {
        if (this.ws !== socket) return;
        this.emitSafeError(err);
        settleReject(err);
      });

      socket.on('close', (code: number, reasonBuf: Buffer) => {
        if (this.ws !== socket) return;
        const reason = reasonBuf.toString('utf8');
        if (!settled) {
          if (this.manuallyClosed) {
            settleResolve();
          } else {
            settleReject(new Error(`Wings WebSocket closed before open (${code}): ${reason}`));
          }
        }
        this.handleClose(code, reason);
      });
    });
  }

  private handleMessage(socket: WebSocket, raw: RawData): void {
    let envelope: RawWingsEnvelope;
    try {
      const parsed: unknown = JSON.parse(rawDataToString(raw));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return;
      }
      envelope = parsed as RawWingsEnvelope;
    } catch {
      this.log.warn('Ignoring malformed JSON frame from Wings');
      return;
    }

    if (typeof envelope.event !== 'string') return;
    const args = Array.isArray(envelope.args) ? envelope.args : [];

    switch (envelope.event) {
      case 'auth success': {
        const permissions = args.filter((item): item is string => typeof item === 'string');
        const wasRefreshing = this.awaitingTokenRefresh;
        this.grantedPermissions = permissions;
        this.authenticated = true;
        this.isRefreshing = false;
        this.awaitingTokenRefresh = false;

        this.flushOutboundQueue(socket);

        if (!this.hasCompletedInitialAuth) {
          this.hasCompletedInitialAuth = true;
          this.sendRaw(socket, { event: 'send logs', args: [] });
          this.sendRaw(socket, { event: 'send stats', args: [] });
          this.emit('ready', [...permissions]);
        } else if (wasRefreshing) {
          this.emit('tokenRefreshed');
        }
        break;
      }

      case 'console output':
      case 'install output': {
        const line = args[0];
        if (typeof line === 'string') {
          this.emit('console', line);
        }
        break;
      }

      case 'status': {
        const state = args[0];
        if (typeof state === 'string') {
          this.emit('status', state as ServerState);
        }
        break;
      }

      case 'stats': {
        const stats = normalizeStatsPayload(args[0]);
        if (stats) {
          this.emit('stats', stats);
        }
        break;
      }

      case 'daemon message': {
        const msg = args[0];
        if (typeof msg === 'string') {
          this.emit('daemonMessage', msg);
        }
        break;
      }

      case 'daemon error': {
        const msg = args[0];
        if (typeof msg === 'string') {
          this.emit('daemonError', msg);
        }
        break;
      }

      case 'jwt error': {
        const msg = typeof args[0] === 'string' ? args[0] : 'Wings JWT authentication error';
        this.emitSafeError(new Error(msg));
        break;
      }

      case 'token expiring': {
        void this.refreshTokenInBand(socket);
        break;
      }

      case 'token expired': {
        // Pause outbound commands immediately (they will queue up to MAX_OUTBOUND_QUEUE)
        // until the fresh token succeeds with `auth success`.
        this.authenticated = false;
        void this.refreshTokenInBand(socket);
        break;
      }

      default:
        break;
    }
  }

  private async refreshTokenInBand(socket: WebSocket): Promise<void> {
    if (this.isRefreshing || this.manuallyClosed) {
      return;
    }
    this.isRefreshing = true;
    this.awaitingTokenRefresh = true;

    try {
      const fresh = await this.getCredentials();
      if (this.manuallyClosed || this.ws !== socket || socket.readyState !== WebSocket.OPEN) {
        this.isRefreshing = false;
        this.awaitingTokenRefresh = false;
        return;
      }
      this.sendRaw(socket, { event: 'auth', args: [fresh.token] });
    } catch (err) {
      this.isRefreshing = false;
      this.awaitingTokenRefresh = false;
      const error = err instanceof Error ? err : new Error(String(err));
      this.emitSafeError(error);
    }
  }

  private handleClose(code: number, reason: string): void {
    this.ws = null;
    this.authenticated = false;
    this.isRefreshing = false;
    this.awaitingTokenRefresh = false;
    this.outboundQueue = [];

    const isRevoked = reason.toLowerCase().includes('permission revoked');
    const shouldReconnect =
      !this.manuallyClosed && !isRevoked && this.reconnectAttempt < this.maxReconnectAttempts;

    this.revokedFlag = isRevoked;
    this.reconnectingFlag = shouldReconnect;

    this.emit('closed', code, reason);

    if (isRevoked) {
      this.log.warn('Wings closed socket due to permission revocation', {
        serverUuid: this.serverUuid,
        code,
        reason,
      });
      this.emit('revoked', reason);
      return;
    }

    if (shouldReconnect) {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.manuallyClosed || this.revokedFlag) {
      this.reconnectingFlag = false;
      return;
    }
    if (this.reconnectAttempt >= this.maxReconnectAttempts) {
      this.reconnectingFlag = false;
      return;
    }

    this.reconnectAttempt += 1;
    const attempt = this.reconnectAttempt;
    const baseDelay = Math.min(
      this.maxBackoffMs,
      this.initialBackoffMs * Math.pow(2, attempt - 1),
    );
    const jittered = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
    const delayMs = Math.max(10, Math.min(this.maxBackoffMs, jittered));

    this.reconnectingFlag = true;
    this.emit('reconnecting', attempt, delayMs);

    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manuallyClosed || this.revokedFlag) {
        this.reconnectingFlag = false;
        return;
      }
      void this.openSocket().catch((err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err));
        this.emitSafeError(error);
        // If socket never opened (e.g. getCredentials threw), continue bounded backoff
        if (!this.ws && !this.manuallyClosed && !this.revokedFlag) {
          this.scheduleReconnect();
        }
      });
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private sendOrQueue(frame: OutboundFrame): boolean {
    const socket = this.ws;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    if (this.authenticated) {
      this.sendRaw(socket, frame);
      return true;
    }

    // Socket is open, awaiting initial auth or in-band token refresh: queue up to 50 items.
    if (this.outboundQueue.length >= MAX_OUTBOUND_QUEUE) {
      this.outboundQueue.shift();
      this.log.warn('Wings outbound command queue full; dropped oldest queued frame', {
        maxQueue: MAX_OUTBOUND_QUEUE,
      });
    }
    this.outboundQueue.push(frame);
    return true;
  }

  private flushOutboundQueue(socket: WebSocket): void {
    if (this.outboundQueue.length === 0) return;
    if (socket.readyState !== WebSocket.OPEN) return;

    const queued = this.outboundQueue;
    this.outboundQueue = [];
    for (const frame of queued) {
      if (socket.readyState !== WebSocket.OPEN) break;
      this.sendRaw(socket, frame);
    }
  }

  private sendRaw(socket: WebSocket, frame: OutboundFrame): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(frame));
  }

  private emitSafeError(err: Error): void {
    this.log.error('Wings socket error', {
      serverUuid: this.serverUuid,
      error: err.message,
    });
    if (this.listenerCount('error') > 0) {
      this.emit('error', err);
    }
  }
}
