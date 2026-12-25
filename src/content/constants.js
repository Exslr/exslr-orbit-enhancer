(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	GC.DOM = Object.freeze({
		// The text box, Gemini's own custom element. Every composer variant seen has it.
		CHAT_INPUT: 'rich-textarea, [data-test-id="prompt-input"][data-lexical-editor="true"], [data-test-id="prompt-input"]',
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
		SEND_BUTTON: 'button.send-button, button[data-test-id="send-button"], .send-button-container button, button[aria-label*="Send" i], button[aria-label*="\u53d1\u9001"], form button[type="submit"], button[aria-label*="Submit" i]',
		// The model switcher button and its menu options.
		MODEL_PICKER: '[data-test-id="bard-mode-menu-button"], bard-mode-switcher button, .gds-mode-switch-button, .input-area-switch',
		MODE_MENU: 'gem-menu[data-test-id="gem-mode-menu"]',
		MODEL_OPTION: '[data-test-id="bard-mode-option"], [data-test-id^="bard-mode-option"], .bard-mode-list-button, gem-menu[data-test-id="gem-mode-menu"] gem-menu-item, [role="menuitemradio"]',
		MODEL_OPTION_TITLE: '.mode-title, [data-test-id="mode-title"], .bard-mode-title, .gds-title-m, .gds-label-l, .title-and-description > :first-child, .mode-name, h1, h2, h3, h4, .title',
		// Angular CDK overlay host for model menus and popups.
		OVERLAY_CONTAINER: '.cdk-overlay-container',
		// Conversation turn containers and user/model turn elements for the floating chat outline.
		TURN_CONTAINER: '.conversation-container',
		USER_TURN: 'user-query, [data-test-id="user-query"], [data-testid="user-query"]',
		MODEL_TURN: 'model-response, [data-test-id="model-response"], [data-testid="vega-assistant-turn-stack"]',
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
	GC.IMAGE_TOKEN_ESTIMATE = 300;
	GC.RICH_DOC_TOKEN_ESTIMATE = 3000;
	GC.TEXT_FILE_TOKEN_ESTIMATE = 1500;
	GC.ATTACHMENT_ESTIMATE_RANGES = Object.freeze({
		image: Object.freeze({ min: 258, max: 480, step: 10 }),
		richDoc: Object.freeze({ min: 1800, max: 4200, step: 50 }),
		textFile: Object.freeze({ min: 800, max: 2200, step: 50 })
	});
	GC.CONV_CONTEXT_STORE_KEY = 'gc:convContextStore';
	GC.CONV_CONTEXT_TTL_MS = 15 * 24 * 60 * 60 * 1000;
	GC.CONV_CONTEXT_MAX_ENTRIES = 300;
	GC.SYSTEM_BASE_TOKEN_ESTIMATE = 2000;
	GC.TURN_OVERHEAD_TOKEN_ESTIMATE = 120;
	GC.THINKING_OVERHEAD_MULTIPLIER = 2.5;
	GC.THINKING_OVERHEAD_TURN_CAP = 16000;
	// Optimal attention redline (60% of the plan window) for ultra-long web-app contexts (>= 512K).
	GC.CONTEXT_REDLINE_PCT = 60;
	GC.CONTEXT_REDLINE_MIN_WINDOW = 512000;

	GC.isAgentPath = (pathname) => /^\/(?:u\/\d{1,2}\/)?agent(?:\/|$)/i.test(String(pathname || '').trim());

	GC.estimateAttachmentTokensFromSize = (kind, byteSize) => {
		const size = typeof byteSize === 'number' && Number.isFinite(byteSize) ? byteSize : 0;
		const round10 = (v) => Math.round(v / 10) * 10;
		const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
		if (kind === 'image') {
			if (size <= 0) return GC.IMAGE_TOKEN_ESTIMATE;
			if (size <= 153600) return 258;
			if (size <= 614400) return 320;
			if (size <= 2097152) return 450;
			return 600;
		}
		if (kind === 'richDoc') {
			if (size <= 0) return GC.RICH_DOC_TOKEN_ESTIMATE;
			const kb = size / 1024;
			if (kb <= 50) return round10(clamp(800 + kb * 16, 800, 1600));
			if (kb <= 500) return round10(1600 + (kb - 50) * 6.5);
			if (kb <= 2048) return round10(4525 + (kb - 500) * 3.0);
			return round10(Math.min(12000, 9170 + (kb - 2048) * 0.5));
		}
		if (size <= 0) return GC.TEXT_FILE_TOKEN_ESTIMATE;
		return round10(clamp(Math.round(size / 3.8), 200, 12000));
	};

	GC.rollAttachmentEstimate = (kind, rng = Math.random) => {
		const range = GC.ATTACHMENT_ESTIMATE_RANGES[kind] || GC.ATTACHMENT_ESTIMATE_RANGES.textFile;
		const step = range.step || 10;
		const steps = Math.max(0, Math.floor((range.max - range.min) / step));
		let raw = 0.5;
		try {
			const val = typeof rng === 'function' ? Number(rng()) : Math.random();
			if (Number.isFinite(val)) raw = Math.max(0, Math.min(0.999999, val));
		} catch {
			raw = 0.5;
		}
		const rolled = range.min + Math.floor(raw * (steps + 1)) * step;
		return Math.max(range.min, Math.min(range.max, rolled));
	};

	GC.createConvContextStore = ({
		storageKey = GC.CONV_CONTEXT_STORE_KEY,
		ttlMs = GC.CONV_CONTEXT_TTL_MS,
		maxEntries = GC.CONV_CONTEXT_MAX_ENTRIES
	} = {}) => {
		const PENDING_TTL_MS = 24 * 60 * 60 * 1000;
		const MAX_PENDING = 120;
		const hasOwn = (obj, k) => Boolean(obj && Object.prototype.hasOwnProperty.call(obj, k));
		const state = {
			convs: {},
			pendingUploads: {}
		};
		let loaded = false;
		let loadPromise = null;

		const persist = () => {
			const storage = GC.getStorage?.();
			if (!storage || !storageKey) return;
			try {
				Promise.resolve(storage.set({
					[storageKey]: {
						v: 1,
						convs: state.convs,
						pendingUploads: state.pendingUploads
					}
				})).catch(() => {});
			} catch {
				// Ignore storage write errors.
			}
		};

		const prune = (now = Date.now()) => {
			let pruned = false;
			for (const id of Object.keys(state.convs)) {
				const entry = state.convs[id];
				if (!entry || typeof entry !== 'object' || typeof entry.changedAt !== 'number' || !Number.isFinite(entry.changedAt) || (now - entry.changedAt) >= ttlMs) {
					delete state.convs[id];
					pruned = true;
				}
			}
			const ids = Object.keys(state.convs);
			if (ids.length > maxEntries) {
				ids.sort((left, right) => (state.convs[left]?.changedAt || 0) - (state.convs[right]?.changedAt || 0));
				const dropCount = ids.length - maxEntries;
				for (let i = 0; i < dropCount; i++) {
					delete state.convs[ids[i]];
					pruned = true;
				}
			}
			for (const name of Object.keys(state.pendingUploads)) {
				const rec = state.pendingUploads[name];
				if (!rec || typeof rec !== 'object' || typeof rec.ts !== 'number' || (now - rec.ts) >= PENDING_TTL_MS) {
					delete state.pendingUploads[name];
					pruned = true;
				}
			}
			const pNames = Object.keys(state.pendingUploads);
			if (pNames.length > MAX_PENDING) {
				pNames.sort((left, right) => (state.pendingUploads[left]?.ts || 0) - (state.pendingUploads[right]?.ts || 0));
				const dropP = pNames.length - MAX_PENDING;
				for (let i = 0; i < dropP; i++) {
					delete state.pendingUploads[pNames[i]];
					pruned = true;
				}
			}
			return pruned;
		};

		const sanitizeFilesMap = (rawFiles) => {
			const out = {};
			if (!rawFiles || typeof rawFiles !== 'object' || Array.isArray(rawFiles)) return out;
			for (const [k, v] of Object.entries(rawFiles)) {
				const key = String(k || '').trim().slice(0, 200);
				if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype' || !v || typeof v !== 'object') continue;
				const tokens = typeof v.tokens === 'number' && Number.isFinite(v.tokens) && v.tokens > 0 ? Math.round(v.tokens) : 0;
				if (!tokens) continue;
				out[key] = { tokens, exact: v.exact === true };
			}
			return out;
		};

		const buildSignature = (snapshot, lockedFiles) => {
			const filesSig = Object.keys(lockedFiles || {}).sort()
				.map((k) => `${k}:${lockedFiles[k].tokens}:${lockedFiles[k].exact ? 1 : 0}`)
				.join('|');
			return JSON.stringify({
				t: snapshot.totalTokens || 0,
				w: snapshot.weightedTotalTokens || 0,
				n: snapshot.turns || 0,
				tr: snapshot.truncated === true,
				b: snapshot.breakdown || null,
				a: snapshot.attachments || null,
				m: snapshot.models || [],
				lm: snapshot.latestModel || '',
				f: filesSig
			});
		};

		const load = async (now = Date.now()) => {
			if (loaded) {
				if (prune(now)) persist();
				return;
			}
			if (loadPromise) return loadPromise;
			loadPromise = (async () => {
				if (!storageKey || typeof GC.storageGet !== 'function') {
					loaded = true;
					return;
				}
				const raw = (await GC.storageGet(storageKey))?.[storageKey];
				if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
					if (raw.convs && typeof raw.convs === 'object' && !Array.isArray(raw.convs)) {
						for (const [id, entry] of Object.entries(raw.convs)) {
							const cid = String(id || '').trim();
							if (!cid || cid === '__proto__' || cid === 'constructor' || cid === 'prototype') continue;
							if (!entry || typeof entry !== 'object' || typeof entry.changedAt !== 'number') continue;
							if (!entry.snapshot || typeof entry.snapshot !== 'object') continue;
							if (!hasOwn(state.convs, cid)) {
								state.convs[cid] = {
									changedAt: entry.changedAt,
									signature: typeof entry.signature === 'string' ? entry.signature : '',
									files: sanitizeFilesMap(entry.files),
									snapshot: entry.snapshot
								};
							}
						}
					}
					if (raw.pendingUploads && typeof raw.pendingUploads === 'object' && !Array.isArray(raw.pendingUploads)) {
						for (const [name, rec] of Object.entries(raw.pendingUploads)) {
							const clean = String(name || '').trim();
							if (!clean || clean === '__proto__' || clean === 'constructor' || clean === 'prototype') continue;
							const tokens = typeof rec?.tokens === 'number' && Number.isFinite(rec.tokens) && rec.tokens > 0 ? Math.round(rec.tokens) : 0;
							const ts = typeof rec?.ts === 'number' && Number.isFinite(rec.ts) ? rec.ts : 0;
							if (!tokens || !ts || hasOwn(state.pendingUploads, clean)) continue;
							state.pendingUploads[clean] = {
								tokens,
								exact: rec.exact === true,
								kind: rec.kind === 'image' || rec.kind === 'richDoc' ? rec.kind : 'textFile',
								ts
							};
						}
					}
				}
				loaded = true;
				if (prune(now)) persist();
			})().finally(() => {
				loadPromise = null;
			});
			return loadPromise;
		};

		const recordPendingUpload = (filename, { tokens, exact = false, kind = 'textFile', now = Date.now() } = {}) => {
			const clean = String(filename || '').trim();
			const count = typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? Math.round(tokens) : 0;
			if (!clean || clean === '__proto__' || clean === 'constructor' || clean === 'prototype' || !count) return;
			state.pendingUploads[clean] = {
				tokens: count,
				exact: exact === true,
				kind: kind === 'image' || kind === 'richDoc' ? kind : 'textFile',
				ts: now
			};
			prune(now);
			persist();
		};

		const removePendingUpload = (filename) => {
			const clean = String(filename || '').trim();
			if (!clean || !hasOwn(state.pendingUploads, clean)) return;
			delete state.pendingUploads[clean];
			persist();
		};

		const getPendingUpload = (filename, now = Date.now()) => {
			const clean = String(filename || '').trim();
			if (!clean || !hasOwn(state.pendingUploads, clean)) return null;
			const rec = state.pendingUploads[clean];
			if ((now - rec.ts) >= PENDING_TTL_MS) {
				delete state.pendingUploads[clean];
				return null;
			}
			return { tokens: rec.tokens, exact: rec.exact === true, kind: rec.kind };
		};

		const getValidEntry = (convId, now = Date.now()) => {
			const cid = String(convId || '').trim();
			if (!cid || !hasOwn(state.convs, cid)) return null;
			const entry = state.convs[cid];
			if ((now - entry.changedAt) >= ttlMs) {
				delete state.convs[cid];
				persist();
				return null;
			}
			return entry;
		};

		const getLockedFiles = (convId, now = Date.now()) => {
			const entry = getValidEntry(convId, now);
			return entry ? entry.files : null;
		};

		const getSnapshot = (convId, now = Date.now()) => {
			const entry = getValidEntry(convId, now);
			return entry ? entry.snapshot : null;
		};

		const saveConversation = (convId, snapshot, lockedFiles = {}, now = Date.now()) => {
			const cid = String(convId || '').trim();
			if (!cid || cid === '__proto__' || cid === 'constructor' || cid === 'prototype') return false;
			if (!snapshot || typeof snapshot !== 'object' || !(snapshot.turns > 0)) return false;
			const cleanFiles = sanitizeFilesMap(lockedFiles);
			const cleanSnapshot = {
				totalTokens: snapshot.totalTokens || 0,
				weightedTotalTokens: snapshot.weightedTotalTokens || 0,
				turns: snapshot.turns || 0,
				truncated: snapshot.truncated === true,
				breakdown: snapshot.breakdown || null,
				attachments: snapshot.attachments || null,
				models: Array.isArray(snapshot.models) ? snapshot.models : [],
				latestModel: snapshot.latestModel || ''
			};
			const sig = buildSignature(cleanSnapshot, cleanFiles);
			const existing = hasOwn(state.convs, cid) ? state.convs[cid] : null;
			if (existing && (now - existing.changedAt) < ttlMs && existing.signature === sig) {
				return false;
			}
			state.convs[cid] = {
				changedAt: now,
				signature: sig,
				files: cleanFiles,
				snapshot: cleanSnapshot
			};
			prune(now);
			persist();
			return true;
		};

		return {
			load,
			prune,
			recordPendingUpload,
			removePendingUpload,
			getPendingUpload,
			getLockedFiles,
			getSnapshot,
			saveConversation,
			_readRawState: () => state
		};
	};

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
	GC.LAST_SEEN_VERSION_KEY = 'gc:lastSeenVersion';
	GC.DOCS_CHANGELOG_URL = GC.PLATFORM?.docsChangelogUrl || 'https://orbit.exslr.com/docs#changelog';
	GC.DIAG_KEY = 'gc:diag';

	const GEMINI_RELEASE_NOTES = Object.freeze([
		Object.freeze({
			version: '1.4.5',
			date: '2026-12',
			en: Object.freeze({
				title: 'Cleaner Agent Mode Workspace',
				items: Object.freeze([
					'Removed the top-left Context Window pill and background token caching on Gemini Agent (/agent) pages so inaccurate visible-text counts never clutter Agent sessions.',
					'Kept local Markdown / TXT conversation export, right-edge Chat Timeline, Wide/Max reading width, Prompt Library, usage bars, and sidebar Folders fully available in Agent mode.'
				])
			}),
			zh: Object.freeze({
				title: '\u7cbe\u7b80 Agent \u6a21\u5f0f\u5de5\u4f5c\u533a',
				items: Object.freeze([
					'\u5728 Gemini Agent\uff08/agent\uff09\u9875\u9762\u79fb\u9664\u5de6\u4e0a\u89d2\u4e0a\u4e0b\u6587\u7a97\u53e3\u80f6\u56ca\u4e0e\u540e\u53f0\u8bcd\u5143\u7f13\u5b58\uff0c\u907f\u514d\u56e0\u5927\u91cf\u540e\u53f0\u5de5\u5177\u8c03\u7528\u5bfc\u81f4\u53ef\u89c1\u6587\u672c\u4f30\u7b97\u504f\u79bb\u5b9e\u9645\u3002',
					'\u5b8c\u6574\u4fdd\u7559 Agent \u6a21\u5f0f\u4e0b\u7684\u672c\u5730 Markdown / \u7eaf\u6587\u672c\u5bfc\u51fa\u3001\u53f3\u4fa7\u65f6\u95f4\u7ebf\u3001\u5bbd\u5c4f/\u94fa\u6ee1\u9605\u8bfb\u3001\u63d0\u793a\u8bcd\u5e93\u3001\u989d\u5ea6\u5e95\u680f\u4e0e\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.4.4',
			date: '2026-12',
			en: Object.freeze({
				title: 'Agent Mode Support, Folder Delete Guard & Per-Chat Context Memory',
				items: Object.freeze([
					'Added full Gemini Agent mode (/agent) support: usage dock, Prompt Library, sidebar Folders, live context counting, right-edge Chat Timeline, Wide/Max reading width, Swap Enter, and Smart Paste.',
					'Added a confirmation modal before deleting local sidebar folders so archived links are never lost to a misclick.',
					'Calibrated attachment token estimates using real local file measurements and per-conversation memory with automatic 15-day cleanup for inactive chats.'
				])
			}),
			zh: Object.freeze({
				title: '\u9002\u914d Agent \u6a21\u5f0f\u3001\u6587\u4ef6\u5939\u5220\u9664\u786e\u8ba4\u4e0e\u5bf9\u8bdd\u7ea7\u4e0a\u4e0b\u6587\u8bb0\u5fc6',
				items: Object.freeze([
					'\u5168\u9762\u9002\u914d Gemini Agent \u6a21\u5f0f\uff08/agent\uff09\uff0c\u652f\u6301\u5e95\u90e8\u989d\u5ea6\u6761\u3001\u63d0\u793a\u8bcd\u5e93\u3001\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u3001\u5b9e\u65f6\u4e0a\u4e0b\u6587\u8ba1\u6570\u3001\u53f3\u4fa7\u65f6\u95f4\u7ebf\u3001\u5bbd\u5c4f/\u94fa\u6ee1\u6a21\u5f0f\u3001\u56de\u8f66\u53cd\u8f6c\u4e0e\u8d85\u957f\u7c98\u8d34\u3002',
					'\u5220\u9664\u4fa7\u8fb9\u680f\u672c\u5730\u6587\u4ef6\u5939\u524d\u65b0\u589e\u5c45\u4e2d\u786e\u8ba4\u5f39\u7a97\uff0c\u6e05\u6670\u63d0\u793a\u5f52\u6863\u6761\u6570\u4e14\u4e0d\u5f71\u54cd\u539f\u59cb\u5bf9\u8bdd\uff0c\u5f7b\u5e95\u907f\u514d\u8bef\u5220\u3002',
					'\u91cd\u6784\u9644\u4ef6\u8bcd\u5143\u9884\u4f30\u5e76\u65b0\u589e\u5bf9\u8bdd\u7ea7\u4e0a\u4e0b\u6587\u8bb0\u5fc6\uff1a\u672c\u673a\u4e0a\u4f20\u6587\u4ef6\u6309\u771f\u5b9e\u5185\u5bb9\u6216\u4f53\u79ef\u6d4b\u7b97\uff0c\u672a\u6d4b\u7b97\u65e7\u9644\u4ef6\u5728\u5408\u7406\u533a\u95f4\u5185\u9501\u5b9a\uff0c\u4e14 15 \u5929\u65e0\u53d8\u5316\u7684\u5bf9\u8bdd\u8bb0\u5f55\u81ea\u52a8\u6e05\u7406\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.4.3',
			date: '2026-12',
			en: Object.freeze({
				title: 'Sidebar Folder Font Alignment',
				items: Object.freeze([
					'Restored Google Sans Flex font rendering on sidebar Folders so folder and archived chat names match Gemini\'s native Notebooks list.',
					'Updated the Firefox Add-ons package identifier for clean Firefox installation and updates.'
				])
			}),
			zh: Object.freeze({
				title: '\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u5b57\u4f53\u5bf9\u9f50\u4fee\u590d',
				items: Object.freeze([
					'\u6062\u590d\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u7684 Google Sans Flex \u5b57\u4f53\u6e32\u67d3\uff0c\u4f7f\u6587\u4ef6\u5939\u4e0e\u5f52\u6863\u5bf9\u8bdd\u6587\u5b57\u4e0e Gemini \u539f\u751f Notebooks \u5217\u8868\u5b8c\u5168\u4e00\u81f4\u3002',
					'\u66f4\u65b0 Firefox \u6269\u5c55\u5305\u6807\u8bc6\uff0c\u4fdd\u969c Firefox \u6e20\u9053\u987a\u5229\u5b89\u88c5\u4e0e\u540e\u7eed\u66f4\u65b0\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.4.2',
			date: '2026-12',
			en: Object.freeze({
				title: 'Sidebar Folder Alignment, Release Notes & Drive Auth Polish',
				items: Object.freeze([
					'Refined sidebar Folders typography, row height, and seamless pill spacing to match Gemini\'s native Notebooks list.',
					'Added current version display and a centered What\'s New history modal at the bottom of Settings (with a one-time summary on first open after upgrading).',
					'Updated the Google Drive authorization page to Exslr Orbit\'s cyan-blue-violet theme, scoped fallback reads strictly to "Exslr Orbit / Gemini", and fixed Chinese display on the auth page.'
				])
			}),
			zh: Object.freeze({
				title: '\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u5bf9\u9f50\u3001\u66f4\u65b0\u5f39\u7a97\u4e0e\u4e91\u76d8\u6388\u6743\u4f18\u5316',
				items: Object.freeze([
					'\u7cbe\u7ec6\u5bf9\u9f50\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u7684\u884c\u9ad8\u3001\u5b57\u53f7\u4e0e\u96f6\u95f4\u9699\u80f6\u56ca\u6837\u5f0f\uff0c\u4e0e Gemini \u539f\u751f Notebooks \u5217\u8868\u4fdd\u6301\u4e00\u81f4\u3002',
					'\u8bbe\u7f6e\u9875\u5e95\u90e8\u65b0\u589e\u5f53\u524d\u7248\u672c\u53f7\u4e0e\u6b63\u4e2d\u7248\u672c\u66f4\u65b0\u5f39\u7a97\uff0c\u5347\u7ea7\u540e\u9996\u6b21\u6253\u5f00\u6269\u5c55\u5c06\u81ea\u52a8\u5c55\u793a\u5f53\u671f\u4eae\u70b9\u3002',
					'\u5c06 Google Drive \u6388\u6743\u8fde\u63a5\u9875\u5347\u7ea7\u4e3a Orbit \u4e3b\u9875\u9752\u84dd\u7d2b\u4e09\u8272\u4e3b\u9898\uff0c\u4e25\u683c\u9650\u5b9a\u515c\u5e95\u8bfb\u53d6\u5728\u300cExslr Orbit / Gemini\u300d\u76ee\u5f55\u5e76\u4fee\u590d\u6388\u6743\u9875\u4e2d\u6587\u663e\u793a\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.4.1',
			date: '2026-12',
			en: Object.freeze({
				title: 'Multi-Model Breakdown & Task Context Note',
				items: Object.freeze([
					'Context Window now lists every model used in the current chat sorted by turns, with thinking depth shown inline (e.g. 4 Neon \u00b7 Medium \u00b7 3 turns).',
					'Added a clear Task-mode note in the Context Window popover explaining that background agent steps and server-side compaction cannot be measured from the page.'
				])
			}),
			zh: Object.freeze({
				title: '\u591a\u6a21\u578b\u8f6e\u6b21\u7edf\u8ba1\u4e0e Task \u6a21\u5f0f\u8bf4\u660e',
				items: Object.freeze([
					'\u4e0a\u4e0b\u6587\u7a97\u53e3\u660e\u7ec6\u6539\u4e3a\u6309\u5bf9\u8bdd\u8f6e\u6b21\u5c55\u793a\u672c\u5bf9\u8bdd\u4f7f\u7528\u8fc7\u7684\u5168\u90e8\u6a21\u578b\uff0c\u5e76\u5c06\u601d\u8003\u6df1\u5ea6\u76f4\u63a5\u5e76\u5165\u6a21\u578b\u6807\u7b7e\uff08\u5982 4 Neon \u00b7 Medium \u00b7 3 \u8f6e\uff09\u3002',
					'Task \u6a21\u5f0f\u4e0b\u5728\u4e0a\u4e0b\u6587\u5f39\u7a97\u4e2d\u8865\u5145\u900f\u660e\u63d0\u793a\uff0c\u8bf4\u660e\u540e\u53f0\u4ee3\u7406\u6b65\u9aa4\u4e0e\u4e0a\u4e0b\u6587\u538b\u7f29\u65e0\u6cd5\u5728\u7f51\u9875\u7aef\u7cbe\u786e\u7edf\u8ba1\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.4.0',
			date: '2026-12',
			en: Object.freeze({
				title: 'Native Gemini Task Mode Violet Theme',
				items: Object.freeze([
					'Automatically detects Chat vs. Task sessions across both new blank threads and ongoing conversations in any UI language.',
					'Switches all on-page widgets (Prompts pill, usage bars, Context Meter, Chat Timeline, and active folder highlight) to Gemini Task\'s native violet accent in light and dark themes.'
				])
			}),
			zh: Object.freeze({
				title: '\u9002\u914d Gemini Task \u6a21\u5f0f\u7d2b\u8272\u4e3b\u9898',
				items: Object.freeze([
					'\u81ea\u52a8\u8bc6\u522b Chat \u4e0e Task \u4f1a\u8bdd\uff08\u8986\u76d6\u65b0\u5efa\u7a7a\u767d\u9875\u4e0e\u8fdb\u884c\u4e2d\u7684\u5bf9\u8bdd\uff09\uff0c\u4e0d\u4f9d\u8d56\u754c\u9762\u8bed\u8a00\u3002',
					'Task \u6a21\u5f0f\u4e0b\u6240\u6709\u9875\u5185\u7ec4\u4ef6\uff08\u63d0\u793a\u8bcd\u6309\u94ae\u3001\u989d\u5ea6\u6761\u3001\u4e0a\u4e0b\u6587\u4eea\u8868\u3001\u65f6\u95f4\u7ebf\u4e0e\u6587\u4ef6\u5939\u9009\u4e2d\u6001\uff09\u81ea\u52a8\u5207\u6362\u4e3a\u539f\u751f\u540c\u8272\u7cfb\u7d2b\u8272\uff0c\u6d45\u6df1\u8272\u5747\u5df2\u9002\u914d\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.3.2',
			date: '2026-12',
			en: Object.freeze({
				title: 'Sidebar Folders Polish',
				items: Object.freeze([
					'Polished the sidebar Folders header with a subtle hover-revealed collapse chevron matching native Gemini sections.'
				])
			}),
			zh: Object.freeze({
				title: '\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u7ec6\u8282\u6253\u78e8',
				items: Object.freeze([
					'\u4f18\u5316\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u5206\u7ec4\u6807\u9898\u6837\u5f0f\uff0c\u65b0\u589e\u60ac\u505c\u663e\u73b0\u7684\u6298\u53e0\u7bad\u5934\uff0c\u4e0e Gemini \u539f\u751f\u5206\u7ec4\u66f4\u8d34\u5408\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.3.1',
			date: '2026-12',
			en: Object.freeze({
				title: 'Google Drive Restore Fix',
				items: Object.freeze([
					'Fixed an issue where per-snapshot Restore buttons in the Google Drive backup list could stay disabled after loading.'
				])
			}),
			zh: Object.freeze({
				title: 'Google Drive \u6062\u590d\u6309\u94ae\u4fee\u590d',
				items: Object.freeze([
					'\u4fee\u590d Google Drive \u4e91\u7aef\u5907\u4efd\u5217\u8868\u52a0\u8f7d\u5b8c\u6210\u540e\uff0c\u5355\u6761\u5386\u53f2\u5feb\u7167\u7684\u300c\u6062\u590d\u300d\u6309\u94ae\u5076\u53d1\u4fdd\u6301\u7f6e\u7070\u65e0\u6cd5\u70b9\u51fb\u7684\u95ee\u9898\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.3.0',
			date: '2026-12',
			en: Object.freeze({
				title: 'Google Drive Cloud Backup & Multi-Account Folders',
				items: Object.freeze([
					'Added optional Google Drive backup in Settings to save settings, folders, and prompts to your own Drive with up to 3 restorable versions.',
					'Isolated sidebar folders and folder-linked prompts per Google account (/u/0, /u/1, ...) so switching accounts keeps workspaces separate.'
				])
			}),
			zh: Object.freeze({
				title: 'Google Drive \u4e91\u7aef\u5907\u4efd\u4e0e\u591a\u8d26\u53f7\u6587\u4ef6\u5939\u9694\u79bb',
				items: Object.freeze([
					'\u8bbe\u7f6e\u9875\u65b0\u589e\u53ef\u9009\u7684 Google Drive \u4e91\u7aef\u5907\u4efd\uff0c\u53ef\u5c06\u8bbe\u7f6e\u3001\u6587\u4ef6\u5939\u4e0e\u63d0\u793a\u8bcd\u5e93\u5907\u4efd\u5230\u4e2a\u4eba\u7f51\u76d8\uff0c\u5e76\u4fdd\u7559\u6700\u8fd1 3 \u4e2a\u53ef\u56de\u6eda\u7248\u672c\u3002',
					'\u6309 Google \u8d26\u53f7\uff08/u/0\u3001/u/1 \u7b49\uff09\u72ec\u7acb\u9694\u79bb\u4fa7\u8fb9\u680f\u6587\u4ef6\u5939\u4e0e\u7ed1\u5b9a\u63d0\u793a\u8bcd\uff0c\u5207\u6362\u8d26\u53f7\u4e92\u4e0d\u4e32\u6270\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.2.0',
			date: '2026-12',
			en: Object.freeze({
				title: 'Sidebar Local Folders, Prompt Library & JSON Backup',
				items: Object.freeze([
					'Added Sidebar Local Folders with drag-and-drop archiving, batch archive modal, pinning, fast in-page chat jumping, and auto-sync when deleting chats.',
					'Added Prompt Library via the bottom Prompts pill or typing / in an empty box, supporting #tags, search, folder linking, and {{hint}} cursor placement.',
					'Added single-file local JSON export & import in Settings for quick offline backup and restore.'
				])
			}),
			zh: Object.freeze({
				title: '\u4fa7\u8fb9\u680f\u672c\u5730\u6587\u4ef6\u5939\u3001\u63d0\u793a\u8bcd\u5e93\u4e0e\u672c\u5730\u5907\u4efd',
				items: Object.freeze([
					'\u65b0\u589e\u4fa7\u8fb9\u680f\u672c\u5730\u6587\u4ef6\u5939\uff0c\u652f\u6301\u62d6\u62fd\u5f52\u6863\u3001\u6279\u91cf\u5f52\u6863\u3001\u7f6e\u9876\u3001\u65e0\u5237\u65b0\u76f4\u8fbe\u5bf9\u8bdd\uff0c\u4ee5\u53ca\u539f\u751f\u5220\u9664\u5bf9\u8bdd\u65f6\u81ea\u52a8\u540c\u6b65\u6e05\u7406\u3002',
					'\u65b0\u589e\u63d0\u793a\u8bcd\u6a21\u677f\u5e93\uff0c\u70b9\u51fb\u5e95\u90e8\u6309\u94ae\u6216\u7a7a\u8f93\u5165\u6846\u8f93\u5165 / \u5373\u53ef\u547c\u51fa\uff0c\u652f\u6301 #\u6807\u7b7e\u7b5b\u9009\u3001\u6587\u4ef6\u5939\u4f18\u5148\u8054\u60f3\u4e0e {{\u63d0\u793a}} \u5149\u6807\u5360\u4f4d\u3002',
					'\u8bbe\u7f6e\u9875\u65b0\u589e\u5355\u6587\u4ef6\u672c\u5730 JSON \u5bfc\u51fa\u4e0e\u5bfc\u5165\uff0c\u65b9\u4fbf\u968f\u65f6\u79bb\u7ebf\u5907\u4efd\u548c\u8fc1\u79fb\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.1.9',
			date: '2026-12',
			en: Object.freeze({
				title: 'Weighted Context Counting & Timeline Upgrades',
				items: Object.freeze([
					'Added Weighted and Exact context counting modes with local estimates for attachments, framing, and hidden reasoning, plus a 60% optimal attention redline.',
					'Redesigned the below-composer usage dock into compact progress bars with always-visible reset countdowns.',
					'Upgraded Chat Timeline with jump-to-first-turn lazy loading and a floating scroll-to-bottom button.'
				])
			}),
			zh: Object.freeze({
				title: '\u52a0\u6743\u4e0a\u4e0b\u6587\u4f30\u7b97\u4e0e\u65f6\u95f4\u7ebf\u5347\u7ea7',
				items: Object.freeze([
					'\u4e0a\u4e0b\u6587\u7edf\u8ba1\u65b0\u589e\u300c\u52a0\u6743\u4f30\u7b97\u300d\u4e0e\u300c\u7cbe\u786e\u6587\u672c\u300d\u53cc\u6a21\u5f0f\uff0c\u8865\u5145\u9644\u4ef6\u4e0e\u9690\u6027\u63a8\u7406\u5f00\u9500\u4f30\u7b97\u53ca 60% \u6700\u4f73\u6ce8\u610f\u529b\u7ea2\u7ebf\u63d0\u9192\u3002',
					'\u8f93\u5165\u6846\u4e0b\u65b9\u989d\u5ea6\u5e95\u680f\u5347\u7ea7\u4e3a\u7d27\u51d1\u8fdb\u5ea6\u6761\u4e0e\u5e38\u9a7b\u91cd\u7f6e\u5012\u8ba1\u65f6\u3002',
					'\u53f3\u4fa7\u65f6\u95f4\u7ebf\u65b0\u589e\u76f4\u8fbe\u7b2c 1 \u8f6e\uff08\u53ef\u53d6\u6d88\u5411\u4e0a\u52a0\u8f7d\uff09\u4e0e\u5e95\u90e8\u60ac\u6d6e\u4e00\u952e\u56de\u5e95\u6309\u94ae\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.1.7',
			date: '2026-12',
			en: Object.freeze({
				title: '3-Tab Cockpit & Reading/Composer Enhancements',
				items: Object.freeze([
					'Reorganized the popup into a 3-tab Cockpit, Enhance, and Settings layout.',
					'Added Widescreen Reading Mode (Standard / Wide / Max), Smart Paste to .txt for long text, and Swap Enter to Send.'
				])
			}),
			zh: Object.freeze({
				title: '\u4e09\u9875\u7b7e\u4eea\u8868\u76d8\u4e0e\u9605\u8bfb/\u8f93\u5165\u589e\u5f3a\u5957\u4ef6',
				items: Object.freeze([
					'\u91cd\u6784\u6269\u5c55\u5f39\u7a97\u4e3a\u300c\u4eea\u8868\u76d8 \u00b7 \u589e\u5f3a \u00b7 \u8bbe\u7f6e\u300d\u4e09\u9875\u7b7e\u5e03\u5c40\u3002',
					'\u65b0\u589e\u5bbd\u5c4f\u9605\u8bfb\u6a21\u5f0f\uff08\u6807\u51c6 / \u5bbd\u5c4f / \u6700\u5bbd\uff09\u3001\u8d85\u957f\u7c98\u8d34\u81ea\u52a8\u8f6c .txt \u9644\u4ef6\u4e0e\u56de\u8f66\u952e\u53d1\u9001\u53cd\u8f6c\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.1.0',
			date: '2026-11',
			en: Object.freeze({
				title: 'Bilingual UI, Themes & Cross-Browser Builds',
				items: Object.freeze([
					'Added full English & Simplified Chinese interface switching and Device / Light / Dark popup themes.',
					'Added on-demand model Scan and official support for Chrome, Edge, and Firefox.'
				])
			}),
			zh: Object.freeze({
				title: '\u4e2d\u82f1\u53cc\u8bed\u3001\u5916\u89c2\u4e3b\u9898\u4e0e\u591a\u6d4f\u89c8\u5668\u652f\u6301',
				items: Object.freeze([
					'\u65b0\u589e\u4e2d\u82f1\u53cc\u8bed\u754c\u9762\u5207\u6362\u4e0e\u8ddf\u968f\u7cfb\u7edf / \u6d45\u8272 / \u6df1\u8272\u5f39\u7a97\u5916\u89c2\u9009\u9879\u3002',
					'\u65b0\u589e\u4e00\u952e\u626b\u63cf\u6700\u65b0\u53ef\u7528\u6a21\u578b\uff0c\u5e76\u6b63\u5f0f\u652f\u6301 Chrome\u3001Edge \u4e0e Firefox \u6d4f\u89c8\u5668\u3002'
				])
			})
		}),
		Object.freeze({
			version: '1.0.0',
			date: '2026-11',
			en: Object.freeze({
				title: 'Initial Release',
				items: Object.freeze([
					'Launched local Context Window & Token counter, dual 5-hour & weekly usage tracking, right-edge Chat Timeline, default model & thinking switcher, and Markdown/TXT export.'
				])
			}),
			zh: Object.freeze({
				title: '\u9996\u4e2a\u6b63\u5f0f\u7248\u672c',
				items: Object.freeze([
					'\u9996\u53d1\u7eaf\u672c\u5730\u4e0a\u4e0b\u6587\u7a97\u53e3\u4e0e Token \u7edf\u8ba1\u30015 \u5c0f\u65f6\u4e0e\u6bcf\u5468\u989d\u5ea6\u76d1\u63a7\u3001\u53f3\u4fa7\u804a\u5929\u65f6\u95f4\u7ebf\u3001\u9ed8\u8ba4\u6a21\u578b\u4e0e\u601d\u8003\u6df1\u5ea6\u81ea\u52a8\u5207\u6362\u53ca Markdown/\u7eaf\u6587\u672c\u5bfc\u51fa\u3002'
				])
			})
		})
	]);
	GC.RELEASE_NOTES = Object.freeze(Array.isArray(GC.PLATFORM?.releaseNotes) ? GC.PLATFORM.releaseNotes : GEMINI_RELEASE_NOTES);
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
