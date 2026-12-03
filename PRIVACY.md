# Privacy Policy for Exslr Orbit

**Last updated:** December 4, 2026  
**Published URL:** https://orbit.exslr.com/privacy

## Overview

Exslr Orbit is an independent browser extension for Google Gemini, not affiliated with, endorsed by, or sponsored by Google LLC. It operates entirely locally within your browser. It does not collect, sell, transmit, or store any personal data or conversation content on external servers.

## Data Accessed

### Your Gemini Session
Exslr Orbit uses the Google session you already have open on `gemini.google.com`. To make the same read-only requests Gemini's own web app makes, it reads three page-provided values: the request token (`SNlM0e`), session ID (`FdrFJe`), and build label (`cfb2h`). They are read fresh on each request and sent only to `gemini.google.com`. The request token and session ID are never stored or transmitted anywhere else; the build label is kept locally in layout diagnostics so an optional bug report you choose to submit can identify Gemini's frontend version. Exslr Orbit never reads browser cookies directly.

### Network Requests
Exslr Orbit makes network requests exclusively to `gemini.google.com`, using Gemini's own endpoint (`/_/BardChatUi/data/batchexecute`), for only two read-only operations:
- **Your usage limits** (`jSf9Qc`), matching Gemini's own usage page, to display your 5-hour and weekly usage bars.
- **The open conversation** (`hNvQHb`), to compute the local token count, populate the floating chat outline, and generate local chat exports.

When you explicitly click **Refresh** in the toolbar popup, Chrome requests optional host permission for `https://gemini.google.com/*` (if not already granted). The popup then loads Gemini's app page (`https://gemini.google.com/app` or `/u/N/app`) to read a fresh request token and account email label, and calls the same `jSf9Qc` usage endpoint.

No data from these responses is ever sent to Exslr or any third-party server.

### Website Content
On `gemini.google.com`, Exslr Orbit reads the open conversation, draft input text (for live draft token counting), the sidebar plan label (such as "Pro"), the list of model labels shown in Gemini's model picker (for the default model switcher), the account email from the page's own data (to label accounts in the popup), and Gemini's `aria-busy` reply indicator. All processing happens strictly in-memory in your browser.

### Local Chat Export & JSON Backup
When you export a chat as Markdown (`.md`) or Plain text (`.txt`), or export/restore a local JSON backup (`<= 2 MiB`, strictly schema-validated) of your settings, sidebar folders, and saved prompt templates, the file is created and read entirely inside your browser via local Blob/File APIs. Nothing is uploaded anywhere.

## Data Storage

Exslr Orbit stores data exclusively in `chrome.storage.local` on your device:

- **Usage snapshots (`gc:usageSnapshot:N`)** — Per signed-in Google account: latest 5-hour and weekly usage percentages and reset timestamps, plan name, account index (e.g. `1` for `/u/1`), and email address label, so the toolbar popup can display your limits from any tab. The email is shown only in the popup, is never included in diagnostics or bug reports, and accounts with no reading for 30 days are automatically deleted. No conversation content or token counts are stored.
- **Popup account selection (`gc:popupAccount`)** — The account index you last selected in the popup.
- **User settings (`gc:settings`)** — Which on-page UI components are enabled/disabled (token counter, Chat Timeline, export button, sidebar folders, prompt library, hourly bar, weekly bar, refresh button), context counting mode (`weighted`/`exact`), reading width, smart-paste threshold, swap-Enter preference, popup theme, interface language, and optional default model / thinking level.
- **Local sidebar folders (`gc:folders`)** — Folder names, pin/expand flags, and chat ID/title/relative-path mappings that you explicitly archive into folders. Conversation message bodies are never stored.
- **Local prompt templates (`gc:snippets`)** — Reusable prompt titles, template text, tags, pin state, and optional folder links authored by you. Stored strictly on your device unless you manually export a local JSON backup.
- **Smart-pasted `.txt` token counts (`gc:pastedFileTokens`)** — Exact local token counts for `.txt` attachments created by Smart Paste, used solely to keep weighted context counts accurate.
- **Known model & thinking labels (`gc:knownModels`, `gc:knownThinkingLevels`)** — Short display labels observed in Gemini's model picker (such as "Pro", "Flash", or "High") so you can choose defaults from the popup.
- **Layout diagnostics (`gc:diag`)** — Non-personal UI diagnostics: Gemini's build label, light/dark theme, matched page layout anchors, plan label, visible extension elements, usage source, disabled feature flags, account index, and recent truncated extension error strings. It never contains conversation IDs, prompts, replies, or emails, and is only surfaced when you review a prefilled GitHub issue.
- **Feedback draft (`gc:feedbackDraft`)** — Draft text typed into the popup's feedback box so it is preserved if the popup closes, cleared once the prefilled GitHub issue tab opens.
- **One-time UI tips (`gc:pastePrompted`, `gc:supportNudge`)** — Local-only timestamps/flags remembering whether the one-time long-paste tip or the 7-day gentle review/sponsor strip has been dismissed. Never transmitted anywhere.

All stored data remains strictly on your device. Exslr Orbit does **not** use:
- `localStorage` on Gemini's origin
- Any remote database, cloud sync, analytics, or telemetry service

*(A short-lived 12-second `sessionStorage` marker `gc:pendingFolderNav` is written only when a folder link falls back to a full page reload so Exslr Orbit can notify you if the chat was deleted, and is immediately removed on load.)*

## Third-Party Assets

Exslr Orbit integrates no third-party analytics, advertising, or tracking services. It bundles two local third-party assets directly inside the extension package:
- `gpt-tokenizer` (MIT License) for local `o200k_base` token counting
- Google Sans Flex (SIL Open Font License 1.1, Latin subset) so the popup renders cleanly offline without network font requests

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full license texts and SHA-256 verification hashes.

## External Servers

Exslr Orbit makes **no requests** to any server outside `https://gemini.google.com`. No data leaves your browser to any server operated by Exslr. Clicking **Open issue**, **Star on GitHub**, **Leave a review**, or **Sponsor on GitHub** simply opens the corresponding page (`https://github.com/Exslr/exslr-orbit-enhancer-for-gemini`, `.../issues/new`, your browser's official extension store, or `https://github.com/sponsors/Exslr`) in a new tab only when you explicitly click.

## Changes to This Policy

Updates to this policy will be published in this repository and at [https://orbit.exslr.com/privacy](https://orbit.exslr.com/privacy) with an updated revision date.

## Contact

For privacy questions or requests, please open an issue on [GitHub](https://github.com/Exslr/exslr-orbit-enhancer-for-gemini/issues) or visit [https://orbit.exslr.com/support](https://orbit.exslr.com/support).
