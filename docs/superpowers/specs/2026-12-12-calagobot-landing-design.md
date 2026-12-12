# Calagobot landing page

Replace the gateway at `/` on `https://bot.caloptreyx.com/` with a page for people installing the bot and providers evaluating self-hosting.

## Approaches

The chosen combination pairs an interactive Discord showcase with a minimal layout inspired by designs.here’s Dither Hero. A static screenshot alone hides how commands work. A terminal-first layout puts infrastructure ahead of the Discord experience.

## Page

1. Open with “Manage your Calagopus servers from Discord.” Use navy, cyan, generous spacing and a subtle dotted backdrop. **Add to Discord** uses the configured client ID; **Self-host** links to the repository’s Quick Start.
2. Show a clearly labelled sample Discord conversation. Let visitors switch between server controls, resource history and console output using sanitized previews of Calagobot’s own cards. Never connect to a real server.
3. Walk users through `/account login`, `/server list` and `/server control`. Cover files, backups and 37 languages. Give providers a dedicated section on self-hosting, OIDC and Discord role mapping.
4. Close with a short FAQ, GitHub, Terms and Privacy.

## Constraints and checks

Use the existing Hono app, local assets and existing security headers. Preserve health, auth, OIDC and legal routes. Include canonical and social metadata. Verify links, keyboard controls, mobile and desktop layouts, reduced motion and route regressions. DNS and deployment are separate.
