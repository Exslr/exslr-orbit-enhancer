<div align="center">

<p>
  <img src="./icons/icon128.png" alt="Exslr Orbit for Gemini" width="76" height="76" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./platforms/grok/icons/icon128.png" alt="Exslr Orbit for Grok" width="76" height="76" />
</p>

# Exslr Orbit

**Two independent, single-site browser extensions built from one open-source local-first core —<br />[Orbit for Gemini](https://orbit.exslr.com/gemini) (`gemini.google.com`) &amp; [Orbit for Grok](https://orbit.exslr.com/grok) (`grok.com`). Crafted to blend naturally into each platform's native UI, with zero cross-site permissions and zero telemetry.**

<p>
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="https://orbit.exslr.com">Website</a> · <a href="https://orbit.exslr.com/docs">Docs</a> · <a href="#-user-guide">User Guide</a> · <a href="./PRIVACY.md">Privacy</a> · <a href="https://github.com/Exslr/exslr-orbit-enhancer/issues/new?template=gemini-bug.md">Gemini Issues</a> · <a href="https://github.com/Exslr/exslr-orbit-enhancer/issues/new?template=grok-bug.md">Grok Issues</a>
</p>

<p>
  <a href="https://github.com/Exslr/exslr-orbit-enhancer/releases">
    <img src="https://img.shields.io/badge/Releases-GitHub-0ea5e9?style=flat-square&logo=github&logoColor=white" alt="GitHub Releases" />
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
  <a href="https://orbit.exslr.com/gemini">
    <img src="https://img.shields.io/badge/Orbit_for_Gemini-v1.4.4-0ea5e9?style=for-the-badge" alt="Exslr Orbit for Gemini" />
  </a>
  &nbsp;
  <a href="https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb">
    <img src="https://img.shields.io/badge/Chrome_Web_Store-Install-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install Orbit for Gemini on Chrome Web Store" />
  </a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh">
    <img src="https://img.shields.io/badge/Microsoft_Edge-Install-0078D7?style=for-the-badge&logo=microsoftedge&logoColor=white" alt="Install Orbit for Gemini on Microsoft Edge Add-ons" />
  </a>
  <a href="https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/">
    <img src="https://img.shields.io/badge/Firefox_Add--ons-Install-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Install Orbit for Gemini on Firefox Add-ons" />
  </a>
</p>

<p>
  <a href="https://orbit.exslr.com/grok">
    <img src="https://img.shields.io/badge/Orbit_for_Grok-v1.0.4-141416?style=for-the-badge" alt="Exslr Orbit for Grok" />
  </a>
  &nbsp;
  <a href="https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj">
    <img src="https://img.shields.io/badge/Chrome_Web_Store-Install-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install Orbit for Grok on Chrome Web Store" />
  </a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde">
    <img src="https://img.shields.io/badge/Microsoft_Edge-Install-0078D7?style=for-the-badge&logo=microsoftedge&logoColor=white" alt="Install Orbit for Grok on Microsoft Edge Add-ons" />
  </a>
  <a href="https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/">
    <img src="https://img.shields.io/badge/Firefox_Add--ons-Install-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Install Orbit for Grok on Firefox Add-ons" />
  </a>
</p>

<sub>Install only what you use — each extension ships in its own isolated store package and never requests permissions for the other site.</sub>

<br /><br />

<table>
  <tr>
    <td align="center" width="50%">
      <a href="https://orbit.exslr.com/gemini"><strong>Exslr Orbit for Gemini</strong></a> (<code>gemini.google.com</code>)<br /><br />
      <img src="./docs/assets/orbit-demo.gif" alt="Exslr Orbit for Gemini walkthrough: Cockpit, Context Meter, Sidebar Folders & Prompt Library, Chat Timeline, and Enhancements" width="430" />
    </td>
    <td align="center" width="50%">
      <a href="https://orbit.exslr.com/grok"><strong>Exslr Orbit for Grok</strong></a> (<code>grok.com</code>)<br /><br />
      <img src="./docs/assets/orbit-grok-demo.gif" alt="Exslr Orbit for Grok walkthrough: Cockpit, Context Meter, Sidebar Folders & Prompt Library, Chat Timeline, and Enhancements" width="430" />
    </td>
  </tr>
</table>

<sub><em>Two isolated single-site extensions sharing one local-first engine — each crafted to blend naturally into its own platform's native UI.</em></sub>

</div>

---

## ✨ Shared Capabilities Across Both Extensions

| Module | What Both Extensions Provide |
| :--- | :--- |
| **Orbital Cockpit Popup** | 3-tab control center (`Cockpit` · `Enhance` · `Settings`) with real-time quota gauges, reset countdowns, account switcher, default model picker, and Reading Width selector. |
| **Live Token & Context Meter** | Local `o200k_base` counting with **Weighted** & **Exact** modes, calibrated local file-size & text-file measurement, per-conversation context memory (auto-pruned after 15 days of inactivity), live Gemini `/agent` transcript counting, and unsent draft count. **60% optimal attention redline** triggers selectively on ultra-long windows (`>= 512K`, i.e. Gemini `1M` and Grok `2M`), while `32K–256K` tiers show clean `75% / 90%` capacity alerts. |
| **Sidebar Local Folders** | Native-aligned local folders inside the left sidebar (`Notebooks ↔ All` on Gemini with drag/drop & `⋮` Batch Archive; below `Projects` on Grok with `⋯` menu & Batch Archive), isolated per account via irreversible local hash buckets, with pinning, centered delete confirmation modal, and smooth navigation. |
| **Prompt Library (`/`)** | Open via the bottom dock pill or by typing `/` in an empty composer, with `#tag` filtering, `{{}}` / `{{hint}}` cursor placeholders, and pinned-first + active-folder prioritization. |
| **Chat Timeline Navigator** | Full `1..N` right-edge timeline with hover previews, smooth jump-to-turn, `↑` jump-to-first, centered `↓` scroll-to-bottom, and one-click local Markdown / Plain Text export. Works across Gemini Chat, Task, and `/agent` workspaces, plus virtual-scroller turn caching on Grok (`plane` renderer). |
| **Zero-Flash Default Model Switcher** | Automatically selects your preferred default model on new chats with one-click `Scan` (plus Thinking Level `Off / Low / Medium / High` on Gemini; auto-filters locked paid models across `Fast / Build / Auto / Expert / Heavy` on Grok). |
| **Gemini Task & Agent Mode Support** | Automatically detects Gemini Chat vs. Task sessions (shifting every on-page widget into Gemini Task's native violet palette as a clear visual cue) and fully supports Gemini **Agent mode (`/agent`)** with bottom usage bars, Prompt Library, sidebar Folders, live context counting, right-edge Chat Timeline, Wide/Max reading mode, Swap Enter, and Smart Paste. |
| **Composer & Cloud / Local Backup** | Smart Paste to `.txt` attachment, Swap `Enter` / `Ctrl+Enter` send (with CJK IME protection), Widescreen Reading Mode (`Standard / Wide / Max`), optional **Google Drive cloud backup** (`Exslr Orbit/Gemini` or `Exslr Orbit/Grok`, 3 rolling snapshots), and offline JSON backup (`<= 2 MiB`). |

---

## 📖 User Guide

### 1. Choose & Install Your Extension

- **Exslr Orbit - Enhancer for Gemini** (`gemini.google.com`): Install directly from the [Chrome Web Store](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb), [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh), or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/), or load `dist/gemini-chrome` / `dist/gemini-firefox` locally.
- **Exslr Orbit - Enhancer for Grok** (`grok.com`): Install directly from the [Chrome Web Store](https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj), [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde), or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/), or load `dist/grok-chrome` / `dist/grok-firefox` locally.
- Pin your installed Orbit icon to the toolbar, open [`https://gemini.google.com`](https://gemini.google.com) or [`https://grok.com`](https://grok.com), and the cockpit widgets activate automatically.

### 2. Keyboard Shortcuts

| Action | Windows / Linux | macOS |
| :--- | :--- | :--- |
| Force inline plain-text paste once (bypass Smart Paste `.txt`) | `Ctrl` + `Shift` + `V` | `⌘` + `⌥` + `Shift` + `V` |
| Send message when **Swap Enter** is enabled | `Ctrl` + `Enter` | `⌘` + `Enter` |
| Open Prompt Library palette (when composer is empty) | `/` | `/` |
| Insert newline when **Swap Enter** is enabled | `Enter` | `Enter` |

### 3. Cloud & Local Data Backup

Open `Settings → Data backup` in the popup to either connect your personal **Google Drive** (stores 3 rolling snapshots in hidden `appDataFolder` plus a readable latest copy inside `Exslr Orbit/Gemini` or `Exslr Orbit/Grok`) or export/import a local JSON snapshot offline.

---

## 🔒 Privacy & Security by Design

| Check | Guarantee |
| :--- | :--- |
| **Declared Permissions** | Only `storage` at install (on Chrome/Edge). Optional `identity` and host access are requested only on manual Refresh or opt-in Google Drive backup. No `tabs`, no `cookies`, no `history`, no `<all_urls>`. |
| **Strict Site Isolation** | **Orbit for Gemini** runs solely on `https://gemini.google.com/*`; **Orbit for Grok** runs solely on `https://grok.com/*`. Installing one grants zero access to the other site. |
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

# Or build a single extension / single browser target
npm run build:gemini
npm run build:grok
node scripts/build.js grok firefox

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
1. Run `npm run build` (or `node scripts/build.js grok firefox`).
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and pick `dist/gemini-firefox/manifest.json` or `dist/grok-firefox/manifest.json`.

---

## 📸 Screenshots (Gemini & Grok Showcases)

<details>
<summary><strong>Exslr Orbit for Gemini — Click to expand full-resolution screenshots (5 views)</strong></summary>

<br />

| 01 · Orbital Cockpit & Default Model | 02 · Live Context & Token Meter |
| :---: | :---: |
| <img src="./docs/assets/en/01-cockpit.png" alt="Gemini Orbital Cockpit" width="420" /> | <img src="./docs/assets/en/02-context-meter.png" alt="Gemini Context Meter" width="420" /> |

| 03 · Sidebar Folders & Prompt Library | 04 · Chat Timeline & Usage Dock |
| :---: | :---: |
| <img src="./docs/assets/en/03-folders-prompts.png" alt="Gemini Sidebar Folders and Prompt Library" width="420" /> | <img src="./docs/assets/en/04-chat-timeline.png" alt="Gemini Chat Timeline and Usage Dock" width="420" /> |

<div align="center">
  <strong>05 · Enhancements &amp; Google Drive / Local Backup</strong><br /><br />
  <img src="./docs/assets/en/05-enhancements-privacy.png" alt="Gemini Enhancements and Google Drive or Local Backup" width="620" />
</div>

</details>

<br />

<details>
<summary><strong>Exslr Orbit for Grok — Click to expand full-resolution screenshots (5 views)</strong></summary>

<br />

| 01 · Orbital Cockpit & Default Model | 02 · Live Context & Token Meter |
| :---: | :---: |
| <img src="./docs/assets/grok/en/01-cockpit.png" alt="Grok Orbital Cockpit" width="420" /> | <img src="./docs/assets/grok/en/02-context-meter.png" alt="Grok Context Meter" width="420" /> |

| 03 · Sidebar Folders & Prompt Library | 04 · Chat Timeline & Usage Dock |
| :---: | :---: |
| <img src="./docs/assets/grok/en/03-folders-prompts.png" alt="Grok Sidebar Folders and Prompt Library" width="420" /> | <img src="./docs/assets/grok/en/04-chat-timeline.png" alt="Grok Chat Timeline and Usage Dock" width="420" /> |

<div align="center">
  <strong>05 · Enhancements &amp; Google Drive / Local Backup</strong><br /><br />
  <img src="./docs/assets/grok/en/05-enhancements-privacy.png" alt="Grok Enhancements and Google Drive or Local Backup" width="620" />
</div>

</details>

---

## 💖 Support & Sponsors

Exslr Orbit is free, ad-free, and MIT open-source. If it saves you time every day:

- ⭐ **Star this repository** so more users can discover both Exslr Orbit extensions.
- 💬 **Leave a short review**:
  - **Orbit for Gemini**: [Chrome Web Store](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb/reviews) · [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) · [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/reviews/)
  - **Orbit for Grok**: [Chrome Web Store](https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj/reviews) · [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde) · [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/reviews/)
- ☕ **Sponsor the developer** on [**GitHub Sponsors**](https://github.com/sponsors/Exslr) — public **$10+/month** sponsors and **$25+ one-time** backers (permanent) are automatically featured below.

<div align="center">
  <br />
  <a href="https://github.com/sponsors/Exslr">
    <img src="./docs/assets/sponsors.svg" alt="Exslr Orbit Sponsors & Backers" width="840" />
  </a>
</div>

---

## 📦 Packages & Why Two Separate Extensions

This repository produces **two completely separate browser extensions** from one shared engine (`o200k_base` tokenizer, Chat Timeline, `/` Prompt Library, Composer Enhancements, Google Drive sync, and Popup UI).

| Extension Package | Target Site | Context Windows & Redline | Usage Tracking | Drive Folder | Distribution |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Exslr Orbit - Enhancer for Gemini** (`v1.4.3`) | `gemini.google.com` | `Free 32K` · `Plus 128K` *(75%/90% capacity alert)*<br>`Pro 1M` · `Ultra 1M` *(60% attention redline)* | 5-hour & 7-day rolling windows + multi-account (`/u/0`, `/u/1`, …) | `Exslr Orbit / Gemini` | [Chrome](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb) · [Edge](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) · [Firefox](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/) · [Web Page](https://orbit.exslr.com/gemini) |
| **Exslr Orbit - Enhancer for Grok** (`v1.0.3`) | `grok.com` | `Free 128K` · `SuperGrok 256K` *(75%/90% capacity alert)*<br>`Heavy 2M` *(60% attention redline)* | 7-day **Weekly Pool** & **Auto Pool** (`grok.com/dashboard` cycle) | `Exslr Orbit / Grok` | [Chrome](https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj) · [Edge](https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde) · [Firefox](https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/) · [Web Page](https://orbit.exslr.com/grok) |

### Why Single-Repo, Two Separate Packages?

1. **Zero Cross-Site Permission Creep**: Each store package declares permissions only for its own website (`gemini.google.com` or `grok.com`). Shipping Grok support never triggers permission-upgrade warnings or auto-disables existing Gemini installs.
2. **Independent Release Velocity**: Each extension ships on its own release tags (`gemini-v*` / `grok-v*`), so frontend changes on `grok.com` can be patched independently without stalling or risking Gemini Web Store reviews, while improvements to shared UI, security tests, and the tokenizer benefit both packages automatically.
3. **One Issue Tracker & Security Gate**: Bug reports (routed cleanly via `gemini` / `grok` issue templates), bilingual docs, and supply-chain checks live in one auditable place.

---

## 📄 License & Disclaimer

Licensed under the [MIT License](./LICENSE).

*Exslr Orbit is an independent, unofficial open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC or xAI Corp. Gemini is a trademark of Google LLC; Grok is a trademark of xAI Corp.*
