# Terms of Service — Calagobot

**Effective Date:** November 28, 2026  
**Service / Software:** Calagobot (made by **Caloptreyx**)

By inviting, configuring, or interacting with **Calagobot** on Discord or via its web authentication/OIDC gateway, you agree to these Terms of Service.

---

## 1. Description of Service
Calagobot is a Discord bot and companion HTTP gateway designed to manage **Calagopus** game and application server panels from Discord, including power controls, live Wings WebSocket consoles, file management, backups, databases, networking, telemetry rendering, multi-language localization, and role-based access control (ACL).

## 2. Eligibility & Discord / Panel Compliance
- You must comply with the **Discord Terms of Service** and **Community Guidelines**.
- You must be authorized by the owner or administrator of any Calagopus panel, server, or Discord guild you connect to Calagobot.
- You must not use Calagobot to bypass Calagopus permissions, probe unauthorized panels, or abuse rate limits.

## 3. Authentication, API Keys & OAuth/OIDC
- Calagobot authenticates users through Calagopus's official **Third-Party Key Requests** (`/account/api-keys/create` and `/account/api-keys/update`) or via configured **OAuth / OIDC Providers**.
- You are responsible for reviewing the permissions requested on the Calagopus consent screen before approving access.
- You may revoke Calagobot's access at any time by running `/account logout` in Discord or deleting the API key / OAuth link directly inside your Calagopus panel.

## 4. Server Actions, Live Console & Shared Panels
- Commands executed through Calagobot (including power actions, console commands, file edits/uploads/deletes, backup restores, database queries, and admin actions) take effect directly on the connected Calagopus panel and Wings daemon.
- Discord server administrators who configure shared persistent control panels (`/server control`, `/console open`) or guild ACL rules (`/acl grant`, `/config oauth`) are responsible for the permissions delegated to Discord roles and members in their guild.

## 5. Availability & Warranty Disclaimer
Calagobot is provided **"AS IS"** and **"AS AVAILABLE"**, without warranties of any kind, express or implied (consistent with the repository's [MIT License](https://github.com/Caloptreyx/calagobot/blob/main/LICENSE)). **Caloptreyx** and the instance operator are not liable for server downtime, data loss, unintended file/backup/database modifications, or third-party outages (Discord, Calagopus, or hosting providers).

## 6. Termination
Instance operators may suspend or revoke access for any user or Discord guild that violates these Terms or abuses the service. You may stop using Calagobot at any time by unlinking your account (`/account logout`) and removing the bot from your Discord server.

## 7. Changes to These Terms
These Terms may be updated alongside new releases of Calagobot. Continued use after an update constitutes acceptance of the revised Terms.
