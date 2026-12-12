# Calagobot

**Calagobot** — *Made by **Caloptreyx*** — is a TypeScript Discord bot for managing **Calagopus** panels using native **Discord Components V2** & **Modal V2**, **Takumi** server-side JSX+SVG rendered PNG telemetry cards, **Wings WebSocket live consoles**, a **dual-dialect Drizzle database** (SQLite + PostgreSQL), **multi-layer Discord & Panel OAuth ACLs**, and **37 languages** (all 36 Calagopus Crowdin locales + Hinglish `hi-Latn`).

## Features
- **Zero-API-Key Browser Login**: Uses Calagopus's official Third-Party Key Requests (`/account/api-keys/create` & `/update`) consent redirect so users authenticate in 1 click without copying or pasting API keys.
- **Built-in OIDC Provider & Panel OAuth ACL**: Exposes `/.well-known/openid-configuration` + `/oauth/*` with Discord role claims, plus `/admin oauth-setup` and `/acl mapping-*` to auto-provision OAuth providers and role/subuser mappings on Calagopus.
- **Discord Components V2 & Modal V2**: `Container`, `Section`, `MediaGallery`, `File`, `Separator`, `Label`, `RadioGroup`, `Checkbox`, `CheckboxGroup`, and `FileUpload` (`discord.js` 14.28+).
- **Rendered PNG Telemetry Cards**: Server Dashboard, Resource History, Server Fleet List, True-Color Console Snapshot, Node Fleet Monitor, Disk & Trash Breakdown, and Account Profile cards rendered offline via `@takumi-rs/core` with bundled multilingual fonts (including Arabic RTL & Thai).
- **Live Wings WebSocket Console**: Coalesced 1.75s V2 streaming, in-band JWT refresh on `token expiring`/`token expired`, Modal V2 command execution, Command Snippets, HD PNG snapshots, and optional Private Thread direct-typing mode.
- **37 Locales**: English, Hinglish (`hi-Latn`), and all 35 target languages from `crowdin.com/project/calagopus`.

## Quick Start

```bash
cp .env.example .env
# Fill DISCORD_TOKEN, DISCORD_CLIENT_ID, ENCRYPTION_KEY, PUBLIC_BASE_URL, DEFAULT_PANEL_URL

npm install
npm run deploy-commands
npm run dev
```

## Website

For a standalone ServerOS Hono deployment, build with `npm ci` and `npm run build`, then run `npm start` with these service environment variables:

```env
APP_MODE=website
PORT=3000
BOT_GATEWAY_URL=https://bot.goon.codes
DISCORD_CLIENT_ID=1576320850347692112
```

Use `/healthz` (HTTP 200) for readiness. No bot token or database is needed. If you can override the start command, `npm run start:website` works without `APP_MODE`. Otherwise `npm start` defaults to the Discord bot.

The gateway redirects `/` to [bot.caloptreyx.com](https://bot.caloptreyx.com/). On that hostname it serves the landing page directly. Preserve the original `Host` header when reverse proxying to Hono to avoid a redirect loop. Keep `PUBLIC_BASE_URL` set to the gateway’s public URL for callbacks and OIDC discovery.

To preview locally, run `curl -H 'Host: bot.caloptreyx.com' http://localhost:3000/` or map `bot.caloptreyx.com` to your local server in a development browser. Use `/healthz` for health checks.

Edit [the terms](terms/TOS.md) or [the privacy policy](terms/PRIVACY.md) to update `/terms` (also `/tos`) and `/privacy`. Numbered `##` headings populate each page’s table of contents.

## Verification

```bash
npm run typecheck
npm test
npm run render:preview
```

## License

MIT License (`MIT`) — Copyright (c) 2026 Caloptreyx. See [LICENSE](LICENSE).

The website adapts designs.here components under the [designs.here licence](https://designs.here/licence/), not the repository’s MIT grant.
