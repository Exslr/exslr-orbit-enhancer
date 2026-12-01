<p align="center">
  <img src="./icons/icon256.png" width="96" height="96" alt="Exslr Orbit for Gemini icon">
</p>

<h1 align="center">Exslr Orbit for Gemini</h1>

<p align="center"><b>Floating chat outline, live context window &amp; token counter, orbital usage gauges, local export, and zero-flash default model &amp; thinking level switcher for Google Gemini</b></p>

<p align="center">
  <a href="https://orbit.exslr.com">Website</a> ·
  <a href="https://orbit.exslr.com/privacy">Privacy Policy</a> ·
  <a href="https://orbit.exslr.com/support">Support &amp; FAQ</a> ·
  <a href="https://github.com/Exslr/exslr-orbit-for-gemini/issues">Report an Issue</a>
</p>

<p align="center"><sub>An independent, open-source project by <a href="https://www.exslr.com">Exslr</a>. Not affiliated with, endorsed by, or sponsored by Google LLC. Gemini and Google Sans are trademarks of Google LLC.</sub></p>

## Features

- **Floating Dot-Rail Chat Outline**: Minimalist vertical dot-rail anchored along the right edge of long Gemini chats. Hover any node to preview the prompt and reply snippet, click to jump smoothly with a Soft-Luminous Orange pulse, and track your active turn as you scroll.
- **Live Token & Context Window Meter**: Real-time approximate token counter (including live draft tokens as you type) in a clean pill at the top-left of the conversation. Click to open the context popover with a live fill meter, turn breakdown, and plan context windows (`32K` Free, `128K` Plus, `1M` Pro/Ultra).
- **Zero-Flash Default Model & Thinking Level Switcher**: Pick your preferred Gemini model and thinking level (`Auto` / `Low` / `Medium` / `High`) directly from the popup cockpit (auto-saved on click). Every time you start a new chat, Exslr Orbit for Gemini dynamically loads your live available models and switches cleanly without flickering Gemini's dropdown overlay.
- **5-Hour & Weekly Usage Bars**: Inline usage progress bars inside Gemini's input card (and one click away in the toolbar popup), showing Gemini's own 5-hour ("Current usage") and weekly limits, reset countdowns, elapsed-time pacing markers, and clear caution (`75%+`) / warning (`90%+`) thresholds.
- **Local Chat Export**: Export the open conversation to **Markdown (`.md`)** or **Plain text (`.txt`)**, including Canvas documents, Deep Research reports, and attached filenames — generated 100% locally in your browser with no `downloads` permission needed.
- **Multi-Account & Privacy-First**: Works across Free, Plus, Pro, and Ultra plans and multiple signed-in Google accounts (`/u/0`, `/u/1`, …). Requests only a single install-time permission (`storage`) and runs exclusively on `https://gemini.google.com/*`. Zero analytics, zero telemetry, zero external servers.

## Installation

**Chromium** (Chrome, Edge, Brave, Opera, Vivaldi, Arc — version 111 or later)

1. Download the latest release or clone `https://github.com/Exslr/exslr-orbit-for-gemini`.
2. Open your browser's extensions page (`chrome://extensions`, `edge://extensions`, or `brave://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the repository folder.
4. Reload any already-open `gemini.google.com` tabs so the content scripts attach.

Firefox is not supported.

## How It Works

Exslr Orbit runs in two isolated JavaScript worlds on `https://gemini.google.com/*`:

1. **Page-world bridge (`src/injected/bridge.js`)**: Runs in `"world": "MAIN"` at `"run_at": "document_start"` and only calls two read-only Gemini `batchexecute` RPCs (`jSf9Qc` for usage limits and `hNvQHb` for conversation turns) using the page's fresh CSRF token (`SNlM0e`). It communicates with the content script strictly via same-window, same-origin `window.postMessage`.
2. **Content scripts (`src/content/*.js`)**:
   - `constants.js` — shared storage keys, DOM selectors, usage window helpers, and settings defaults.
   - `bridge-client.js` — request/response bridge client with origin validation.
   - `conversation.js` — parses conversation turns and counts tokens locally with the vendored `o200k_base` tokenizer (`src/vendor/o200k_base.js`).
   - `outline.js` — renders the floating dot-rail outline, hover preview cards, and smooth scroll jumping.
   - `ui.js` — renders the live token chip, context/model popover, inline usage bars, and export menu.
   - `export.js` — generates Markdown or plain text exports locally via blob URLs.
   - `main.js` — coordinates navigation, live draft counting, reply detection, stealth default-model switching, and local usage snapshots.
3. **Toolbar popup (`src/popup/*`)**: Displays stored 5-hour and weekly limits for each signed-in account from any tab, per-feature toggles, default model selection, on-demand refresh (via optional `https://gemini.google.com/*` host permission requested only when you click Refresh), and a transparent prefilled GitHub issue form. Uses a locally bundled Latin subset of Google Sans Flex (`src/vendor/google-sans-flex-latin.woff2`) and fetches nothing over the network.

## Context Window Reference

Click the token chip to view your live context meter alongside each Gemini plan's context window:

| Plan | Context window |
| --- | --- |
| Free | 32K |
| Plus | 128K |
| Pro | 1M |
| Ultra | 1M |

## Privacy & Security

Exslr Orbit makes **zero requests** to any server other than `gemini.google.com`. There are no analytics, no remote backends, no tracking scripts, and no conversation content is ever stored or transmitted.

- Full privacy policy: [PRIVACY.md](PRIVACY.md) (also published at [orbit.exslr.com/privacy](https://orbit.exslr.com/privacy))
- Security architecture & vulnerability reporting: [SECURITY.md](SECURITY.md)

## Development

There is no build step and no runtime dependencies. Load the repository root as an unpacked extension and reload the extension after code changes.

```bash
npm ci --ignore-scripts   # Dev tools only (ESLint)
npm test                  # Run all test suites (page, bridge, parsing, popup, packaging, security)
npm run lint              # Lint shipped & test code
```

## License & Credits

Released under the [MIT License](LICENSE).

- Based on [kr7shnasomani/gemini-token-counter](https://github.com/kr7shnasomani/gemini-token-counter) (MIT License)
- Token counting via [gpt-tokenizer](https://github.com/niieani/gpt-tokenizer) (MIT License)
- Popup typeface via [Google Sans Flex](https://github.com/googlefonts/googlesans-flex) (SIL Open Font License 1.1) — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
