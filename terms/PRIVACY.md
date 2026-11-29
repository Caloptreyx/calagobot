# Privacy Policy — Calagobot

**Effective Date:** November 28, 2026  
**Service / Software:** Calagobot (made by **Caloptreyx**)

This Privacy Policy explains what data **Calagobot** collects, how it is protected, and how you can remove it.

---

## 1. Data We Collect & Store
Calagobot stores only the minimum data required to operate in its configured SQLite or PostgreSQL database:

1. **Account Links (`user_accounts`)**
   - Your Discord User ID, connected Calagopus panel URL, Calagopus user UUID, username, email (as returned by `/api/client/account`), granted permission scopes, and OAuth link verification status.
   - Your scoped Calagopus API key, stored **encrypted at rest using AES-256-GCM** with HKDF-derived keys.
2. **User Preferences (`user_preferences`)**
   - Your chosen bot language (e.g. `en`, `hi-Latn`, or any supported Crowdin locale), preferred graph timeframe, and display preferences.
3. **Guild Configuration & ACL Rules (`guilds`, `acl_rules`)**
   - Discord Guild ID, configured panel URL, auth mode, optional OAuth provider UUID, optional audit channel ID, optional encrypted guild admin API key (AES-256-GCM), and Discord role/user ACL rules.
4. **OIDC & Authentication State (`auth_states`, `oidc_clients`, `oidc_tokens`)**
   - Short-lived CSRF nonces (10-minute TTL, deleted immediately upon use) and, when the built-in OIDC provider is enabled, hashed authorization/access tokens (`SHA-256`) and basic Discord profile claims (`id`, `username`, `email`, `avatar`, and live guild role IDs).
5. **Persistent Panels & Audit Logs (`persistent_panels`, `audit_logs`)**
   - Channel/message/thread IDs for active control decks, live consoles, and node monitors, plus audit records of bot actions (with secrets and tokens automatically redacted).

## 2. Transient In-Memory Data
- **Live Console Buffers:** Console lines streamed from Calagopus Wings are held temporarily in memory (bounded ring buffer) to render Discord messages and HD terminal snapshots. They are discarded when the console session closes or the bot restarts.
- **Rendered Images:** Telemetry and terminal PNGs are rendered in memory (with a short-lived 15-second LRU cache) and sent directly to Discord without permanent disk storage.

## 3. Data We Do Not Collect
- Calagobot **never** collects or stores your Discord password, Calagopus account password, or 2FA secrets.
- API keys, Bearer tokens, and session cookies are **automatically scrubbed** from application logs.

## 4. Data Sharing
Calagobot does **not** sell, rent, or share your data with third-party advertisers or analytics networks. Data is transmitted only to:
- **Discord** (to deliver bot responses, rendered cards, and OAuth2 profile verification).
- **The configured Calagopus Panel & Wings nodes** (to execute the commands you authorize).

## 5. Data Retention & Deletion
- **Unlink your account anytime:** Run `/account logout` in Discord to delete your stored Calagopus account link and encrypted API key immediately.
- **Reset preferences or remove guild data:** Guild administrators can remove ACL rules with `/acl revoke`, or the instance operator can delete your database records directly.
- **Expired auth states & OIDC tokens** are automatically pruned.

## 6. Contact
For privacy requests or data deletion on a hosted instance, contact the operator of that Calagobot instance or reach out via the [project repository](https://github.com/Caloptreyx/calagobot) maintained by **Caloptreyx** (open-source under the [MIT License](https://github.com/Caloptreyx/calagobot/blob/main/LICENSE)).
