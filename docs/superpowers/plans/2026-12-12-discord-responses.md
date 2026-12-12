# Discord response redesign implementation plan

**Goal:** Make every reply and rendered card easier to scan without changing command behavior.

**Architecture:** Keep existing Discord builders and Takumi components. Simplify shared presentation first and address manual layouts at their source, not by stripping text from finished payloads.

**Tech stack:** TypeScript, discord.js Components V2, Takumi, Vitest.

**Spec:** [Discord responses](../specs/2026-12-12-discord-responses-design.md)

## Global constraints

Preserve all 81 actions, 37 locales, IDs, permissions, message visibility, modal fields, attachments and confirmations. No new dependencies or deployment.

## Review focus

Check actionable error details, long translated labels, icon-only controls, unmodified console text, and RTL chart clipping.

### 1. Shared replies and controls

- [ ] In `tests/v2-ui.test.ts`, serialize `buildNoticeCard` and `buildErrorCard`. Assert one heading, no automatic brand footer, intact error details, optional metadata, flags and button IDs. Run `npm test -- tests/v2-ui.test.ts` and confirm the old footer fails.
- [ ] Update `src/discord/ui/v2.ts`, `src/discord/ui/icons.ts` and `src/discord/commands/_shared.ts`. Keep builder signatures, remove decorative defaults, retain necessary icons and label-only alternatives. Check `src/discord/router.ts` for direct replies. Rerun the focused test and commit when green.

### 2. Help and custom messages

- [ ] Exercise `/help` through `tests/v2-ui.test.ts`: assert both getting-started commands, category selection, link destinations and no runtime strip. Verify the old payload fails.
- [ ] Update `src/discord/commands/help.ts`, `about.ts`, `src/i18n/en-catalog.ts` and `locales/*.json`. Keep overview navigation and move stats to `/about`. Check translated labels and descriptions against Discord limits.
- [ ] Review `account.ts`, `acl.ts`, `admin.ts`, `backups.ts`, `config.ts`, `console.ts`, `database.ts`, `files.ts`, `language.ts`, `network.ts` and `server.ts` under `src/discord/commands/`, plus `src/runtime/console-manager.ts` and `panel-refresher.ts`. Simplify hand-built replies, retaining confirmation targets and verbatim terminal output. Verify representative payloads using `inspectV2Metrics` and run `npm test -- tests/v2-ui.test.ts tests/i18n.test.ts` before committing.

### 3. Rendered images

- [ ] Use `tests/render.test.ts` and `src/render/preview.ts` to capture pre-change samples and check long labels, RTL, graph legends and ANSI color. Verify a regression assertion for the removed default watermark fails against `CardShell`.
- [ ] Refine `src/render/theme.ts`, `src/render/chrome.tsx`, `src/render/svg-charts.tsx` and `src/render/cards/*.tsx` without changing props. Inspect all seven image types and the help banner. Run `npm test -- tests/render.test.ts` and `npm run render:preview`; check Arabic and Hinglish samples for clipping before committing.

### 4. Integration

- [ ] Run `npm run typecheck`, `npm run build`, `npm test` and `git diff --check`. Require zero failures. Compare command registration to baseline and inspect generated message payloads and PNGs. Report any live Discord checks not performed.
