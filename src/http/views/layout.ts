import { BRANDING } from '../../config/branding.js';

export type StatusPageKind = 'success' | 'error' | 'info';

export interface StatusPageDetail {
  label: string;
  value: string;
}

export interface RenderStatusPageOptions {
  title: string;
  subtitle: string;
  status: StatusPageKind;
  details?: StatusPageDetail[];
  actionNote?: string;
}

export const HTML_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

interface StatusTheme {
  accent: string;
  accentSoft: string;
  badgeText: string;
  iconSvg: string;
}

function getStatusTheme(status: StatusPageKind): StatusTheme {
  switch (status) {
    case 'success':
      return {
        accent: BRANDING.hex.emerald,
        accentSoft: 'rgba(16, 185, 129, 0.14)',
        badgeText: 'VERIFIED',
        iconSvg:
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
      };
    case 'error':
      return {
        accent: BRANDING.hex.crimson,
        accentSoft: 'rgba(239, 68, 68, 0.14)',
        badgeText: 'ACTION REQUIRED',
        iconSvg:
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>',
      };
    case 'info':
      return {
        accent: BRANDING.hex.cyan,
        accentSoft: 'rgba(34, 211, 238, 0.14)',
        badgeText: 'TELEMETRY ONLINE',
        iconSvg:
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v3"/><path d="M12 18v3"/><path d="M3 12h3"/><path d="M18 12h3"/><circle cx="12" cy="12" r="4"/></svg>',
      };
  }
}

export function renderStatusPage(options: RenderStatusPageOptions): string {
  const theme = getStatusTheme(options.status);
  const safeTitle = escapeHtml(options.title);
  const safeSubtitle = escapeHtml(options.subtitle);
  const safeBrandName = escapeHtml(BRANDING.name);
  const safeFooter = escapeHtml(BRANDING.footer);
  const safeVersion = escapeHtml(BRANDING.version);

  const detailsMarkup =
    options.details && options.details.length > 0
      ? `<dl class="details">${options.details
          .map(
            (item) =>
              `<div class="detail-row"><dt>${escapeHtml(item.label)}</dt><dd>${escapeHtml(item.value)}</dd></div>`,
          )
          .join('')}</dl>`
      : '';

  const actionNoteMarkup = options.actionNote
    ? `<div class="note" role="note">${escapeHtml(options.actionNote)}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <title>${safeTitle} — ${safeBrandName}</title>
  <style>
    :root {
      --canvas: ${BRANDING.hex.canvas};
      --surface: ${BRANDING.hex.surface};
      --surface-elevated: ${BRANDING.hex.surfaceElevated};
      --border: ${BRANDING.hex.border};
      --border-subtle: ${BRANDING.hex.borderSubtle};
      --text-primary: ${BRANDING.hex.textPrimary};
      --text-secondary: ${BRANDING.hex.textSecondary};
      --text-muted: ${BRANDING.hex.textMuted};
      --accent: ${theme.accent};
      --accent-soft: ${theme.accentSoft};
      --cyan: ${BRANDING.hex.cyan};
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background-color: var(--canvas);
      background-image:
        radial-gradient(640px 280px at 50% 0%, var(--accent-soft), transparent 72%),
        linear-gradient(180deg, rgba(34, 211, 238, 0.03) 0%, transparent 40%);
      color: var(--text-primary);
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    .card {
      width: 100%;
      max-width: 560px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
    }

    .card-bar {
      height: 3px;
      background: var(--accent);
    }

    .card-body {
      padding: 28px 28px 24px;
    }

    .header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 20px;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-secondary);
    }

    .brand-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--cyan);
      box-shadow: 0 0 10px var(--cyan);
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--accent);
      background: var(--accent-soft);
      border: 1px solid var(--accent);
    }

    .hero {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      margin-bottom: 20px;
    }

    .status-icon {
      flex-shrink: 0;
      width: 44px;
      height: 44px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--accent);
      background: var(--accent-soft);
      border: 1px solid var(--border);
    }

    h1 {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--text-primary);
      margin-bottom: 4px;
    }

    .subtitle {
      font-size: 14px;
      color: var(--text-secondary);
    }

    .details {
      margin-top: 20px;
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      overflow: hidden;
    }

    .detail-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      padding: 11px 14px;
      border-bottom: 1px solid var(--border-subtle);
      font-size: 13px;
    }

    .detail-row:last-child {
      border-bottom: none;
    }

    .detail-row dt {
      color: var(--text-muted);
      font-weight: 500;
      flex-shrink: 0;
    }

    .detail-row dd {
      color: var(--text-primary);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      text-align: right;
      word-break: break-all;
    }

    .note {
      margin-top: 18px;
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(34, 211, 238, 0.06);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      font-size: 13px;
    }

    .footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 28px;
      border-top: 1px solid var(--border-subtle);
      background: rgba(11, 15, 23, 0.55);
      font-size: 12px;
      color: var(--text-muted);
    }

    .version {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: var(--text-secondary);
    }

    @media (max-width: 520px) {
      .card-body {
        padding: 22px 20px 18px;
      }
      .footer {
        padding: 12px 20px;
      }
      .detail-row {
        flex-direction: column;
        gap: 4px;
      }
      .detail-row dd {
        text-align: left;
      }
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="card-bar"></div>
    <div class="card-body">
      <div class="header-row">
        <div class="brand">
          <span class="brand-dot"></span>
          <span>${safeBrandName}</span>
        </div>
        <span class="badge">${theme.badgeText}</span>
      </div>
      <div class="hero">
        <div class="status-icon">${theme.iconSvg}</div>
        <div>
          <h1>${safeTitle}</h1>
          <p class="subtitle">${safeSubtitle}</p>
        </div>
      </div>
      ${detailsMarkup}
      ${actionNoteMarkup}
    </div>
    <footer class="footer">
      <span>${safeFooter} • <a href="/terms" style="color: var(--text-secondary); text-decoration: none;">Terms</a> • <a href="/privacy" style="color: var(--text-secondary); text-decoration: none;">Privacy</a></span>
      <span class="version">v${safeVersion}</span>
    </footer>
  </main>
</body>
</html>`;
}

function renderInlineMarkdown(escapedLine: string): string {
  return escapedLine
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, rawHref: string) => {
      const href = rawHref.trim();
      const safeHref = /^https?:\/\//i.test(href) ? href : '#';
      return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
}

function renderMarkdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      closeLists();
      out.push('<hr />');
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      closeLists();
      const level = headingMatch[1]!.length;
      out.push(`<h${level}>${renderInlineMarkdown(escapeHtml(headingMatch[2]!))}</h${level}>`);
      continue;
    }

    const olMatch = rawLine.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]!))}</li>`);
      continue;
    }

    const ulMatch = rawLine.match(/^(\s*)-\s+(.+)$/);
    if (ulMatch) {
      const isNested = ulMatch[1]!.length >= 2 && inOl;
      if (isNested) {
        out.push(
          `<li class="nested">${renderInlineMarkdown(escapeHtml(ulMatch[2]!))}</li>`,
        );
        continue;
      }
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[2]!))}</li>`);
      continue;
    }

    closeLists();
    out.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed))}</p>`);
  }

  closeLists();
  return out.join('\n');
}

export function renderLegalPage(options: {
  title: string;
  subtitle: string;
  markdown: string;
}): string {
  const safeTitle = escapeHtml(options.title);
  const safeSubtitle = escapeHtml(options.subtitle);
  const safeBrandName = escapeHtml(BRANDING.name);
  const safeFooter = escapeHtml(BRANDING.footer);
  const safeVersion = escapeHtml(BRANDING.version);
  const renderedBody = renderMarkdownToHtml(options.markdown);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <title>${safeTitle} — ${safeBrandName}</title>
  <style>
    :root {
      --canvas: ${BRANDING.hex.canvas};
      --surface: ${BRANDING.hex.surface};
      --surface-elevated: ${BRANDING.hex.surfaceElevated};
      --border: ${BRANDING.hex.border};
      --border-subtle: ${BRANDING.hex.borderSubtle};
      --text-primary: ${BRANDING.hex.textPrimary};
      --text-secondary: ${BRANDING.hex.textSecondary};
      --text-muted: ${BRANDING.hex.textMuted};
      --cyan: ${BRANDING.hex.cyan};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      padding: 32px 20px;
      background-color: var(--canvas);
      color: var(--text-primary);
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.6;
    }
    .wrap {
      max-width: 780px;
      margin: 0 auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      overflow: hidden;
    }
    .bar { height: 4px; background: linear-gradient(90deg, var(--cyan), #10b981); }
    .head {
      padding: 24px 28px 18px;
      border-bottom: 1px solid var(--border-subtle);
    }
    .head h1 { font-size: 22px; margin-bottom: 4px; }
    .head p { color: var(--text-secondary); font-size: 14px; }
    .doc {
      padding: 24px 28px;
      font-family: ui-sans-serif, system-ui, sans-serif;
      font-size: 14px;
      color: var(--text-secondary);
    }
    .doc h1 { font-size: 20px; color: var(--text-primary); margin: 0 0 12px; }
    .doc h2 { font-size: 16px; color: var(--text-primary); margin: 22px 0 8px; }
    .doc h3 { font-size: 14px; color: var(--text-primary); margin: 16px 0 6px; }
    .doc p { margin: 0 0 10px; }
    .doc hr { border: 0; border-top: 1px solid var(--border-subtle); margin: 18px 0; }
    .doc ul, .doc ol { margin: 6px 0 12px 20px; }
    .doc li { margin: 4px 0; }
    .doc li.nested { list-style-type: disc; margin-left: 20px; }
    .doc strong { color: var(--text-primary); font-weight: 600; }
    .doc code {
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 5px;
      padding: 1px 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12.5px;
      color: var(--text-primary);
    }
    .footer {
      display: flex;
      justify-content: space-between;
      padding: 14px 28px;
      border-top: 1px solid var(--border-subtle);
      background: rgba(11, 15, 23, 0.55);
      font-size: 12px;
      color: var(--text-muted);
    }
    a { color: var(--cyan); text-decoration: none; }
  </style>
</head>
<body>
  <main class="wrap">
    <div class="bar"></div>
    <header class="head">
      <h1>${safeTitle}</h1>
      <p>${safeSubtitle}</p>
    </header>
    <article class="doc">${renderedBody}</article>
    <footer class="footer">
      <span>${safeFooter} • <a href="/">Home</a> • <a href="/terms">Terms</a> • <a href="/privacy">Privacy</a></span>
      <span>v${safeVersion}</span>
    </footer>
  </main>
</body>
</html>`;
}
