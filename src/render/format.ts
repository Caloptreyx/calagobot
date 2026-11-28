const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;

/**
 * Formats a byte count into a compact human-readable string (1024-based).
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const k = 1024;
  const dm = Math.max(0, Math.min(3, decimals));
  const idx = Math.min(
    BYTE_UNITS.length - 1,
    Math.floor(Math.log(bytes) / Math.log(k)),
  );
  const unit = BYTE_UNITS[idx] ?? 'B';
  if (idx === 0) {
    return `${Math.round(bytes)} B`;
  }
  const value = bytes / Math.pow(k, idx);
  const formatted = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(Math.min(1, dm)) : value.toFixed(dm);
  return `${formatted} ${unit}`;
}

/**
 * Formats an uptime duration in milliseconds into compact telemetry form.
 */
export function formatUptimeMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '0s';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
  }
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

/**
 * Formats a percentage value safely.
 */
export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) {
    return '0%';
  }
  const clamped = Math.max(0, value);
  if (decimals <= 0 || clamped >= 100) {
    return `${Math.round(clamped)}%`;
  }
  const fixed = clamped.toFixed(decimals);
  return `${fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed}%`;
}

/**
 * Formats bytes-per-second throughput rate.
 */
export function formatBps(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) {
    return '0 B/s';
  }
  return `${formatBytes(bytesPerSecond, 1)}/s`;
}

/**
 * Clamps a numeric percentage into [0, 100].
 */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

/**
 * Truncates long strings cleanly with an ellipsis.
 */
export function truncateText(text: string, maxChars: number): string {
  if (maxChars <= 1 || text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars - 1)}…`;
}

/**
 * Masks an email address while keeping the first character and domain recognizable.
 */
export function maskEmailAddress(email: string): string {
  const atIndex = email.indexOf('@');
  if (atIndex <= 1) {
    return email;
  }
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}•••@${domain}`;
}

/**
 * Extracts 1-2 uppercase initials from a username or display name.
 */
export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) {
    return 'CG';
  }
  const parts = cleaned.split(/[\s._-]+/).filter((p) => p.length > 0);
  if (parts.length >= 2) {
    const first = parts[0]?.[0] ?? '';
    const second = parts[1]?.[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}
