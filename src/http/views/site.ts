import { BRANDING } from '../../config/branding.js';
import { dragonfly, paths, tokens } from './landingBlocks.js';
import { escapeHtml } from './layout.js';

export const LANDING_ORIGIN = 'https://bot.caloptreyx.com';
export const github = 'https://github.com/Caloptreyx/calagobot';
export const discordUrl = 'https://discord.gg/4qjMWU7S8x';
export const mark = dragonfly;

export function icon(name: keyof typeof paths, size = 16): string {
  return `<svg width="${size}" height="${size}" class="theme-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

const themeChoice = `<select class="theme" data-theme-choice aria-label="Colour theme">
  <option value="light">Light</option><option value="dark">Dark</option><option value="system" selected>System</option>
</select>`;

// Caloptreyx/Website: components/designs-here/SiteNav.astro + minimal editorial footer.
export function siteHeader(path: string): string {
  const links = [['/#setup', 'How it works'], ['/docs', 'Docs'], ['/security', 'Security'], ['/#faq', 'FAQ']]
    .map(([href, name]) => `<a href="${href}"${path === href ? ' aria-current="page"' : ''}>${name}</a>`).join('');
  return `<a class="skip-link" href="#main">Skip to content</a>
    <header class="dh-hero-nav is-${path === '/' ? 'overlay' : 'solid'}" data-site-nav>
      <a class="dh-hero-brand" href="/">${mark} Calagobot</a>
      <nav aria-label="Main">${links}</nav>
      <div class="dh-hero-account">
        <label class="dh-nav-theme">${icon('moon', 15)}${icon('sun', 15)}${themeChoice}</label>
        <a class="dh-nav-github" href="${github}">GitHub</a>
        <a class="dh-button" href="/commands">Commands</a>
        <button class="dh-nav-menu" type="button" aria-expanded="false" aria-controls="dh-mobile-menu" aria-label="Menu" data-site-menu>
          <span></span><span></span><span></span>
        </button>
      </div>
    </header>
    <nav class="dh-mobile-menu" id="dh-mobile-menu" aria-label="Mobile" aria-hidden="true" inert>
      <a href="/commands"${path === '/commands' ? ' aria-current="page"' : ''}>Commands</a>${links}<a href="${github}">GitHub</a><a href="${discordUrl}">Discord</a>
      <label>Theme ${themeChoice}</label>
    </nav>
    <div class="dh-menu-scrim" id="dh-menu-scrim" aria-hidden="true" inert></div>`;
}

export function siteFooter(): string {
  return `<footer class="site-footer">
  <div class="wrap site-footer-grid">
    <div class="site-footer-brand">
      <a class="site-footer-logo" href="/">${mark} Calagobot</a>
      <p>Discord controls for the Calagopus panel.</p>
      <div class="site-footer-social">
        <a href="${github}" aria-label="Calagobot on GitHub">${icon('github', 15)}</a>
        <a href="${discordUrl}" aria-label="Caloptreyx Discord">${icon('discord', 15)}</a>
      </div>
    </div>
    <nav class="site-footer-col" aria-label="Product">
      <h3>Product</h3>
      <a href="/commands">Commands</a>
      <a href="/docs">Docs</a>
      <a href="/#faq">FAQ</a>
    </nav>
    <nav class="site-footer-col" aria-label="Project">
      <h3>Project</h3>
      <a href="https://caloptreyx.com/">Caloptreyx ${icon('external', 12)}</a>
      <a href="${github}">GitHub</a>
      <a href="${discordUrl}">Discord</a>
    </nav>
    <nav class="site-footer-col" aria-label="Trust">
      <h3>Trust</h3>
      <a href="/security">Security</a>
      <a href="/terms">Terms</a>
      <a href="/privacy">Privacy</a>
    </nav>
  </div>
  <div class="wrap site-footer-base">
    <p>${BRANDING.footer}</p>
    <nav aria-label="Footer controls">${themeChoice}</nav>
  </div>
</footer>`;
}

export const siteStyles = `
@font-face {
  font-family: 'Geist Variable'; src: url('/landing/geist.woff2') format('woff2');
  font-weight: 100 900; font-display: swap;
}
${tokens}
.wrap { width: min(calc(100% - 48px), var(--content)); margin: 0 auto }
::selection { background: var(--brand-soft); color: var(--brand-soft-text) }
.dh-hero-nav.is-overlay :focus-visible, .dh-hero-scene :focus-visible { outline-color: #fff }
.dh-nav-theme { position: relative }
.dh-nav-theme select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer }
.dh-nav-theme:focus-within { outline: 2px solid currentColor; outline-offset: 3px }
.dh-mobile-menu { max-height: calc(100dvh - 76px); overflow: auto }
.dh-mobile-menu label { display: flex; padding: 8px 12px; align-items: center; justify-content: space-between; color: white }
html:not(.dark) body:has(.dh-hero-nav.is-solid) .dh-mobile-menu label { color: var(--text-1) }
.dh-mobile-menu select { font: inherit; padding: 8px; border-radius: 6px; background: var(--bg-soft); color: var(--text-1) }
.site-footer { margin-top: 56px; border-top: 1px solid var(--divider); background: var(--bg-alt); font-size: 13px; color: var(--text-2) }
.site-footer a { color: inherit; text-decoration: none }
.site-footer-grid { display: grid; grid-template-columns: minmax(220px, 1.8fr) repeat(3, minmax(110px, 1fr)); gap: 32px 40px; padding: 40px 0 }
.site-footer-logo { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; color: var(--text-1); letter-spacing: -.02em }
.site-footer-logo svg { width: 26px; height: auto }
.site-footer-brand p { margin: 10px 0 0; max-width: 28ch; line-height: 1.55 }
.site-footer-social { display: flex; gap: 8px; margin-top: 16px }
.site-footer-social a { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; background: var(--bg-soft); border: 1px solid var(--divider) }
.site-footer-social a:hover { border-color: var(--brand-1); color: var(--brand-1) }
.site-footer-col { display: grid; align-content: start; justify-items: start; gap: 10px }
.site-footer-col h3 { margin: 0 0 2px; font-size: 12px; font-weight: 600; color: var(--text-1) }
.site-footer-col a { display: inline-flex; align-items: center; gap: 6px }
.site-footer-col a:hover { color: var(--brand-1) }
.site-footer-base { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; padding: 16px 0 24px; border-top: 1px solid var(--divider); font-size: 12.5px }
.site-footer-base p { margin: 0 }
.site-footer-base .theme { height: 30px; padding: 0 10px; border: 1px solid var(--border); border-radius: 999px; background: var(--bg-soft); color: var(--text-2); font: inherit; font-size: 12px; cursor: pointer }
.site-footer-base .theme:hover { border-color: var(--brand-1); color: var(--brand-1) }
.gateway-bar {
  background: var(--brand-soft); color: var(--brand-soft-text);
  border-bottom: 1px solid var(--divider); font-size: 13px;
}
.gateway-bar[hidden] { display: none }
.gateway-bar-inner {
  display: flex; align-items: center; justify-content: space-between;
  gap: 10px 16px; padding-block: 8px; flex-wrap: wrap;
}
.gateway-bar-inner span { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap }
.gateway-bar code {
  background: rgb(0 0 0 / 0.08); color: inherit; padding: 1px 6px; border-radius: 5px; font-size: 12.5px;
}
html.dark .gateway-bar code { background: rgb(255 255 255 / 0.1) }
.gateway-reset {
  height: 28px; padding: 0 10px; border-radius: 6px; border: 1px solid currentColor;
  background: transparent; color: inherit; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer;
}
.gateway-reset:hover { background: rgb(0 0 0 / 0.08) }
body[data-overlay-header='true'] .gateway-bar {
  position: relative; z-index: 2; margin-top: 48px;
  background: color-mix(in srgb, var(--dh-accent) 70%, #000);
  color: rgb(255 255 255 / 0.94); border-bottom-color: rgb(255 255 255 / 0.18);
}
html.dark body[data-overlay-header='true'] .gateway-bar {
  background: color-mix(in srgb, var(--dh-accent) 48%, #000);
}
body[data-overlay-header='true'] .gateway-bar code { background: rgb(255 255 255 / 0.14); color: #fff }
body[data-overlay-header='true'] .gateway-reset:hover { background: rgb(255 255 255 / 0.14) }
body[data-overlay-header='true']:has(.gateway-bar:not([hidden])) .dh-hero-scene { padding-top: 0 }
@media (max-width: 840px) {
  .gateway-reset { min-height: 36px; padding-inline: 12px }
  .dh-nav-menu { position: relative }
  .dh-nav-menu::before { content: ''; position: absolute; inset: -8px }
  .dh-mobile-menu a { min-height: 44px }
  .site-footer-grid { grid-template-columns: repeat(3, 1fr); gap: 28px 20px }
  .site-footer-brand { grid-column: 1 / -1 }
  .site-footer-col a { min-height: 36px }
}
@media (max-width: 500px) {
  .site-footer-grid { grid-template-columns: 1fr 1fr }
}
@media (max-width: 420px) {
  .dh-hero-nav.is-overlay, .dh-hero-nav.is-solid { padding-inline: 16px; gap: 8px }
  .dh-hero-account .dh-button { padding-inline: 10px }
  .dh-hero-account { gap: 10px }
}
`;

export function sitePage(
  path: string,
  title: string,
  content: string,
  css: string,
  script?: string,
  gatewayBanner?: string,
): string {
  const home = path === '/';
  const canonical = LANDING_ORIGIN + escapeHtml(path);
  const pageTitle = home ? 'Calagobot — Manage your Calagopus servers from Discord' : `${escapeHtml(title)} — ${BRANDING.name}`;
  const description = home
    ? 'Control your Calagopus servers, track resource usage and read console logs in Discord. Add Calagobot to Discord or host it yourself.'
    : `${escapeHtml(title)} for Calagobot, a Discord bot for managing Calagopus servers.`;
  return `<!doctype html>
<html lang="en" id="top">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${pageTitle}</title>
  <link rel="canonical" href="${canonical}">
  <link rel="preload" href="/landing/geist.woff2" as="font" type="font/woff2" crossorigin>
  <meta name="description" content="${description}">
  <meta name="theme-color" content="#0f6b63">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${canonical}">
  <meta property="og:title" content="${pageTitle}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${LANDING_ORIGIN}/landing/control.png">
  <meta property="og:image:alt" content="Calagobot server dashboard with resource usage and network traffic.">
  <meta name="twitter:card" content="summary_large_image">
  <style>${siteStyles}${css}</style>
  <script src="/landing/site.js" defer></script>
  ${script ? `<script src="${escapeHtml(script)}" defer></script>` : ''}
</head>
<body data-overlay-header="${home}">
  ${siteHeader(path)}
  <div class="gateway-bar" data-gateway-bar${gatewayBanner ? '' : ' hidden'}>
    <div class="wrap gateway-bar-inner">
      <span>Redirected from your Calagobot gateway: <code data-gateway-label>${escapeHtml(gatewayBanner ?? '')}</code> — discovery, health, and live stats point here.</span>
      <button type="button" class="gateway-reset" data-gateway-reset>Reset</button>
    </div>
  </div>
  <main id="main" class="wrap">${content}</main>
  ${siteFooter()}
</body>
</html>`;
}

const legalStyles = `
.document {
  margin: 64px auto; display: grid; align-items: start;
  grid-template-columns: minmax(0, 660px) minmax(200px, 260px);
  column-gap: clamp(40px, 6vw, 88px); justify-content: center;
}
.document h1 { font-size: 32px; line-height: 1.15; letter-spacing: -.03em; margin-bottom: 12px }
.toc {
  grid-column: 2; grid-row: 1 / 3; position: sticky; top: 76px; max-height: calc(100vh - 100px);
  overflow: auto; padding: 4px; scrollbar-width: thin; font-size: 13px;
}
.toc ol { padding: 0; list-style: none; margin: 8px 0 0 }
.toc a { display: block; padding: 6px 8px; margin-left: -4px; border-radius: 6px; color: var(--text-2) }
.toc a:hover, .toc a:focus-visible { background: var(--brand-soft); color: var(--brand-soft-text) }
.toc details { display: none }
.document article { color: var(--text-2); font-size: 15px; line-height: 1.65; overflow-wrap: anywhere }
.document :is(h1, h2, strong, code) { color: var(--text-1) }
.document code { background: var(--code-bg); border-radius: 4px; font-size: .9em; padding: 1px 4px }
.document article > p:first-child { margin-bottom: 24px; font-size: 13px; font-variant-numeric: tabular-nums }
.document article h2 { margin: 40px 0 12px; font-size: 20px; letter-spacing: -.02em; line-height: 1.3 }
.document article :is(ul, ol) { padding-left: 1.4em; margin: 0 }
.document article :is(li + li, li > ul, p + p, p + ol, p + ul) { margin-top: 8px }
.document article ol > li + li { margin-top: 16px }
.document article hr { border: 0; border-top: 1px solid var(--divider); margin-top: 24px }
.document article a { color: var(--brand-1); text-decoration: underline; text-underline-offset: 3px }
.document article a:hover { color: var(--text-1) }
.document article .back { display: inline-flex; margin-top: 40px; align-items: center; min-height: 44px }
@media (max-width: 800px) {
  .document { display: block; max-width: 660px; margin-top: 40px }
  .toc { position: static; max-height: none; padding: 0; margin-block: 16px 24px }
  .toc > :not(details) { display: none }
  .toc details { display: block; padding: 0 12px; background: var(--bg-soft); border-radius: 8px }
  .toc summary { display: list-item; line-height: 44px; cursor: pointer }
  .toc a { padding-block: 12px }
}
`;

export function renderLegalDocument(
  title: string,
  path: '/terms' | '/privacy',
  body: string,
  contents: string,
): string {
  return sitePage(path, title, `<div class="document">
    <h1>${title}</h1>
    ${contents ? `<nav class="toc" aria-label="On this page">
      <p>On this page</p><ol>${contents}</ol>
      <details><summary>On this page</summary><ol>${contents}</ol></details>
    </nav>` : ''}
    <article>${body}<a class="back" href="#top">Back to top</a></article>
  </div>`, legalStyles);
}
