# Privacy Policy for Exslr Orbit

**Last updated:** December 4, 2026  
**Published URL:** https://orbit.exslr.com/privacy

## Overview

Exslr Orbit is an independent browser extension for Google Gemini, not affiliated with, endorsed by, or sponsored by Google LLC. It is local-first: core features run entirely inside your browser, and it does not collect, sell, transmit, or store any personal data or conversation content on Exslr or third-party servers. If you choose to enable optional Google Drive cloud backup, backups are uploaded directly from your browser to your own Google Drive only when you explicitly click backup or restore.

## Data Accessed

### Your Gemini Session
Exslr Orbit uses the Google session you already have open on `gemini.google.com`. To make the same read-only requests Gemini's own web app makes, it reads three page-provided values: the request token (`SNlM0e`), session ID (`FdrFJe`), and build label (`cfb2h`). They are read fresh on each request and sent only to `gemini.google.com`. The request token and session ID are never stored or transmitted anywhere else; the build label is kept locally in layout diagnostics so an optional bug report you choose to submit can identify Gemini's frontend version. Exslr Orbit never reads browser cookies directly.

### Network Requests
By default, Exslr Orbit makes network requests exclusively to `gemini.google.com`, using Gemini's own endpoint (`/_/BardChatUi/data/batchexecute`), for only two read-only operations:
- **Your usage limits** (`jSf9Qc`), matching Gemini's own usage page, to display your 5-hour and weekly usage bars.
- **The open conversation** (`hNvQHb`), to compute the local token count, populate the floating chat outline, and generate local chat exports.

When you explicitly click **Refresh** in the toolbar popup, Chrome requests optional host permission for `https://gemini.google.com/*` (if not already granted). The popup then loads Gemini's app page (`https://gemini.google.com/app` or `/u/N/app`) to read a fresh request token and account email label, and calls the same `jSf9Qc` usage endpoint.

If—and only if—you explicitly opt into **Google Drive Cloud Backup** in `Settings → Data backup`, the browser requests optional `identity` (on Chrome/Edge) and `https://www.googleapis.com/*` host permission to communicate directly with Google's official Drive API (`https://www.googleapis.com/drive/v3` and `https://www.googleapis.com/upload/drive/v3`) when you manually click **Back up now** or **Restore**.

No data from any request is ever sent to Exslr or any third-party analytics or backend server.

### Website Content
On `gemini.google.com`, Exslr Orbit reads the open conversation, draft input text (for live draft token counting), the sidebar plan label (such as "Pro"), the list of model labels shown in Gemini's model picker (for the default model switcher), the account email from the page's own data (to label accounts in the popup and compute a local non-reversible bucket hash for per-account sidebar folders), and Gemini's `aria-busy` reply indicator. All processing happens strictly in-memory in your browser.

### Local Chat Export, Local JSON Backup & Optional Google Drive Backup
- **Local Export & Local JSON**: When you export a chat as Markdown (`.md`) or Plain text (`.txt`), or export/restore a local JSON backup (`<= 2 MiB`, strictly schema-validated) of your settings, sidebar folders, and saved prompt templates, the file is created and read entirely inside your browser via local Blob/File APIs. Nothing is uploaded anywhere.
- **Optional Google Drive Cloud Backup**: Connecting Google Drive is strictly opt-in and opens a dedicated lightweight authorization page (`src/sync/drive-auth.html`) requesting Google's non-sensitive app-specific scopes (`drive.appdata` and `drive.file`). Backups are strictly manual—there is no background service worker and no automatic sync. When you click **Back up now**, Orbit uploads the same validated backup JSON directly to your own Google Drive, keeping the latest 3 recovery versions in your app-private `appDataFolder` plus 1 latest readable copy in your `Exslr Orbit/Gemini/exslr-orbit-latest.json` Drive folder. When you click **Restore**, Orbit lists up to the latest 3 versions so you can choose which version overwrites your local settings, folders, and templates after inline confirmation. Orbit cannot read, modify, or delete any other files in your Google Drive, and you can disconnect anytime in Settings or revoke access from your Google Account security page.

## Data Storage

Exslr Orbit stores data exclusively in `chrome.storage.local` (exposed as `browser.storage.local` in Firefox) on your device:

- **Usage snapshots (`gc:usageSnapshot:N`)** — Per signed-in Google account: latest 5-hour and weekly usage percentages and reset timestamps, plan name, account index (e.g. `1` for `/u/1`), and email address label, so the toolbar popup can display your limits from any tab. The email is shown only in the popup, is never included in diagnostics, bug reports, or backups, and accounts with no reading for 30 days are automatically deleted. No conversation content or token counts are stored.
- **Popup account selection (`gc:popupAccount`)** — The account index you last selected in the popup.
- **User settings (`gc:settings`)** — Which on-page UI components are enabled/disabled (token counter, Chat Timeline, export button, sidebar folders, prompt library, hourly bar, weekly bar, refresh button), context counting mode (`weighted`/`exact`), reading width, smart-paste threshold, swap-Enter preference, popup theme, interface language, and optional default model / thinking level.
- **Local sidebar folders (`gc:folders`)** — Folder names, pin/expand flags, and chat ID/title/relative-path mappings that you explicitly archive into folders, separated per Google account using a local non-reversible hash key (no plaintext email is stored). Conversation message bodies are never stored.
- **Local prompt templates (`gc:snippets`)** — Reusable prompt titles, template text, tags, pin state, and optional per-account folder bindings authored by you. Stored strictly on your device unless you manually export a local JSON backup or manually upload a backup to your own Google Drive.
- **Smart-pasted `.txt` token counts (`gc:pastedFileTokens`)** — Exact local token counts for `.txt` attachments created by Smart Paste, used solely to keep weighted context counts accurate.
- **Optional Google Drive status (`gc:driveAuth`)** — Local-only connection state (`connected`, `expired`, `lastBackupAt`) recorded when you connect Google Drive. OAuth access tokens are never written to extension storage.
- **Known model & thinking labels (`gc:knownModels`, `gc:knownThinkingLevels`)** — Short display labels observed in Gemini's model picker (such as "Pro", "Flash", or "High") so you can choose defaults from the popup.
- **Layout diagnostics (`gc:diag`)** — Non-personal UI diagnostics: Gemini's build label, light/dark theme, matched page layout anchors, plan label, visible extension elements, usage source, disabled feature flags, account index, and recent truncated extension error strings. It never contains conversation IDs, prompts, replies, or emails, and is only surfaced when you review a prefilled GitHub issue.
- **Feedback draft (`gc:feedbackDraft`)** — Draft text typed into the popup's feedback box so it is preserved if the popup closes, cleared once the prefilled GitHub issue tab opens.
- **One-time UI tips (`gc:pastePrompted`, `gc:supportNudge`)** — Local-only timestamps/flags remembering whether the one-time long-paste tip or the 7-day gentle review/sponsor strip has been dismissed. Never transmitted anywhere.

Exslr Orbit does **not** use:
- `localStorage` on Gemini's origin
- Any developer-operated remote database, analytics, or telemetry service

*(A short-lived 12-second `sessionStorage` marker `gc:pendingFolderNav` is written only when a folder link falls back to a full page reload so Exslr Orbit can notify you if the chat was deleted, and is immediately removed on load.)*

## Third-Party Assets

Exslr Orbit integrates no third-party analytics, advertising, or tracking services. It bundles two local third-party assets directly inside the extension package:
- `gpt-tokenizer` (MIT License) for local `o200k_base` token counting
- Google Sans Flex (SIL Open Font License 1.1, Latin subset) so the popup renders cleanly offline without network font requests

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full license texts and SHA-256 verification hashes.

## External Servers

Without Google Drive backup enabled, Exslr Orbit makes **no requests** to any server outside `https://gemini.google.com`. When you manually trigger a Google Drive backup or restore, requests go solely to Google's official Drive API (`https://www.googleapis.com`). No data ever leaves your browser to any server operated by Exslr. Clicking **Open issue**, **Star on GitHub**, **Leave a review**, or **Sponsor on GitHub** simply opens the corresponding page (`https://github.com/Exslr/exslr-orbit-enhancer-for-gemini`, `.../issues/new`, your browser's official extension store, or `https://github.com/sponsors/Exslr`) in a new tab only when you explicitly click.

## Changes to This Policy

Updates to this policy will be published in this repository and at [https://orbit.exslr.com/privacy](https://orbit.exslr.com/privacy) with an updated revision date.

## Contact

For privacy questions or requests, please open an issue on [GitHub](https://github.com/Exslr/exslr-orbit-enhancer-for-gemini/issues) or visit [https://orbit.exslr.com/support](https://orbit.exslr.com/support).
