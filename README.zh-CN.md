<div align="center">

<p>
  <img src="./icons/icon128.png" alt="Exslr Orbit for Gemini" width="76" height="76" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./platforms/grok/icons/icon128.png" alt="Exslr Orbit for Grok" width="76" height="76" />
</p>

# Exslr Orbit

**同一套开源本地引擎构建的两款独立单站浏览器扩展——<br />[Orbit for Gemini](https://orbit.exslr.com/gemini)（`gemini.google.com`）与 [Orbit for Grok](https://orbit.exslr.com/grok)（`grok.com`）。尽可能贴合各自原生页面样式与交互直觉，各自独立安装、零跨站权限、零遥测。**

<p>
  <a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="https://orbit.exslr.com">官方网站</a> · <a href="https://orbit.exslr.com/docs">使用文档</a> · <a href="#-使用指南">使用指南</a> · <a href="./PRIVACY.md">隐私声明</a> · <a href="https://github.com/Exslr/exslr-orbit-enhancer/issues/new?template=gemini-bug.md">反馈 Gemini 问题</a> · <a href="https://github.com/Exslr/exslr-orbit-enhancer/issues/new?template=grok-bug.md">反馈 Grok 问题</a>
</p>

<p>
  <a href="https://github.com/Exslr/exslr-orbit-enhancer/releases">
    <img src="https://img.shields.io/badge/%E7%89%88%E6%9C%AC%E5%8F%91%E5%B8%83-GitHub%20Releases-0ea5e9?style=flat-square&logo=github&logoColor=white" alt="GitHub 版本发布" />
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
  <a href="https://orbit.exslr.com/gemini">
    <img src="https://img.shields.io/badge/Gemini_增强扩展-v1.4.4-0ea5e9?style=for-the-badge" alt="Exslr Orbit Gemini 增强扩展" />
  </a>
  &nbsp;
  <a href="https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb">
    <img src="https://img.shields.io/badge/Chrome_应用商店-立即安装-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="前往 Chrome 应用商店安装 Gemini 增强扩展" />
  </a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh">
    <img src="https://img.shields.io/badge/Edge_加载项商店-立即安装-0078D7?style=for-the-badge&logo=microsoftedge&logoColor=white" alt="前往 Edge 加载项商店安装 Gemini 增强扩展" />
  </a>
  <a href="https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/">
    <img src="https://img.shields.io/badge/Firefox_附加组件-立即安装-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="前往 Firefox 附加组件商店安装 Gemini 增强扩展" />
  </a>
</p>

<p>
  <a href="https://orbit.exslr.com/grok">
    <img src="https://img.shields.io/badge/Grok_增强扩展-v1.0.4-141416?style=for-the-badge" alt="Exslr Orbit Grok 增强扩展" />
  </a>
  &nbsp;
  <a href="https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj">
    <img src="https://img.shields.io/badge/Chrome_应用商店-立即安装-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="前往 Chrome 应用商店安装 Grok 增强扩展" />
  </a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde">
    <img src="https://img.shields.io/badge/Edge_加载项商店-立即安装-0078D7?style=for-the-badge&logo=microsoftedge&logoColor=white" alt="前往 Edge 加载项商店安装 Grok 增强扩展" />
  </a>
  <a href="https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/">
    <img src="https://img.shields.io/badge/Firefox_附加组件-立即安装-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="前往 Firefox 附加组件商店安装 Grok 增强扩展" />
  </a>
</p>

<sub>按需分别安装：两款扩展在商店中各自独立上架，绝不向对方站点申请任何权限。</sub>

<br /><br />

<table>
  <tr>
    <td align="center" width="50%">
      <a href="https://orbit.exslr.com/gemini"><strong>Exslr Orbit · Gemini 增强扩展</strong></a>（<code>gemini.google.com</code>）<br /><br />
      <img src="./docs/assets/orbit-demo-zh.gif" alt="Exslr Orbit Gemini 功能演示：控制台、上下文计数、侧边栏文件夹与提示词库、右侧时间线导航栏与增强设置" width="430" />
    </td>
    <td align="center" width="50%">
      <a href="https://orbit.exslr.com/grok"><strong>Exslr Orbit · Grok 增强扩展</strong></a>（<code>grok.com</code>）<br /><br />
      <img src="./docs/assets/orbit-grok-demo-zh.gif" alt="Exslr Orbit Grok 功能演示：控制台、上下文计数、侧边栏文件夹与提示词库、右侧时间线导航栏与增强设置" width="430" />
    </td>
  </tr>
</table>

<sub><em>两款权限隔离的单站扩展共享同一套纯本地引擎，界面与交互均贴合各自平台的原生风格。</em></sub>

</div>

---

## ✨ 双端共享核心功能

| 功能模块 | 两款扩展共同提供的能力 |
| :--- | :--- |
| **三标签控制台弹窗（仪表盘 · 增强 · 设置）** | 集中展示实时用量（Gemini 双圆环 / Grok 7 天周额度池）、重置倒计时、账号切换、默认模型设置与阅读宽度切换。 |
| **实时上下文与 Token 计数** | 内置本地 `o200k_base` 分词器，支持**加权估算 / 仅可见文本**双模式、本机上传文件真实内容与体积测算、对话级上下文记忆（15 天无变化自动清理）、Gemini `/agent` 实时对话计数与草稿计数。仅在 `>= 512K` 的超大窗口（Gemini `1M`、Grok `2M`）启用 **60% 最佳注意力红线**，小中窗口（`32K–256K`）采用 `75% / 90%` 常规容量预警，避免无效焦虑。 |
| **侧边栏本地文件夹** | 贴合原生侧栏结构挂载（Gemini 位于 `Notebooks` 与 `全部` 之间，支持拖拽与 `⋮` 批量归档；Grok 位于 `Projects` 下方，通过 `⋯` 菜单添加与批量归档），按账号不可逆哈希自动隔离空间，支持置顶/重命名、删除前居中二次确认与快捷跳转。 |
| **提示词库（`/` 快捷唤起）** | 点击底栏左侧「提示词」或在空输入框键入 `/` 即可呼出，支持 `#标签` 过滤、`{{}}` / `{{提示}}` 光标定位，以及置顶优先 + 当前对话关联文件夹模板紧随其后。 |
| **右侧时间线导航栏** | 完整标出 `1..N` 每一轮对话，支持悬停预览、`↑` 跳转首轮、`↓` 一键回底与本地导出 Markdown / 纯文本；全面覆盖 Gemini Chat、Task 与 `/agent` 模式，Grok 版针对虚拟滚动（`plane` 渲染器）额外提供滚出视口轮次的内存缓存累加。 |
| **默认模型自动切换** | 新开对话时自动切换常用模型（Gemini 同步支持 `关闭 / 低 / 中 / 高` 思考深度；Grok 在 `Fast / Build / Auto / Expert / Heavy` 间自动过滤未解锁档位），弹窗内点击「扫描」即可从已打开标签页识别最新可用模型。 |
| **原生适配 Gemini Task 与 Agent 模式** | 自动识别 Gemini Chat 与 Task 会话（进入 Task 模式后将全套页面组件同步切为原生蓝紫色系提示），并全面支持 Gemini **Agent 模式（`/agent`）**，完整提供底部额度条、提示词库、侧边栏文件夹、实时上下文计数、右侧时间线、宽屏/铺满模式、回车反转与超长粘贴。 |
| **输入增强与云端/本地备份** | 超长粘贴自动转 `.txt` 附件、`Enter` 换行 / `Ctrl+Enter` 发送（保护中文输入法选词）、宽屏阅读（`标准 / 宽屏 / 铺满`）、可选 **Google Drive 云端备份（`Exslr Orbit / Gemini` 与 `Exslr Orbit / Grok` 独立目录，各保留最近 3 个快照）**，以及离线单文件 JSON 导入导出（`<= 2 MiB`）。 |

---

## 📖 使用指南

### 1. 选择并安装对应扩展

- **Exslr Orbit - Gemini 增强助手**（`gemini.google.com`）：可直接通过 [Chrome 应用商店](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb)、[Microsoft Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) 或 [Firefox 附加组件商店](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/) 安装，也可本地构建 `dist/gemini-chrome` / `dist/gemini-firefox` 加载。
- **Exslr Orbit - Grok 增强助手**（`grok.com`）：可直接通过 [Chrome 应用商店](https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj)、[Microsoft Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde) 或 [Firefox 附加组件商店](https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/) 安装，也可本地构建 `dist/grok-chrome` / `dist/grok-firefox` 加载。
- 将已安装的对应扩展固定到工具栏，打开 [`https://gemini.google.com`](https://gemini.google.com) 或 [`https://grok.com`](https://grok.com) 即可自动生效。

### 2. 常用快捷键

| 操作 | Windows / Linux | macOS |
| :--- | :--- | :--- |
| 强制纯文本粘贴一次（临时跳过超长转 `.txt`） | `Ctrl` + `Shift` + `V` | `⌘` + `⌥` + `Shift` + `V` |
| 开启「调换 Enter 发送」后发送消息 | `Ctrl` + `Enter` | `⌘` + `Enter` |
| 在空输入框呼出提示词库面板 | `/` | `/` |
| 开启「调换 Enter 发送」后换行 | `Enter` | `Enter` |

### 3. 云端与本地数据备份

进入弹窗 `设置 → 数据备份`，既可以按需连接个人 **Google Drive**（在应用隐藏区保留最近 3 份可回滚快照，同时在网盘 `Exslr Orbit / Gemini` 或 `Exslr Orbit / Grok` 目录同步最新一份可读副本），也可以随时离线导出或恢复单个 JSON 备份文件。

---

## 🔒 隐私与安全设计

| 检查项 | 安全承诺 |
| :--- | :--- |
| **最小权限原则** | Chrome/Edge 安装时仅申请 `storage` 权限；`identity` 与站点可选主机权限仅在你手动点击刷新或连接 Google Drive 时按需请求。绝不申请 `tabs`、`cookies`、`history` 或 `<all_urls>`。 |
| **严格站点隔离** | **Gemini 增强扩展**仅注入 `https://gemini.google.com/*`；**Grok 增强扩展**仅注入 `https://grok.com/*`，互不越权访问对方站点。 |
| **零遥测与无后端** | **0 KB 外部统计流量。** 无开发者服务器、无埋点分析、无远程 CDN 字体。 |
| **本地固化依赖** | `o200k_base` 分词器与弹窗字体全部随包本地分发，SHA-256 校验值记录于 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。 |
| **Firefox 零数据声明** | 两个平台生成的 Firefox 清单均声明 `browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`。 |
| **禁止动态执行代码** | 发布代码零 `eval`、零 `new Function`、零 `innerHTML`，由 `security.test.js` 与 `grok-security.test.js` 自动门禁把关。 |

完整存储键值清单与威胁模型请参阅 [`PRIVACY.md`](./PRIVACY.md) 与 [`SECURITY.md`](./SECURITY.md)。

---

## 🛠️ 本地构建与开发

Exslr Orbit 运行时**零第三方依赖**，开发依赖（`eslint`）仅用于代码规范检查。

```bash
# 克隆仓库
git clone https://github.com/Exslr/exslr-orbit-enhancer.git
cd exslr-orbit-enhancer

# 一次构建 4 个相互隔离的浏览器安装包至 dist/
# (dist/gemini-chrome, dist/gemini-firefox, dist/grok-chrome, dist/grok-firefox)
npm run build

# 也可以按平台或单个浏览器分开构建
npm run build:gemini
npm run build:grok
node scripts/build.js grok firefox

# 运行全套自动化测试（Gemini + Grok + 安全审计 + 打包校验）
npm test

# 运行 ESLint 检查
npm ci --ignore-scripts
npx eslint .
```

### 在 Chrome / Edge / Brave 本地加载
1. 运行 `npm run build`（或分别运行 `npm run build:gemini` / `npm run build:grok`）。
2. 打开 `chrome://extensions`（或 `edge://extensions`）并开启 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择 `dist/gemini-chrome` 或 `dist/grok-chrome`。

### 在 Firefox (128+) 本地加载
1. 运行 `npm run build`（或 `node scripts/build.js grok firefox`）。
2. 打开 `about:debugging#/runtime/this-firefox`，点击 **临时载入附加组件…**，选择 `dist/gemini-firefox/manifest.json` 或 `dist/grok-firefox/manifest.json`。

---

## 📸 界面截图（Gemini 与 Grok 双端展示）

<details>
<summary><strong>Exslr Orbit · Gemini 增强扩展 — 点击展开高清功能截图（5 张）</strong></summary>

<br />

| 01 · 控制台驾驶舱与默认模型 | 02 · 实时上下文与 Token 计数 |
| :---: | :---: |
| <img src="./docs/assets/zh/01-cockpit.png" alt="Gemini 控制台驾驶舱" width="420" /> | <img src="./docs/assets/zh/02-context-meter.png" alt="Gemini 上下文与 Token 计数" width="420" /> |

| 03 · 侧边栏文件夹与提示词库 | 04 · 右侧时间线导航栏与底栏进度 |
| :---: | :---: |
| <img src="./docs/assets/zh/03-folders-prompts.png" alt="Gemini 侧边栏文件夹与提示词库" width="420" /> | <img src="./docs/assets/zh/04-chat-timeline.png" alt="Gemini 右侧时间线导航栏" width="420" /> |

<div align="center">
  <strong>05 · 增强开关与 Google Drive / 本地备份</strong><br /><br />
  <img src="./docs/assets/zh/05-enhancements-privacy.png" alt="Gemini 增强设置与备份" width="620" />
</div>

</details>

<br />

<details>
<summary><strong>Exslr Orbit · Grok 增强扩展 — 点击展开高清功能截图（5 张）</strong></summary>

<br />

| 01 · 控制台驾驶舱与默认模型 | 02 · 实时上下文与 Token 计数 |
| :---: | :---: |
| <img src="./docs/assets/grok/zh/01-cockpit.png" alt="Grok 控制台驾驶舱" width="420" /> | <img src="./docs/assets/grok/zh/02-context-meter.png" alt="Grok 上下文与 Token 计数" width="420" /> |

| 03 · 侧边栏文件夹与提示词库 | 04 · 右侧时间线导航栏与底栏进度 |
| :---: | :---: |
| <img src="./docs/assets/grok/zh/03-folders-prompts.png" alt="Grok 侧边栏文件夹与提示词库" width="420" /> | <img src="./docs/assets/grok/zh/04-chat-timeline.png" alt="Grok 右侧时间线导航栏" width="420" /> |

<div align="center">
  <strong>05 · 增强开关与 Google Drive / 本地备份</strong><br /><br />
  <img src="./docs/assets/grok/zh/05-enhancements-privacy.png" alt="Grok 增强设置与备份" width="620" />
</div>

</details>

---

## 💖 支持与赞助

Exslr Orbit 免费、无广告且遵循 MIT 开源协议。如果它每天帮你省下了不少时间：

- ⭐ **给仓库点个 Star**，让更多用户发现这两款独立扩展。
- 💬 **去商店留条评价**：
  - **Gemini 版**：[Chrome 应用商店](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb/reviews) · [Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) · [Firefox 附加组件商店](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/reviews/)
  - **Grok 版**：[Chrome 应用商店](https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj/reviews) · [Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde) · [Firefox 附加组件商店](https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/reviews/)
- ☕ **在 [GitHub Sponsors](https://github.com/sponsors/Exslr) 赞助开发者** —— 公开 **$10+/月** 月度赞助者及 **$25+ 单次**永久支持者会自动展示在下方赞助墙中。

<div align="center">
  <br />
  <a href="https://github.com/sponsors/Exslr">
    <img src="./docs/assets/sponsors.svg" alt="Exslr Orbit 赞助墙" width="840" />
  </a>
</div>

---

## 📦 独立扩展包矩阵与架构说明

本仓库会编译输出**两款相互完全独立的浏览器扩展**——它们在源码层共享同一套经过审计的核心引擎（`o200k_base` 本地分词器、右侧时间线、`/` 提示词库、输入增强、Google Drive 同步与弹窗界面），打包时则裁剪为**权限严格隔离的单站扩展包**。

| 独立扩展包 | 生效站点 | 上下文窗口与红线规则 | 额度追踪方式 | 云盘备份路径 | 获取方式 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Exslr Orbit - Gemini 增强助手** (`v1.4.3`) | `gemini.google.com` | `Free 32K` · `Plus 128K` *（75%/90% 容量提醒）*<br>`Pro 1M` · `Ultra 1M` *（60% 注意力红线）* | 5 小时 & 7 天滚动窗口 + 多账号切换（`/u/0`、`/u/1` 等） | `Exslr Orbit / Gemini` | [Chrome](https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb) · [Edge](https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh) · [Firefox](https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/) · [产品页](https://orbit.exslr.com/gemini) |
| **Exslr Orbit - Grok 增强助手** (`v1.0.3`) | `grok.com` | `Free 128K` · `SuperGrok 256K` *（75%/90% 容量提醒）*<br>`Heavy 2M` *（60% 注意力红线）* | 7 天**共享周额度池** & **Auto 额度池**（对接 `grok.com/dashboard`） | `Exslr Orbit / Grok` | [Chrome](https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj) · [Edge](https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde) · [Firefox](https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/) · [产品页](https://orbit.exslr.com/grok) |

### 为什么采用单仓库双独立扩展包？

1. **彻底规避跨站权限升级警告**：每个商店安装包只声明自己对应的站点权限，引入 Grok 适配绝不会让 Gemini 老用户在自动更新时被浏览器停用或弹出权限变更警告。
2. **双端发版节奏互不连累**：两款扩展使用独立的发布标签（`gemini-v*` / `grok-v*`），`grok.com` 前端迭代快时可单独发版修补，不会卡住稳定的 Gemini 商店审核；而共享层的安全守卫、UI 打磨和 Bug 修复一次改动两边同时受益。
3. **单一 Issue 模板与审计中心**：所有问题反馈（通过 `gemini` / `grok` 模板自动分类打标）、双语使用指南、安全测试与打包脚本都在同一个仓库闭环维护。

---

## 📄 开源协议与免责声明

本项目基于 [MIT License](./LICENSE) 开源。

*Exslr Orbit 为独立非官方开源项目，与 Google LLC 及 xAI Corp 没有任何关联、授权或赞助关系。Gemini 为 Google LLC 的注册商标，Grok 为 xAI Corp 的注册商标。*
