<div align="center">

<img src="./icons/icon128.png" alt="Exslr Orbit Logo" width="88" height="88" />

# Exslr Orbit - Enhancer for Gemini

**Precision cockpit, live token & context meter, floating outline, usage arcs, and composer enhancements for Google Gemini — 100% local, MIT open-source.**

<p>
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="https://orbit.exslr.com">Website</a> · <a href="#-user-guide">User Guide</a> · <a href="./PRIVACY.md">Privacy</a> · <a href="https://github.com/Exslr/exslr-orbit-enhancer-for-gemini/issues">Issues</a>
</p>

<p>
  <a href="https://github.com/Exslr/exslr-orbit-enhancer-for-gemini/releases/latest">
    <img src="https://img.shields.io/github/v/release/Exslr/exslr-orbit-enhancer-for-gemini?style=flat-square&color=0ea5e9&label=Release" alt="Latest Release" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Manifest-V3-6366f1?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Telemetry-0%20KB-14b8a6?style=flat-square" alt="Zero Telemetry" />
  <a href="https://github.com/sponsors/Exslr">
    <img src="https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-ea4aaa?style=flat-square&logo=githubsponsors&logoColor=white" alt="Sponsor on GitHub" />
  </a>
</p>

<p>
  <a href="https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb">
    <img src="https://img.shields.io/badge/Chrome_Web_Store-Install-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install on Chrome Web Store" />
  </a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh">
    <img src="https://img.shields.io/badge/Microsoft_Edge-Install-0078D7?style=for-the-badge&logo=microsoftedge&logoColor=white" alt="Install on Microsoft Edge Add-ons" />
  </a>
  <a href="https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/">
    <img src="https://img.shields.io/badge/Firefox_Add--ons-Install-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Install on Firefox Add-ons" />
  </a>
  <a href="https://orbit.exslr.com">
    <img src="https://img.shields.io/badge/Orbit_Website-Explore-0f172a?style=for-the-badge&logo=safari&logoColor=38bdf8" alt="Visit orbit.exslr.com" />
  </a>
</p>

<br />

<img src="./docs/assets/orbit-demo.gif" alt="Exslr Orbit live walkthrough: Cockpit, Context Meter, Dot-Rail Outline, Usage Arcs, and Enhancements" width="880" />

</div>

---

## ✨ Why Exslr Orbit?

Google Gemini handles massive context windows and multi-turn research sessions, yet the web interface hides your remaining quota, forces repetitive model switching, and lacks long-thread navigation or composer ergonomics.

**Exslr Orbit** adds a native-feeling, glass-morphic cockpit directly to `gemini.google.com` with **zero backend servers**, **zero telemetry**, and **least-privilege permissions** (`storage` only).

| Module | What It Gives You |
| :--- | :--- |
| **Orbital Cockpit Popup** | 3-tab control center (`Cockpit` · `Enhance` · `Settings`) with 5-hour & weekly usage rings, reset countdowns, and multi-account switching (`/u/0`, `/u/1`, …). |
| **Live Token & Context Meter** | Real-time conversation token count using a locally bundled `o200k_base` BPE tokenizer, with context fill bar and model-aware window ceiling. |
| **Dot-Rail Floating Outline** | Minimal edge dot-rail that expands into a searchable conversation outline so you can jump to any turn instantly—plus one-click local Markdown / JSON / TXT export. |
| **Usage Arc Dock** | Unobtrusive on-page orbital gauges displaying live 5-hour and weekly quota percentages right inside Gemini. |
| **Zero-Flash Model & Thinking Switcher** | Automatically selects your preferred default model and thinking depth on new chats, with a one-click `Scan` button to detect your account's exact model list. |
| **Composer Enhancements** | Smart Paste to `.txt` attachment, Swap `Enter` / `Ctrl+Enter` send behavior (with CJK IME protection), Widescreen Reading Mode (`Standard / Wide / Max`), and Collapsible Long User Queries. |

---

## 📸 Screenshots

<details open>
<summary><strong>Click to expand / collapse full-resolution screenshots (5 views)</strong></summary>

<br />

| 01 · Orbital Cockpit & Default Model | 02 · Live Context & Token Meter |
| :---: | :---: |
| <img src="./docs/assets/en/01-cockpit.png" alt="Orbital Cockpit" width="420" /> | <img src="./docs/assets/en/02-context-meter.png" alt="Context Meter" width="420" /> |

| 03 · Dot-Rail Floating Outline | 04 · On-Page Usage Arc Dock |
| :---: | :---: |
| <img src="./docs/assets/en/03-dot-rail-outline.png" alt="Dot-Rail Outline" width="420" /> | <img src="./docs/assets/en/04-usage-arc-dock.png" alt="Usage Arc Dock" width="420" /> |

<div align="center">
  <strong>05 · Enhancements Suite & Settings</strong><br /><br />
  <img src="./docs/assets/en/05-enhancements.png" alt="Enhancements Suite" width="620" />
</div>

</details>

---

## 📖 User Guide

### 1. Quick Start

1. Install **Exslr Orbit** from the [Chrome Web Store](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb), [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh), or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/) (also works on Brave, Arc, Opera, and Vivaldi).
2. Pin the **Exslr Orbit** icon to your browser toolbar for one-click access.
3. Open [`https://gemini.google.com`](https://gemini.google.com). Orbit activates automatically:
   - The **Token & Context Meter** and **Usage Arc Dock** appear cleanly around your workspace.
   - The **Dot-Rail Outline** appears along the right edge as your conversation grows.
   - Click the toolbar icon to open the **3-tab Cockpit** (`Cockpit` · `Enhance` · `Settings`).

### 2. Cockpit: Usage Tracking & Multi-Account Sync

- **5-Hour & Weekly Rings**: Orbit reads the same usage endpoint Gemini itself uses while you browse, showing exact percentage used and local reset times.
- **Manual Refresh**: Press the refresh button in the popup header to fetch fresh readings on demand (your browser may ask for optional one-time permission to access `gemini.google.com` from the popup).
- **Multiple Google Accounts**: If you switch between `/u/0`, `/u/1`, etc., Orbit remembers each account's snapshot separately so you can compare remaining quotas in the account switcher pill. Accounts inactive for 30 days are automatically pruned.

### 3. Default Model & Thinking Level

1. Open any Gemini tab, click the **Exslr Orbit** toolbar icon, and look at the **Default Model** card in `Cockpit`.
2. Click **`Scan`** — Orbit inspects Gemini's live model picker on your active tab and populates the exact model names available to your account.
3. Pick your preferred model (or select **`Custom`** to match a specific model label) and choose a **Thinking Level** (`Auto`, `Low`, `Medium`, `High`).
4. Every new chat will quietly apply your chosen model and thinking level without visual flicker.

### 4. Composer & Reading Enhancements (`Enhance` Tab)

All enhancements can be toggled live—changes apply immediately to open Gemini tabs with no page reload required.

- **Smart Paste to `.txt` (`Off` / `3k` / `5k` / `10k`)**:
  - **Off by default** so your existing workflow is never disrupted.
  - The very first time you paste a large block (over 5,000 characters), Orbit shows a one-time non-intrusive toast asking if you want to enable automatic `.txt` attachment conversion.
  - Once enabled, pasting long logs, code dumps, or articles above your threshold converts them into a clean `.txt` file attachment instead of lagging the editor.
  - Need to paste inline just once? Use the bypass shortcut below.
- **Swap `Enter` to Send**:
  - Makes `Enter` insert a newline and `Ctrl+Enter` (`⌘+Enter` on macOS) send your message—ideal for structured multi-paragraph prompts and code snippets.
  - Safely respects CJK / IME composition sessions and open autocomplete popups so pressing `Enter` to confirm characters never accidentally sends or breaks composition.
- **Widescreen Reading Mode (`Standard` / `Wide` / `Max`)**:
  - Widens the Gemini conversation column for wide tables, diffs, and long code blocks while preserving clean clearance for the right-edge dot-rail outline.
- **Collapsible Long User Queries**:
  - Automatically folds tall user message bubbles into a compact preview with a character count and one-click expand/collapse toggle, keeping long chats easy to scan.

### 5. Keyboard Shortcuts

| Action | Windows / Linux | macOS |
| :--- | :--- | :--- |
| Force inline plain-text paste once (bypass Smart Paste `.txt`) | `Ctrl` + `Shift` + `V` | `⌘` + `⌥` + `Shift` + `V` |
| Send message when **Swap Enter** is enabled | `Ctrl` + `Enter` | `⌘` + `Enter` |
| Insert newline when **Swap Enter** is enabled | `Enter` | `Enter` |

### 6. Outline Navigation, Local Export & Preferences (`Settings` Tab)

- **Dot-Rail Outline**: Hover over the right-edge dots to preview turn titles, click any entry to smooth-scroll directly to that turn, or use the search box to filter long conversations.
- **Local Export**: Export the active conversation directly to **Markdown**, **JSON**, or **Plain Text**—written straight to your browser's Downloads folder, never uploaded anywhere.
- **Settings**: Switch UI language (**English** / **简体中文**), theme (**Auto** / **Light** / **Dark**), or toggle individual on-page widgets (`Token Meter`, `Outline Rail`, `Usage Arcs`) on or off.

---

## 🔒 Privacy & Security by Design

Exslr Orbit is architected so that **your conversations never leave your browser**:

| Check | Guarantee |
| :--- | :--- |
| **Declared Permissions** | Only `storage` (for local preferences & cached quota snapshots). No `tabs`, no `cookies`, no `history`, no `<all_urls>`. |
| **Site Access** | Strictly scoped to `https://gemini.google.com/*`. |
| **External Network Requests** | **Zero (0 KB).** No analytics, no crash reporters, no remote CDN fonts, no third-party APIs. |
| **Bundled Assets** | `o200k_base` tokenizer and popup Latin font are vendored locally and verified by SHA-256 checksums in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md). |
| **Firefox Data Declaration** | Declares `browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`. |
| **No Dynamic Code** | Zero `eval`, zero `new Function`, zero `innerHTML` in shipped code. Verified automatically by the security test suite on every commit. |

Read the full [`PRIVACY.md`](./PRIVACY.md) and [`SECURITY.md`](./SECURITY.md) for a complete key-by-key storage breakdown and threat model.

---

## 🛠️ Build & Develop Locally

Exslr Orbit ships **zero runtime dependencies**. Dev dependencies (`eslint`) are used only for linting.

```bash
# Clone the repository
git clone https://github.com/Exslr/exslr-orbit-enhancer-for-gemini.git
cd exslr-orbit-enhancer-for-gemini

# Run all 7 automated test suites (bridge, enhancements, outline, packaging, page, popup, security)
npm test

# Lint the codebase
npm ci --ignore-scripts
npx eslint .
```

### Load Unpacked in Chrome / Edge / Brave
1. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
2. Click **Load unpacked** and select the repository root folder.

### Build & Load in Firefox (128+)
1. Generate the Firefox Manifest V3 file:
   ```bash
   mkdir -p dist/firefox
   cp -r _locales src icons LICENSE README.md THIRD_PARTY_NOTICES.md PRIVACY.md dist/firefox/
   node scripts/firefox-manifest.js dist/firefox/manifest.json
   ```
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and pick `dist/firefox/manifest.json`.

---

## 💖 Support & Sponsors

Exslr Orbit is free, ad-free, and MIT open-source. If it saves you time on Gemini every day:

- ⭐ **Star this repository** so more Gemini users can discover it.
- 💬 **Leave a short review** on [Chrome Web Store](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb/reviews), [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh), or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/reviews/).
- ☕ **Sponsor the developer** on [**GitHub Sponsors**](https://github.com/sponsors/Exslr) — public **$10+/month** sponsors and **$25+ one-time** backers (permanent) are automatically featured below with their avatar or custom logo.

<div align="center">
  <br />
  <a href="https://github.com/sponsors/Exslr">
    <img src="./docs/assets/sponsors.svg" alt="Exslr Orbit Sponsors & Backers" width="840" />
  </a>
</div>

---

## 📄 License & Disclaimer

Licensed under the [MIT License](./LICENSE).

*Exslr Orbit is an independent, unofficial open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC. Gemini is a trademark of Google LLC.*
