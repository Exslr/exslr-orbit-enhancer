<div align="center">

<img src="./icons/icon128.png" alt="Exslr Orbit 图标" width="88" height="88" />

# Exslr Orbit - Gemini 增强助手

**专为 Google Gemini 打造的效率增强扩展：侧边栏文件夹、`/` 提示词库、实时上下文与额度监控、右侧时间线导航栏、Google Drive 云端备份与输入增强——本地优先、零追踪、MIT 开源。**

<p>
  <a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="https://orbit.exslr.com">官方网站</a> · <a href="#-使用指南">使用指南</a> · <a href="./PRIVACY.md">隐私声明</a> · <a href="https://github.com/Exslr/exslr-orbit-enhancer-for-gemini/issues">问题反馈</a>
</p>

<p>
  <a href="https://github.com/Exslr/exslr-orbit-enhancer-for-gemini/releases/latest">
    <img src="https://img.shields.io/github/v/release/Exslr/exslr-orbit-enhancer-for-gemini?style=flat-square&color=0ea5e9&label=最新版本" alt="最新版本" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/开源协议-MIT-22c55e?style=flat-square" alt="MIT 开源协议" />
  </a>
  <img src="https://img.shields.io/badge/架构-Manifest%20V3-6366f1?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/外部流量-0%20KB-14b8a6?style=flat-square" alt="零遥测上传" />
  <a href="https://github.com/sponsors/Exslr">
    <img src="https://img.shields.io/badge/赞助开发者-GitHub%20Sponsors-ea4aaa?style=flat-square&logo=githubsponsors&logoColor=white" alt="在 GitHub Sponsors 赞助开发者" />
  </a>
</p>

<p>
  <a href="https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb">
    <img src="https://img.shields.io/badge/Chrome_应用商店-立即安装-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="前往 Chrome 应用商店安装" />
  </a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh">
    <img src="https://img.shields.io/badge/Edge_加载项商店-立即安装-0078D7?style=for-the-badge&logo=microsoftedge&logoColor=white" alt="前往 Edge 加载项商店安装" />
  </a>
  <a href="https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/">
    <img src="https://img.shields.io/badge/Firefox_附加组件-立即安装-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="前往 Firefox 附加组件商店安装" />
  </a>
  <a href="https://orbit.exslr.com">
    <img src="https://img.shields.io/badge/Orbit_官网-查看介绍-0f172a?style=for-the-badge&logo=safari&logoColor=38bdf8" alt="访问 orbit.exslr.com" />
  </a>
</p>

<br />

<img src="./docs/assets/orbit-demo-zh.gif" alt="Exslr Orbit 功能演示：控制台、上下文计数、侧边栏文件夹与提示词库、右侧时间线导航栏与增强设置" width="880" />

</div>

---

## ✨ 核心特性

Google Gemini 网页版平时用起来有几个绕不开的痛点：看不到还剩多少额度、新开对话总要重新切模型、长对话翻历史费劲，聊多了也没有顺手的文件夹和提示词库。

**Exslr Orbit** 把这些高频功能直接做进了 `gemini.google.com` 页面里——**本地优先运行、零统计追踪、无第三方服务器、安装仅申请 `storage` 权限**，同时支持按需连接个人 Google Drive 进行云端备份。

| 功能模块 | 实用能力一览 |
| :--- | :--- |
| **控制台弹窗（仪表盘 · 增强 · 设置）** | 一眼查看 5 小时和每周已用额度与重置倒计时，支持多账号独立记录（`/u/0`、`/u/1` 等），首页可直接切换阅读宽度。 |
| **实时上下文与 Token 计数** | 内置本地 `o200k_base` 分词器，支持**加权估算 / 仅可见文本**双模式，精确记录智能粘贴的 `.txt` 词元，自动匹配套餐上限。 |
| **侧边栏本地文件夹** | 直接挂在左侧 `Notebooks` 与 `全部` 之间，多账号下自动独立隔离，支持拖拽归档、`⋮` 批量归档、置顶/重命名、点击无刷新直达，原生删对话时也会自动同步移除。 |
| **提示词库（`/` 快捷唤起）** | 点击底栏左侧「提示词」或在空输入框敲 `/` 即可呼出，支持 `#标签` 筛选、`{{}}` / `{{提示}}` 光标定位，打开文件夹内的对话时自动把关联模板排在置顶下方。 |
| **右侧时间线导航栏** | 完整标出 `1..N` 每一轮对话，支持悬停预览、`↑` 一键直达第 1 轮、底部居中 `↓` 回底，以及一键本地导出 Markdown / 纯文本。 |
| **页面内额度进度条** | 输入框下方精简展示 5 小时与每周额度进度条和重置倒计时，不用反复点开弹窗。 |
| **默认模型与思考深度自动切换** | 新开对话时后台静默切回你常用的模型和思考深度（`关闭` / `低` / `中` / `高`），点一下「扫描」就能同步账号最新可用模型。 |
| **输入增强与云端/本地备份** | 超长粘贴自动转 `.txt` 附件、`Enter` 换行 / `Ctrl+Enter` 发送（兼容中文输入法）、宽屏阅读（`标准 / 宽屏 / 铺满`），支持 **Google Drive 云端备份（保留最近 3 个版本随时恢复）**与单文件本地 JSON 备份。 |

---

## 📖 使用指南

### 1. 快速上手

1. 前往 [Chrome 应用商店](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb)、[Microsoft Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) 或 [Firefox 附加组件商店](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/) 安装 **Exslr Orbit**（同样兼容 Brave、Arc、Opera、Vivaldi 等 Chromium 浏览器）。
2. 将浏览器右上角的 **Exslr Orbit** 图标固定（Pin）到工具栏，方便随时查看额度与切换增强选项。
3. 打开 [`https://gemini.google.com`](https://gemini.google.com)，插件会自动就绪：
   - 左上角显示 **Token 上下文计数**，输入框下方显示 **提示词库入口与额度进度条**，左侧栏挂出 **本地文件夹**；
   - 对话轮次多起来后，页面右侧会出现 **右侧时间线导航栏**；
   - 点击工具栏图标即可打开三标签控制台（`仪表盘` · `增强` · `设置`）。

### 2. 仪表盘：配额追踪与多账号管理

- **5 小时 & 每周配额环**：Orbit 在你正常浏览 Gemini 时同步读取网页自身的配额响应，展示精准已用百分比与本地重置时间。
- **弹窗内主动刷新**：点击弹窗右上角的刷新图标可随时拉取最新额度（首次点击时浏览器可能会请求一次可选的 `gemini.google.com` 弹窗访问授权）。
- **多 Google 账号独立记录**：如果你同时使用 `/u/0`、`/u/1` 等多个账号，Orbit 会按账号独立缓存快照，在弹窗顶部账号切换条中一目了然；超过 30 天未活跃的账号快照会自动清理。

### 3. 默认模型与思考强度自动切换

1. 打开任意 Gemini 标签页，点击工具栏 **Exslr Orbit** 图标，在 `仪表盘` 中找到 **默认模型** 卡片。
2. 点击 **`扫描`** 按钮——Orbit 会自动读取当前标签页里 Gemini 模型选择器中的真实模型名称并同步到列表。
3. 选中你最常用的模型（或选 **`自定义`** 填入特定名称），并按需设定 **思考深度**（`关闭` / `低` / `中` / `高`）。
4. 之后每次开启新对话，Orbit 都会静默切换至目标模型与思考档位，避免页面闪烁或手动重复点选。

### 4. 输入与阅读增强套件（`增强` 标签页）

所有增强开关均支持**即时生效**，调整后立即作用于已打开的 Gemini 页面，无需刷新网页。

- **超长粘贴转 `.txt` 附件（`关闭` / `3千字` / `5千字` / `1万字`）**：
  - **默认关闭**，完全不打扰你原本的粘贴习惯。
  - 当你首次粘贴超过 5,000 字符的超长文本时，页面底部会弹出一次性轻提示，询问是否开启自动转 `.txt` 附件功能。
  - 开启后，粘贴大段日志、源码或长文会自动转为干净的 `.txt` 文件附件，告别输入框卡顿。
  - 偶尔希望单次直接贴入纯文本？使用下方快捷键即可临时绕过。
- **快捷键反转（`Enter` 换行 · `Ctrl+Enter` 发送）**：
  - 开启后，`Enter` 负责自然换行，`Ctrl+Enter`（macOS 为 `⌘+Enter`）负责发送消息，写多段长提示词或贴代码更从容。
  - 完整兼容中文/日文/韩文输入法（IME）组词态以及页面下拉菜单，敲回车选词绝不误发。
- **宽屏阅读模式（`标准` / `宽屏` / `铺满`，位于 `仪表盘` 首页）**：
  - 拓宽 Gemini 对话主栏宽度，让宽表格、代码 Diff 和长代码块完整铺展，同时自动为右侧时间线导航栏留出安全边距，互不遮挡。
- **侧边栏本地文件夹**：
  - 与 Gemini 原生 `Notebooks` 风格一致，等侧边栏就绪后同步挂载在其下方并保持初始置顶。
  - 支持直接拖入侧边栏对话、`⋮` 菜单批量归档历史聊天（弹窗滚到底自动加载更早记录）、置顶/重命名、优先无刷新 SPA 跳转、已删对话轻提示，以及在原生侧边栏删除对话时自动同步从文件夹移除。
- **提示词库（底栏胶囊 / `/` 快捷面板）**：
  - 点击底栏左侧「提示词」胶囊，或在空输入框键入 `/` 即可唤出毛玻璃面板。
  - 支持 `#标签` 筛选、关键词检索、`{{}}` / `{{提示}}` 光标定位与选中；当打开某个文件夹内的对话时，已置顶提示词固定在最上方，下方优先展示关联了该文件夹的提示词。

### 5. 快捷键速查表

| 操作 | Windows / Linux | macOS |
| :--- | :--- | :--- |
| 单次强制纯文本粘贴（临时绕过超长转 `.txt`） | `Ctrl` + `Shift` + `V` | `⌘` + `⌥` + `Shift` + `V` |
| 开启 **快捷键反转** 后发送消息 | `Ctrl` + `Enter` | `⌘` + `Enter` |
| 在空输入框快捷唤出提示词库面板 | `/` | `/` |
| 开启 **快捷键反转** 后插入换行 | `Enter` | `Enter` |

### 6. 右侧时间线导航栏、本地导出与备份（`设置` 标签页）

- **右侧时间线导航栏**：完整展示 `1..N` 轮次节点，鼠标滑过右侧圆点即可预览提问标题，点击直达对应轮次（支持 `↑` 一键向上懒加载直达第 1 轮并可随时取消），搭配底部居中毛玻璃 `↓` 按钮一键回底。
- **本地对话导出**：支持将当前对话一键导出为 **Markdown (`.md`)** 或 **纯文本 (`.txt`)**，直接写入浏览器下载目录，绝不经过任何中转服务器。
- **Google Drive 云端备份与本地 JSON**：在 `设置 → 数据备份` 中可按需连接个人 **Google Drive**，一键上传备份设置、文件夹与提示词库，云端自动保留**最近 3 个历史版本**，恢复时可自由选择任意时间点；也同样支持纯本地 JSON 文件（`≤ 2 MiB`）一键导出与恢复。
- **个性化设置**：支持 **自动 / English / 中文** 语言切换、**跟随设备 / 浅色 / 深色** 主题切换、上下文计数模式切换（**加权估算 / 仅可见文本**），所有页面小组件均可独立开关。

---

## 🔒 隐私与安全承诺

Exslr Orbit 从架构设计上确保 **你的任何对话数据都不会离开本机浏览器**：

| 审计维度 | 具体保障 |
| :--- | :--- |
| **最小权限声明** | Chrome/Edge 安装时仅请求 `storage` 权限；可选权限仅在无 Gemini 标签页点击刷新或主动连接 Google Drive 备份时按需申请。不申请 `tabs`、`cookies`、`history` 或全站权限。 |
| **站点作用域** | 内容脚本严格限定在 `https://gemini.google.com/*`；手动执行 Google Drive 云端备份时仅直连你的个人 Google Drive。 |
| **统计与第三方服务器** | **零遥测、无自建服务器。** 无埋点统计、无错误上报、无远程字体加载。 |
| **离线内置依赖** | `o200k_base` 分词器与弹窗字体均本地打包，并通过 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) 中的 SHA-256 校验值锁定。 |
| **Firefox 隐私声明** | 在清单中明确声明 `data_collection_permissions.required = ["none"]`（零数据收集）。 |
| **代码安全边界** | 发行代码零 `eval`、零 `new Function`、零 `innerHTML`，每次提交均由自动化安全测试套件强制校验。 |

完整本地存储键值清单与安全模型请参阅 [`PRIVACY.md`](./PRIVACY.md) 与 [`SECURITY.md`](./SECURITY.md)。

---

## 🛠️ 本地开发与源码加载

Exslr Orbit **零运行时第三方依赖**，仅在开发与 CI 阶段使用 ESLint。

```bash
# 克隆仓库
git clone https://github.com/Exslr/exslr-orbit-enhancer-for-gemini.git
cd exslr-orbit-enhancer-for-gemini

# 运行全部 10 组自动化测试（bridge / drive / enhancements / packaging / page / parsing / popup / security / sponsors / workflow）
npm test

# 代码规范检查
npm ci --ignore-scripts
npx eslint .
```

### 在 Chrome / Edge / Brave 中加载未打包版本
1. 打开 `chrome://extensions`（或 `edge://extensions`），开启右上角 **开发者模式**。
2. 点击 **加载已解压的扩展程序**，选择本仓库根目录即可。

### 构建并加载 Firefox 版本（128+）
1. 生成 Firefox Manifest V3 清单：
   ```bash
   mkdir -p dist/firefox
   cp -r _locales src icons LICENSE README.md THIRD_PARTY_NOTICES.md PRIVACY.md dist/firefox/
   node scripts/firefox-manifest.js dist/firefox/manifest.json
   ```
2. 打开 `about:debugging#/runtime/this-firefox`，点击 **临时载入附加组件…**，选择 `dist/firefox/manifest.json`。

---

## 📸 界面截图

<details>
<summary><strong>点击展开全部高清功能截图（5 张）</strong></summary>

<br />

| 01 · 控制台与默认模型切换 | 02 · 实时上下文与 Token 计数 |
| :---: | :---: |
| <img src="./docs/assets/zh/01-cockpit.png" alt="控制台与默认模型切换" width="420" /> | <img src="./docs/assets/zh/02-context-meter.png" alt="实时上下文与 Token 计数" width="420" /> |

| 03 · 侧边栏文件夹与提示词库 | 04 · 右侧时间线导航栏与额度底栏 |
| :---: | :---: |
| <img src="./docs/assets/zh/03-folders-prompts.png" alt="侧边栏文件夹与提示词库" width="420" /> | <img src="./docs/assets/zh/04-chat-timeline.png" alt="右侧时间线导航栏与额度底栏" width="420" /> |

<div align="center">
  <strong>05 · 输入增强与 Google Drive / 本地备份</strong><br /><br />
  <img src="./docs/assets/zh/05-enhancements-privacy.png" alt="输入增强与 Google Drive 及本地备份" width="620" />
</div>

</details>

---

## 💖 支持与赞助者

Exslr Orbit 完全免费、无广告、MIT 开源。如果它让你的日常 Gemini 体验更顺手，欢迎以任意方式支持持续维护：

- ⭐ **给仓库点一颗 Star**，让更多 Gemini 用户发现它；
- 💬 **在商店留下一条好评**：[Chrome 应用商店](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb/reviews) · [Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) · [Firefox 附加组件商店](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/reviews/)；
- ☕ **在 [GitHub Sponsors](https://github.com/sponsors/Exslr) 赞助开发者**——公开的 **月度 $10+** 在订赞助者与 **单次 $25+** 赞助者（永久保留）会自动登上下方的致谢墙，展示个人头像或自定义品牌 Logo。

<div align="center">
  <br />
  <a href="https://github.com/sponsors/Exslr">
    <img src="./docs/assets/sponsors.svg" alt="Exslr Orbit 赞助者与支持者" width="840" />
  </a>
</div>

---

## 📄 开源协议与免责声明

本项目基于 [MIT License](./LICENSE) 开源发布。

*Exslr Orbit 为独立的非官方开源项目，与 Google LLC 无任何隶属、背书或赞助关系。Gemini 为 Google LLC 的注册商标。*
