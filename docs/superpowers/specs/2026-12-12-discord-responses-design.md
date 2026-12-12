# Calagobot Discord responses

Make the next action obvious on a phone. Apply the approved compact `/help` and server-control style to all 81 command actions, notices, errors, DMs, persistent messages, seven telemetry PNGs and the separate help banner.

## Approaches

Cleaning only `/help` leaves the rest inconsistent. Restyling only the shared helpers misses command-specific layouts. Use the approved bot-wide approach: simplify shared components, then check every custom reply and rendered image.

## Design

Use one heading and lead with the result, current state or next action. Use short labeled values, minimal dividers, no repeated credits, and icons only where they clarify meaning. Prefer teal, reserving green, amber and red for meaningful states. Never rely on color alone. Keep warnings explicit and destructive actions distinct.

`/help` introduces `/account login` and `/server list`, followed by category navigation and useful links. Move runtime counts to `/about`. Keep every destination accessible. Preserve native Discord controls, all 37 locales, permissions, privacy, confirmations and user content.

PNG cards use neutral dark backgrounds, readable type, clear units, restrained teal accents and less framing. Preserve graph distinctions, terminal colors, multilingual fonts and RTL. No website redesign or production deployment.
