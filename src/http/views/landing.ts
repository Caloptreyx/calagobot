import { siteCommands, type SiteStats } from '../site-data.js';
import { homeStyles } from './landingBlocks.js';
import { escapeHtml } from './layout.js';
import { discordUrl, github, icon, mark, sitePage } from './site.js';

export { LANDING_ORIGIN } from './site.js';

const categorySummary: Record<string, string> = {
  account: 'Browser login, scopes, sessions, SSH keys, and snippets.',
  server: 'Power controls, resource stats, logs, startup, schedules, and subusers.',
  console: 'Live WebSocket console streams, command input, and HD terminal snapshots.',
  files: 'Browse directories, read, edit, upload, search, and restore trash.',
  backups: 'Create, restore, lock, download, and manage backup groups.',
  database: 'Create databases, rotate passwords, inspect instances, and query.',
  network: 'Manage server allocations, firewall rules, and tunnels.',
  acl: 'Role and user permission patterns, effective checks, and OAuth mappings.',
  config: 'Guild panel URL, auth mode, audit channel, locale, and maintenance.',
  admin: 'Node monitor, fleet stats, server creation, users, and OIDC providers.',
  language: 'Switch bot responses across all 37 supported locales.',
  help: 'Browse command categories and setup links inside Discord.',
  about: 'View bot status, uptime, ping, and connected server count.',
};

function renderCategories(): string {
  const counts = new Map<string, { count: number; sample: string }>();
  for (const cmd of siteCommands) {
    const key = cmd.category === 'about' || cmd.category === 'help' ? 'general' : cmd.category;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { count: 1, sample: cmd.name });
  }
  const summary: Record<string, string> = {
    ...categorySummary,
    general: 'In-Discord command guide, bot status, ping, and uptime.',
  };
  const cards = [...counts.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .map(([category, info]) => `<a class="cat-card" href="/commands">
      <div class="cat-head">
        <h3>${category === 'general' ? '/help · /about' : `/${escapeHtml(category)}`}</h3>
        <span class="cat-count">${info.count} ${info.count === 1 ? 'cmd' : 'cmds'}</span>
      </div>
      <p>${escapeHtml(summary[category] ?? '')}</p>
      <code>${escapeHtml(info.sample)}</code>
    </a>`)
    .join('');
  return `<section class="section" id="categories" aria-labelledby="categories-heading">
    <h2 id="categories-heading" class="section-heading">Command categories</h2>
    <p class="section-intro">${siteCommands.length} slash commands across ${counts.size} groups. Every card maps directly to the live Discord command tree.</p>
    <div class="cat-grid">${cards}</div>
    <p class="section-more"><a class="text-link" href="/commands">Search all ${siteCommands.length} commands →</a></p>
  </section>`;
}

const previews = [
  {
    id: 'control', label: 'Controls', command: '/server control',
    alt: 'Running game server with CPU, memory and disk gauges, network traffic and usage trends.',
  },
  {
    id: 'history', label: 'History', command: '/server stats',
    alt: 'Six hours of CPU load, memory use, network traffic and changes in server status.',
  },
  {
    id: 'console', label: 'Console', command: '/console snapshot',
    alt: 'Console snapshot showing startup messages, player connections and warnings.',
  },
];

function renderDemo(): string {
  return `<fieldset class="demo" id="demo">
    <legend class="sr-only">Choose a sample Discord conversation</legend>
    ${previews.map(({ id }, index) =>
      `<input class="sr-only" type="radio" name="preview" id="${id}"${index === 0 ? ' checked' : ''}>`,
    ).join('')}
    <div class="frame-head">
      <h2>${icon('discord', 20)}Sample conversation</h2>
      <div class="switch">
        ${previews.map(({ id, label }) => `<label for="${id}">${label}</label>`).join('')}
      </div>
    </div>
    <div class="chat">
      <div class="request">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#b9acff"/><path fill="#493780" d="M5 9h2V5l4 3h3l4-3v4h2v8h-3v2H8v-2H5z"/><path fill="#fff" d="M8 11h2v3H8zm7 0h2v3h-2z"/></svg>
        <strong>You</strong> used ${previews.map(({ id, command }) => `<code class="${id}">${command}</code>`).join('')}
      </div>
      <div class="reply"><span class="avatar">${mark}</span><strong>Calagobot</strong><small>APP</small></div>
      <div class="cards">
        ${previews.map(({ id, alt }) => `<a class="${id}" href="/landing/${id}.png" aria-label="View full size: ${alt}">
          <img src="/landing/${id}.png" alt="${alt}"></a>`).join('')}
      </div>
    </div>
  </fieldset>`;
}

function renderStats(stats?: SiteStats, remoteGateway?: string): string {
  const effective = remoteGateway
    ? { ready: null, guilds: null, latencyMs: null, uptimeSec: null as number | null, commands: siteCommands.length }
    : stats;
  if (!effective) return '';
  const { ready, guilds, latencyMs, commands, uptimeSec } = effective;
  const days = uptimeSec === null ? 0 : Math.floor(uptimeSec / 86400);
  const hours = uptimeSec === null ? 0 : Math.floor(uptimeSec / 3600) % 24;
  const minutes = uptimeSec === null ? 0 : Math.floor(uptimeSec / 60) % 60;
  const uptime = uptimeSec === null
    ? '—'
    : days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m ${Math.floor(uptimeSec % 60)}s`;
  const values: Array<[string, string, string]> = [
    ['ready', 'Bot status', ready === null ? (remoteGateway ? 'Checking…' : 'Unknown') : ready ? 'Online' : 'Not ready'],
    ['guilds', 'Discord servers', guilds?.toLocaleString('en-US') ?? '—'],
    ['commands', 'Commands', commands.toLocaleString('en-US')],
    ['latencyMs', 'Discord latency', latencyMs === null ? '—' : `${Math.round(latencyMs)} ms`],
    ['uptimeSec', 'Uptime', uptime],
  ];
  return `<section class="stats" aria-label="Calagobot status">
    ${values.map(([key, label, value]) => `<div class="stat">
      <div class="stat-value" data-stat="${key}"${value === '—' ? ' aria-label="Unavailable"' : ''}>${value}</div>
      <div class="stat-label">${label}</div>
    </div>`).join('')}
  </section>`;
}

// Caloptreyx/Website: Hero.astro and pages/index.astro, with the working preview
// in place of the map and status from this process instead of catalog totals.
export function renderLandingPage(
  baseUrl: string,
  discordClientId?: string,
  oidcEnabled = true,
  stats?: SiteStats,
  activeGateway?: string,
): string {
  const install = discordClientId && `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(discordClientId)}`;
  return sitePage('/', 'Manage your Calagopus servers from Discord', `
    <section class="dh-hero" aria-labelledby="headline">
      <div class="dh-hero-scene">
        <div class="dh-hero-texture" aria-hidden="true"></div>
        <div class="dh-hero-body">
          <h1 id="headline">Manage your Calagopus servers from Discord.</h1>
          <p>Check memory usage, read the live console or restart a server without leaving your channel. Free and open source.</p>
          <div class="dh-hero-actions">
            ${install ? `<a class="dh-button" href="${install}">${icon('discord')} Add to Discord</a>` : ''}
            <a class="dh-button${install ? ' dh-button-ghost' : ''}" href="${github}#quick-start">${icon('github')} Self-host</a>
          </div>
        </div>
        <div class="dh-hero-shot">${renderDemo()}</div>
      </div>
    </section>
    ${renderStats(stats, activeGateway)}
    <section class="dh-features" aria-labelledby="features-heading">
      <div class="dh-features-head">
        <h2 id="features-heading">What Calagobot manages</h2>
        <p>Full Calagopus panel control without leaving your Discord server or DMs.</p>
      </div>
      <div class="dh-features-grid">
        <article>
          <i>${icon('key')}</i>
          <h3>Zero-key browser login</h3>
          <p>Approve scoped permissions through Calagopus Third-Party Key Requests. Keys are encrypted at rest with AES-256-GCM and never pasted in chat.</p>
          <a class="text-link more" href="/security">How authentication works</a>
        </article>
        <article>
          <i>${icon('terminal')}</i>
          <h3>Live Wings consoles</h3>
          <p>Stream console output in Components V2 or private threads with coalesced updates, automatic JWT refresh, and saved command snippets.</p>
          <a class="text-link more" href="/commands">Console commands</a>
        </article>
        <article>
          <i>${icon('sliders')}</i>
          <h3>Server power and controls</h3>
          <p>Start, stop, restart, or kill servers, inspect crash logs, edit startup variables, run schedules, and manage subusers and SFTP access.</p>
          <a class="text-link more" href="/commands">Server controls</a>
        </article>
        <article>
          <i>${icon('folder')}</i>
          <h3>Files, backups and databases</h3>
          <p>Browse directories, read or edit configs, upload files, restore trash, lock backups, and rotate database passwords from Discord.</p>
          <a class="text-link more" href="/commands">Browse all ${siteCommands.length} commands</a>
        </article>
        <article>
          <i>${icon('chart')}</i>
          <h3>Rendered PNG telemetry</h3>
          <p>Server dashboards, 6-hour resource history, fleet lists, node monitors, and true-color terminal snapshots rendered via Takumi in 37 languages.</p>
          <a class="text-link more" href="#setup">Three-step setup</a>
        </article>
        <article>
          <i>${icon('shield')}</i>
          <h3>Built-in OIDC and Discord ACLs</h3>
          <p>Expose OpenID Connect discovery for Discord sign-in on Calagopus and bind Discord roles directly to panel subusers or OAuth groups.</p>
          <a class="text-link more" href="#providers">Provider setup</a>
        </article>
      </div>
    </section>
    ${renderCategories()}
    <section id="setup" class="section" aria-labelledby="setup-heading">
      <h2 id="setup-heading" class="section-heading">Three commands to get started</h2>
      <p class="section-intro">Works in guild channels and personal DMs. Setup takes under a minute.</p>
      <ol class="steps-grid">
        <li>
          <span class="step-num">01</span>
          <h3><code>/account login</code></h3>
          <p>Open the private login card, confirm your Calagopus panel address, and approve the scoped API key request in your browser.</p>
        </li>
        <li>
          <span class="step-num">02</span>
          <h3><code>/server list</code></h3>
          <p>View your servers across pages or filter by name to check power state, node assignment, and current resource use.</p>
        </li>
        <li>
          <span class="step-num">03</span>
          <h3><code>/server control</code></h3>
          <p>Open a live dashboard card with interactive Start, Restart, and Stop buttons, console access, and optional role sharing.</p>
        </li>
      </ol>
      <p class="section-more"><a class="text-link" href="/docs">Read the full setup guide →</a></p>
    </section>
    <section class="section" id="providers" aria-labelledby="providers-heading">
      <h2 id="providers-heading" class="section-heading">Self-host Calagobot</h2>
      <p class="section-intro">Run your own instance with Node.js 22+ or Docker, SQLite or PostgreSQL, and built-in OIDC discovery for hosting communities.</p>
      <pre class="install-box"><code>git clone ${github}.git
cd calagobot
cp .env.example .env
npm ci &amp;&amp; npm run build &amp;&amp; npm start</code></pre>
      <div class="provider-meta">
        <span><strong>Storage:</strong> SQLite or PostgreSQL via Drizzle ORM</span>
        <span><strong>Locales:</strong> 37 languages including Arabic RTL &amp; Hinglish</span>
        <span><strong>License:</strong> MIT open source</span>
      </div>
      <p class="section-more">
        <a class="text-link" href="/docs#host">Self-hosting docs</a> · <a class="text-link" href="/docs#providers">Provider OIDC setup</a> · <a class="text-link" href="${escapeHtml(baseUrl)}/healthz" data-gateway-path="/healthz">Gateway health</a>${oidcEnabled ? ` · <a class="text-link" href="${escapeHtml(baseUrl)}/.well-known/openid-configuration" data-gateway-path="/.well-known/openid-configuration">OIDC discovery</a>` : ''}
      </p>
    </section>
    <section class="section faq" id="faq" aria-labelledby="faq-heading">
      <h2 id="faq-heading" class="section-heading">Frequently Asked Questions</h2>
      <div class="faq-list">
        <details class="faq-item"><summary>Do I need to share an API key in Discord?</summary>
          <p>No. Run <code>/account login</code> and approve the Third-Party Key Request in your browser. Calagobot encrypts the scoped key with AES-256-GCM; you never paste a key into chat.</p></details>
        <details class="faq-item"><summary>Can I manage files, backups and databases?</summary>
          <p>Yes. Use <code>/files</code> to browse, edit, upload, search, or restore trash, <code>/backups</code> to create, lock, or restore backups, and <code>/database</code> to rotate passwords or run queries—subject to your panel permissions.</p></details>
        <details class="faq-item"><summary>How does the live console work?</summary>
          <p>Run <code>/console open</code> to stream Wings WebSocket output into an auto-updating Components V2 message or an optional private thread, with automatic JWT refresh and saved snippets.</p></details>
        <details class="faq-item"><summary>Which languages does Calagobot support?</summary>
          <p>Calagobot supports 37 languages—all 36 Calagopus Crowdin locales plus Hinglish (<code>hi-Latn</code>)—including bundled Arabic RTL and Thai fonts for rendered PNG cards.</p></details>
        <details class="faq-item"><summary>How do hosting providers map Discord roles to Calagopus?</summary>
          <p>Enable OIDC on the gateway, run <code>/admin oauth-setup</code> to register Calagobot as an OIDC provider on your panel, and use <code>/acl mapping-add</code> to map Discord roles to panel subuser permissions or OAuth groups.</p></details>
        <details class="faq-item"><summary>Is the hero demo connected to a server?</summary>
          <p>No. Switching between Controls, History, and Console only swaps synthetic sample renders generated from Calagobot’s own card engine.</p></details>
      </div>
      <p class="section-more">Still stuck? <a class="text-link" href="${discordUrl}">Ask in the Caloptreyx Discord →</a></p>
    </section>`, styles, undefined, activeGateway);
}

const styles = `${homeStyles}
main.wrap { width: 100% }
.dh-hero-body { padding: 80px 0 68px; max-width: 680px }
.dh-hero h1 { font-size: clamp(38px, 4.8vw, 56px) }
.dh-hero-body .dh-button { gap: 8px }
.dh-hero-nav.is-overlay .dh-button { background: white; color: #161816; box-shadow: 0 0 0 1px rgb(0 0 0 / .12), 0 1px 2px rgb(0 0 0 / .2) }
.dh-hero-body > p { color: rgb(255 255 255 / .9); font-size: 16px }
html.dark .dh-hero-scene { --hero-teal: color-mix(in srgb, var(--dh-accent) 57%, #000) }
.demo {
  min-width: 0; border: 0; padding: 0; margin: 0; border-radius: 12px 12px 0 0;
  background: #22242a; color: #f3f4f6;
}
.frame-head, .frame-head h2, .request, .reply { display: flex; align-items: center; gap: 8px }
.frame-head { justify-content: space-between; padding: 10px 16px; border-bottom: 1px solid #393b42 }
.frame-head h2 { font-size: 14px; font-weight: 500 }
.switch { display: inline-flex; padding: 3px; border-radius: 9px; background: #15161a }
.switch label { display: grid; place-items: center; min-height: 28px; padding: 0 12px; border-radius: 6px; color: #b6b9c3; font-size: 13px; cursor: pointer }
.switch label:hover { color: white }
.chat { padding: 14px 24px 24px }
.request { gap: 6px; margin: 0 0 6px 16px; color: #b6b9c3; font-size: 13px }
.request::before {
  content: ""; width: 14px; height: 10px; border: solid #60636d;
  border-width: 1px 0 0 1px; border-radius: 5px 0 0; transform: translateY(50%);
}
.request code { font: inherit; background: #393f60; color: #d8ddff; padding: 0 4px; border-radius: 4px; display: none }
.avatar { width: 32px; height: 32px; display: grid; place-items: center; background: #0f6b63; color: white; border-radius: 50% }
.avatar svg { width: 24px }
.reply small { background: #4953c5; color: white; font-size: 10px; line-height: 16px; padding: 0 4px; border-radius: 4px }
.cards { display: grid; margin: 4px 0 0 40px; aspect-ratio: 1000/620; background: #0b0f17; border-radius: 8px }
.cards a { grid-area: 1 / 1; align-self: center; cursor: zoom-in; border-radius: inherit; visibility: hidden }
.cards img { border-radius: 8px }
${previews.map(({ id }) => `
#${id}:checked ~ .frame-head [for="${id}"] { background: #393b42; color: white }
#${id}:focus-visible ~ .frame-head [for="${id}"] { outline: 2px solid white; outline-offset: 2px }
#${id}:checked ~ .chat .${id} { visibility: visible; display: block }
`).join('')}
.stats { grid-template-columns: repeat(5, 1fr); padding: 48px 24px }
.stat-value { font-size: clamp(26px, 3.2vw, 40px) }
.section { padding: 64px 24px; border-top: 1px solid var(--divider) }
.dh-features { border-top: 1px solid var(--divider) }
.dh-features .more { display: inline-block; margin-right: 16px }
.cat-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); gap: 14px }
.cat-card {
  display: flex; flex-direction: column; gap: 8px; padding: 18px;
  border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-soft);
  transition: border-color 0.15s;
}
.cat-card:hover { border-color: var(--brand-1) }
.cat-head { display: flex; align-items: center; justify-content: space-between; gap: 8px }
.cat-head h3 { font-size: 15px; font-weight: 600; color: var(--text-1) }
.cat-count {
  font-size: 12px; font-weight: 500; padding: 2px 8px; border-radius: 999px;
  background: var(--brand-soft); color: var(--brand-soft-text); font-variant-numeric: tabular-nums;
}
.cat-card p { font-size: 13.5px; line-height: 1.55; color: var(--text-2); flex: 1 }
.cat-card code {
  font-size: 12px; padding: 5px 8px; border-radius: 6px; background: var(--bg-alt);
  color: var(--text-1); width: fit-content; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.steps-grid { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px }
.steps-grid li { padding: 24px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-soft) }
.step-num { display: inline-block; font-size: 12px; font-family: var(--font-mono); color: var(--brand-1); font-weight: 600; margin-bottom: 10px }
.steps-grid h3 { font-size: 16px; font-weight: 600; margin-bottom: 8px }
.steps-grid h3 code { background: none; padding: 0; font-size: inherit }
.steps-grid p { font-size: 14px; line-height: 1.6; color: var(--text-2) }
.install-box {
  margin: 0; padding: 20px 24px; border: 1px solid var(--border); border-radius: var(--radius);
  background: var(--bg-soft); font-size: 14px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; max-width: 848px;
}
.provider-meta { display: flex; flex-wrap: wrap; gap: 10px 28px; margin-top: 20px; font-size: 14px; color: var(--text-2) }
.provider-meta strong { color: var(--text-1) }
.faq { max-width: calc(var(--content) + 48px) }
.faq-list { max-width: 848px }
.faq h2 { margin-bottom: 24px }
.faq code { font-size: 0.9em; background: var(--code-bg); padding: 1px 5px; border-radius: 4px; color: var(--text-1) }
.faq summary:focus-visible { outline-offset: -3px }
@media (max-width: 840px) { .steps-grid { grid-template-columns: 1fr } }
@media (max-width: 720px) {
  .dh-hero-scene { padding-inline: 20px }
  .dh-hero-body { padding: 44px 0 }
  .dh-hero h1 { font-size: 34px }
  .dh-hero-body .dh-button { height: 44px; padding: 0 12px; font-size: 14px }
  .frame-head { flex-direction: column; align-items: stretch; padding: 12px }
  .switch label { flex: 1; padding-inline: 4px; min-height: 44px }
  .chat { padding: 12px }
  .request { margin-left: 8px }
  .cards { margin-left: 0 }
  .stats { display: flex; flex-wrap: wrap; justify-content: center; gap: 24px 8px; padding-inline: 12px }
  .stat { flex: 0 1 30% }
  .stat-label { font-size: 12px; margin-top: 4px }
  .stat-value { font-size: 20px }
  .section { padding: 48px 20px }
}
`;
