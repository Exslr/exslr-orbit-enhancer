(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const CHAT_PATH_RE = /\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i;
	const MODEL_NAME_MAX_LEN = 48;

	function getConversationId(pathname = window.location?.pathname || '') {
		const m = String(pathname).match(CHAT_PATH_RE);
		return m ? m[1].toLowerCase() : null;
	}

	function stripVisuallyHiddenText(el) {
		if (!el) return '';
		if (el.hasAttribute?.('data-visually-hidden') || el.classList?.contains?.('sr-only')) return '';
		const kids = Array.isArray(el.children) ? el.children : [...(el.children || [])];
		if (kids.length > 0) {
			const parts = [];
			for (const child of kids) {
				const t = stripVisuallyHiddenText(child);
				if (t) parts.push(t);
			}
			const joined = parts.join(' ').replace(/\s+/g, ' ').trim();
			if (joined) return joined;
		}
		return String(el.textContent || '').replace(/\s+/g, ' ').trim();
	}

	function parseModelMenuOption(el) {
		if (!el) return null;
		const role = el.getAttribute?.('role');
		if (role !== 'menuitemcheckbox') return null;
		const rawFull = String(el.textContent || '').replace(/\s+/g, ' ').trim();
		const name = stripVisuallyHiddenText(el).slice(0, MODEL_NAME_MAX_LEN);
		if (!name) return null;
		const locked = /Requires\s+(?:SuperGrok|Heavy|Premium|Ultra)/i.test(rawFull)
			|| el.getAttribute?.('aria-disabled') === 'true';
		const checked = el.getAttribute?.('aria-checked') === 'true';
		return { el, name, locked, checked };
	}

	function readActiveModel() {
		const trigger = document.querySelector?.(GC.DOM.MODEL_PICKER);
		if (!trigger) return '';
		const aria = String(trigger.getAttribute?.('aria-label') || '');
		const m = aria.match(/^Model:\s*(.+)$/i);
		if (m && m[1]) return m[1].trim().slice(0, MODEL_NAME_MAX_LEN);
		return stripVisuallyHiddenText(trigger).slice(0, MODEL_NAME_MAX_LEN);
	}

	function readAccountEmail() {
		const btn = document.querySelector?.(GC.DOM.ACCOUNT_INFO);
		if (!btn) return '';
		const aria = String(btn.getAttribute?.('aria-label') || '');
		const m = aria.match(/([^\s@]+@[^\s@]+\.[^\s@]+)/);
		if (m) return m[1];
		const txt = String(btn.textContent || '').match(/([^\s@]+@[^\s@]+\.[^\s@]+)/);
		return txt ? txt[1] : '';
	}

	function inferPlanFromDom(menuOptions = []) {
		if (menuOptions.length > 0) {
			const heavy = menuOptions.find((o) => /^Heavy$/i.test(o.name));
			if (heavy && !heavy.locked) return 'HEAVY';
			const superItem = menuOptions.find((o) => /^(?:Auto|Expert)$/i.test(o.name));
			if (superItem && !superItem.locked) return 'SUPERGROK';
			if (menuOptions.some((o) => o.locked)) return 'FREE';
		}
		const sidebar = document.querySelector?.(GC.DOM.SIDE_NAV);
		if (sidebar && /Claim offer|Upgrade/i.test(String(sidebar.textContent || ''))) {
			return 'FREE';
		}
		return 'FREE';
	}

	function syncThemeAttribute() {
		const uiTheme = document.documentElement?.getAttribute?.('data-desktop-ui');
		if (!document.documentElement?.dataset) return;
		if (uiTheme === 'dark') {
			document.documentElement.dataset.gcTheme = 'dark';
			document.body?.classList?.add('dark-theme');
			document.body?.classList?.remove('light-theme');
		} else if (uiTheme === 'light') {
			document.documentElement.dataset.gcTheme = 'light';
			document.body?.classList?.remove('dark-theme');
			document.body?.classList?.add('light-theme');
		}
	}

	/**
	 * Collect visible rows from Grok's virtualized `data-transcript-renderer="plane"` scroller
	 * into a per-chat Map ordered by scroll-plane Y coordinate so upward-scrolled historical
	 * rows always land before newer turns instead of appending to the tail.
	 */
	function captureVirtualPlaneRows(rowMap) {
		const scroller = document.querySelector?.(GC.DOM.CHAT_SCROLLER);
		if (!scroller || typeof scroller.querySelectorAll !== 'function') return false;
		let changed = false;
		const scrollerRect = typeof scroller.getBoundingClientRect === 'function' ? scroller.getBoundingClientRect() : null;
		const scrollTop = typeof scroller.scrollTop === 'number' && Number.isFinite(scroller.scrollTop) ? scroller.scrollTop : 0;
		const rows = scroller.querySelectorAll('[data-plane-row]');
		let orderIdx = rowMap.size;
		for (const row of rows) {
			const rowKey = String(row.getAttribute?.('data-plane-row') || '').trim();
			if (!rowKey) continue;
			const isUser = Boolean(row.querySelector?.(GC.DOM.USER_TURN) || row.hasAttribute?.('data-user-message-row'));
			const isAssistant = Boolean(row.querySelector?.(GC.DOM.MODEL_TURN));
			if (!isUser && !isAssistant) continue;
			const target = isUser
				? (row.querySelector?.(GC.DOM.USER_TURN) || row)
				: (row.querySelector?.(GC.DOM.MODEL_TURN) || row);
			const text = String(target.textContent || '').replace(/\s+/g, ' ').trim();
			const rowRect = typeof row.getBoundingClientRect === 'function' ? row.getBoundingClientRect() : null;
			const hasPos = rowRect && scrollerRect && Number.isFinite(rowRect.top) && (rowRect.top !== 0 || rowRect.height !== 0 || scrollerRect.top !== 0);
			const planeY = hasPos ? Math.round(scrollTop + (rowRect.top - scrollerRect.top)) : null;
			const prev = rowMap.get(rowKey);
			const yChanged = planeY !== null && prev && prev.y !== planeY;
			if (!prev || prev.text !== text || yChanged) {
				rowMap.set(rowKey, {
					id: rowKey,
					role: isUser ? 'user' : 'assistant',
					text,
					attachments: [],
					y: planeY !== null ? planeY : (prev?.y ?? null),
					order: prev ? prev.order : orderIdx++
				});
				changed = true;
			}
		}
		return changed;
	}

	function setComposerDraftText(editor, text) {
		if (!editor) return;
		editor.textContent = text;
		if (typeof globalThis.Event === 'function') {
			editor.dispatchEvent?.(new globalThis.Event('input', { bubbles: true }));
		}
	}

	let currentConversationId = null;
	let currentTitle = '';
	let currentSettings = { ...GC.SETTINGS_DEFAULTS };
	let plan = 'FREE';
	let lastUiPlan = '';
	let activeModel = '';
	let knownModels = [];
	let knownChats = [];
	let usageState = null;
	let usageSource = 'none';
	let usageEmail = '';
	let lastUsageAttemptMs = 0;
	let usageRetryCount = 0;
	let usageRetryTimer = null;
	let autoProbedModels = false;
	let draftTokens = 0;
	let draftTimer = null;
	let lastPath = null;
	let apiTurns = null;
	const virtualRowsByChat = new Map();

	function currentRowMap() {
		if (!currentConversationId) return new Map();
		let map = virtualRowsByChat.get(currentConversationId);
		if (!map) {
			map = new Map();
			virtualRowsByChat.set(currentConversationId, map);
		}
		return map;
	}

	function syncLocale() {
		if (typeof GC.resolveLocale !== 'function' || typeof GC.setLocale !== 'function') return;
		const next = GC.resolveLocale(currentSettings.language, { pageLang: true });
		if (next !== GC.getLocale?.()) {
			GC.setLocale(next);
			ui?.refreshLocale?.();
			outline?.refreshLocale?.();
			enhancements?.refreshLocale?.();
			folders?.refreshLocale?.();
			snippets?.refreshLocale?.();
		}
	}

	if (typeof GC.resolveLocale === 'function' && typeof GC.setLocale === 'function') {
		GC.setLocale(GC.resolveLocale(currentSettings.language, { pageLang: true }));
	}

	const ui = new GC.ui.CounterUI({
		onUsageRefresh: refreshUsage,
		onExport: exportConversation
	});
	ui.initialize();

	const outline = GC.outline?.ChatOutline ? new GC.outline.ChatOutline() : null;
	outline?.initialize();

	const enhancements = GC.OrbitEnhancements
		? new GC.OrbitEnhancements({
			onDraftChange: () => scheduleDraftUpdate(),
			onEnablePasteAsFile: (threshold) => {
				const next = { ...currentSettings, pasteAsFileThreshold: threshold };
				currentSettings = next;
				Promise.resolve(GC.getStorage?.()?.set({ [GC.SETTINGS_KEY]: next })).catch(() => {});
			}
		})
		: null;
	enhancements?.start();

	function activeAccountBucket() {
		const email = usageEmail || readAccountEmail();
		return typeof GC.accountBucketKey === 'function' ? GC.accountBucketKey(email) : 'default';
	}

	const folders = GC.folders?.OrbitFolders
		? new GC.folders.OrbitFolders({
			getCurrentChat: () => (currentConversationId
				? { id: currentConversationId, title: currentTitle || document.title || 'Untitled chat', href: `/c/${currentConversationId}` }
				: null),
			getAccountBucket: activeAccountBucket,
			getKnownChats: () => knownChats,
			onChange: () => snippets?.notifyFoldersChanged?.()
		})
		: null;
	folders?.initialize();

	const snippets = GC.snippets?.OrbitSnippets
		? new GC.snippets.OrbitSnippets({
			onDraftChange: () => scheduleDraftUpdate(),
			getFolders: () => folders?.getFolders?.() || [],
			getActiveFolderIds: () => folders?.getActiveFolderIds?.(currentConversationId) || new Set(),
			getAccountBucket: activeAccountBucket,
			mountTrigger: (el) => ui.setUsageLeftControl?.(el)
		})
		: null;
	snippets?.initialize();

	function getActiveTurns() {
		const rowMap = currentRowMap();
		if (Array.isArray(apiTurns) && apiTurns.length > 0) {
			if (rowMap.size > 0) {
				for (const turn of apiTurns) {
					const tid = String(turn?.id || '').trim();
					if (!tid) continue;
					const hit = rowMap.get(tid) || rowMap.get(`gateway:${tid}`);
					if (hit && typeof hit.y === 'number' && Number.isFinite(hit.y)) {
						turn.planeY = hit.y;
					}
				}
			}
			return apiTurns;
		}
		const rows = [...rowMap.values()].sort((a, b) => {
			if (typeof a.y === 'number' && typeof b.y === 'number' && a.y !== b.y) return a.y - b.y;
			return a.order - b.order;
		});
		return GC.conversation?.parseDomSnapshots ? GC.conversation.parseDomSnapshots(rows) : [];
	}

	function recomputeConversationUi() {
		const turns = getActiveTurns();
		if (!turns.length && currentConversationId) {
			const cached = GC.conversation?.getCachedConversation?.(currentConversationId);
			if (cached) {
				ui.setConversationMetrics(cached);
				outline?.setTurns([]);
				return;
			}
		}
		const metrics = GC.conversation?.computeMetrics
			? GC.conversation.computeMetrics(turns, plan, {
				conversationId: currentConversationId || '',
				persist: Boolean(currentConversationId && turns.length > 0),
				truncated: false
			})
			: null;
		if (metrics) ui.setConversationMetrics({ ...metrics, truncated: false });
		else ui.setConversationMetrics();
		outline?.setTurns(turns);
	}

	async function exportConversation(format) {
		const turns = getActiveTurns();
		if (!turns.length || !GC.export?.run) return;
		await GC.export.run(turns, currentTitle || 'Grok chat', format);
	}

	function syncDraftTokens() {
		const editor = document.querySelector?.(GC.DOM.CHAT_INPUT);
		const text = editor ? String(editor.textContent || '') : '';
		const next = GC.conversation?.countDraftTokens ? GC.conversation.countDraftTokens(text) : 0;
		if (next !== draftTokens) {
			draftTokens = next;
			ui.setDraftTokens(draftTokens);
		}
	}

	function scheduleDraftUpdate() {
		clearTimeout(draftTimer);
		draftTimer = setTimeout(syncDraftTokens, 150);
	}

	function filterModelsForPlan(names = [], planCode = 'FREE') {
		const tier = String(planCode || 'FREE').toUpperCase();
		return names.filter((raw) => {
			const name = String(raw || '').trim();
			if (!name) return false;
			if (tier === 'FREE') return !/^(?:Auto|Expert|Heavy)$/i.test(name);
			if (tier === 'SUPERGROK') return !/^Heavy$/i.test(name);
			return true;
		});
	}

	function mergeKnownModels(names = []) {
		const cleaned = filterModelsForPlan(
			names.map((n) => String(n || '').trim().slice(0, MODEL_NAME_MAX_LEN)).filter(Boolean),
			plan
		);
		if (!cleaned.length) return;
		const nextModels = [...new Set([...filterModelsForPlan(knownModels, plan), ...cleaned])];
		if (JSON.stringify(nextModels) !== JSON.stringify(knownModels)) {
			knownModels = nextModels;
			const storage = GC.getStorage?.();
			if (storage && GC.KNOWN_MODELS_KEY) {
				Promise.resolve(storage.set({ [GC.KNOWN_MODELS_KEY]: knownModels })).catch(() => {});
			}
		}
	}

	function scanModelMenu() {
		const menu = document.querySelector?.(GC.DOM.MODE_MENU);
		if (!menu || typeof menu.querySelectorAll !== 'function') return [];
		const out = [];
		for (const el of menu.querySelectorAll('[role="menuitemcheckbox"]')) {
			const parsed = parseModelMenuOption(el);
			if (parsed) out.push(parsed);
		}
		if (out.length > 0) {
			const nextPlan = inferPlanFromDom(out);
			if (nextPlan && (nextPlan !== plan || nextPlan !== lastUiPlan)) {
				plan = nextPlan;
				lastUiPlan = nextPlan;
				ui.setPlan(plan);
			}
			const unlockedNames = out.filter((o) => !o.locked).map((o) => o.name);
			const nextModels = [...new Set(filterModelsForPlan(unlockedNames, nextPlan || plan))];
			if (JSON.stringify(nextModels) !== JSON.stringify(knownModels)) {
				knownModels = nextModels;
				const storage = GC.getStorage?.();
				if (storage && GC.KNOWN_MODELS_KEY) {
					Promise.resolve(storage.set({ [GC.KNOWN_MODELS_KEY]: knownModels })).catch(() => {});
				}
			}
		}
		return out;
	}

	async function probeModelOptions(reqId = 0) {
		const picker = document.querySelector?.(GC.DOM.MODEL_PICKER);
		let options = scanModelMenu();
		const stealthRoot = document.documentElement;
		if (options.length === 0 && picker && typeof picker.click === 'function') {
			stealthRoot?.classList?.add('gc-stealth-switch');
			const failsafe = setTimeout(() => stealthRoot?.classList?.remove('gc-stealth-switch'), 600);
			try {
				picker.click();
				await new Promise((r) => setTimeout(r, 140));
				options = scanModelMenu();
				if (document.querySelector?.(GC.DOM.MODE_MENU)) {
					picker.click();
					await new Promise((r) => setTimeout(r, 60));
				}
				if (document.querySelector?.(GC.DOM.MODE_MENU) && typeof globalThis.KeyboardEvent === 'function') {
					document.dispatchEvent?.(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
				}
			} finally {
				clearTimeout(failsafe);
				stealthRoot?.classList?.remove('gc-stealth-switch');
			}
		}
		if (reqId && GC.MODEL_SCAN_KEY) {
			const storage = GC.getStorage?.();
			if (storage) {
				Promise.resolve(storage.set({
					[GC.MODEL_SCAN_KEY]: { req: reqId, done: Date.now(), count: options.length }
				})).catch(() => {});
			}
		}
		return options.length;
	}

	async function maybeApplyDefaultModel() {
		const target = String(currentSettings.defaultModel || '').trim();
		if (!target || currentConversationId) return;
		const cur = readActiveModel();
		if (cur && cur.toLowerCase() === target.toLowerCase()) return;
		const picker = document.querySelector?.(GC.DOM.MODEL_PICKER);
		if (!picker || typeof picker.click !== 'function') return;

		let options = scanModelMenu();
		const openedByUs = options.length === 0;
		if (openedByUs) {
			picker.click();
			await new Promise((r) => setTimeout(r, 120));
			options = scanModelMenu();
		}
		const match = options.find((o) => !o.locked && o.name.toLowerCase() === target.toLowerCase());
		if (match && !match.checked && typeof match.el.click === 'function') {
			match.el.click();
		} else if (openedByUs && document.querySelector?.(GC.DOM.MODE_MENU)) {
			picker.click();
		}
	}

	async function refreshConversation() {
		if (!currentConversationId || !GC.bridge?.requestConversation) return;
		try {
			await GC.conversation?.loadContextStore?.();
			const res = await GC.bridge.requestConversation(currentConversationId);
			if (res?.title) currentTitle = res.title;
			if (Array.isArray(res?.responses) && res.responses.length > 0 && GC.conversation?.parseConversation) {
				apiTurns = GC.conversation.parseConversation(res);
			}
			recomputeConversationUi();
		} catch {
			recomputeConversationUi();
		}
	}

	function scheduleUsageRetry() {
		if (usageState || usageRetryCount >= 3 || usageRetryTimer) return;
		const delay = 2500 * Math.pow(2, usageRetryCount);
		usageRetryCount += 1;
		usageRetryTimer = setTimeout(() => {
			usageRetryTimer = null;
			refreshUsage();
		}, delay);
	}

	async function refreshUsage() {
		lastUsageAttemptMs = Date.now();
		if (!GC.bridge?.requestUsage) return;
		try {
			const res = await GC.bridge.requestUsage();
			if (res?.email) usageEmail = res.email;
			const parsed = GC.PLATFORM?.parseUsage ? GC.PLATFORM.parseUsage(res?.usage) : null;
			if (!parsed) {
				scheduleUsageRetry();
				return;
			}
			usageRetryCount = 0;
			clearTimeout(usageRetryTimer);
			usageRetryTimer = null;
			usageState = parsed;
			usageSource = 'dashboard-api';
			ui.setUsageStale(false);
			ui.setUsage(usageState);
			const storage = GC.getStorage?.();
			if (storage && GC.snapshotKey) {
				const snap = {
					account: '0',
					email: usageEmail || readAccountEmail(),
					plan,
					session: usageState.session,
					weekly: usageState.weekly,
					updatedAt: Date.now()
				};
				Promise.resolve(storage.set({ [GC.snapshotKey('0')]: snap })).catch(() => {});
			}
		} catch {
			if (usageState) ui.setUsageStale(Date.now());
			else scheduleUsageRetry();
		}
	}

	async function refreshSidebarChats() {
		if (!GC.bridge?.requestConversationList) return;
		try {
			const list = await GC.bridge.requestConversationList();
			if (Array.isArray(list)) knownChats = list;
		} catch {
			// Ignore optional list fetch failure.
		}
	}

	function applySettingsState(raw) {
		currentSettings = { ...GC.SETTINGS_DEFAULTS, ...(raw || {}) };
		syncLocale();
		ui.applySettings(currentSettings);
		outline?.applySettings(currentSettings);
		enhancements?.applySettings(currentSettings);
		folders?.applySettings(currentSettings);
		snippets?.applySettings(currentSettings);
	}

	function handleUrlChange() {
		const path = window.location?.pathname || '';
		if (path === lastPath) return;
		lastPath = path;
		const prev = currentConversationId;
		currentConversationId = getConversationId(path);
		ui.attachUsageLine();
		ui.attachHeader();
		if (currentConversationId !== prev) {
			apiTurns = null;
			currentTitle = '';
			draftTokens = 0;
			ui.setDraftTokens(0);
			recomputeConversationUi();
			if (currentConversationId) refreshConversation();
			else maybeApplyDefaultModel();
		}
		folders?.tick?.();
		snippets?.notifyFoldersChanged?.();
	}

	function tick() {
		syncThemeAttribute();
		handleUrlChange();
		syncLocale();
		const model = readActiveModel();
		if (model) mergeKnownModels([model]);
		if (model !== activeModel) {
			activeModel = model;
			ui.setModelInfo({ activeModel, activeThinkingLevel: '' });
		}
		scanModelMenu();
		if (!autoProbedModels && !document.hidden && knownModels.length < 2 && document.querySelector?.(GC.DOM.MODEL_PICKER)) {
			autoProbedModels = true;
			probeModelOptions(0);
		}
		if (!lastUiPlan) {
			plan = inferPlanFromDom([]);
			lastUiPlan = plan;
			ui.setPlan(plan);
		}
		if (currentConversationId && captureVirtualPlaneRows(currentRowMap())) {
			recomputeConversationUi();
		}
		if (!document.hidden) {
			syncDraftTokens();
			ui.tick();
			outline?.tick();
			enhancements?.tick();
			folders?.tick();
			if (Date.now() - lastUsageAttemptMs >= (GC.CONST?.USAGE_POLL_MS || 300000)) {
				refreshUsage();
			}
		}
	}

	GC.extApi?.()?.storage?.onChanged?.addListener?.((changes, area) => {
		if (area !== 'local') return;
		if (changes[GC.SETTINGS_KEY]) applySettingsState(changes[GC.SETTINGS_KEY].newValue);
		if (GC.FOLDERS_KEY && changes[GC.FOLDERS_KEY]) folders?.reloadFromStorage?.();
		if (GC.SNIPPETS_KEY && changes[GC.SNIPPETS_KEY]) snippets?.reloadFromStorage?.();
		if (GC.MODEL_SCAN_KEY && changes[GC.MODEL_SCAN_KEY]) {
			const req = changes[GC.MODEL_SCAN_KEY].newValue;
			if (req && req.req && !req.done && !document.hidden) probeModelOptions(req.req);
		}
	});

	Promise.resolve(GC.storageGet?.([GC.SETTINGS_KEY, GC.KNOWN_MODELS_KEY].filter(Boolean))).then((res) => {
		if (Array.isArray(res?.[GC.KNOWN_MODELS_KEY])) {
			knownModels = res[GC.KNOWN_MODELS_KEY].map((m) => String(m || '').trim()).filter(Boolean);
		}
		applySettingsState(res?.[GC.SETTINGS_KEY]);
	});
	GC.conversation?.loadPastedFileTokens?.();
	Promise.resolve(GC.conversation?.loadContextStore?.()).then(() => {
		if (currentConversationId) recomputeConversationUi();
	}).catch(() => {});
	document.addEventListener('input', scheduleDraftUpdate, true);
	let planeScrollTimer = null;
	document.addEventListener('scroll', () => {
		if (!currentConversationId || planeScrollTimer) return;
		planeScrollTimer = setTimeout(() => {
			planeScrollTimer = null;
			if (currentConversationId && captureVirtualPlaneRows(currentRowMap())) {
				recomputeConversationUi();
			}
		}, 90);
	}, { passive: true, capture: true });
	window.addEventListener('popstate', handleUrlChange);
	syncThemeAttribute();
	handleUrlChange();
	refreshUsage();
	refreshSidebarChats();
	setInterval(tick, 1000);

	GC.main = {
		tick,
		refreshUsage,
		refreshConversation,
		probeModelOptions,
		maybeApplyDefaultModel,
		parseModelMenuOption,
		inferPlanFromDom,
		captureVirtualPlaneRows,
		getActiveTurns,
		setComposerDraftText,
		readState: () => ({
			conversationId: currentConversationId,
			plan,
			activeModel,
			knownModels: [...knownModels],
			usage: usageState,
			usageFrom: usageSource,
			draftTokens
		})
	};
})();
