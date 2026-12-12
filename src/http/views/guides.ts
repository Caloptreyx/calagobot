import { escapeHtml } from './layout.js';
import { github, LANDING_ORIGIN, sitePage } from './site.js';

const styles = `
.guide { max-width: 720px; margin: 0 auto; padding: 64px 0 }
.guide h1 { margin: 0 0 16px; font-size: clamp(32px,5vw,48px); line-height: 1.1; letter-spacing: -.04em }
.guide h2 { margin: 0 0 12px; font-size: 22px; letter-spacing: -.025em }
.guide section { margin-top: 36px; border-top: 1px solid var(--divider); padding-top: 28px }
.guide p, .guide li { color: var(--text-2); line-height: 1.7; overflow-wrap: anywhere }
.guide li + li { margin-top: 10px }
.guide ol { padding-left: 1.4em }
.guide li::marker { color: var(--brand-1) }
.guide a { color: var(--brand-1); text-decoration: underline; text-underline-offset: .2em }
.guide nav { display: flex; flex-wrap: wrap; gap: 0 20px; font-size: 14px }
.guide nav a { display: inline-flex; align-items: center; min-height: 44px }
.guide code { color: var(--text-1); font: .9em/1.6 var(--font-mono); background: var(--code-bg); border-radius: 4px; padding: 1px 4px }
.guide pre { background: var(--bg-soft); border: 1px solid var(--border); border-radius: 10px; padding: 16px; white-space: pre-wrap; overflow-wrap: anywhere }
.guide pre code { background: none; padding: 0 }
@media(max-width: 640px) { .guide { padding: 36px 0 } }
`;

export function renderDocs(baseUrl = LANDING_ORIGIN, oidcEnabled = true, activeGateway?: string): string {
  const safeBase = escapeHtml(baseUrl.replace(/\/+$/, ''));
  return sitePage('/docs', 'Documentation', `<article class="guide">
    <h1>Getting started</h1>
    <p>Use Calagobot with an existing Calagopus account, or run a separate bot for your community.</p>
    <nav aria-label="Guides"><a href="#connect">Connect an account</a><a href="#host">Self-host</a><a href="#providers">Provider setup</a></nav>
    <section id="connect">
      <h2>Connect an account</h2>
      <ol>
        <li>Choose <a href="/">Add to Discord</a> on the homepage. Add the app to your account for personal use or to a server you manage for shared controls.</li>
        <li>Run <code>/account login</code>. Open the bot’s direct message, check the panel address, and approve only the permissions you need in your browser.</li>
        <li>Run <code>/server list</code> to find your server. In <code>/server control</code>, choose its name from Discord’s suggestions to open the dashboard.</li>
      </ol>
      <p>Check the <a href="/commands">command directory</a> for examples and access requirements before sending a real command.</p>
    </section>
    <section id="host">
      <h2>Self-host Calagobot</h2>
      <p>Start with Node.js 22 or newer and a bot application in the <a href="https://discord.com/developers/applications">Discord Developer Portal</a>. Enable the installation contexts you plan to use.</p>
      <pre><code>git clone ${github}.git
cd calagobot
npm ci
cp .env.example .env</code></pre>
      <p>Set <code>DISCORD_TOKEN</code> and <code>DISCORD_CLIENT_ID</code> for your app. Generate a random <code>ENCRYPTION_KEY</code> using the instructions in <code>.env.example</code>. Keep it private and back it up separately from the database.</p>
      <p>Set <code>PUBLIC_BASE_URL</code> to the HTTPS address of your gateway, not the panel. Set <code>DEFAULT_PANEL_URL</code> to the Calagopus panel. Forward requests to the configured HTTP port (3000 by default).</p>
      <pre><code>npm run build
npm start</code></pre>
      <p>Commands sync on startup. Check <a href="${safeBase}/healthz" data-gateway-path="/healthz"><code data-gateway-code="/healthz">${safeBase}/healthz</code></a> on your gateway for a JSON response. Its root redirects to the Calagobot website. Persist the <code>data/</code> directory when using the default SQLite database.</p>
    </section>
    <section id="providers">
      <h2>Provider setup</h2>
      <p>Install the bot in your Discord server. As a server administrator, use <code>/config panel</code> to select the panel. Use <code>/acl check</code> to inspect access before granting additional permissions.</p>
      <p>For Discord sign-in through OpenID Connect, configure <code>DISCORD_OAUTH_CLIENT_ID</code> and <code>DISCORD_OAUTH_CLIENT_SECRET</code> on the gateway. Register <code data-gateway-code="/oauth/discord/callback">${safeBase}/oauth/discord/callback</code> under your public gateway URL as the redirect in Discord.${oidcEnabled ? ` Discovery is served at <a href="${safeBase}/.well-known/openid-configuration" data-gateway-path="/.well-known/openid-configuration"><code data-gateway-code="/.well-known/openid-configuration">${safeBase}/.well-known/openid-configuration</code></a>.` : ''}</p>
      <p>With panel administrator access, run <code>/admin oauth-setup</code> and choose Calagobot OIDC. Use <code>/admin oauth-providers</code> to bind the provider and <code>/acl mapping-add</code> to map a Discord role.</p>
      <a href="/security">Review permissions and data handling</a>
    </section>
  </article>`, styles, undefined, activeGateway);
}

export function renderSecurity(): string {
  return sitePage('/security', 'Security', `<article class="guide">
    <h1>Security and access</h1>
    <p>Calagobot performs real actions on your panel. Check which instance you’re using and who can interact with shared controls.</p>
    <section>
      <h2>Before you approve a login</h2>
      <p>Start with <code>/account login</code> in Discord. Verify the panel domain before signing in. The panel asks you to approve a scoped API key; never paste passwords, two-factor codes or keys into chat.</p>
      <p>The bot stores linked API keys encrypted with AES-256-GCM. The instance operator controls the encryption key. Only link your account to an instance you trust.</p>
    </section>
    <section>
      <h2>Limit shared access</h2>
      <p>Discord access rules and Calagopus permissions both matter. Use <code>/acl check</code> to inspect access for a particular user and server. Restrict console output and control panels to trusted channels.</p>
      <p>Server administrators can remove an access rule with <code>/acl revoke</code>. Review OAuth role mappings separately with <code>/acl mapping-list</code>.</p>
    </section>
    <section>
      <h2>Disconnect an account</h2>
      <p>Run <code>/account logout</code> to remove the selected link and stored key from the bot. To invalidate the key on the panel, revoke it in your Calagopus account too.</p>
      <p>For other stored records, contact the operator of the instance you used. See the <a href="/privacy#section-5">retention and deletion policy</a> for details.</p>
    </section>
  </article>`, styles);
}
