import type { SiteCommand } from '../site-data.js';
import { escapeHtml } from './layout.js';
import { sitePage } from './site.js';

const shared = `
  .tool-head { padding: clamp(36px,5vw,64px) 0; border-bottom: 1px solid var(--border);
    background: var(--bg-alt); box-shadow: 0 0 0 100vmax var(--bg-alt); clip-path: inset(0 -100vmax) }
  .tool-head small { color: var(--brand-1); font-size: 13px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase }
  .tool-head h1 { margin: 12px 0 0; font-size: clamp(34px,5vw,56px); line-height: 1.05; letter-spacing: -.035em }
  .tool-head p { max-width: 680px; margin: 20px 0 0; color: var(--text-2); line-height: 1.65 }
  .tools { padding: clamp(28px,4vw,48px) 0 64px; font-size: 14px }
  .tools [hidden] { display: none }
  .tools button, .tools input { font: inherit; color: inherit }
  .tools button { cursor: pointer }
  .tool-card { padding: 20px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-soft); overflow-wrap: anywhere }
  .tool-card h2 { margin: 0; font-size: 16px; font-weight: 600; line-height: 24px }
  .tool-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px }
  .tool-tag { padding: 4px 9px; background: var(--brand-soft); color: var(--brand-soft-text); font-size: 12px; font-weight: 600; border-radius: 6px }
`;

const directory = `
  .cmd-stats { gap: 8px 24px; margin-top: 24px; color: var(--text-2); font-size: 14px }
  .cmd-stats strong { color: var(--text-1) }
  .cmd-toolbar { gap: 16px; margin-bottom: 24px }
  .cmd-filters { flex: 1 1 560px }
  .cmd-toolbar button, .cmd-search { border: 1px solid var(--border); background: var(--bg-soft);
    border-radius: 999px; padding: 0 12px; height: 34px; font-size: 13px; color: var(--text-2) }
  .cmd-toolbar button:hover, .cmd-search:focus-within { border-color: var(--brand-1); color: var(--brand-1) }
  .cmd-toolbar button[aria-pressed=true] { border-color: var(--brand-1); background: var(--brand-1); color: var(--bg) }
  .cmd-search { border-radius: 8px; flex-wrap: nowrap; flex: 1 1 180px; max-width: 260px }
  .cmd-search input { min-width: 0; width: 100%; background: none; border: 0; color: var(--text-1) }
  .cmd-grid { display: grid; grid-template-columns: repeat(auto-fill,minmax(min(100%,310px),1fr)); gap: 16px }
  .cmd-grid article { display: flex; flex-direction: column; min-width: 0 }
  .cmd-grid h2 { flex: 1; min-width: 0 }
  .cmd-grid p { margin: 12px 0 16px; flex: 1; color: var(--text-2) }
  .cmd-grid code { display: block; padding: 10px; background: var(--bg-alt); border-radius: 6px; font-size: 13px }
  .cmd-grid small { margin-top: 12px; font-size: 12px; color: var(--text-2) }
  #cmd-results { color: var(--text-2); margin: 0 0 16px }
  @media(max-width: 800px) { .cmd-search { order: -1; max-width: none; flex-basis: 100%; height: 40px; font-size: 16px } }
`;

export function renderCommands(commands: readonly SiteCommand[]): string {
  const categories = [...new Set(commands.map((command) => command.category))].sort();
  const filters = categories.map((category) =>
    `<button type="button" aria-pressed="false" data-filter="${escapeHtml(category)}">${escapeHtml(category)}</button>`
  ).join('');
  const cards = commands.map(({ name, category, description, example, permissions }) => `
    <article class="tool-card" data-category="${escapeHtml(category)}">
      <div class="tool-row"><h2>${escapeHtml(name)}</h2><span class="tool-tag">${escapeHtml(category)}</span></div>
      <p>${escapeHtml(description)}</p>
      <code>${escapeHtml(example)}</code>
      <small>Permissions: ${escapeHtml(permissions)}</small>
    </article>`).join('');
  return sitePage('/commands', 'Commands', `
    <header class="tool-head">
      <small>Calagobot · Command directory</small>
      <h1>Discord slash commands</h1>
      <p>Find the command you need, see how to use it, and check which permissions it requires.</p>
      <div class="tool-row cmd-stats"><span><strong>${commands.length}</strong> commands</span>
        <span><strong>${categories.length}</strong> categories</span></div>
    </header>
    <section class="tools" aria-label="Commands">
      <div class="tool-row cmd-toolbar" hidden>
        <div class="tool-row cmd-filters" role="group" aria-label="Filter by category">
          <button type="button" aria-pressed="true" data-filter="">All</button>${filters}
        </div>
        <label class="tool-row cmd-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
          </svg>
          <input type="search" aria-label="Search commands" placeholder="Search commands…" autocomplete="off">
        </label>
      </div>
      <p role="status" id="cmd-results"></p>
      <div class="cmd-grid">${cards}</div>
    </section>`, shared + directory, '/landing/commands.js');
}
