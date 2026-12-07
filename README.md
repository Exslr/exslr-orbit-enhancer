<div align="center">

<p>
  <img src="./icons/icon128.png" alt="Exslr Orbit for Gemini" width="76" height="76" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./platforms/grok/icons/icon128.png" alt="Exslr Orbit for Grok" width="76" height="76" />
</p>

# Exslr Orbit

**Local-first browser enhancer suite for Google Gemini and Grok — shared `o200k_base` context meter, sidebar local folders, `/` prompt library, Chat Timeline, usage pool cockpit, and optional Google Drive backup. MIT open-source, zero telemetry.**

<p>
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="https://orbit.exslr.com">Website</a> · <a href="#-user-guide">User Guide</a> · <a href="./PRIVACY.md">Privacy</a> · <a href="https://github.com/Exslr/exslr-orbit-enhancer/issues">Issues</a>
</p>

<p>
  <a href="https://github.com/Exslr/exslr-orbit-enhancer/releases/latest">
    <img src="https://img.shields.io/github/v/release/Exslr/exslr-orbit-enhancer?style=flat-square&color=0ea5e9&label=Release" alt="Latest Release" />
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

<img src="./docs/assets/orbit-demo.gif" alt="Exslr Orbit live walkthrough: Cockpit, Context Meter, Sidebar Folders & Prompt Library, Chat Timeline, and Enhancements" width="880" />

</div>

---

## ✨ Shared & Platform Features

| Module | What It Gives You |
| :--- | :--- |
| **Orbital Cockpit Popup** | 3-tab control center (`Cockpit` · `Enhance` · `Settings`) with real-time quota gauges, reset countdowns, multi-account switcher, default model picker, and Reading Width selector. |
| **Live Token & Context Meter** | Local `o200k_base` counting with **Weighted** & **Exact** modes, smart-pasted `.txt` tracking, and live unsent draft count. **60% optimal attention redline** triggers selectively on ultra-long windows (`>= 512K`, i.e. Gemini `1M` and Grok `2M`), while `32K–256K` tiers show clean `75% / 90%` capacity alerts. |
| **Sidebar Local Folders** | Native-aligned local folders inside the left sidebar (`Notebooks ↔ All` on Gemini, above `Chats` on Grok), isolated per account via irreversible local hash buckets, with drag/drop, `⋮` Batch Archive, pinning, and zero-refresh navigation. |
| **Prompt Library (`/`)** | Open via the bottom dock pill or by typing `/` in an empty composer, with `#tag` filtering, `{{}}` / `{{hint}}` cursor placeholders, and pinned-first + active-folder prioritization. |
| **Chat Timeline Navigator** | Full `1..N` right-edge timeline with hover previews, smooth jump-to-turn, `↑` jump-to-first, centered `↓` scroll-to-bottom, and one-click local Markdown / Plain Text export. Includes virtual-scroller row caching on Grok (`plane` renderer). |
| **Zero-Flash Default Model Switcher** | Automatically selects your preferred default model (plus Thinking Level `Off / Low / Medium / High` on Gemini; unlocks/locks aware for `Fast / Build / Auto / Expert / Heavy` on Grok) on new chats with one-click `Scan`. |
| **Composer & Cloud / Local Backup** | Smart Paste to `.txt` attachment, Swap `Enter` / `Ctrl+Enter` send (with CJK IME protection), Widescreen Reading Mode (`Standard / Wide / Max`), optional **Google Drive cloud backup** (keeps latest 3 versions per product folder), and offline single-file JSON backup (`<= 2 MiB`). |

---

## 📖 User Guide

### 1. Quick Start

- **Gemini Users**: Install directly from the [Chrome Web Store](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb), [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh), or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/), or load `dist/gemini-chrome` / `dist/gemini-firefox` locally.
- **Grok Users (Preview Build)**: Run `npm run build` (see [Build & Develop Locally](#-build--develop-locally)) and load `dist/grok-chrome` in Chrome/Edge or `dist/grok-firefox/manifest.json` in Firefox `about:debugging`.
- Pin **Exslr Orbit** to your toolbar, open [`https://gemini.google.com`](https://gemini.google.com) or [`https://grok.com`](https://grok.com), and the cockpit widgets activate automatically.

### 2. Keyboard Shortcuts

| Action | Windows / Linux | macOS |
| :--- | :--- | :--- |
| Force inline plain-text paste once (bypass Smart Paste `.txt`) | `Ctrl` + `Shift` + `V` | `⌘` + `⌥` + `Shift` + `V` |
| Send message when **Swap Enter** is enabled | `Ctrl` + `Enter` | `⌘` + `Enter` |
| Open Prompt Library palette (when composer is empty) | `/` | `/` |
| Insert newline when **Swap Enter** is enabled | `Enter` | `Enter` |

### 3. Cloud & Local Data Backup

Open `Settings → Data backup` in the popup to either connect your personal **Google Drive** (stores 3 rolling snapshots in hidden `appDataFolder` plus a readable latest copy in `Exslr Orbit/Gemini` or `Exslr Orbit/Grok`) or export/import a local JSON snapshot offline.

---

## 🔒 Privacy & Security by Design

| Check | Guarantee |
| :--- | :--- |
| **Declared Permissions** | Only `storage` at install (on Chrome/Edge). Optional `identity` and host access are requested only on manual Refresh or opt-in Google Drive backup. No `tabs`, no `cookies`, no `history`, no `<all_urls>`. |
| **Strict Site Isolation** | Gemini packages run solely on `https://gemini.google.com/*`; Grok packages run solely on `https://grok.com/*`. |
| **Telemetry & Backend** | **Zero (0 KB).** No developer servers, no analytics, no crash reporters, no remote CDN fonts. |
| **Bundled Assets** | `o200k_base` tokenizer and popup Latin font are vendored locally and verified by SHA-256 checksums in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md). |
| **Firefox Data Declaration** | Both Firefox manifests declare `browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`. |
| **No Dynamic Code** | Zero `eval`, zero `new Function`, zero `innerHTML` in shipped code — enforced automatically by both `security.test.js` and `grok-security.test.js`. |

Read [`PRIVACY.md`](./PRIVACY.md) and [`SECURITY.md`](./SECURITY.md) for the complete storage breakdown and threat model.

---

## 🛠️ Build & Develop Locally

Exslr Orbit ships **zero runtime dependencies**. Dev dependencies (`eslint`) are used only for linting.

```bash
# Clone the repository
git clone https://github.com/Exslr/exslr-orbit-enhancer.git
cd exslr-orbit-enhancer

# Build all 4 isolated extension packages into dist/
# (dist/gemini-chrome, dist/gemini-firefox, dist/grok-chrome, dist/grok-firefox)
npm run build

# Run all automated test suites (Gemini + Grok + Security + Packaging)
npm test

# Lint the codebase
npm ci --ignore-scripts
npx eslint .
```

### Load Locally in Chrome / Edge / Brave
1. Run `npm run build` (or `npm run build:gemini` / `npm run build:grok`).
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select `dist/gemini-chrome` or `dist/grok-chrome`.

### Load Locally in Firefox (128+)
1. Run `npm run build`.
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and pick `dist/gemini-firefox/manifest.json` or `dist/grok-firefox/manifest.json`.

---

## 📸 Screenshots (Gemini Cockpit Showcase)

<details>
<summary><strong>Click to expand full-resolution screenshots (5 views)</strong></summary>

<br />

| 01 · Orbital Cockpit & Default Model | 02 · Live Context & Token Meter |
| :---: | :---: |
| <img src="./docs/assets/en/01-cockpit.png" alt="Orbital Cockpit" width="420" /> | <img src="./docs/assets/en/02-context-meter.png" alt="Context Meter" width="420" /> |

| 03 · Sidebar Folders & Prompt Library | 04 · Chat Timeline & Usage Dock |
| :---: | :---: |
| <img src="./docs/assets/en/03-folders-prompts.png" alt="Sidebar Folders and Prompt Library" width="420" /> | <img src="./docs/assets/en/04-chat-timeline.png" alt="Chat Timeline and Usage Dock" width="420" /> |

<div align="center">
  <strong>05 · Enhancements &amp; Google Drive / Local Backup</strong><br /><br />
  <img src="./docs/assets/en/05-enhancements-privacy.png" alt="Enhancements and Google Drive or Local Backup" width="620" />
</div>

</details>

---

## 💖 Support & Sponsors

Exslr Orbit is free, ad-free, and MIT open-source. If it saves you time every day:

- ⭐ **Star this repository** so more users can discover Exslr Orbit.
- 💬 **Leave a short review** on [Chrome Web Store](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb/reviews), [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh), or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/reviews/).
- ☕ **Sponsor the developer** on [**GitHub Sponsors**](https://github.com/sponsors/Exslr) — public **$10+/month** sponsors and **$25+ one-time** backers (permanent) are automatically featured below.

<div align="center">
  <br />
  <a href="https://github.com/sponsors/Exslr">
    <img src="./docs/assets/sponsors.svg" alt="Exslr Orbit Sponsors & Backers" width="840" />
  </a>
</div>

---

## 📦 Packages & Status

Exslr Orbit uses a **Single-Repo, Dual-Package** architecture. Both extensions share one audited core (`o200k_base` tokenizer, Chat Timeline, `/` Prompt Library, Composer Enhancements, Google Drive sync, and Popup UI) while building into **strictly isolated browser packages** with zero cross-site permissions.

| Extension | Target Site | Context Windows & Redline | Usage Tracking | Drive Folder | Status & Install |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Exslr Orbit - Enhancer for Gemini** (`v1.3.1`) | `gemini.google.com` | `Free 32K` · `Plus 128K` *(75%/90% capacity alert)*<br>`Pro 1M` · `Ultra 1M` *(60% attention redline)* | 5-hour & 7-day rolling windows + multi-account (`/u/0`, `/u/1`, …) | `Exslr Orbit / Gemini` | [Chrome](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb) · [Edge](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) · [Firefox](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/) · [Web Page](https://orbit.exslr.com/gemini) |
| **Exslr Orbit - Enhancer for Grok** (`v1.0.0`) | `grok.com` | `Free 128K` · `SuperGrok 256K` *(75%/90% capacity alert)*<br>`Heavy 2M` *(60% attention redline)* | 7-day **Weekly Pool** & **Auto Pool** (`grok.com/dashboard` cycle) | `Exslr Orbit / Grok` | Ready to build locally (`dist/grok-chrome`, `dist/grok-firefox`) · [Preview](https://orbit.exslr.com/grok) |

### Why Single-Repo Dual-Package?

1. **Zero Cross-Site Permission Creep**: Each store package only requests its own target site (`gemini.google.com` or `grok.com`). Adding Grok never triggers permission-upgrade warnings or auto-disables existing Gemini installs.
2. **Independent Release Velocity**: Frontend changes on `grok.com` ship without blocking or risking stable Gemini store reviews, while bug fixes to shared UI, security guards, and the tokenizer benefit both packages automatically.
3. **One Issue Tracker & Documentation Hub**: Feature requests, bug reports (`gemini` / `grok` labels), bilingual guides, and automated security checks live cleanly in one place.

---

## 📄 License & Disclaimer

Licensed under the [MIT License](./LICENSE).

*Exslr Orbit is an independent, unofficial open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC or xAI Corp. Gemini is a trademark of Google LLC; Grok is a trademark of xAI Corp.*
