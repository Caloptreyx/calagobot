import type { PanelsRepository, PersistentPanelRecord, PersistentPanelType } from '../db/index.js';
import { logger, type Logger } from '../lib/logger.js';

export type PanelRefreshOutcome = 'ok' | 'delete' | 'skip';

export type PanelRefreshCallback = (panel: PersistentPanelRecord) => Promise<PanelRefreshOutcome>;

export interface PanelRefresherOptions {
  panels: Pick<PanelsRepository, 'listActive' | 'update' | 'deactivate'>;
  refreshPanel: PanelRefreshCallback;
  /** Interval between scheduler sweeps in ms (default 5,000 ms). */
  tickIntervalMs?: number;
  /** Panel types refreshed by this scheduler (default `['server_control', 'node_monitor']`). */
  panelTypes?: readonly PersistentPanelType[];
  /** Maximum concurrent panel refreshes executed per sweep (default 5). */
  maxConcurrency?: number;
  logger?: Logger;
}

const DEFAULT_TICK_INTERVAL_MS = 5_000;
const DEFAULT_MAX_CONCURRENCY = 5;
const DEFAULT_PANEL_TYPES: readonly PersistentPanelType[] = ['server_control', 'node_monitor'];

/**
 * Periodically refreshes active persistent Discord panels (`server_control` and `node_monitor`)
 * with single-flight per-panel guards, per-panel refresh interval enforcement,
 * expiration cleanup, and automatic deactivation when Discord reports deleted messages/channels.
 */
export class PanelRefresher {
  private readonly panels: Pick<PanelsRepository, 'listActive' | 'update' | 'deactivate'>;
  private readonly refreshPanel: PanelRefreshCallback;
  private readonly tickIntervalMs: number;
  private readonly panelTypes: readonly PersistentPanelType[];
  private readonly maxConcurrency: number;
  private readonly log: Logger;

  private readonly inFlight = new Set<string>();
  private readonly lastAttemptAt = new Map<string, number>();

  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(options: PanelRefresherOptions) {
    this.panels = options.panels;
    this.refreshPanel = options.refreshPanel;
    this.tickIntervalMs = Math.max(100, options.tickIntervalMs ?? DEFAULT_TICK_INTERVAL_MS);
    this.panelTypes = options.panelTypes ?? DEFAULT_PANEL_TYPES;
    this.maxConcurrency = Math.max(1, options.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY);
    this.log = options.logger ?? logger.child('panel-refresher');
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.tickIntervalMs);
    void this.tick();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Executes one scheduler sweep across active managed panels.
   * Honors each panel's `refreshIntervalSeconds`, single-flight per-panel locks,
   * and bounded concurrency without starving fast panels behind slow ones.
   */
  async tick(): Promise<void> {
    let activePanels: PersistentPanelRecord[];
    try {
      const lists = await Promise.all(
        this.panelTypes.map((panelType) => this.panels.listActive(panelType)),
      );
      activePanels = lists.flat();
    } catch (err) {
      this.log.error('Panel refresher sweep failed while listing active panels', {
        error: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    const now = Date.now();

    // Prune stale in-memory cooldown keys for panels no longer active.
    const activeIds = new Set(activePanels.map((p) => p.id));
    for (const cachedId of this.lastAttemptAt.keys()) {
      if (!activeIds.has(cachedId)) {
        this.lastAttemptAt.delete(cachedId);
      }
    }

    const duePanels: PersistentPanelRecord[] = [];
    for (const panel of activePanels) {
      if (panel.expiresAt !== null && panel.expiresAt <= now) {
        if (!this.inFlight.has(panel.id)) {
          this.inFlight.add(panel.id);
          await this.deactivatePanelSafely(panel.id, 'expired');
          this.inFlight.delete(panel.id);
        }
        continue;
      }

      if (this.inFlight.has(panel.id)) {
        continue;
      }

      const intervalMs = Math.max(1, panel.refreshIntervalSeconds) * 1_000;
      const lastMarker = Math.max(
        panel.lastRefreshedAt ?? 0,
        this.lastAttemptAt.get(panel.id) ?? 0,
      );
      if (lastMarker > 0 && now - lastMarker < intervalMs) {
        continue;
      }

      if (this.inFlight.size >= this.maxConcurrency) {
        break;
      }

      // Claim single-flight lock synchronously before awaiting so overlapping ticks cannot race.
      this.inFlight.add(panel.id);
      duePanels.push(panel);
    }

    if (duePanels.length === 0) return;

    await Promise.allSettled(duePanels.map((panel) => this.executePanelRefresh(panel)));
  }

  private async executePanelRefresh(panel: PersistentPanelRecord): Promise<void> {
    try {
      const outcome = await this.refreshPanel(panel);
      const finishedAt = Date.now();

      if (outcome === 'ok') {
        this.lastAttemptAt.set(panel.id, finishedAt);
        await this.panels.update(panel.id, { lastRefreshedAt: finishedAt });
      } else if (outcome === 'delete') {
        this.lastAttemptAt.delete(panel.id);
        await this.deactivatePanelSafely(panel.id, 'target_deleted');
      } else {
        // 'skip': respect refresh interval before retrying without mutating DB timestamp.
        this.lastAttemptAt.set(panel.id, finishedAt);
      }
    } catch (err) {
      this.lastAttemptAt.set(panel.id, Date.now());
      this.log.warn('Failed to refresh persistent panel', {
        panelId: panel.id,
        panelType: panel.panelType,
        channelId: panel.channelId,
        messageId: panel.messageId,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.inFlight.delete(panel.id);
    }
  }

  private async deactivatePanelSafely(panelId: string, reason: string): Promise<void> {
    try {
      await this.panels.deactivate(panelId);
      this.log.info('Deactivated persistent panel', { panelId, reason });
    } catch (err) {
      this.log.warn('Failed to deactivate persistent panel', {
        panelId,
        reason,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
