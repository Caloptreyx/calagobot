import { BRANDING } from '../../config/branding.js';
import { escapeHtml } from './layout.js';

export const LANDING_ORIGIN = 'https://bot.caloptreyx.com';

const github = 'https://github.com/Caloptreyx/calagobot';
const mark = `<svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
  <path d="M18 3h7v5h-3v4h9v4h4v5h4v9h-4v4h-5v4h-5v-4H15v4h-5v-4H5v-4H1v-9h4v-5h4v-4h9z"/>
  <path fill="#0B0F17" d="M10 19h20v10H10z"/>
  <path d="M13 21h4v5h-4zm10 0h4v5h-4z"/>
</svg>`;
const arrow = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 15 15 5M5 5h10v10"/></svg>`;
const discord = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
  <path d="M20.3 4.5a20 20 0 0 0-5-1.6l-.6 1.3a19 19 0 0 0-5.4 0l-.6-1.3a20 20 0 0 0-5 1.6C.6 9.2-.3 13.7.1 18.1a20 20 0 0 0 6.1 3.1l1.3-2.1a12 12 0 0 1-2-1l.5-.4a14.5 14.5 0 0 0 12 0l.5.4a12 12 0 0 1-2 1l1.3 2.1a20 20 0 0 0 6.1-3.1c.4-4.4-.5-8.9-3.6-13.6ZM8 15.5a2.2 2.5 0 1 1 0-5 2.2 2.5 0 1 1 0 5Zm8 0a2.2 2.5 0 1 1 0-5 2.2 2.5 0 1 1 0 5Z"/>
</svg>`;

const previews = [
  {
    id: 'control', label: 'Controls', command: '/server control',
    icon: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
    alt: 'Running game server with CPU, memory and disk gauges, network traffic and usage trends.',
  },
  {
    id: 'history', label: 'History', command: '/server stats',
    icon: 'M3 4v16h18M6 14l5-6 4 4 6-7',
    alt: 'Six hours of CPU load, memory use, network traffic and changes in server status.',
  },
  {
    id: 'console', label: 'Console', command: '/console snapshot',
    icon: 'm4 6 6 6-6 6m8 0h8',
    alt: 'Console snapshot showing startup messages, player connections and warnings.',
  },
];

function renderDemo(): string {
  return `<fieldset class="demo">
    <legend class="sr">Choose a sample Discord conversation</legend>
    ${previews.map(({ id }, index) =>
      `<input class="sr" type="radio" name="preview" id="${id}"${index === 0 ? ' checked' : ''}>`,
    ).join('')}
    <div class="switch">
      ${previews.map(({ id, label, icon }) => `<label for="${id}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>
        ${label}</label>`).join('')}
    </div>
    <div class="chat">
      <div class="channel"><b><span aria-hidden="true">#</span> server-ops</b> Sample conversation</div>
      <div class="messages">
        <div class="request">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#b9acff"/><path fill="#493780" d="M5 9h2V5l4 3h3l4-3v4h2v8h-3v2H8v-2H5z"/><path fill="#fff" d="M8 11h2v3H8zm7 0h2v3h-2z"/></svg>
          <strong>You</strong> used ${previews.map(({ id, command }) => `<code class="${id}">${command}</code>`).join('')}
        </div>
        <div class="reply"><span class="avatar">${mark}</span><strong>Calagobot</strong><small>APP</small></div>
        <div class="cards">
          ${previews.map(({ id, alt }) => `<a class="${id}" href="/landing/${id}.png" aria-label="View full size: ${alt}">
            <img src="/landing/${id}.png" alt="${alt}"></a>`).join('')}
        </div>
      </div>
    </div>
  </fieldset>`;
}

export function renderLandingPage(baseUrl: string, discordClientId?: string, oidcEnabled = true): string {
  const base = escapeHtml(baseUrl);
  const title = 'Calagobot — Manage your Calagopus servers from Discord';
  const description = 'Control your Calagopus servers, track resource usage and read console logs in Discord. Add Calagobot to Discord or host it yourself.';
  const install = discordClientId
    ? `<a class="button primary" href="https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(discordClientId)}">${discord}Add to Discord</a>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${LANDING_ORIGIN}/">
  <meta name="theme-color" content="${BRANDING.hex.canvas}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${LANDING_ORIGIN}/">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${LANDING_ORIGIN}/landing/control.png">
  <meta property="og:image:alt" content="${previews[0]!.alt}">
  <meta name="twitter:card" content="summary_large_image">
  <style>${styles}</style>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="wrap">
    <a class="brand" href="/">${mark}Calagobot</a>
    <nav aria-label="Main"><a href="#setup">How it works</a><a href="#providers">For providers</a><a href="#faq">FAQ</a></nav>
    <a class="repo" href="${github}">GitHub ${arrow}</a>
  </header>
  <main id="main">
    <section class="hero" aria-labelledby="headline">
      <div class="wrap split">
        <div class="intro">
          <h1 id="headline">Manage your Calagopus servers <span>from Discord.</span></h1>
          <p>Restart a server, check resource usage, or follow the live console without leaving your channel.</p>
          <div class="actions">
            ${install}
            <a class="button${install ? '' : ' primary'}" href="${github}#quick-start">Self-host ${arrow}</a>
          </div>
        </div>
        ${renderDemo()}
      </div>
    </section>
    <section id="setup" class="wrap block">
      <h2>Three commands to get started</h2>
      <ol>
        <li><code>/account login</code><p>Open the link in Discord and approve access in your Calagopus panel.</p></li>
        <li><code>/server list</code><p>Find the server you want to manage and check whether it’s running.</p></li>
        <li><code>/server control</code><p>Choose your server to see its dashboard and start, stop, or restart it.</p></li>
      </ol>
    </section>
    <section id="providers" class="wrap block split">
      <h2>Hosting Calagopus for a community?</h2>
      <div>
        <p>Self-host Calagobot with your own Discord app and panel. Enable OpenID Connect (OIDC) for Discord sign-in and map Discord roles to panel permissions.</p>
        <div class="actions">
          <a href="${github}#quick-start">Self-hosting guide ${arrow}</a>
          ${oidcEnabled ? `<a href="${base}/.well-known/openid-configuration">OIDC discovery ${arrow}</a>` : ''}
        </div>
      </div>
    </section>
    <section id="faq" class="wrap block split">
      <h2>Common questions</h2>
      <div>
        <details><summary>Do I need to share an API key in Discord?</summary>
          <p>No. Run <code>/account login</code> and approve the request in your browser. You never need to paste a key into chat.</p></details>
        <details><summary>Can I manage files and backups?</summary>
          <p>Yes. Use <code>/files</code> to browse your server’s files and <code>/backups</code> to create or restore backups, subject to your panel permissions.</p></details>
        <details><summary>Which languages does Calagobot support?</summary>
          <p>Calagobot supports 37 languages, including all 36 Calagopus locales and Hinglish.</p></details>
        <details><summary>Is the demo connected to a server?</summary>
          <p>No. Each command shows a sample response. Switching views won’t run commands or change a server.</p></details>
      </div>
    </section>
  </main>
  <footer class="wrap">
    <span>${BRANDING.footer}</span>
    <nav aria-label="Footer"><a href="${github}">GitHub</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a></nav>
  </footer>
</body>
</html>`;
}

const styles = `
:root {
  color-scheme: dark;
  --bg: ${BRANDING.hex.canvas};
  --ink: ${BRANDING.hex.textPrimary};
  --muted: #a9b8cb;
  --line: ${BRANDING.hex.border};
  --cyan: ${BRANDING.hex.cyan};
  font: 100%/1.6 "Avenir Next", "Segoe UI", system-ui, sans-serif;
  background: var(--bg);
  color: var(--ink);
}
* { box-sizing: border-box }
body, h1, h2, p, fieldset, ol { margin: 0 }
a { text-decoration: none; color: inherit }
a:hover, summary:hover { color: var(--cyan) }
:focus-visible { outline: 3px solid #fff; outline-offset: 4px }
.sr, .skip:not(:focus) {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}
.skip:focus { display: block; padding: 1rem }
svg { width: 1.2em; height: 1.2em; flex: none }
.wrap { width: min(90%, 1240px); margin-inline: auto }
header, footer, nav, .brand, .actions, .actions a, .repo, .channel, .channel b, .reply, .request, label {
  display: flex; align-items: center; gap: .6rem;
}
header, footer, .channel { justify-content: space-between }
header, footer { font-size: .94rem; font-weight: 550; color: var(--muted) }
header { min-height: 88px; border-bottom: 1px solid var(--line) }
nav { gap: clamp(1.25rem, 3vw, 3rem) }
.brand { color: var(--ink); font-size: 1.42rem; letter-spacing: -.05em; font-weight: 750 }
.brand svg { color: var(--cyan); width: 36px; height: 36px }
.repo { color: var(--ink); gap: .3rem; padding: .6rem 0 }
.split { display: grid; grid-template-columns: 46fr 50fr; gap: 4%; align-items: center }
.hero {
  isolation: isolate; position: relative; border-bottom: 1px solid var(--line);
  background: radial-gradient(ellipse 52% 80% at 79% 59%, #07445a80, transparent);
}
.hero::before {
  content: ""; position: absolute; inset: 0; z-index: -1;
  background: radial-gradient(circle, #47d9fe70 1px, transparent 1.4px) center / 10px 10px;
  mask-image: radial-gradient(ellipse 39% 48% at 92% 67%, black, transparent),
    radial-gradient(ellipse 48% 28% at 58% 100%, #0009, transparent),
    radial-gradient(ellipse 28% 42% at 61% 28%, #0007, transparent);
}
.hero .wrap { padding-block: clamp(4rem, 7vw, 7rem) }
h1, h2 { font-weight: 740; text-wrap: balance; letter-spacing: -.055em; line-height: 1.07 }
h1 { font-size: clamp(2.75rem, 4.8vw, 4.12rem) }
h1 span { color: var(--cyan) }
p { color: var(--muted); font-size: 1.1rem; text-wrap: pretty }
.intro p { max-width: 42ch; margin-top: 1.5rem; font-size: clamp(1.08rem, 1.42vw, 1.25rem) }
.actions { margin-top: 2rem; gap: .9rem; flex-wrap: wrap; font-weight: 650 }
.button {
  padding: .85rem 1.35rem; border-radius: .75rem; border: 1px solid #34465d;
  background: #131d2b; box-shadow: inset 0 1px #ffffff12;
}
.button:hover { border-color: var(--cyan) }
.primary { background: var(--cyan); color: #042431; border-color: #69e7f8; box-shadow: 0 5px 24px #22d3ee18 }
.primary svg { width: 1.4em; height: 1.4em }
.primary:hover { background: #6aeaff; color: var(--bg) }
.demo { min-width: 0; padding: 0; border: 0; position: relative }
.chat {
  border: 1px solid #344359; border-radius: 1.25rem; background: #171f2e;
  box-shadow: 0 20px 60px #01061366, inset 0 1px #ffffff0f, 0 0 0 6px #9ddfff08;
}
.channel {
  padding: .8rem 1.3rem; font-size: .8rem; color: var(--muted); border-bottom: 1px solid #303b50;
}
.channel b { color: var(--ink); font-size: 1rem }
.channel span { color: var(--muted); font-size: 1.45rem; line-height: 1 }
.messages { padding: 1rem 1.25rem 1.25rem }
.request { gap: .38rem; font-size: .91rem; color: var(--muted); margin: 0 0 .65rem 1.1rem }
.request::before { content: ""; width: .9rem; height: .7rem; border: solid #506079; border-width: 2px 0 0 2px; border-radius: 6px 0 0; transform: translateY(50%) }
.request svg { width: 1.35rem; height: 1.35rem }
.request strong { color: #c3b9ff }
.request code { font: inherit; font-weight: 600; background: #5865f23d; color: #d3d9ff; border-radius: 4px; padding: 0 .3em }
.avatar { width: 2.35rem; height: 2.35rem; background: #092f42; border-radius: 50%; display: grid; place-items: center; color: var(--cyan) }
.avatar svg { width: 1.65rem; height: 1.65rem }
.reply small { background: #4b54cb; padding: .07rem .32rem; border-radius: 4px; font-size: .67rem; font-weight: 700 }
.cards { display: grid; margin: .55rem 0 0 2.95rem; aspect-ratio: 1000/620; background: var(--bg); border-radius: 10px }
.cards a { grid-area: 1 / 1; align-self: center; cursor: zoom-in; border-radius: inherit }
img { display: block; width: 100%; border-radius: inherit }
.switch {
  display: flex; margin: 0 auto 1.3rem; width: fit-content; max-width: 100%;
  padding: 4px; border: 1px solid #324258; background: #0e1624; border-radius: 14px;
}
label {
  justify-content: center; font-size: .9rem; font-weight: 630; cursor: pointer; gap: .45rem;
  color: var(--muted); padding: .63rem clamp(.8rem, 1.4vw, 1.4rem); border-radius: 10px;
}
label:hover { color: var(--ink); background: #172436 }
.request code, .cards a { visibility: hidden }
.request code { display: none }
${previews.map(({ id }) => `
#${id}:checked ~ .switch [for="${id}"] { background: #123848; color: #67e8f9; box-shadow: inset 0 0 0 1px #226177 }
#${id}:focus-visible ~ .switch [for="${id}"] { outline: 3px solid white; outline-offset: 2px }
#${id}:checked ~ .chat .${id} { visibility: visible; display: block }
`).join('')}
@media (prefers-reduced-motion: no-preference) {
  .cards a { transition: opacity .22s; opacity: 0 }
  ${previews.map(({ id }) => `#${id}:checked ~ .chat a.${id}`).join(', ')} { opacity: 1 }
  .button, label { transition: background .16s, color .16s, border-color .16s }
}
.block { padding-block: clamp(4rem, 7vw, 6.5rem); border-bottom: 1px solid var(--line); align-items: start }
h2 { font-size: clamp(2rem, 3.4vw, 3rem); max-width: 22ch }
#setup h2 { max-width: none }
ol { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 5%; padding: 0; margin-top: 3rem }
li { counter-increment: step }
li::before { content: "0" counter(step); color: var(--muted); font: .9rem ui-monospace, monospace; margin-right: .9rem }
code { color: var(--cyan); font-family: ui-monospace, "Cascadia Code", monospace }
li code { font-size: 1.1rem }
li p { margin-top: .9rem; font-size: 1rem }
#providers .actions { color: var(--cyan); gap: 1.5rem; margin-top: 1.5rem }
#providers a:hover { color: white }
details { border-bottom: 1px solid var(--line) }
details:last-child { border: 0 }
summary { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.15rem 0; font-size: 1.1rem; font-weight: 600; cursor: pointer; list-style: none }
summary::-webkit-details-marker { display: none }
summary::after { content: "+"; color: var(--cyan); font: 1.5rem monospace }
details[open] summary::after { content: "−" }
details p { padding-bottom: 1.25rem; font-size: 1rem }
footer { padding-block: 2.25rem; flex-wrap: wrap; gap: 1rem }
@media (max-width: 980px) {
  .split { grid-template-columns: 100%; gap: 2rem }
  .hero .wrap { max-width: 650px; gap: 3rem }
  .intro { text-align: center }
  h1 { font-size: clamp(2.55rem, 8vw, 3.75rem) }
  .intro p { margin-inline: auto }
  .intro .actions { justify-content: center }
  .hero::before { mask-image: radial-gradient(ellipse 85% 40% at 50% 70%, black, transparent) }
  ol { gap: 1.7rem; grid-template-columns: 1fr; margin-top: 2rem }
  li p { margin-top: .4rem }
}
@media (max-width: 700px) {
  header { flex-wrap: wrap; padding-block: 1rem .7rem }
  header nav { order: 3; width: 100%; justify-content: space-between; gap: .4rem; font-size: .88rem }
  header nav a { padding-block: .4rem }
  .hero .wrap { padding-block: 3rem; gap: 2.5rem }
  .intro p { margin-top: 1.15rem; font-size: 1rem }
  .intro .actions { margin-top: 1.5rem; gap: .6rem }
  .button { font-size: .9rem; padding: .8rem .9rem; gap: .45rem }
  .switch { margin-bottom: 1rem; width: 100% }
  label { flex: 1; font-size: .82rem; padding: .65rem .15rem; gap: .3rem }
  .channel, .messages { padding: .8rem }
  .channel { font-size: .73rem }
  .channel b { font-size: .91rem }
  .cards { margin-left: 0 }
  .request { font-size: .8rem; margin-left: .5rem }
  .block { padding-block: 3rem }
  footer { font-size: .85rem }
}
@media (max-width: 360px) {
  label svg, .request::before { display: none }
  .request { margin-left: 0 }
  .button { padding-inline: .6rem }
}
`;
