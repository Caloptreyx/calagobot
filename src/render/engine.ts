import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Renderer, type FontDetails } from '@takumi-rs/core';
import { fromJsx } from '@takumi-rs/helpers/jsx';
import { createElement, type ReactElement } from 'react';
import {
  ACCOUNT_PROFILE_HEIGHT,
  ACCOUNT_PROFILE_WIDTH,
  AccountProfileCard,
  CONSOLE_SNAPSHOT_HEIGHT,
  CONSOLE_SNAPSHOT_WIDTH,
  ConsoleSnapshotCard,
  DISK_USAGE_HEIGHT,
  DISK_USAGE_WIDTH,
  DiskUsageCard,
  HELP_BANNER_HEIGHT,
  HELP_BANNER_WIDTH,
  HelpBannerCard,
  NODE_MONITOR_HEIGHT,
  NODE_MONITOR_WIDTH,
  NodeMonitorCard,
  RESOURCE_HISTORY_HEIGHT,
  RESOURCE_HISTORY_WIDTH,
  ResourceHistoryCard,
  SERVER_DASHBOARD_HEIGHT,
  SERVER_DASHBOARD_WIDTH,
  SERVER_LIST_HEIGHT,
  SERVER_LIST_WIDTH,
  ServerDashboardCard,
  ServerListCard,
  type AccountProfileCardProps,
  type ConsoleSnapshotCardProps,
  type DiskUsageCardProps,
  type HelpBannerCardProps,
  type NodeMonitorCardProps,
  type ResourceHistoryCardProps,
  type ServerDashboardCardProps,
  type ServerListCardProps,
} from './cards/index.js';

export {
  formatBytes,
  formatUptimeMs,
  formatPercent,
  formatBps,
  clampPercent,
  truncateText,
  maskEmailAddress,
  getInitials,
} from './format.js';

interface BundledFontSpec {
  file: string;
  name: string;
  weight: number;
  style: 'normal' | 'italic';
  generic?: FontDetails['generic'];
}

export const BUNDLED_FONTS: readonly BundledFontSpec[] = [
  { file: 'Inter-Regular.ttf', name: 'Inter', weight: 400, style: 'normal', generic: 'sans-serif' },
  { file: 'Inter-SemiBold.ttf', name: 'Inter', weight: 600, style: 'normal', generic: 'sans-serif' },
  { file: 'Inter-Bold.ttf', name: 'Inter', weight: 700, style: 'normal', generic: 'sans-serif' },
  { file: 'JetBrainsMono-Regular.ttf', name: 'JetBrains Mono', weight: 400, style: 'normal', generic: 'monospace' },
  { file: 'JetBrainsMono-Bold.ttf', name: 'JetBrains Mono', weight: 700, style: 'normal', generic: 'monospace' },
  { file: 'NotoSansArabic-Regular.ttf', name: 'Noto Sans Arabic', weight: 400, style: 'normal' },
  { file: 'NotoSansArabic-Bold.ttf', name: 'Noto Sans Arabic', weight: 700, style: 'normal' },
  { file: 'NotoSansThai-Regular.ttf', name: 'Noto Sans Thai', weight: 400, style: 'normal' },
  { file: 'NotoSansThai-Bold.ttf', name: 'Noto Sans Thai', weight: 700, style: 'normal' },
  { file: 'NotoSansJP-Regular.ttf', name: 'Noto Sans JP', weight: 400, style: 'normal' },
  { file: 'NotoSansTC-Regular.ttf', name: 'Noto Sans TC', weight: 400, style: 'normal' },
] as const;

export interface RenderEngineOptions {
  /** Override directory containing bundled font files. Defaults to `<repo>/assets/fonts`. */
  fontsDir?: string;
  /** Maximum PNG buffers retained in the LRU cache. Defaults to 32. */
  maxCacheEntries?: number;
  /** Default cache TTL in milliseconds. Defaults to 15_000 (15s). */
  defaultCacheTtlMs?: number;
}

export interface ElementRenderOptions {
  /** Optional explicit cache key; if set, cached PNG buffer is reused until TTL expires. */
  cacheKey?: string;
  /** Per-render TTL override in milliseconds. */
  ttlMs?: number;
  /** Optional BCP-47 language tag passed to Takumi layout/shaping. */
  lang?: string;
  /** Skip cache lookup and write. */
  bypassCache?: boolean;
}

interface CacheEntry {
  buffer: Buffer;
  expiresAt: number;
}

const DEFAULT_FONTS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../assets/fonts',
);

export class RenderEngine {
  private readonly renderer: Renderer;
  private readonly fontsDir: string;
  private readonly maxCacheEntries: number;
  private readonly defaultCacheTtlMs: number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly loadedFonts: string[] = [];
  private initPromise: Promise<void> | null = null;
  private initialized = false;

  constructor(options: RenderEngineOptions = {}) {
    this.renderer = new Renderer();
    this.fontsDir = options.fontsDir ?? DEFAULT_FONTS_DIR;
    this.maxCacheEntries = Math.max(1, options.maxCacheEntries ?? 32);
    this.defaultCacheTtlMs = Math.max(0, options.defaultCacheTtlMs ?? 15_000);
  }

  /**
   * Registers all bundled multilingual fonts into the Takumi renderer.
   * Safe to call multiple times or concurrently; registration executes once.
   */
  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    if (!this.initPromise) {
      this.initPromise = this.registerAllFonts().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
  }

  private async registerAllFonts(): Promise<void> {
    for (const spec of BUNDLED_FONTS) {
      const fontPath = path.join(this.fontsDir, spec.file);
      const data = await readFile(fontPath);
      await this.renderer.registerFont({
        name: spec.name,
        data,
        weight: spec.weight,
        style: spec.style,
        generic: spec.generic,
      });
      this.loadedFonts.push(spec.file);
    }
    this.initialized = true;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  getRegisteredFonts(): readonly string[] {
    return this.loadedFonts;
  }

  get cacheSize(): number {
    return this.cache.size;
  }

  clearCache(): void {
    this.cache.clear();
  }

  private getCached(key: string): Buffer | undefined {
    const entry = this.cache.get(key);
    if (!entry) {
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    // Refresh LRU recency
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.buffer;
  }

  private setCached(key: string, buffer: Buffer, ttlMs: number): void {
    if (ttlMs <= 0) {
      return;
    }
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      buffer,
      expiresAt: Date.now() + ttlMs,
    });
  }

  /**
   * Converts a React JSX element via `@takumi-rs/helpers/jsx` (`fromJsx`) and
   * renders a PNG buffer using the singleton Takumi `Renderer`.
   */
  async renderElement(
    element: ReactElement,
    width: number,
    height: number,
    options: ElementRenderOptions = {},
  ): Promise<Buffer> {
    await this.init();

    const useCache = Boolean(options.cacheKey && !options.bypassCache);
    if (useCache && options.cacheKey) {
      const hit = this.getCached(options.cacheKey);
      if (hit) {
        return hit;
      }
    }

    const { node, css } = await fromJsx(element);
    const png = await this.renderer.render(node, {
      width,
      height,
      format: 'png',
      css,
      lang: options.lang,
    });

    const buffer = Buffer.isBuffer(png) ? png : Buffer.from(png);

    if (useCache && options.cacheKey) {
      this.setCached(options.cacheKey, buffer, options.ttlMs ?? this.defaultCacheTtlMs);
    }

    return buffer;
  }

  async renderServerDashboard(
    props: ServerDashboardCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(ServerDashboardCard, props),
      SERVER_DASHBOARD_WIDTH,
      SERVER_DASHBOARD_HEIGHT,
      options,
    );
  }

  async renderResourceHistory(
    props: ResourceHistoryCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(ResourceHistoryCard, props),
      RESOURCE_HISTORY_WIDTH,
      RESOURCE_HISTORY_HEIGHT,
      options,
    );
  }

  async renderServerList(
    props: ServerListCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(ServerListCard, props),
      SERVER_LIST_WIDTH,
      SERVER_LIST_HEIGHT,
      options,
    );
  }

  async renderConsoleSnapshot(
    props: ConsoleSnapshotCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(ConsoleSnapshotCard, props),
      CONSOLE_SNAPSHOT_WIDTH,
      CONSOLE_SNAPSHOT_HEIGHT,
      options,
    );
  }

  async renderNodeMonitor(
    props: NodeMonitorCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(NodeMonitorCard, props),
      NODE_MONITOR_WIDTH,
      NODE_MONITOR_HEIGHT,
      options,
    );
  }

  async renderDiskUsage(
    props: DiskUsageCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(DiskUsageCard, props),
      DISK_USAGE_WIDTH,
      DISK_USAGE_HEIGHT,
      options,
    );
  }

  async renderAccountProfile(
    props: AccountProfileCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(AccountProfileCard, props),
      ACCOUNT_PROFILE_WIDTH,
      ACCOUNT_PROFILE_HEIGHT,
      options,
    );
  }

  async renderHelpBanner(
    props: HelpBannerCardProps,
    options?: ElementRenderOptions,
  ): Promise<Buffer> {
    return this.renderElement(
      createElement(HelpBannerCard, props),
      HELP_BANNER_WIDTH,
      HELP_BANNER_HEIGHT,
      options,
    );
  }
}

/** Shared singleton rendering engine instance. */
export const renderEngine = new RenderEngine();
