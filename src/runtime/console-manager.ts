import type {
  PowerAction,
  ServerState,
  WebsocketCredentials,
  WingsStatsPayload,
} from '../calagopus/types.js';
import {
  WingsSocketClient,
  type WebsocketCredentialProvider,
  type WingsSocketOptions,
} from '../calagopus/wings-socket.js';
import { logger, type Logger } from '../lib/logger.js';

const DEFAULT_MAX_PER_USER = 3;
const DEFAULT_IDLE_TIMEOUT_MS = 900_000; // 15 minutes
const DEFAULT_MAX_DURATION_MS = 3_600_000; // 60 minutes
const DEFAULT_FLUSH_INTERVAL_MS = 1_750;
const DEFAULT_MAX_LINES = 80;
const DEFAULT_EPHEMERAL_WARNING_MS = 14 * 60 * 1_000; // 14 minutes

export interface ConsoleSessionView {
  panelId: string;
  serverUuid: string;
  serverName: string;
  panelUrl: string;
  ownerDiscordId: string;
  guildId: string | null;
  channelId: string;
  messageId: string;
  threadId: string | null;
  isEphemeral: boolean;
  state: ServerState;
  latestStats: WingsStatsPayload | null;
  lines: readonly string[];
  startedAt: number;
  lastActivityAt: number;
  connected: boolean;
  permissions: readonly string[];
}

export interface ConsoleRenderHooks {
  onFlush(session: ConsoleSessionView): Promise<void>;
  onClosed(session: ConsoleSessionView, reason: string): Promise<void>;
  onExpiringSoon?(session: ConsoleSessionView): Promise<void>;
}

export interface LiveConsoleManagerOptions {
  maxPerUser?: number;
  idleTimeoutMs?: number;
  maxDurationMs?: number;
  flushIntervalMs?: number;
  maxLines?: number;
  ephemeralWarningMs?: number;
  wsFactory?: WingsSocketOptions['wsFactory'];
  logger?: Logger;
}

export interface OpenConsoleSessionInput {
  panelId: string;
  serverUuid: string;
  serverName: string;
  panelUrl: string;
  ownerDiscordId: string;
  guildId?: string | null;
  channelId: string;
  messageId: string;
  threadId?: string | null;
  isEphemeral?: boolean;
  initialState?: ServerState;
  credentialsProvider?: WebsocketCredentialProvider;
  getCredentials?: () => Promise<WebsocketCredentials>;
  hooks: ConsoleRenderHooks;
  socketOptions?: Partial<
    Pick<
      WingsSocketOptions,
      'maxReconnectAttempts' | 'initialBackoffMs' | 'maxBackoffMs' | 'wsFactory'
    >
  >;
}

export class ConsoleLimitError extends Error {
  readonly ownerDiscordId: string;
  readonly limit: number;
  readonly activeCount: number;

  constructor(ownerDiscordId: string, limit: number, activeCount: number) {
    super(
      `User ${ownerDiscordId} reached the maximum concurrent live consoles (${activeCount}/${limit})`,
    );
    this.name = 'ConsoleLimitError';
    this.ownerDiscordId = ownerDiscordId;
    this.limit = limit;
    this.activeCount = activeCount;
  }
}

interface ManagedConsoleSession {
  panelId: string;
  serverUuid: string;
  serverName: string;
  panelUrl: string;
  ownerDiscordId: string;
  guildId: string | null;
  channelId: string;
  messageId: string;
  threadId: string | null;
  isEphemeral: boolean;
  state: ServerState;
  latestStats: WingsStatsPayload | null;
  lines: string[];
  startedAt: number;
  lastActivityAt: number;
  connected: boolean;
  permissions: string[];
  socket: WingsSocketClient;
  hooks: ConsoleRenderHooks;

  dirty: boolean;
  isFlushing: boolean;
  closed: boolean;

  flushTimer: ReturnType<typeof setInterval> | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  maxDurationTimer: ReturnType<typeof setTimeout> | null;
  ephemeralWarningTimer: ReturnType<typeof setTimeout> | null;
}

function appendConsoleChunk(buffer: string[], chunk: string, maxLines: number): void {
  const normalized = chunk.replace(/\r\n/g, '\n');
  const trimmed = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  const parts = trimmed.split('\n');
  for (const part of parts) {
    buffer.push(part);
  }
  if (buffer.length > maxLines) {
    buffer.splice(0, buffer.length - maxLines);
  }
}

function cloneStats(stats: WingsStatsPayload | null): WingsStatsPayload | null {
  if (!stats) return null;
  return {
    ...stats,
    network: { ...stats.network },
    ...(stats.disk ? { disk: { ...stats.disk } } : {}),
  };
}

/**
 * Manages all active Wings live console sessions across Discord guilds & users with
 * per-user concurrency caps, bounded ring buffers, single-flight coalesced flushing,
 * idle/max-duration lifecycle timers, and 14-minute ephemeral interaction warnings.
 */
export class LiveConsoleManager {
  private readonly maxPerUser: number;
  private readonly idleTimeoutMs: number;
  private readonly maxDurationMs: number;
  private readonly flushIntervalMs: number;
  private readonly maxLines: number;
  private readonly ephemeralWarningMs: number;
  private readonly defaultWsFactory?: WingsSocketOptions['wsFactory'];
  private readonly log: Logger;

  private readonly sessions = new Map<string, ManagedConsoleSession>();
  private readonly threadIndex = new Map<string, string>();

  constructor(options: LiveConsoleManagerOptions = {}) {
    this.maxPerUser = options.maxPerUser ?? DEFAULT_MAX_PER_USER;
    this.idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
    this.maxDurationMs = options.maxDurationMs ?? DEFAULT_MAX_DURATION_MS;
    this.flushIntervalMs = options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.maxLines = options.maxLines ?? DEFAULT_MAX_LINES;
    this.ephemeralWarningMs = options.ephemeralWarningMs ?? DEFAULT_EPHEMERAL_WARNING_MS;
    this.defaultWsFactory = options.wsFactory;
    this.log = options.logger ?? logger.child('console-manager');
  }

  async openSession(input: OpenConsoleSessionInput): Promise<ConsoleSessionView> {
    if (this.sessions.has(input.panelId)) {
      throw new Error(`Live console session '${input.panelId}' already exists`);
    }

    const activeForOwner = this.countSessionsForOwner(input.ownerDiscordId);
    if (activeForOwner >= this.maxPerUser) {
      throw new ConsoleLimitError(input.ownerDiscordId, this.maxPerUser, activeForOwner);
    }

    const getCredentials =
      input.getCredentials ??
      (input.credentialsProvider
        ? () => input.credentialsProvider!.getWebsocket(input.serverUuid)
        : null);

    if (!getCredentials) {
      throw new Error('Either getCredentials or credentialsProvider must be provided');
    }

    const now = Date.now();
    const socket = new WingsSocketClient({
      serverUuid: input.serverUuid,
      panelOrigin: input.panelUrl,
      getCredentials,
      maxReconnectAttempts: input.socketOptions?.maxReconnectAttempts,
      initialBackoffMs: input.socketOptions?.initialBackoffMs,
      maxBackoffMs: input.socketOptions?.maxBackoffMs,
      wsFactory: input.socketOptions?.wsFactory ?? this.defaultWsFactory,
    });

    const session: ManagedConsoleSession = {
      panelId: input.panelId,
      serverUuid: input.serverUuid,
      serverName: input.serverName,
      panelUrl: input.panelUrl,
      ownerDiscordId: input.ownerDiscordId,
      guildId: input.guildId ?? null,
      channelId: input.channelId,
      messageId: input.messageId,
      threadId: input.threadId ?? null,
      isEphemeral: input.isEphemeral ?? false,
      state: input.initialState ?? 'offline',
      latestStats: null,
      lines: [],
      startedAt: now,
      lastActivityAt: now,
      connected: false,
      permissions: [],
      socket,
      hooks: input.hooks,
      dirty: false,
      isFlushing: false,
      closed: false,
      flushTimer: null,
      idleTimer: null,
      maxDurationTimer: null,
      ephemeralWarningTimer: null,
    };

    // Reserve slot immediately before async connect to prevent concurrent open races.
    this.sessions.set(session.panelId, session);
    if (session.threadId) {
      this.threadIndex.set(session.threadId, session.panelId);
    }

    this.attachSocketListeners(session);

    try {
      await socket.connect();
    } catch (err) {
      this.removeSessionRecords(session);
      this.clearSessionTimers(session);
      session.closed = true;
      socket.close();
      throw err;
    }

    if (session.closed) {
      return this.toView(session);
    }

    this.startSessionTimers(session);
    return this.toView(session);
  }

  getSession(panelId: string): ConsoleSessionView | null {
    const session = this.sessions.get(panelId);
    return session ? this.toView(session) : null;
  }

  getSessionByThreadId(threadId: string): ConsoleSessionView | null {
    const panelId = this.threadIndex.get(threadId);
    if (!panelId) return null;
    return this.getSession(panelId);
  }

  listSessionsByOwner(discordUserId: string): ConsoleSessionView[] {
    const result: ConsoleSessionView[] = [];
    for (const session of this.sessions.values()) {
      if (session.ownerDiscordId === discordUserId) {
        result.push(this.toView(session));
      }
    }
    return result;
  }

  listAllSessions(): ConsoleSessionView[] {
    const result: ConsoleSessionView[] = [];
    for (const session of this.sessions.values()) {
      result.push(this.toView(session));
    }
    return result;
  }

  sendCommand(panelId: string, command: string): boolean {
    const session = this.sessions.get(panelId);
    if (!session || session.closed) return false;
    this.touchActivity(panelId);
    return session.socket.sendCommand(command);
  }

  sendPower(panelId: string, action: PowerAction): boolean {
    const session = this.sessions.get(panelId);
    if (!session || session.closed) return false;
    this.touchActivity(panelId);
    return session.socket.setPowerState(action);
  }

  /**
   * Records user activity on a live console session, resetting both its idle timeout
   * and (when ephemeral) its 14-minute interaction expiration warning timer.
   */
  touchActivity(panelId: string): boolean {
    const session = this.sessions.get(panelId);
    if (!session || session.closed) return false;

    session.lastActivityAt = Date.now();
    this.resetIdleTimer(session);
    if (session.isEphemeral) {
      this.resetEphemeralWarningTimer(session);
    }
    return true;
  }

  /**
   * Returns the tail of raw ANSI lines from a session's ring buffer for high-DPI
   * Takumi PNG terminal snapshots.
   */
  getSnapshotLines(panelId: string, maxLines = 40): string[] {
    const session = this.sessions.get(panelId);
    if (!session || maxLines <= 0) return [];
    if (session.lines.length <= maxLines) {
      return [...session.lines];
    }
    return session.lines.slice(session.lines.length - maxLines);
  }

  async closeSession(panelId: string, reason = 'closed'): Promise<boolean> {
    const session = this.sessions.get(panelId);
    if (!session || session.closed) return false;

    session.closed = true;
    session.connected = false;
    session.dirty = false;

    this.removeSessionRecords(session);
    this.clearSessionTimers(session);
    session.socket.close();

    const finalView = this.toView(session);
    try {
      await session.hooks.onClosed(finalView, reason);
    } catch (err) {
      this.log.warn('Console onClosed hook failed', {
        panelId: session.panelId,
        reason,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return true;
  }

  async closeAll(reason = 'shutdown'): Promise<void> {
    const ids = [...this.sessions.keys()];
    await Promise.allSettled(ids.map((panelId) => this.closeSession(panelId, reason)));
  }

  private countSessionsForOwner(discordUserId: string): number {
    let count = 0;
    for (const session of this.sessions.values()) {
      if (session.ownerDiscordId === discordUserId && !session.closed) {
        count += 1;
      }
    }
    return count;
  }

  private attachSocketListeners(session: ManagedConsoleSession): void {
    const { socket } = session;

    socket.on('ready', (permissions) => {
      if (session.closed) return;
      session.connected = true;
      session.permissions = [...permissions];
      session.dirty = true;
    });

    socket.on('console', (chunk) => {
      if (session.closed) return;
      appendConsoleChunk(session.lines, chunk, this.maxLines);
      session.dirty = true;
    });

    socket.on('status', (state) => {
      if (session.closed) return;
      session.state = state;
      session.dirty = true;
    });

    socket.on('stats', (stats) => {
      if (session.closed) return;
      session.latestStats = stats;
      session.state = stats.state;
      session.dirty = true;
    });

    socket.on('daemonMessage', (msg) => {
      if (session.closed) return;
      appendConsoleChunk(session.lines, `[Daemon] ${msg}`, this.maxLines);
      session.dirty = true;
    });

    socket.on('daemonError', (msg) => {
      if (session.closed) return;
      appendConsoleChunk(session.lines, `[Daemon Error] ${msg}`, this.maxLines);
      session.dirty = true;
    });

    socket.on('reconnecting', () => {
      if (session.closed) return;
      session.connected = false;
      session.dirty = true;
    });

    socket.on('revoked', (reason) => {
      if (session.closed) return;
      void this.closeSession(session.panelId, reason || 'permission revoked');
    });

    socket.on('closed', (_code, reason) => {
      if (session.closed) return;
      session.connected = false;
      // If revoked, the 'revoked' handler immediately closes the session.
      if (socket.isRevoked) return;
      if (!socket.isReconnecting) {
        void this.closeSession(session.panelId, reason || 'connection closed');
      }
    });

    socket.on('error', (err) => {
      this.log.warn('Live console Wings socket error', {
        panelId: session.panelId,
        serverUuid: session.serverUuid,
        error: err.message,
      });
    });
  }

  private startSessionTimers(session: ManagedConsoleSession): void {
    session.flushTimer = setInterval(() => {
      void this.tryFlush(session);
    }, this.flushIntervalMs);

    this.resetIdleTimer(session);

    session.maxDurationTimer = setTimeout(() => {
      void this.closeSession(session.panelId, 'max_duration');
    }, this.maxDurationMs);

    if (session.isEphemeral) {
      this.resetEphemeralWarningTimer(session);
    }
  }

  private resetIdleTimer(session: ManagedConsoleSession): void {
    if (session.idleTimer !== null) {
      clearTimeout(session.idleTimer);
    }
    session.idleTimer = setTimeout(() => {
      void this.closeSession(session.panelId, 'idle_timeout');
    }, this.idleTimeoutMs);
  }

  private resetEphemeralWarningTimer(session: ManagedConsoleSession): void {
    if (session.ephemeralWarningTimer !== null) {
      clearTimeout(session.ephemeralWarningTimer);
      session.ephemeralWarningTimer = null;
    }
    if (!session.hooks.onExpiringSoon) return;

    session.ephemeralWarningTimer = setTimeout(() => {
      session.ephemeralWarningTimer = null;
      if (session.closed) return;
      void Promise.resolve(session.hooks.onExpiringSoon?.(this.toView(session))).catch(
        (err: unknown) => {
          this.log.warn('Console onExpiringSoon hook failed', {
            panelId: session.panelId,
            error: err instanceof Error ? err.message : String(err),
          });
        },
      );
    }, this.ephemeralWarningMs);
  }

  private clearSessionTimers(session: ManagedConsoleSession): void {
    if (session.flushTimer !== null) {
      clearInterval(session.flushTimer);
      session.flushTimer = null;
    }
    if (session.idleTimer !== null) {
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
    if (session.maxDurationTimer !== null) {
      clearTimeout(session.maxDurationTimer);
      session.maxDurationTimer = null;
    }
    if (session.ephemeralWarningTimer !== null) {
      clearTimeout(session.ephemeralWarningTimer);
      session.ephemeralWarningTimer = null;
    }
  }

  private removeSessionRecords(session: ManagedConsoleSession): void {
    this.sessions.delete(session.panelId);
    if (session.threadId && this.threadIndex.get(session.threadId) === session.panelId) {
      this.threadIndex.delete(session.threadId);
    }
  }

  /**
   * Single-flight coalesced flush: guarantees at most ONE in-flight Discord PATCH
   * per session so slow network responses or rate limits never pile up.
   */
  private async tryFlush(session: ManagedConsoleSession): Promise<void> {
    if (session.closed || !session.dirty || session.isFlushing) {
      return;
    }

    session.isFlushing = true;
    session.dirty = false;
    try {
      await session.hooks.onFlush(this.toView(session));
    } catch (err) {
      this.log.warn('Console flush failed', {
        panelId: session.panelId,
        serverUuid: session.serverUuid,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      session.isFlushing = false;
    }
  }

  private toView(session: ManagedConsoleSession): ConsoleSessionView {
    return {
      panelId: session.panelId,
      serverUuid: session.serverUuid,
      serverName: session.serverName,
      panelUrl: session.panelUrl,
      ownerDiscordId: session.ownerDiscordId,
      guildId: session.guildId,
      channelId: session.channelId,
      messageId: session.messageId,
      threadId: session.threadId,
      isEphemeral: session.isEphemeral,
      state: session.state,
      latestStats: cloneStats(session.latestStats),
      lines: [...session.lines],
      startedAt: session.startedAt,
      lastActivityAt: session.lastActivityAt,
      connected: session.connected,
      permissions: [...session.permissions],
    };
  }
}
