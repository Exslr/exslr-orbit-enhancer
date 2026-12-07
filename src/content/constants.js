(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	GC.DOM = Object.freeze({
		// The text box, Gemini's own custom element. Every composer variant seen has it.
		CHAT_INPUT: 'rich-textarea',
		// The rounded input card (a flex row) and the plain block inside it that holds
		// the text field. The usage dock goes last in that block, so the card grows to take it.
		INPUT_AREA: 'input-area-v2',
		INPUT_AREA_BODY: 'input-area-v2 .input-area',
		// The card's container: the fallback, right under the card.
		INPUT_CONTAINER: '.input-area-container',
		// Top-right of every chat: Gemini's own actions (Listen, the conversation menu),
		// fixed to the window. The export button goes beside the menu.
		TOP_BAR: 'top-bar-actions',
		TOP_BAR_RIGHT: 'top-bar-actions .right-section',
		// The chat column. The token chip sits anchored to its top left.
		CHAT_COLUMN: '.main-content',
		// The sidebar's own button, fixed over the column's top left when the
		// sidebar is closed. The chip keeps clear of it.
		SIDE_NAV_BUTTON: '.side-nav-menu-button',
		// Set on a reply's text while it is being written (seen 2026-10-18). It flickers
		// to false for a moment as the reply starts, so its end is debounced.
		BUSY: 'model-response [aria-busy="true"]',
		// The stop button while a reply or thinking pass is still in flight.
		STOP_BUTTON: 'button[aria-label*="Stop" i], button[data-test-id="stop-button"], .stop-icon',
		// The submit / send button inside the composer.
		SEND_BUTTON: 'button.send-button, button[data-test-id="send-button"], .send-button-container button, button[aria-label*="Send" i], button[aria-label*="\u53d1\u9001"]',
		// The model switcher button and its menu options.
		MODEL_PICKER: '[data-test-id="bard-mode-menu-button"], bard-mode-switcher button, .gds-mode-switch-button, .input-area-switch',
		MODE_MENU: 'gem-menu[data-test-id="gem-mode-menu"]',
		MODEL_OPTION: '[data-test-id="bard-mode-option"], [data-test-id^="bard-mode-option"], .bard-mode-list-button, gem-menu[data-test-id="gem-mode-menu"] gem-menu-item, [role="menuitemradio"]',
		MODEL_OPTION_TITLE: '.mode-title, [data-test-id="mode-title"], .bard-mode-title, .gds-title-m, .gds-label-l, .title-and-description > :first-child, .mode-name, h1, h2, h3, h4, .title',
		// Angular CDK overlay host for model menus and popups.
		OVERLAY_CONTAINER: '.cdk-overlay-container',
		// Conversation turn containers and user/model turn elements for the floating chat outline.
		TURN_CONTAINER: '.conversation-container',
		USER_TURN: 'user-query, [data-test-id="user-query"]',
		MODEL_TURN: 'model-response, [data-test-id="model-response"]',
		// The account chip at the bottom of the sidebar. A paid plan adds a tier label
		// ("Pro"); a free account has the chip and no label.
		ACCOUNT_INFO: '.mavatar-user-info',
		TIER_LABEL: '.mavatar-tier-label',
		// Left sidebar structure (verified on Gemini 2026 DOM):
		// bard-sidenav.sidenav-open > ... > infinite-scroller > expandable-section[data-test-id="chats-expandable-section"]
		SIDE_NAV: 'bard-sidenav, side-navigation-content, .sidenav-with-history-container',
		CHATS_SECTION: 'expandable-section[data-test-id="chats-expandable-section"]',
		SIDE_NAV_SCROLLER: 'div[data-test-id="overflow-container"] infinite-scroller, .sidenav-with-history-container infinite-scroller'
	});

	// Context window sizes by Gemini plan (Google's limits page).
	GC.PLAN_WINDOWS = Object.freeze({ FREE: 32000, PLUS: 128000, PRO: 1000000, ULTRA: 1000000 });
	// Weighted context overhead estimates for items Gemini does not expose as plain text.
	GC.IMAGE_TOKEN_ESTIMATE = 1000;
	GC.RICH_DOC_TOKEN_ESTIMATE = 12000;
	GC.TEXT_FILE_TOKEN_ESTIMATE = 4000;
	GC.SYSTEM_BASE_TOKEN_ESTIMATE = 2000;
	GC.TURN_OVERHEAD_TOKEN_ESTIMATE = 120;
	GC.THINKING_OVERHEAD_MULTIPLIER = 2.5;
	GC.THINKING_OVERHEAD_TURN_CAP = 16000;
	// Optimal attention redline (60% of the plan window) for ultra-long web-app contexts (>= 512K).
	GC.CONTEXT_REDLINE_PCT = 60;
	GC.CONTEXT_REDLINE_MIN_WINDOW = 512000;

	GC.hasAttentionRedline = (windowLimit) => (
		typeof windowLimit === 'number' && Number.isFinite(windowLimit) && windowLimit >= GC.CONTEXT_REDLINE_MIN_WINDOW
	);

	if (GC.PLATFORM?.dom && typeof GC.PLATFORM.dom === 'object') {
		GC.DOM = Object.freeze({ ...GC.DOM, ...GC.PLATFORM.dom });
	}
	if (GC.PLATFORM?.planWindows && typeof GC.PLATFORM.planWindows === 'object') {
		GC.PLAN_WINDOWS = Object.freeze({ ...GC.PLATFORM.planWindows });
	}

	GC.planWindow = (plan) => {
		const key = String(plan || '').toUpperCase();
		return Object.prototype.hasOwnProperty.call(GC.PLAN_WINDOWS, key) ? GC.PLAN_WINDOWS[key] : null;
	};

	GC.formatCompactTokens = (n) => {
		const num = Number(n);
		if (!Number.isFinite(num) || num <= 0) return '0';
		if (num >= 1e6) {
			const m = Math.round((num / 1e6) * 10) / 10;
			return `${m}M`;
		}
		if (num >= 1e3) {
			const k = Math.round((num / 1e3) * 10) / 10;
			if (k >= 1000) return `${Math.round((k / 1000) * 10) / 10}M`;
			return `${k}K`;
		}
		return String(Math.round(num));
	};

	/** Format chip token figure: exact comma-separated below 10K, compact K/M from 10,000 up. */
	GC.formatChipTokens = (n) => {
		const num = Number(n);
		if (!Number.isFinite(num) || num <= 0) return '0';
		if (num >= 10000) return GC.formatCompactTokens(num);
		return Math.round(num).toLocaleString();
	};

	GC.SETTINGS_KEY = 'gc:settings';
	GC.KNOWN_MODELS_KEY = 'gc:knownModels';
	GC.KNOWN_THINKING_KEY = 'gc:knownThinkingLevels';
	GC.MODEL_SCAN_KEY = 'gc:modelScan';
	GC.PASTE_PROMPTED_KEY = 'gc:pastePrompted';
	GC.PASTED_TOKENS_KEY = 'gc:pastedFileTokens';
	GC.FOLDERS_KEY = 'gc:folders';
	GC.SNIPPETS_KEY = 'gc:snippets';
	GC.DRIVE_AUTH_KEY = 'gc:driveAuth';
	GC.DRIVE_BACKUP_KEEP = 3;
	GC.BACKUP_SCHEMA = 'exslr-orbit-backup';
	GC.BACKUP_VERSION = 2;
	GC.BACKUP_MAX_BYTES = 2 * 1024 * 1024;
	GC.SUPPORT_NUDGE_KEY = 'gc:supportNudge';
	GC.SUPPORT_NUDGE_DAYS = 7;
	GC.DIAG_KEY = 'gc:diag';
	// One usage reading per signed-in account, `gc:usageSnapshot:1` for `/u/1`.
	GC.SNAPSHOT_KEY = 'gc:usageSnapshot';
	GC.snapshotKey = (account) => `${GC.SNAPSHOT_KEY}:${account}`;
	// The account the popup was last switched to.
	GC.POPUP_ACCOUNT_KEY = 'gc:popupAccount';

	// This file is also loaded by the popup, so what both sides need lives here once.

	// Cross-browser WebExtension namespace: Firefox exposes Promise-native `browser`, Chromium exposes `chrome`.
	GC.extApi = () => {
		try {
			return globalThis.browser || globalThis.chrome || null;
		} catch {
			return null;
		}
	};

	GC.getStorage = () => {
		try {
			return GC.extApi()?.storage?.local || null;
		} catch {
			return null;
		}
	};

	GC.storageGet = async (key) => {
		try {
			return (await GC.getStorage()?.get(key)) || null;
		} catch {
			return null;
		}
	};

	/**
	 * The signed-in email from a Gemini page's inline data (`"oPEP7c":"…"`, beside
	 * `SNlM0e`; seen 2026-10-19). It names the account in the popup's picker and is
	 * kept in extension storage only, never in a report. '' when absent or odd.
	 */
	GC.pageEmail = (text) => {
		const m = String(text || '').match(/"oPEP7c":("(?:[^"\\]|\\.){3,320}")/);
		if (!m) return '';
		try {
			const email = JSON.parse(m[1]);
			return /^[^\s@]{1,64}@[^\s@]{1,255}$/.test(email) ? email : '';
		} catch {
			return '';
		}
	};

	/** The signed-in account a path belongs to: `/u/1/app` is account 1, no prefix is 0. */
	GC.accountFromPath = (pathname) => (String(pathname || '').match(/^\/u\/(\d{1,2})(?:\/|$)/) || [])[1] || '0';

	/**
	 * Usage from the `jSf9Qc` RPC (the one Gemini's own /usage page calls), as
	 * `{ session, weekly }` windows of `{ utilization: 0-100, resets_at: ISO }`, or null.
	 * Shape seen 2026-10-18 on a Pro and a free account alike:
	 * `[2, [[remaining, fractionUsed, kind, [[epochSeconds, nanos]]], ...], false]`,
	 * kind 1 the 5-hour "Current usage" window and kind 2 the weekly one. The
	 * fraction is what Gemini's page shows as "% used". Other kinds (4 exists on
	 * Pro) are not shown on that page and are ignored here.
	 */
	GC.parseUsage = (data) => {
		const list = Array.isArray(data?.[1]) ? data[1] : [];
		const out = { session: null, weekly: null };
		for (const entry of list) {
			if (!Array.isArray(entry)) continue;
			const key = entry[2] === 1 ? 'session' : entry[2] === 2 ? 'weekly' : null;
			const ratio = entry[1];
			// A shape drift that still passed `!= null` once rendered NaN% elsewhere.
			if (!key || typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio < 0 || ratio > 1) continue;
			const seconds = entry[3]?.[0]?.[0];
			const ms = typeof seconds === 'number' ? seconds * 1000 : NaN;
			out[key] = {
				utilization: Math.round(ratio * 1000) / 10,
				resets_at: Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? new Date(ms).toISOString() : null
			};
		}
		return out.session || out.weekly ? out : null;
	};

	/**
	 * The payload of `rpc` in a batchexecute answer, or null. The same reader as the
	 * bridge's `frames()` (which runs in the page world and cannot load this file):
	 * the body is `)]}'` then length-prefixed chunks whose lengths cannot be sliced
	 * by, so the top-level arrays are found by bracket matching. The popup uses it;
	 * `test/bridge.test.js` checks the two agree.
	 */
	GC.batchAnswer = (text, rpc) => {
		const arrays = [];
		let depth = 0;
		let inStr = false;
		let esc = false;
		let start = -1;
		for (let i = 0; i < text.length; i++) {
			const c = text[i];
			if (esc) { esc = false; continue; }
			if (inStr) {
				if (c === '\\') esc = true;
				else if (c === '"') inStr = false;
				continue;
			}
			if (c === '"') inStr = true;
			else if (c === '[') {
				if (depth === 0) start = i;
				depth++;
			} else if (c === ']' && depth > 0 && --depth === 0) {
				try {
					arrays.push(JSON.parse(text.slice(start, i + 1)));
				} catch {
					// one malformed chunk is skipped, not the whole answer
				}
			}
		}
		const hit = arrays.flat().find((e) => Array.isArray(e) && e[0] === 'wrb.fr' && e[1] === rpc);
		if (!hit || typeof hit[2] !== 'string') return null;
		try {
			return JSON.parse(hit[2]);
		} catch {
			return null;
		}
	};

	/**
	 * Has this window's reset already passed? Then its figure is not old but wrong:
	 * the window has rolled over. One rule for the page and the popup.
	 */
	GC.windowEnded = (w) => !!w?.resets_at && Date.parse(w.resets_at) <= Date.now();

	/** A window's nominal length: platform override, or 5 hours / 7 days default. */
	GC.windowLength = (key) => {
		const custom = GC.PLATFORM?.windowLengths?.[key];
		if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) return custom;
		return key === 'weekly' ? GC.CONST.WEEKLY_WINDOW_MS : GC.CONST.SESSION_WINDOW_MS;
	};

	/**
	 * Where the elapsed-time marker goes: how far through its window the clock is,
	 * 0-100, its start inferred as `resets_at - nominal`. null when it cannot be
	 * placed: no reset, a window that has ended, or `tooLong`, a reading with
	 * meaningfully more time left than the window is long, which proves the
	 * nominal length wrong for this account.
	 */
	GC.windowElapsed = (resetMs, key) => {
		const length = GC.windowLength(key);
		const remaining = resetMs - Date.now();
		if (!(remaining > 0)) return null;
		if (remaining > length + GC.CONST.WINDOW_NOMINAL_TOLERANCE_MS) return { tooLong: true };
		return { pct: Math.max(0, Math.min(100, ((length - remaining) / length) * 100)) };
	};

	/** How urgent a limit looks in the popup gauges. */
	GC.usageLevel = (pct) => (pct >= 90 ? 'warn' : pct >= 75 ? 'caution' : '');

	/**
	 * Anti-anxiety urgency tiers for the composer horizontal usage bars:
	 * < 70% calm cyan (inline numbers hidden), 70%–84% amber (expanded), >= 85% red (expanded).
	 */
	GC.dockUsageLevel = (pct) => (pct >= 85 ? 'warn' : pct >= 70 ? 'caution' : '');

	/**
	 * Urgency level for the context window meter:
	 * - Ultra-long windows (>= 512K, or unspecified): 60% optimal attention redline (<45% normal, 45%–59.9% caution, 60%+ warn).
	 * - Small/medium windows (< 512K, e.g. 32K/128K/256K): capacity threshold (<75% normal, 75%–89.9% caution, 90%+ warn).
	 */
	GC.contextLevel = (pct, redlineOrOpts = GC.CONTEXT_REDLINE_PCT || 60) => {
		if (typeof pct !== 'number' || !Number.isFinite(pct) || pct <= 0) return '';
		let windowLimit = null;
		let rawRedline = GC.CONTEXT_REDLINE_PCT || 60;
		if (redlineOrOpts && typeof redlineOrOpts === 'object') {
			windowLimit = typeof redlineOrOpts.windowLimit === 'number' && Number.isFinite(redlineOrOpts.windowLimit)
				? redlineOrOpts.windowLimit
				: null;
			if (typeof redlineOrOpts.redlinePct === 'number') rawRedline = redlineOrOpts.redlinePct;
		} else if (typeof redlineOrOpts === 'number' && Number.isFinite(redlineOrOpts)) {
			if (redlineOrOpts > 100) windowLimit = redlineOrOpts;
			else rawRedline = redlineOrOpts;
		}
		if (typeof windowLimit === 'number' && windowLimit > 0 && !GC.hasAttentionRedline(windowLimit)) {
			if (pct >= 90) return 'warn';
			if (pct >= 75) return 'caution';
			return '';
		}
		const red = typeof rawRedline === 'number' && Number.isFinite(rawRedline) && rawRedline > 0 ? rawRedline : 60;
		if (pct >= red) return 'warn';
		if (pct >= red * 0.75) return 'caution';
		return '';
	};

	/**
	 * The window running now, given a reading whose reset may have passed. Gemini's
	 * windows do not wait for a message to start: they are a fixed grid that rolls
	 * on whether or not you chat. Seen 2026-10-19 on a Pro account: the hourly window
	 * resets every 5 hours on the dot (07:16:50, 02:16:50…), the weekly one on the
	 * same :16:50 grid, and a window 3 minutes old read 0%. So an ended window is
	 * followed at once by the next, empty, ending one length later; that is shown
	 * rather than "unknown", and the next read confirms it.
	 */
	GC.currentWindow = (w, key) => {
		if (!w || !GC.windowEnded(w)) return w;
		const length = GC.windowLength(key);
		const ended = Date.parse(w.resets_at);
		const next = ended + (Math.floor((Date.now() - ended) / length) + 1) * length;
		return { utilization: 0, resets_at: new Date(next).toISOString(), rolled: true };
	};

	// The last few errors the extension swallowed, for bug reports. Plain strings,
	// never page content.
	const recentErrors = [];
	GC.noteError = (where, err) => {
		const message = String(err?.message || err).replace(/(["'`]).*?\1/g, '$1…$1').slice(0, 80);
		const text = `${where}: ${message}`;
		if (recentErrors[recentErrors.length - 1] === text) return;
		recentErrors.push(text);
		if (recentErrors.length > 5) recentErrors.shift();
	};
	GC.recentErrors = () => recentErrors.slice();

	const THINKING_LEVEL_PATTERNS = [
		{ canonical: 'Low', re: /^(?:low|低)(?:$|[\s:·•\-–—])/i },
		{ canonical: 'Medium', re: /^(?:medium|med|中)(?:$|[\s:·•\-–—])/i },
		{ canonical: 'High', re: /^(?:high|高)(?:$|[\s:·•\-–—])/i }
	];

	const TRAILING_THINKING_RE = /^(.+?)\s+(low|medium|high|低|中|高)$/i;

	const GENERIC_OR_HEADER_RE = /^(model|models|choose|choose a model|choose model|select|select model|menu|more|options|settings|switch|switch model|mode|upgrade|learn more|new|beta|default|off|custom|custom\.{0,3}|custom\u2026|thinking level|thinking levels|reasoning level|reasoning effort|effort|思考级别|思考深度|推理深度|选择模型|切换模型|模型|更多|设置|升级|了解更多|默认|关闭|自定义)$/i;

	const SUBTITLE_NOISE_RE = /^(adapts to your needs|everyday help|deeper analysis|code and complex work|fast and efficient|balanced depth|extra thorough|fast all-around help|answers quickly|solves complex problems|advanced math and code|reasoning, math & code|helps with everyday tasks|complex tasks|best for complex tasks|quick answers|根据你的需求自动调整|根据您的需求自动调整|日常协助|日常帮助|深度分析|深入分析|代码与复杂任务|快速高效|快速且高效|均衡深度|平衡深度|极致深入|特别深入|全面深入|快速回答|复杂推理|高级数学和代码)$/i;

	const SENTENCE_NOISE_RE = /\b(?:and|for|with|to|of|the|your|helps?|tasks?|work|depth|analysis|efficient|thorough|everyday|quickly|complex)\b/i;

	const ICON_LIGATURE_RE = /^[a-z]+_[a-z0-9_]+$/;

	/**
	 * Parse a Gemini thinking-level label (EN/ZH), ignoring trailing descriptions
	 * such as "Low Fast and efficient" or "中 均衡深度". Returns `{ canonical, label }` or null.
	 */
	GC.parseThinkingLevel = (raw) => {
		const firstLine = String(raw || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
		const text = firstLine.replace(/\s+/g, ' ').trim();
		if (!text || text.length > 48) return null;
		for (const item of THINKING_LEVEL_PATTERNS) {
			if (item.re.test(text)) {
				const token = text.split(/[\s:·•\-–—]/)[0];
				const label = /^(?:低|中|高)$/.test(token) ? token : item.canonical;
				return { canonical: item.canonical, label };
			}
		}
		return null;
	};

	/** Match two thinking-level labels by canonical level (Low/Medium/High, across EN/ZH). */
	GC.matchThinkingLevel = (candidate, target) => {
		const a = GC.parseThinkingLevel(candidate);
		const b = GC.parseThinkingLevel(target);
		return !!(a && b && a.canonical === b.canonical);
	};

	/**
	 * Split a combined picker label like "4 Hydrogen Medium" into `{ model, thinkingLevel }`.
	 * Standalone model names such as "Thinking" or "3.1 Pro" stay intact.
	 */
	GC.splitModelAndThinking = (raw) => {
		const firstLine = String(raw || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
		const text = firstLine.replace(/\s+/g, ' ').trim();
		if (!text) return { model: '', thinkingLevel: '' };
		const m = text.match(TRAILING_THINKING_RE);
		if (m) {
			const parsed = GC.parseThinkingLevel(m[2]);
			if (parsed && m[1].trim()) {
				return { model: m[1].trim(), thinkingLevel: parsed.canonical };
			}
		}
		return { model: text, thinkingLevel: '' };
	};

	/**
	 * Clean and validate a candidate model name, rejecting thinking levels, section headers,
	 * and Gemini's option subtitles ("Everyday help", "Deeper analysis", "Code and complex work", ...).
	 */
	GC.sanitizeModelName = (raw) => {
		const { model } = GC.splitModelAndThinking(raw);
		const text = model.replace(/\s+/g, ' ').trim();
		if (!text || text.length > 48) return '';
		if (GENERIC_OR_HEADER_RE.test(text)) return '';
		if (SUBTITLE_NOISE_RE.test(text)) return '';
		if (ICON_LIGATURE_RE.test(text)) return '';
		if (GC.parseThinkingLevel(text)) return '';
		if (/[.!?。！？]$/.test(text)) return '';
		const words = text.split(/\s+/);
		if (words.length >= 3 && SENTENCE_NOISE_RE.test(text)) return '';
		if (words.length >= 2 && /^[a-z]/.test(words[0])) return '';
		return text;
	};

	/** Deduplicate and sanitize a list of model names, preferring full versioned names over bare suffixes. */
	GC.cleanModelList = (list) => {
		const out = [];
		const seen = new Set();
		for (const raw of list || []) {
			const name = GC.sanitizeModelName(raw);
			if (!name) continue;
			const key = name.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(name);
		}
		// If both a versioned name (e.g. "4 Hydrogen") and its bare suffix ("Hydrogen") exist,
		// keep only the versioned name so the picker stays clean and unambiguous.
		const lowerSet = out.map((m) => m.toLowerCase());
		return out.filter((name) => {
			const low = name.toLowerCase();
			if (/^\d/.test(low) || low.includes(' ')) return true;
			return !lowerSet.some((other) => other !== low && /^\d+(?:\.\d+)?\s+/.test(other) && other.endsWith(` ${low}`));
		});
	};

	/**
	 * Score how well a model option label matches a saved default model name:
	 * 3 = exact case-insensitive match, 2 = whole-word / prefix match,
	 * 1 = substring match (also covers CJK labels), 0 = no match.
	 */
	GC.matchModelName = (candidate, target) => {
		const a = String(candidate || '').replace(/\s+/g, ' ').trim().toLowerCase();
		const b = String(target || '').replace(/\s+/g, ' ').trim().toLowerCase();
		if (!a || !b) return 0;
		if (a === b) return 3;
		const escaped = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		if (a.startsWith(`${b} `) || a.endsWith(` ${b}`) || new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(a)) return 2;
		// Match an unversioned button label ("Hydrogen") against its versioned menu name ("4 Hydrogen")
		// without ever conflating two explicitly different versions ("2.5 Pro" vs "3.1 Pro").
		const verRe = /^\d+(?:\.\d+)?\s+/;
		const aHasVer = verRe.test(a);
		const bHasVer = verRe.test(b);
		if (aHasVer !== bHasVer) {
			const bareA = a.replace(verRe, '');
			const bareB = b.replace(verRe, '');
			if (bareA && bareA === bareB) return 2;
		}
		if (a.includes(b)) return 1;
		return 0;
	};

	/** Normalize the popup theme preference to 'device', 'light', or 'dark'. */
	GC.normalizePopupTheme = (raw) => (raw === 'light' || raw === 'dark' ? raw : 'device');

	/** Normalize the UI language preference to 'auto', 'en', or 'zh'. */
	GC.normalizeLanguage = (raw) => (raw === 'en' || raw === 'zh' ? raw : 'auto');

	/** Allowed character thresholds for auto-converting long pasted text to a .txt file (0 = off). */
	GC.PASTE_THRESHOLDS = Object.freeze([0, 3000, 5000, 10000]);

	/** Normalize the paste-to-file threshold to one of the supported presets (default 0 = off). */
	GC.normalizePasteThreshold = (raw) => {
		if (raw === undefined || raw === null || raw === '') return 0;
		const n = Number(raw);
		return GC.PASTE_THRESHOLDS.includes(n) ? n : 0;
	};

	/** Normalize the widescreen reading mode preference to 'off', 'wide', or 'full'. */
	GC.normalizeWideMode = (raw) => (raw === 'wide' || raw === 'full' ? raw : 'off');

	/** Normalize context counting mode to 'weighted' (default) or 'exact'. */
	GC.normalizeContextEstimateMode = (raw) => (raw === 'exact' ? 'exact' : 'weighted');

	const CHAT_ID_RE = /^[0-9a-f-]{8,64}$/i;
	const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
	const RELATIVE_CHAT_PATH_RE = /^\/(?:(?:u\/\d{1,2}\/)?(?:app|gem\/[a-zA-Z0-9_-]{1,64})|c)\/[0-9a-f-]{8,64}$/i;

	const BUCKET_KEY_RE = /^(?:default|a_[a-f0-9]{12})$/;

	/** Deterministic privacy-preserving account bucket key (never stores plaintext email). */
	GC.accountBucketKey = (email) => {
		const norm = typeof email === 'string' ? email.trim().toLowerCase() : '';
		if (!norm || !norm.includes('@')) return 'default';
		let h1 = 0x811c9dc5;
		let h2 = 0x9e3779b9;
		for (let i = 0; i < norm.length; i++) {
			const c = norm.charCodeAt(i);
			h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
			h2 = Math.imul(h2 ^ ((c + i) & 0xff), 0x85ebca6b) >>> 0;
		}
		const hex = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
		return `a_${hex.slice(0, 12)}`;
	};

	const sanitizeFolderBucket = (raw) => {
		const out = { collapsedSection: false, showAll: false, folders: [] };
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
		out.collapsedSection = raw.collapsedSection === true;
		out.showAll = raw.showAll === true;
		const list = Array.isArray(raw.folders) ? raw.folders : [];
		const seenFolders = new Set();
		for (const item of list) {
			if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
			const id = typeof item.id === 'string' && SAFE_ID_RE.test(item.id.trim()) ? item.id.trim() : '';
			const name = typeof item.name === 'string' ? item.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
			if (!id || !name || seenFolders.has(id)) continue;
			seenFolders.add(id);
			const chats = [];
			const seenChats = new Set();
			for (const entry of Array.isArray(item.chats) ? item.chats : []) {
				if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
				const cid = typeof entry.id === 'string' && CHAT_ID_RE.test(entry.id.trim()) ? entry.id.trim() : '';
				if (!cid || seenChats.has(cid)) continue;
				seenChats.add(cid);
				const title = typeof entry.title === 'string' ? entry.title.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
				const rawHref = typeof entry.href === 'string' ? entry.href.trim() : '';
				const fallbackPrefix = GC.PLATFORM?.id === 'grok' ? '/c' : '/app';
				const href = RELATIVE_CHAT_PATH_RE.test(rawHref) ? rawHref : `${fallbackPrefix}/${cid}`;
				const addedAt = typeof entry.addedAt === 'number' && Number.isFinite(entry.addedAt) ? entry.addedAt : 0;
				chats.push({ id: cid, title: title || 'Untitled chat', href, addedAt });
				if (chats.length >= 200) break;
			}
			out.folders.push({
				id,
				name,
				pinned: item.pinned === true,
				expanded: item.expanded === true,
				createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0,
				chats
			});
			if (out.folders.length >= 80) break;
		}
		return out;
	};

	/** Sanitize local folders store (`gc:folders`) — metadata and chat ID/title mappings only, never message bodies. */
	GC.sanitizeFoldersStore = (raw) => {
		const base = sanitizeFolderBucket(raw);
		const accounts = {};
		if (raw && typeof raw === 'object' && raw.accounts && typeof raw.accounts === 'object' && !Array.isArray(raw.accounts)) {
			let count = 0;
			for (const [k, v] of Object.entries(raw.accounts)) {
				if (!BUCKET_KEY_RE.test(k)) continue;
				accounts[k] = sanitizeFolderBucket(v);
				count++;
				if (count >= 12) break;
			}
		}
		return Object.keys(accounts).length > 0 ? { ...base, accounts } : base;
	};

	/** Read active account bucket from sanitized folders store (adopts legacy top-level folders on first migration). */
	GC.getFoldersForBucket = (store, bucketKey = 'default') => {
		const clean = GC.sanitizeFoldersStore(store);
		const key = BUCKET_KEY_RE.test(bucketKey) ? bucketKey : 'default';
		if (key === 'default') {
			return { collapsedSection: clean.collapsedSection, showAll: clean.showAll, folders: clean.folders };
		}
		if (clean.accounts && Object.prototype.hasOwnProperty.call(clean.accounts, key)) {
			return clean.accounts[key];
		}
		if (clean.folders.length > 0 && (!clean.accounts || Object.keys(clean.accounts).length === 0)) {
			return { collapsedSection: clean.collapsedSection, showAll: clean.showAll, folders: clean.folders };
		}
		return { collapsedSection: false, showAll: false, folders: [] };
	};

	/** Write active account bucket back into folders store while preserving sibling account buckets. */
	GC.setFoldersForBucket = (store, bucketKey, bucketState) => {
		const clean = GC.sanitizeFoldersStore(store);
		const nextBucket = sanitizeFolderBucket(bucketState);
		const key = BUCKET_KEY_RE.test(bucketKey) ? bucketKey : 'default';
		if (key === 'default') {
			return clean.accounts ? { ...nextBucket, accounts: clean.accounts } : nextBucket;
		}
		const accounts = { ...(clean.accounts || {}), [key]: nextBucket };
		return {
			collapsedSection: false,
			showAll: false,
			folders: [],
			accounts
		};
	};

	/** Count total folders across all account buckets (or legacy flat list). */
	GC.countTotalFolders = (store) => {
		const clean = GC.sanitizeFoldersStore(store);
		if (clean.accounts && Object.keys(clean.accounts).length > 0) {
			return Object.values(clean.accounts).reduce((sum, b) => sum + (b.folders?.length || 0), 0);
		}
		return clean.folders.length;
	};

	/** Sanitize local snippets store (`gc:snippets`). */
	GC.sanitizeSnippetsStore = (raw) => {
		const out = { items: [] };
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
		const list = Array.isArray(raw.items) ? raw.items : [];
		const seen = new Set();
		for (const item of list) {
			if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
			const id = typeof item.id === 'string' && SAFE_ID_RE.test(item.id.trim()) ? item.id.trim() : '';
			const title = typeof item.title === 'string' ? item.title.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
			const body = typeof item.body === 'string' ? item.body.slice(0, 16000) : '';
			if (!id || !title || !body.trim() || seen.has(id)) continue;
			seen.add(id);
			const tags = [];
			const seenTags = new Set();
			for (const rawTag of Array.isArray(item.tags) ? item.tags : []) {
				const tag = typeof rawTag === 'string' ? rawTag.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
				const key = tag.toLowerCase();
				if (!tag || seenTags.has(key)) continue;
				seenTags.add(key);
				tags.push(tag);
				if (tags.length >= 8) break;
			}
			const folderId = typeof item.folderId === 'string' && SAFE_ID_RE.test(item.folderId.trim()) ? item.folderId.trim() : '';
			const folderBindings = {};
			if (item.folderBindings && typeof item.folderBindings === 'object' && !Array.isArray(item.folderBindings)) {
				let bCount = 0;
				for (const [bk, fid] of Object.entries(item.folderBindings)) {
					if (!BUCKET_KEY_RE.test(bk)) continue;
					const cleanFid = typeof fid === 'string' && SAFE_ID_RE.test(fid.trim()) ? fid.trim() : '';
					if (!cleanFid) continue;
					folderBindings[bk] = cleanFid;
					bCount++;
					if (bCount >= 12) break;
				}
			}
			const entry = {
				id,
				title,
				body,
				tags,
				pinned: item.pinned === true,
				folderId,
				updatedAt: typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) ? item.updatedAt : 0
			};
			if (Object.keys(folderBindings).length > 0) entry.folderBindings = folderBindings;
			out.items.push(entry);
			if (out.items.length >= 200) break;
		}
		return out;
	};

	/** Resolve a snippet's folder binding for the active account bucket (backwards compatible with legacy folderId). */
	GC.getSnippetFolderId = (item, bucketKey = 'default') => {
		if (!item || typeof item !== 'object') return '';
		const key = BUCKET_KEY_RE.test(bucketKey) ? bucketKey : 'default';
		if (item.folderBindings && typeof item.folderBindings === 'object') {
			if (Object.prototype.hasOwnProperty.call(item.folderBindings, key)) {
				return item.folderBindings[key] || '';
			}
			if (key !== 'default' && Object.keys(item.folderBindings).length > 0) {
				return '';
			}
		}
		return item.folderId || '';
	};

	/** Update a snippet's folder binding for only the active account bucket without clobbering other accounts. */
	GC.setSnippetFolderId = (item, bucketKey, folderId) => {
		const key = BUCKET_KEY_RE.test(bucketKey) ? bucketKey : 'default';
		const cleanFid = typeof folderId === 'string' && SAFE_ID_RE.test(folderId.trim()) ? folderId.trim() : '';
		if (key === 'default') {
			item.folderId = cleanFid;
			if (item.folderBindings) {
				if (cleanFid) item.folderBindings.default = cleanFid;
				else delete item.folderBindings.default;
			}
			return;
		}
		const bindings = { ...(item.folderBindings || {}) };
		if (cleanFid) bindings[key] = cleanFid;
		else delete bindings[key];
		if (Object.keys(bindings).length > 0) item.folderBindings = bindings;
		else delete item.folderBindings;
		item.folderId = '';
	};

	/** Sanitize a settings object against GC.SETTINGS_DEFAULTS whitelist. */
	GC.sanitizeSettings = (raw) => {
		const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
		const def = GC.SETTINGS_DEFAULTS;
		const bool = (k) => (typeof src[k] === 'boolean' ? src[k] : def[k]);
		const defaultModel = typeof src.defaultModel === 'string' ? src.defaultModel.replace(/\s+/g, ' ').trim().slice(0, 48) : '';
		const parsedThinking = typeof src.defaultThinkingLevel === 'string' && GC.parseThinkingLevel
			? (GC.parseThinkingLevel(src.defaultThinkingLevel)?.canonical || '')
			: '';
		return {
			tokenCounter: bool('tokenCounter'),
			chatOutline: bool('chatOutline'),
			exportButton: bool('exportButton'),
			localFolders: bool('localFolders'),
			snippetLibrary: bool('snippetLibrary'),
			sessionBar: bool('sessionBar'),
			weeklyBar: bool('weeklyBar'),
			usageRefresh: bool('usageRefresh'),
			defaultModel,
			defaultThinkingLevel: parsedThinking,
			popupTheme: GC.normalizePopupTheme(src.popupTheme),
			language: GC.normalizeLanguage(src.language),
			pasteAsFileThreshold: GC.normalizePasteThreshold(src.pasteAsFileThreshold),
			swapEnterToSend: bool('swapEnterToSend'),
			wideMode: GC.normalizeWideMode(src.wideMode),
			contextEstimateMode: GC.normalizeContextEstimateMode(src.contextEstimateMode)
		};
	};

	/** Validate and sanitize a local JSON backup payload before restoring into storage. */
	GC.validateBackupPayload = (text) => {
		if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'empty' };
		const byteLen = typeof TextEncoder === 'function' ? new TextEncoder().encode(text).length : text.length * 2;
		if (byteLen > GC.BACKUP_MAX_BYTES) return { ok: false, error: 'too_large' };
		let parsed;
		try {
			parsed = JSON.parse(text);
		} catch {
			return { ok: false, error: 'invalid_json' };
		}
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'invalid_schema' };
		if (parsed.schema !== GC.BACKUP_SCHEMA || (parsed.version !== 1 && parsed.version !== GC.BACKUP_VERSION)) {
			return { ok: false, error: 'invalid_schema' };
		}
		if (parsed.settings !== undefined && (!parsed.settings || typeof parsed.settings !== 'object' || Array.isArray(parsed.settings))) {
			return { ok: false, error: 'invalid_schema' };
		}
		if (parsed.folders !== undefined && (!parsed.folders || typeof parsed.folders !== 'object' || Array.isArray(parsed.folders))) {
			return { ok: false, error: 'invalid_schema' };
		}
		if (parsed.snippets !== undefined && (!parsed.snippets || typeof parsed.snippets !== 'object' || Array.isArray(parsed.snippets))) {
			return { ok: false, error: 'invalid_schema' };
		}
		return {
			ok: true,
			data: {
				settings: parsed.settings !== undefined ? GC.sanitizeSettings(parsed.settings) : null,
				folders: parsed.folders !== undefined ? GC.sanitizeFoldersStore(parsed.folders) : null,
				snippets: parsed.snippets !== undefined ? GC.sanitizeSnippetsStore(parsed.snippets) : null
			}
		};
	};

	// Every on-page element and preference the popup can configure.
	GC.SETTINGS_DEFAULTS = Object.freeze({
		tokenCounter: true,
		chatOutline: true,
		exportButton: false,
		localFolders: true,
		snippetLibrary: true,
		sessionBar: true,
		weeklyBar: true,
		usageRefresh: true,
		defaultModel: '',
		defaultThinkingLevel: '',
		popupTheme: 'device',
		language: 'auto',
		pasteAsFileThreshold: 0,
		swapEnterToSend: false,
		wideMode: 'off',
		contextEstimateMode: 'weighted'
	});

	GC.CONST = Object.freeze({
		// How long the reply flag must stay down before the reply counts as finished:
		// it drops for a few milliseconds as a reply starts (seen 2026-10-18).
		REPLY_SETTLE_MS: 1200,
		// The reply can be finished on screen a moment before the server returns it.
		REPLY_RETRY_MS: 2000,
		// A chat with no count yet is looked at again this often, this many times.
		EMPTY_REFRESH_MS: 5000,
		EMPTY_REFRESH_MAX: 6,
		// Usage is asked again this often while a tab is visible.
		USAGE_POLL_MS: 5 * 60 * 1000,
		// A usage answer that still carries a window which already ended is asked again.
		USAGE_ROLLOVER_RETRY_MS: 30000,
		// Nominal window lengths. Google's help page "Gemini Apps limits & feature
		// availability" says the limit "refreshes every 5 hours until you reach your
		// weekly limit"; no payload states a duration. Used only to place the
		// elapsed-time marker, which hides itself when a reading contradicts them.
		SESSION_WINDOW_MS: 5 * 60 * 60 * 1000,
		WEEKLY_WINDOW_MS: 7 * 24 * 60 * 60 * 1000,
		// The reset time is the server's clock and Date.now() the browser's; a margin
		// so ordinary skew is not taken as proof the nominal length is wrong.
		WINDOW_NOMINAL_TOLERANCE_MS: 5 * 60 * 1000
	});
})();
