# Calagobot Landing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Help visitors install Calagobot or evaluate self-hosting at bot.caloptreyx.com.

**Architecture:** Serve HTML at `/` from Hono. Native radio controls switch local demo cards without scripts or changes to the content security policy.

**Tech Stack:** TypeScript, Hono, CSS, Vitest.

**Spec:** [Approved design](../specs/2026-12-12-calagobot-landing-design.md)

## Global Constraints

Use local assets and existing security headers. Preserve health, auth, OIDC and legal routes. No live server data, DNS changes or deployment.

Hosting update: serve the page for `bot.caloptreyx.com` and redirect other gateway roots there without query parameters. Keep the configured gateway URL for OIDC discovery.

## Review Focus

Verify separate bot and OAuth IDs, missing bot ID, disabled OIDC, unavailable preview files in production, and keyboard navigation on narrow screens.

### Task 1: Landing route and content

**Files:** `tests/http-oidc.test.ts`, `src/index.ts`, `src/http/server.ts`, `src/http/routes/health.ts`, `src/http/views/landing.ts`.

**Interfaces:** Pass `discordClientId?: string` from `DISCORD_CLIENT_ID` separately from OAuth. Call `renderLandingPage(baseUrl: string, discordClientId?: string): string`.

- [ ] Update root assertions: `expect(html).toContain('authorize?client_id=123456789012345678')` with a different OAuth ID. Without a bot ID assert `expect(html).not.toContain('authorize?client_id=')`. Retain disabled discovery 404 and security checks.
- [ ] Run `npx vitest run tests/http-oidc.test.ts`; expect missing install link.
- [ ] Replace gateway markup with the approved headline, actions, setup, provider section, FAQ, footer and escaped canonical/social metadata. Keep self-hosting available without a bot ID.
- [ ] Rerun the HTTP tests; expect pass. Commit route, view and tests.

### Task 2: Responsive command showcase

**Files:** `assets/landing/`, `src/http/routes/health.ts`, `src/http/views/landing.ts`, `tests/http-oidc.test.ts`.

**Interfaces:** Serve only `/landing/{control,history,console}.png` from named local assets.

- [ ] For each preview assert `expect(res.headers.get('content-type')).toBe('image/png')` and verify unknown names return 404. Run the HTTP tests; expect missing assets.
- [ ] Inspect synthetic renders from `src/render/preview.ts`, remove sensitive details and package three images in the Docker-included assets directory. Add a labelled sample conversation with radio selectors, text alternatives and visible focus.
- [ ] Apply navy/cyan styling and a static dither pattern. At 375px and 1440px verify no horizontal overflow, arrow-key switching, FAQ toggles, reduced motion and working destinations against the built app.
- [ ] Run `npm run typecheck && npm run build && npm test && git diff --check`; expect exit 0. Commit the showcase and checks.
