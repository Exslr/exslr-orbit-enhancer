(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});
	if (GC.__started) return;
	GC.__started = true;

	/** The open chat's id: `/app/<hex>`, or `/gem/<gem>/<hex>` inside a Gem. */
	function getConversationId() {
		const m = window.location.pathname.match(/\/(?:app|gem\/[^/]+)\/([0-9a-f]{8,64})(?:[/?#]|$)/);
		return m ? m[1] : null;
	}

	const account = () => GC.accountFromPath(window.location.pathname);

	/**
	 * "Pro", "Ultra", "Plus" from the sidebar's account chip; FREE when it has no tier.
	 * The chip can render before its tier label, so FREE is read again every tick
	 * (tick) and upgraded when a label appears.
	 */
	function readPlan() {
		const label = document.querySelector(GC.DOM.TIER_LABEL)?.textContent?.trim();
		if (label) return label.split(/\s+/).pop().toUpperCase().slice(0, 16);
		return document.querySelector(GC.DOM.ACCOUNT_INFO) ? 'FREE' : null;
	}

	const MODEL_NAME_MAX_LEN = 48;
	const AVAILABLE_MODELS_MAX = 32;
	// Brief settle delay after navigating to a new chat so Angular finishes hydrating before switching models.
	const DEFAULT_SWITCH_SETTLE_MS = 250;
	const STEALTH_SWITCH_CLASS = 'gc-stealth-switch';
	const DEFAULT_SWITCH_FAILSAFE_MS = 600;
	const STEALTH_CLOSE_DELAY_MS = 45;
	const STEALTH_OVERLAY_POLL_MS = 25;
	const STEALTH_OVERLAY_WAIT_MAX_MS = 450;
	const THINKING_FOLLOWUP_DELAY_MS = 45;
	// Fallback poll steps (cumulative: 40ms, 120ms, 250ms, 450ms) when MutationObserver does not fire.
	const DEFAULT_SWITCH_FALLBACK_DELAYS = [40, 80, 130, 200];

	const MODE_MENU_ITEM_SELECTOR = 'gem-menu-item, [data-test-id="bard-mode-option"], [data-test-id^="bard-mode-option"], .bard-mode-list-button, [role="menuitemradio"]';
	const DIALOG_ANCESTOR_SELECTOR = '[role="dialog"], [role="alertdialog"], mat-dialog-container';
	const LOCK_ICON_SELECTOR = 'mat-icon[fonticon="lock"], mat-icon[data-mat-icon-name="lock"], [fonticon="lock_outline"], [data-mat-icon-name="lock_outline"]';

	function cleanModelText(raw) {
		return typeof GC.sanitizeModelName === 'function' ? GC.sanitizeModelName(raw) : String(raw || '').replace(/\s+/g, ' ').trim();
	}

	function isIconNode(el) {
		if (!el) return false;
		const tag = String(el.tagName || '').toLowerCase();
		if (tag === 'svg' || tag === 'mat-icon' || tag === 'img' || tag === 'path') return true;
		if (el.getAttribute?.('aria-hidden') === 'true') return true;
		if (el.hasAttribute?.('fonticon') || el.hasAttribute?.('data-mat-icon-name')) return true;
		const cls = typeof el.className === 'string' ? el.className : '';
		if (cls && /\b(?:mat-icon|material-icons|material-symbols|google-symbols|luminous-symbols|lumi-symbols|mat-ripple|mdc-button__ripple)\b/.test(cls)) return true;
		return false;
	}

	function isUpsellOrDisabledOption(el) {
		if (!el) return true;
		if (el.disabled === true || el.getAttribute?.('aria-disabled') === 'true') return true;
		if (el.closest?.(DIALOG_ANCESTOR_SELECTOR)) return true;
		const modeId = String(el.getAttribute?.('data-mode-id') || el.dataset?.modeId || '');
		const testId = String(el.getAttribute?.('data-test-id') || el.dataset?.testId || '');
		if (/upsell/i.test(modeId) || /upsell/i.test(testId)) return true;
		if (typeof el.querySelector === 'function' && el.querySelector(LOCK_ICON_SELECTOR)) return true;
		return false;
	}

	function isThinkingSubmenuTrigger(el) {
		if (!el) return false;
		const val = String(el.getAttribute?.('value') || '').trim().toLowerCase();
		if (val === 'thinking_level') return true;
		return el.getAttribute?.('aria-haspopup') === 'true' && !!el.getAttribute?.('aria-controls');
	}

	function collectLeafTexts(el, out) {
		if (!el || isIconNode(el)) return;
		const kids = Array.from(el.children || []);
		if (kids.length === 0) {
			const lines = String(el.innerText || el.textContent || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
			for (const line of lines) out.push(line);
			return;
		}
		for (const child of kids) collectLeafTexts(child, out);
	}

	function collectOptionTexts(el) {
		if (!el) return [];
		const out = [];
		const pushLines = (raw) => {
			if (!raw) return;
			for (const line of String(raw).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
				if (!out.includes(line)) out.push(line);
			}
		};
		if (GC.DOM.MODEL_OPTION_TITLE && typeof el.querySelector === 'function') {
			const titleEl = el.querySelector(GC.DOM.MODEL_OPTION_TITLE);
			if (titleEl && !isIconNode(titleEl)) pushLines(titleEl.innerText || titleEl.textContent || '');
		}
		const leaves = [];
		collectLeafTexts(el, leaves);
		for (const leaf of leaves) pushLines(leaf);
		pushLines(el.innerText || el.textContent || '');
		return out;
	}

	function classifyOptionNode(el) {
		if (!el || isUpsellOrDisabledOption(el) || isThinkingSubmenuTrigger(el)) return null;
		// Gemini's <gem-menu-item> uses `.label` + `.sublabel`:
		// - "Auto" puts the name in `.label` and description ("Adapts to your needs") in `.sublabel`.
		// - Model tiers put the purpose ("Everyday help", "Deeper analysis") in `.label` and
		//   the actual model name ("4 Hydrogen", "4 Neon") in `.sublabel`.
		// - Thinking levels put "Low" / "Medium" / "High" in `.label`.
		if (typeof el.querySelector === 'function') {
			const labelEl = el.querySelector('.label');
			const sublabelEl = el.querySelector('.sublabel');
			if (labelEl || sublabelEl) {
				const labelRaw = String(labelEl?.innerText || labelEl?.textContent || '').replace(/\s+/g, ' ').trim();
				const subRaw = String(sublabelEl?.innerText || sublabelEl?.textContent || '').replace(/\s+/g, ' ').trim();
				const parsedThinking = GC.parseThinkingLevel ? GC.parseThinkingLevel(labelRaw) : null;
				if (parsedThinking) {
					return { kind: 'thinking', canonical: parsedThinking.canonical, label: parsedThinking.label };
				}
				const labelClean = cleanModelText(labelRaw);
				const subClean = cleanModelText(subRaw);
				if (subClean && (!labelClean || /\d/.test(subClean))) {
					return { kind: 'model', name: subClean };
				}
				if (labelClean) {
					return { kind: 'model', name: labelClean };
				}
				return null;
			}
		}
		const candidates = collectOptionTexts(el);
		for (const text of candidates) {
			const parsedThinking = GC.parseThinkingLevel ? GC.parseThinkingLevel(text) : null;
			if (parsedThinking) return { kind: 'thinking', canonical: parsedThinking.canonical, label: parsedThinking.label };
			const name = cleanModelText(text);
			if (name) return { kind: 'model', name };
		}
		return null;
	}

	function extractOptionTitle(el) {
		const entry = classifyOptionNode(el);
		return entry?.kind === 'model' ? entry.name : '';
	}

	function findModelPicker() {
		if (!GC.DOM.MODEL_PICKER) return null;
		let candidates;
		if (typeof document.querySelectorAll === 'function') {
			candidates = Array.from(document.querySelectorAll(GC.DOM.MODEL_PICKER));
		} else {
			const one = document.querySelector(GC.DOM.MODEL_PICKER);
			candidates = one ? [one] : [];
		}
		if (candidates.length === 0) return null;
		for (const el of candidates) {
			if (el.getAttribute?.('aria-hidden') === 'true' || el.disabled) continue;
			const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
			if (rect && rect.width > 0 && rect.height > 0) return el;
		}
		return candidates[0];
	}

	function findById(id) {
		if (!id) return null;
		if (typeof document.getElementById === 'function') {
			const found = document.getElementById(id);
			if (found) return found;
		}
		return document.querySelector?.(`#${id}`) || null;
	}

	function findModeMenu(picker = findModelPicker()) {
		const controlsId = picker?.getAttribute?.('aria-controls');
		if (controlsId) {
			const controlled = findById(controlsId);
			if (controlled) return controlled;
		}
		if (GC.DOM.MODE_MENU) {
			const byTestId = document.querySelector?.(GC.DOM.MODE_MENU);
			if (byTestId) return byTestId;
		}
		return null;
	}

	function readDomPickerState() {
		const el = findModelPicker();
		if (!el) return { model: '', thinkingLevel: '' };
		const fullRaw = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
		const splitFull = GC.splitModelAndThinking ? GC.splitModelAndThinking(fullRaw) : { model: fullRaw, thinkingLevel: '' };
		let model = '';
		let thinkingLevel = splitFull.thinkingLevel || '';
		for (const text of collectOptionTexts(el)) {
			const split = GC.splitModelAndThinking ? GC.splitModelAndThinking(text) : { model: text, thinkingLevel: '' };
			if (!thinkingLevel && split.thinkingLevel) thinkingLevel = split.thinkingLevel;
			if (!thinkingLevel && GC.parseThinkingLevel) {
				const lvl = GC.parseThinkingLevel(text);
				if (lvl) thinkingLevel = lvl.canonical;
			}
			if (!model) {
				const cleaned = cleanModelText(split.model);
				if (cleaned) model = cleaned;
			}
		}
		if (!model) model = cleanModelText(splitFull.model);
		return { model, thinkingLevel };
	}

	function queryAllWithShadow(root, selector, walkDescendants = false) {
		if (!root || !selector) return [];
		const out = [];
		const seen = new Set();
		const visitedScopes = new Set();
		const visit = (scope) => {
			if (!scope || visitedScopes.has(scope)) return;
			visitedScopes.add(scope);
			if (typeof scope.querySelectorAll === 'function') {
				try {
					for (const node of scope.querySelectorAll(selector)) {
						if (!seen.has(node)) {
							seen.add(node);
							out.push(node);
						}
					}
				} catch {
					// Ignore unsupported selectors in minimal test harnesses.
				}
			}
			if (walkDescendants) {
				const stack = Array.from(scope.children || []);
				while (stack.length > 0) {
					const el = stack.pop();
					if (!el) continue;
					if (el.shadowRoot) visit(el.shadowRoot);
					if (el.children && el.children.length > 0) {
						for (const child of el.children) stack.push(child);
					}
				}
			}
		};
		visit(root);
		return out;
	}

	function readModelOptionNodes() {
		const modeMenu = findModeMenu();
		let nodes = [];
		if (modeMenu) {
			nodes = queryAllWithShadow(modeMenu, MODE_MENU_ITEM_SELECTOR, true);
			// Also include thinking-level submenu items if referenced via aria-controls outside modeMenu.
			const seen = new Set(nodes);
			for (const item of [...nodes]) {
				const subId = item.getAttribute?.('aria-controls');
				if (!subId) continue;
				const subMenu = findById(subId);
				if (!subMenu) continue;
				for (const subItem of queryAllWithShadow(subMenu, MODE_MENU_ITEM_SELECTOR, true)) {
					if (!seen.has(subItem)) {
						seen.add(subItem);
						nodes.push(subItem);
					}
				}
			}
		} else if (GC.DOM.MODEL_OPTION) {
			if (typeof document.querySelectorAll === 'function') {
				nodes = queryAllWithShadow(document, GC.DOM.MODEL_OPTION, false);
			} else {
				const one = document.querySelector(GC.DOM.MODEL_OPTION);
				nodes = one ? [one] : [];
			}
		}
		// Never scrape unrelated modal dialogs ("Not now", upgrade prompts, etc.) and keep outermost
		// matched option nodes only so nested elements never duplicate an option.
		const filtered = nodes.filter((node) => !node?.closest?.(DIALOG_ANCESTOR_SELECTOR));
		const nodeSet = new Set(filtered);
		return filtered.filter((node) => {
			let parent = node?.parentElement;
			while (parent) {
				if (nodeSet.has(parent)) return false;
				parent = parent.parentElement;
			}
			return true;
		});
	}

	function scanMenuNodes() {
		const nodes = readModelOptionNodes();
		const modelItems = [];
		const thinkingItems = [];
		let checkedModel = '';
		let checkedThinking = '';
		for (const el of nodes) {
			const entry = classifyOptionNode(el);
			if (!entry) continue;
			const isChecked = el.getAttribute?.('aria-checked') === 'true';
			if (entry.kind === 'thinking') {
				thinkingItems.push({ el, canonical: entry.canonical, label: entry.label, checked: isChecked });
				if (isChecked) checkedThinking = entry.canonical;
			} else if (entry.kind === 'model') {
				modelItems.push({ el, name: entry.name, checked: isChecked });
				if (isChecked) checkedModel = entry.name;
			}
		}
		return { nodes, modelItems, thinkingItems, checkedModel, checkedThinking };
	}

	let currentConversationId = null;
	let usageState = null;
	let usageIsSeeded = false;
	let usageSource = 'none';
	let lastUsageUpdateMs = 0;
	let lastUsageAttemptMs = 0;
	let usageRead = null;
	let usageRerun = false;
	let expiredRetries = 0;
	let build = null;
	let plan = null;
	let activeModel = '';
	let activeThinkingLevel = '';
	const availableModels = [];
	const availableThinkingLevels = [];
	let lastPersistedModels = '';
	let lastPersistedThinking = '';
	let modelCheckTimer = null;
	let modelCheckFollowupTimer = null;
	let currentSettings = { ...GC.SETTINGS_DEFAULTS };
	let defaultModel = '';
	let defaultThinkingLevel = '';
	let defaultAppliedForVisit = false;
	let defaultApplyAttempts = 0;
	let defaultSwitching = false;
	let defaultSwitchTimer = null;
	let cancelDefaultSwitch = null;
	let menuProbedThisLoad = false;
	let probeAttempts = 0;
	let liveMenuScanned = false;
	let probeSwitching = false;
	let cancelModelProbe = null;
	let pendingUsageRefresh = false;
	let pendingConversationRefresh = false;
	const rolloverHandled = { session: null, weekly: null };

	const ui = new GC.ui.CounterUI({
		onUsageRefresh: refreshUsage,
		onExport: exportConversation
	});
	ui.initialize();

	const outline = GC.outline?.ChatOutline ? new GC.outline.ChatOutline() : null;
	outline?.initialize();

	// --- model detection & default model auto-switch --------------------------

	function persistKnownModels() {
		const storage = GC.getStorage();
		if (!storage || !GC.KNOWN_MODELS_KEY) return;
		const serialized = JSON.stringify(availableModels);
		if (serialized === lastPersistedModels) return;
		lastPersistedModels = serialized;
		Promise.resolve(storage.set({ [GC.KNOWN_MODELS_KEY]: [...availableModels] })).catch(() => {});
	}

	function persistKnownThinkingLevels() {
		const storage = GC.getStorage();
		if (!storage || !GC.KNOWN_THINKING_KEY || availableThinkingLevels.length === 0) return;
		const serialized = JSON.stringify(availableThinkingLevels);
		if (serialized === lastPersistedThinking) return;
		lastPersistedThinking = serialized;
		Promise.resolve(storage.set({ [GC.KNOWN_THINKING_KEY]: [...availableThinkingLevels] })).catch(() => {});
	}

	function rememberModels(names, { replace = false } = {}) {
		const source = replace ? (names || []) : [...availableModels, ...(names || [])];
		const cleaned = (GC.cleanModelList ? GC.cleanModelList(source) : source).slice(0, AVAILABLE_MODELS_MAX);
		if (cleaned.length === 0) return false;
		const changed = cleaned.length !== availableModels.length || cleaned.some((v, i) => v !== availableModels[i]);
		if (!changed) return false;
		availableModels.length = 0;
		availableModels.push(...cleaned);
		persistKnownModels();
		return true;
	}

	function rememberThinkingLevels(levels) {
		let changed = false;
		for (const raw of levels || []) {
			const parsed = GC.parseThinkingLevel ? GC.parseThinkingLevel(raw) : null;
			if (!parsed) continue;
			if (!availableThinkingLevels.includes(parsed.canonical)) {
				availableThinkingLevels.push(parsed.canonical);
				changed = true;
			}
		}
		if (changed) persistKnownThinkingLevels();
		return changed;
	}

	async function loadKnownModels() {
		if (!GC.KNOWN_MODELS_KEY) return;
		const stored = (await GC.storageGet(GC.KNOWN_MODELS_KEY))?.[GC.KNOWN_MODELS_KEY];
		if (Array.isArray(stored)) {
			const cleaned = (GC.cleanModelList ? GC.cleanModelList([...availableModels, ...stored]) : stored).slice(0, AVAILABLE_MODELS_MAX);
			const differsFromStored = cleaned.length !== stored.length || cleaned.some((v, i) => v !== stored[i]);
			const differsFromLocal = cleaned.length !== availableModels.length || cleaned.some((v, i) => v !== availableModels[i]);
			if (differsFromLocal) {
				availableModels.length = 0;
				availableModels.push(...cleaned);
			}
			// Self-heal polluted legacy lists immediately in storage.
			if (differsFromStored) {
				lastPersistedModels = '';
				persistKnownModels();
			} else {
				lastPersistedModels = JSON.stringify(availableModels);
			}
		}
		if (GC.KNOWN_THINKING_KEY) {
			const storedThinking = (await GC.storageGet(GC.KNOWN_THINKING_KEY))?.[GC.KNOWN_THINKING_KEY];
			if (Array.isArray(storedThinking)) {
				for (const raw of storedThinking) {
					const parsed = GC.parseThinkingLevel ? GC.parseThinkingLevel(raw) : null;
					if (parsed && !availableThinkingLevels.includes(parsed.canonical)) availableThinkingLevels.push(parsed.canonical);
				}
				lastPersistedThinking = JSON.stringify(availableThinkingLevels);
			}
		}
	}

	function syncModelInfo() {
		let uiChanged = false;
		const pickerState = readDomPickerState();
		const { modelItems, thinkingItems, checkedModel, checkedThinking } = scanMenuNodes();
		const nextModel = checkedModel || pickerState.model;
		if (nextModel && nextModel !== activeModel) {
			activeModel = nextModel;
			uiChanged = true;
		}
		const nextThinking = checkedThinking || pickerState.thinkingLevel;
		if (nextThinking !== activeThinkingLevel && (nextThinking || nextModel)) {
			activeThinkingLevel = nextThinking;
			uiChanged = true;
		}
		if (nextThinking) rememberThinkingLevels([nextThinking]);
		if (modelItems.length >= 2) {
			liveMenuScanned = true;
			menuProbedThisLoad = true;
			rememberModels(modelItems.map((m) => m.name), { replace: true });
		} else {
			if (pickerState.model && !liveMenuScanned) rememberModels([pickerState.model]);
			if (modelItems.length > 0) rememberModels(modelItems.map((m) => m.name));
		}
		if (thinkingItems.length > 0) rememberThinkingLevels(thinkingItems.map((item) => item.canonical));
		if (uiChanged) ui.setModelInfo?.({ activeModel, activeThinkingLevel });
	}

	function isReplyBusy() {
		return !!(document.querySelector(GC.DOM.BUSY) || (GC.DOM.STOP_BUTTON && document.querySelector(GC.DOM.STOP_BUTTON)));
	}

	function matchModelScore(candidate, target) {
		if (typeof GC.matchModelName === 'function') return GC.matchModelName(candidate, target);
		const a = String(candidate || '').trim().toLowerCase();
		const b = String(target || '').trim().toLowerCase();
		if (!a || !b) return 0;
		return a === b ? 3 : a.includes(b) ? 1 : 0;
	}

	function isModelMatched(current, target) {
		const score = matchModelScore(current, target);
		if (score >= 2) return true;
		// Non-ASCII names (e.g. Chinese model tiers) may not have ASCII word boundaries.
		return score >= 1 && Array.from(String(target || '')).some((ch) => ch.codePointAt(0) > 127);
	}

	function hasOverlayContent() {
		const picker = findModelPicker();
		if (picker?.getAttribute?.('aria-expanded') === 'true') return true;
		const modeMenu = findModeMenu(picker);
		if (modeMenu) {
			if (modeMenu.getAttribute?.('data-visible') === 'true') return true;
			if (modeMenu.getAttribute?.('data-visible') === 'false') return false;
		}
		if (readModelOptionNodes().length > 0) return true;
		const overlay = GC.DOM.OVERLAY_CONTAINER && document.querySelector?.(GC.DOM.OVERLAY_CONTAINER);
		if (overlay && overlay.children && overlay.children.length > 0) return true;
		if (typeof document.querySelector === 'function') {
			if (document.querySelector('.cdk-overlay-pane, .cdk-overlay-backdrop, .mat-mdc-menu-panel, .mdc-menu-surface--open')) return true;
			try {
				if (document.querySelector('.cdk-overlay-popover:popover-open, [popover]:popover-open')) return true;
			} catch {
				// Ignore unsupported :popover-open selector in non-browser harnesses.
			}
		}
		return false;
	}

	function waitForOverlayClear(onClear) {
		const deadline = Date.now() + STEALTH_OVERLAY_WAIT_MAX_MS;
		let timer = null;
		let cancelled = false;
		const step = () => {
			if (cancelled) return;
			if (!hasOverlayContent() || Date.now() >= deadline) {
				timer = setTimeout(() => {
					timer = null;
					if (!cancelled) onClear();
				}, STEALTH_CLOSE_DELAY_MS);
				return;
			}
			timer = setTimeout(step, STEALTH_OVERLAY_POLL_MS);
		};
		step();
		return () => {
			cancelled = true;
			clearTimeout(timer);
			timer = null;
		};
	}

	function closeModelMenu(picker) {
		if (!hasOverlayContent()) return;
		const backdrop = typeof document.querySelector === 'function'
			? document.querySelector('.cdk-overlay-backdrop')
			: null;
		if (backdrop) {
			try {
				backdrop.click?.();
				return;
			} catch {
				// Fall through to Escape / picker toggle.
			}
		}
		const modeMenu = findModeMenu(picker);
		try {
			const KeyEvent = globalThis.KeyboardEvent;
			if (typeof KeyEvent === 'function') {
				const target = modeMenu || document;
				target?.dispatchEvent?.(new KeyEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
			}
		} catch {
			// Fallback to toggling the picker button below.
		}
		if (modeMenu) {
			if (modeMenu.getAttribute?.('data-visible') === 'true' || picker?.getAttribute?.('aria-expanded') === 'true') {
				picker?.click?.();
			}
			return;
		}
		if (readModelOptionNodes().length > 0) picker?.click?.();
	}

	function pickBestOption(items, target) {
		let bestEl = null;
		let bestScore = 0;
		for (const item of items) {
			const el = item?.el || item;
			const title = typeof item?.name === 'string' ? item.name : extractOptionTitle(el);
			let score = matchModelScore(title, target);
			if (score === 0) {
				const full = String(el?.textContent || '').replace(/\s+/g, ' ').trim();
				const fullScore = matchModelScore(full, target);
				if (fullScore > 0) score = Math.min(fullScore, 1);
			}
			if (score > bestScore) {
				bestScore = score;
				bestEl = el;
			}
		}
		return bestEl;
	}

	function pickThinkingOption(thinkingItems, target) {
		if (!target || !GC.matchThinkingLevel) return null;
		for (const item of thinkingItems) {
			if (GC.matchThinkingLevel(item.canonical, target)) return item.el;
		}
		return null;
	}

	function setStealthSwitch(active) {
		const root = document.documentElement;
		if (!root?.classList) return;
		if (active) {
			root.classList.add(STEALTH_SWITCH_CLASS);
			// Force synchronous style computation so overlay containers are hidden before Angular inserts them.
			void root.offsetHeight;
		} else {
			root.classList.remove(STEALTH_SWITCH_CLASS);
		}
	}

	function focusComposer() {
		if (!GC.DOM.CHAT_INPUT) return;
		const composer = document.querySelector(GC.DOM.CHAT_INPUT);
		if (!composer) return;
		const active = document.activeElement;
		const target = (typeof composer.querySelector === 'function' && composer.querySelector('[contenteditable="true"]')) || composer;
		if (active && active !== document.body && active !== document.documentElement) {
			if (active === composer || active === target || composer.contains?.(active)) return;
			const detached = typeof document.contains === 'function' && !document.contains(active);
			const isMenuOrPicker = detached || !!(
				(GC.DOM.MODEL_PICKER && active.closest?.(GC.DOM.MODEL_PICKER)) ||
				(GC.DOM.MODE_MENU && active.closest?.(GC.DOM.MODE_MENU)) ||
				(GC.DOM.MODEL_OPTION && active.closest?.(GC.DOM.MODEL_OPTION)) ||
				(GC.DOM.OVERLAY_CONTAINER && active.closest?.(GC.DOM.OVERLAY_CONTAINER))
			);
			if (!isMenuOrPicker) return;
		}
		try {
			target.focus?.();
		} catch {
			// Ignore focus errors in restricted contexts.
		}
	}

	function clearDefaultSwitchTimer() {
		clearTimeout(defaultSwitchTimer);
		defaultSwitchTimer = null;
	}

	function abortDefaultSwitch() {
		clearDefaultSwitchTimer();
		if (cancelDefaultSwitch) {
			const cancel = cancelDefaultSwitch;
			cancelDefaultSwitch = null;
			cancel();
		}
	}

	function hasDefaultPreference() {
		return !!(defaultModel || defaultThinkingLevel);
	}

	function scheduleDefaultModelSwitch() {
		clearDefaultSwitchTimer();
		if (!hasDefaultPreference() || currentConversationId || defaultAppliedForVisit || defaultSwitching) return;
		if (document.hidden || isReplyBusy()) return;
		defaultSwitchTimer = setTimeout(() => {
			defaultSwitchTimer = null;
			maybeApplyDefaultModel();
		}, DEFAULT_SWITCH_SETTLE_MS);
	}

	function isModeMenuCurrentlyOpen(picker = findModelPicker()) {
		if (picker?.getAttribute?.('aria-expanded') === 'true') return true;
		const modeMenu = findModeMenu(picker);
		if (modeMenu) {
			const vis = modeMenu.getAttribute?.('data-visible');
			if (vis === 'true') return true;
			if (vis === 'false') return false;
		}
		return readModelOptionNodes().length > 0;
	}

	function maybeApplyDefaultModel() {
		clearDefaultSwitchTimer();
		if (!hasDefaultPreference() || currentConversationId || defaultAppliedForVisit || defaultSwitching) return;
		if (document.hidden || isReplyBusy()) return;
		if (!GC.DOM.MODEL_PICKER) return;
		abortModelProbe();

		const picker = findModelPicker();
		if (!picker) {
			defaultApplyAttempts++;
			if (defaultApplyAttempts >= 10) defaultAppliedForVisit = true;
			return;
		}

		const pickerState = readDomPickerState();
		const modelAlreadyOk = !defaultModel || (pickerState.model && isModelMatched(pickerState.model, defaultModel));
		const thinkingAlreadyOk = !defaultThinkingLevel || (pickerState.thinkingLevel && GC.matchThinkingLevel(pickerState.thinkingLevel, defaultThinkingLevel));
		if (modelAlreadyOk && thinkingAlreadyOk) {
			defaultAppliedForVisit = true;
			return;
		}

		defaultSwitching = true;
		const hadMenuOpen = isModeMenuCurrentlyOpen(picker);
		let settled = false;
		let observer = null;
		let fallbackTimer = null;
		let thinkingTimer = null;
		let cancelOverlayWait = null;
		let failsafeTimer = null;

		const clearTimersAndObserver = () => {
			if (observer) {
				try {
					observer.disconnect();
				} catch {
					// Ignore observer teardown errors.
				}
				observer = null;
			}
			clearTimeout(fallbackTimer);
			fallbackTimer = null;
			clearTimeout(thinkingTimer);
			thinkingTimer = null;
			if (cancelOverlayWait) {
				cancelOverlayWait();
				cancelOverlayWait = null;
			}
			clearTimeout(failsafeTimer);
			failsafeTimer = null;
		};

		const cancel = () => {
			if (!settled) {
				settled = true;
				clearTimersAndObserver();
				if (!hadMenuOpen) {
					try {
						closeModelMenu(picker);
					} catch {
						// Ignore close errors.
					}
				}
			} else {
				clearTimersAndObserver();
			}
			setStealthSwitch(false);
			defaultSwitching = false;
			if (cancelDefaultSwitch === cancel) cancelDefaultSwitch = null;
		};
		cancelDefaultSwitch = cancel;

		const releaseStealth = () => {
			if (cancelOverlayWait) {
				cancelOverlayWait();
				cancelOverlayWait = null;
			}
			clearTimeout(thinkingTimer);
			thinkingTimer = null;
			clearTimeout(failsafeTimer);
			failsafeTimer = null;
			setStealthSwitch(false);
			defaultSwitching = false;
			if (cancelDefaultSwitch === cancel) cancelDefaultSwitch = null;
		};

		const finishNow = ({ markApplied = false, closeMenu = false } = {}) => {
			if (settled) return;
			settled = true;
			clearTimersAndObserver();
			if (closeMenu && !hadMenuOpen) {
				try {
					closeModelMenu(picker);
				} catch {
					// Ignore close errors.
				}
			}
			setStealthSwitch(false);
			defaultSwitching = false;
			if (markApplied) defaultAppliedForVisit = true;
			if (cancelDefaultSwitch === cancel) cancelDefaultSwitch = null;
		};

		const completeAfterSelection = (shouldCloseIfOpen) => {
			clearTimeout(failsafeTimer);
			failsafeTimer = null;
			if (shouldCloseIfOpen && !hadMenuOpen) {
				try {
					closeModelMenu(picker);
				} catch {
					// Ignore close errors.
				}
			}
			defaultAppliedForVisit = true;
			scheduleModelCheck();
			focusComposer();
			if (!hadMenuOpen) {
				cancelOverlayWait = waitForOverlayClear(releaseStealth);
			} else {
				releaseStealth();
			}
		};

		// Hard failsafe: guarantees .cdk-overlay-container can NEVER remain hidden.
		failsafeTimer = setTimeout(() => {
			if (!settled) {
				menuProbedThisLoad = true;
				finishNow({ markApplied: true, closeMenu: true });
			} else {
				releaseStealth();
			}
		}, DEFAULT_SWITCH_FAILSAFE_MS);

		const trySelect = () => {
			if (settled) return;
			if (currentConversationId || !hasDefaultPreference() || document.hidden || isReplyBusy()) {
				finishNow({ markApplied: false, closeMenu: true });
				return;
			}
			const { nodes, modelItems, checkedThinking } = scanMenuNodes();
			if (nodes.length === 0) return;

			menuProbedThisLoad = true;
			settled = true;
			if (observer) {
				try {
					observer.disconnect();
				} catch {
					// Ignore observer teardown errors.
				}
				observer = null;
			}
			clearTimeout(fallbackTimer);
			fallbackTimer = null;

			syncModelInfo();

			let clickedModel = false;
			if (!modelAlreadyOk && defaultModel) {
				const modelMatch = pickBestOption(modelItems, defaultModel);
				if (modelMatch) {
					try {
						modelMatch.click?.();
						clickedModel = true;
					} catch {
						// Proceed with cleanup even if the page handler throws.
					}
				}
			}

			const thinkingMatchesChecked = checkedThinking && GC.matchThinkingLevel && GC.matchThinkingLevel(checkedThinking, defaultThinkingLevel);
			const needThinking = !!defaultThinkingLevel && !thinkingAlreadyOk && !thinkingMatchesChecked;
			if (needThinking) {
				const applyThinkingStep = () => {
					const latest = scanMenuNodes();
					const thinkingMatch = pickThinkingOption(latest.thinkingItems, defaultThinkingLevel);
					if (thinkingMatch) {
						try {
							thinkingMatch.click?.();
						} catch {
							// Ignore handler errors.
						}
						completeAfterSelection(true);
						return true;
					}
					return false;
				};

				// If the menu stayed open (or we only needed thinking level), click it right now.
				if (applyThinkingStep()) return;

				// If clicking the model closed or re-rendered the menu, re-probe once briefly under stealth.
				if (clickedModel) {
					thinkingTimer = setTimeout(() => {
						thinkingTimer = null;
						if (applyThinkingStep()) return;
						if (readModelOptionNodes().length === 0 && !hadMenuOpen) {
							try {
								picker.click?.();
							} catch {
								completeAfterSelection(false);
								return;
							}
							thinkingTimer = setTimeout(() => {
								thinkingTimer = null;
								applyThinkingStep();
								if (!defaultAppliedForVisit) completeAfterSelection(true);
							}, THINKING_FOLLOWUP_DELAY_MS);
							return;
						}
						completeAfterSelection(true);
					}, THINKING_FOLLOWUP_DELAY_MS);
					return;
				}

				if (clickedModel) {
					completeAfterSelection(false);
					return;
				}
			}

			if (clickedModel) {
				completeAfterSelection(false);
				return;
			}

			if (!hadMenuOpen) {
				try {
					closeModelMenu(picker);
				} catch {
					// Ignore close errors.
				}
			}
			clearTimeout(failsafeTimer);
			failsafeTimer = null;
			defaultAppliedForVisit = true;
			if (!hadMenuOpen && hasOverlayContent()) {
				cancelOverlayWait = waitForOverlayClear(releaseStealth);
			} else {
				releaseStealth();
			}
		};

		if (!hadMenuOpen && typeof MutationObserver === 'function' && document.body) {
			try {
				observer = new MutationObserver(() => {
					trySelect();
				});
				observer.observe(document.body, { childList: true, subtree: true });
			} catch {
				observer = null;
			}
		}

		if (!hadMenuOpen) {
			setStealthSwitch(true);
			try {
				picker.click?.();
			} catch {
				finishNow({ markApplied: true, closeMenu: false });
				return;
			}
		}

		const scheduleFallback = (step) => {
			if (settled || step >= DEFAULT_SWITCH_FALLBACK_DELAYS.length) return;
			fallbackTimer = setTimeout(() => {
				fallbackTimer = null;
				trySelect();
				if (!settled) scheduleFallback(step + 1);
			}, DEFAULT_SWITCH_FALLBACK_DELAYS[step]);
		};

		if (hadMenuOpen) {
			fallbackTimer = setTimeout(() => {
				fallbackTimer = null;
				trySelect();
			}, 0);
		} else {
			scheduleFallback(0);
		}
	}

	function abortModelProbe() {
		if (cancelModelProbe) {
			const cancel = cancelModelProbe;
			cancelModelProbe = null;
			cancel();
		}
	}

	/**
	 * Silently probe Gemini's model picker once per page load under opacity:0 stealth so
	 * the popup always lists live selectable models and thinking levels automatically
	 * without requiring the user to click Gemini's dropdown first.
	 */
	function maybeProbeModelOptions() {
		if (menuProbedThisLoad || probeSwitching || defaultSwitching) return;
		if (document.hidden || isReplyBusy() || !GC.DOM.MODEL_PICKER) return;
		// If a default preference is pending on a new chat, let maybeApplyDefaultModel scan it in one pass.
		if (hasDefaultPreference() && !currentConversationId && !defaultAppliedForVisit) return;

		const picker = findModelPicker();
		if (!picker) return;

		// If the menu is already open, scan directly without touching the picker.
		if (readModelOptionNodes().length > 0) {
			syncModelInfo();
			menuProbedThisLoad = true;
			return;
		}

		probeAttempts++;
		if (probeAttempts >= 2) menuProbedThisLoad = true;
		probeSwitching = true;
		let settled = false;
		let observer = null;
		let fallbackTimer = null;
		let cancelOverlayWait = null;
		let failsafeTimer = null;

		const clearAll = () => {
			if (observer) {
				try {
					observer.disconnect();
				} catch {
					// Ignore teardown errors.
				}
				observer = null;
			}
			clearTimeout(fallbackTimer);
			fallbackTimer = null;
			if (cancelOverlayWait) {
				cancelOverlayWait();
				cancelOverlayWait = null;
			}
			clearTimeout(failsafeTimer);
			failsafeTimer = null;
		};

		const release = () => {
			clearAll();
			setStealthSwitch(false);
			probeSwitching = false;
			if (cancelModelProbe === cancel) cancelModelProbe = null;
		};

		const finish = (closeMenu) => {
			if (settled) return;
			settled = true;
			clearTimeout(failsafeTimer);
			failsafeTimer = null;
			if (observer) {
				try {
					observer.disconnect();
				} catch {
					// Ignore teardown errors.
				}
				observer = null;
			}
			clearTimeout(fallbackTimer);
			fallbackTimer = null;
			if (closeMenu) {
				try {
					closeModelMenu(picker);
				} catch {
					// Ignore close errors.
				}
			}
			focusComposer();
			cancelOverlayWait = waitForOverlayClear(release);
		};

		const cancel = () => {
			if (!settled) {
				settled = true;
				try {
					closeModelMenu(picker);
				} catch {
					// Ignore close errors.
				}
			}
			release();
		};
		cancelModelProbe = cancel;

		failsafeTimer = setTimeout(() => {
			if (!settled) {
				syncModelInfo();
				finish(true);
			} else {
				release();
			}
		}, DEFAULT_SWITCH_FAILSAFE_MS);

		const tryRead = () => {
			if (settled) return;
			if (document.hidden || isReplyBusy()) {
				finish(true);
				return;
			}
			const { modelItems } = scanMenuNodes();
			// Wait until at least 2 model options are rendered so a partially hydrated menu never closes early.
			if (modelItems.length < 2) return;
			menuProbedThisLoad = true;
			syncModelInfo();
			finish(true);
		};

		if (typeof MutationObserver === 'function' && document.body) {
			try {
				observer = new MutationObserver(() => {
					tryRead();
				});
				observer.observe(document.body, { childList: true, subtree: true });
			} catch {
				observer = null;
			}
		}

		setStealthSwitch(true);
		try {
			picker.click?.();
		} catch {
			release();
			return;
		}

		const scheduleFallback = (step) => {
			if (settled || step >= DEFAULT_SWITCH_FALLBACK_DELAYS.length) return;
			fallbackTimer = setTimeout(() => {
				fallbackTimer = null;
				tryRead();
				if (!settled) scheduleFallback(step + 1);
			}, DEFAULT_SWITCH_FALLBACK_DELAYS[step]);
		};
		scheduleFallback(0);
	}

	function scheduleModelCheck() {
		clearTimeout(modelCheckTimer);
		clearTimeout(modelCheckFollowupTimer);
		modelCheckTimer = setTimeout(() => {
			modelCheckTimer = null;
			syncModelInfo();
		}, 120);
		modelCheckFollowupTimer = setTimeout(() => {
			modelCheckFollowupTimer = null;
			syncModelInfo();
		}, 350);
	}

	function watchModelPicker() {
		document.addEventListener('click', (e) => {
			const target = e?.target;
			const el = target?.closest ? target : target?.parentElement;
			if (!el?.closest) return;
			const hitPicker = GC.DOM.MODEL_PICKER && el.closest(GC.DOM.MODEL_PICKER);
			const hitOption = (GC.DOM.MODEL_OPTION && el.closest(GC.DOM.MODEL_OPTION)) ||
				(GC.DOM.MODE_MENU && el.closest(GC.DOM.MODE_MENU));
			if ((hitPicker || hitOption) && !probeSwitching && !defaultSwitching) {
				abortModelProbe();
			}
			if (hitOption && !defaultSwitching && !probeSwitching) {
				// Respect a manual model selection on a new chat and never override it.
				clearDefaultSwitchTimer();
				defaultAppliedForVisit = true;
			}
			if (hitPicker || hitOption) {
				syncModelInfo();
				scheduleModelCheck();
			}
		}, true);
	}

	// --- usage ----------------------------------------------------------------

	function applyUsage(windows, source) {
		if (!windows) return;
		// A window whose reset has passed is over, whichever source sent it; Gemini's
		// next one has already begun, empty (GC.currentWindow), so that is shown.
		for (const key of ['session', 'weekly']) {
			if (GC.windowEnded(windows[key])) windows = { ...windows, [key]: GC.currentWindow(windows[key], key) };
		}
		usageState = windows;
		usageIsSeeded = source === 'snapshot';
		if (!usageIsSeeded) {
			usageSource = source;
			lastUsageUpdateMs = Date.now();
			persistSnapshot(windows);
		}
		ui.setUsage(windows);
	}

	/**
	 * Read usage. Resolves true when a reading was applied, false when it failed,
	 * so the refresh button can say so. A call while a read is out joins it and
	 * asks for one more after it: the read in flight may predate a reply.
	 */
	function refreshUsage() {
		if (document.hidden) {
			pendingUsageRefresh = true;
			return Promise.resolve(false);
		}
		pendingUsageRefresh = false;
		lastUsageAttemptMs = Date.now();
		if (usageRead) {
			usageRerun = true;
			return usageRead;
		}
		usageRead = readUsage().finally(() => {
			usageRead = null;
			if (usageRerun) {
				usageRerun = false;
				refreshUsage();
			}
		});
		return usageRead;
	}

	async function readUsage() {
		let parsed;
		try {
			const answer = await GC.bridge.requestUsage();
			build = typeof answer?.build === 'string' ? answer.build : build;
			parsed = GC.parseUsage(answer?.data);
			if (!parsed) throw new Error('no usage windows');
		} catch (e) {
			GC.noteError('usage', e);
			ui.setUsageStale(lastUsageUpdateMs || null);
			return false;
		}
		// Just after a rollover the server can still answer with the window that
		// ended. The next window is shown in its place (applyUsage); ask again
		// shortly to have it confirmed.
		const expired = ['session', 'weekly'].filter((k) => GC.windowEnded(parsed[k]));
		if (expired.length && expiredRetries++ < 3) setTimeout(refreshUsage, GC.CONST.USAGE_ROLLOVER_RETRY_MS);
		else if (!expired.length) expiredRetries = 0;
		applyUsage(parsed, 'rpc');
		ui.setUsageStale(false);
		return true;
	}

	// --- popup snapshot -------------------------------------------------------
	// The popup is its own document and cannot read this script's memory, so each
	// account's last reading is mirrored into extension storage under its own key,
	// with its own timestamp and the account's email for the popup's picker.

	// The page's account does not change without a full load, so once found its email is kept.
	let email = '';
	function readEmail() {
		for (const script of document.scripts || []) {
			if (email) break;
			email = GC.pageEmail(script.textContent);
		}
		return email;
	}

	async function persistSnapshot(windows) {
		const storage = GC.getStorage();
		if (!storage) return;
		try {
			await storage.set({
				[GC.snapshotKey(account())]: { updatedAt: Date.now(), account: account(), email: readEmail(), plan, session: windows.session, weekly: windows.weekly }
			});
		} catch (e) {
			GC.noteError('snapshot write', e);
		}
	}

	/**
	 * Show the last stored reading at once on load, only this account's. A window
	 * that has not reset is a floor (usage only rises within it); one that has is
	 * shown as the empty window that followed it.
	 */
	async function seedFromSnapshot() {
		const key = GC.snapshotKey(account());
		const snapshot = (await GC.storageGet(key))?.[key];
		if (!snapshot || usageState || snapshot.account !== account()) return;
		// One that has reset since is followed by the next, empty: shown as that.
		const usable = (w) => typeof w?.utilization === 'number' && Number.isFinite(Date.parse(w.resets_at));
		const session = usable(snapshot.session) ? GC.currentWindow(snapshot.session, 'session') : null;
		const weekly = usable(snapshot.weekly) ? GC.currentWindow(snapshot.weekly, 'weekly') : null;
		if (session || weekly) applyUsage({ session, weekly }, 'snapshot');
	}

	// --- conversation ---------------------------------------------------------

	const TURN_CACHE_MAX = 20;
	const turnCache = new Map();

	function setTurnCache(conversationId, entry) {
		if (!conversationId) return;
		if (turnCache.has(conversationId)) turnCache.delete(conversationId);
		turnCache.set(conversationId, entry);
		if (turnCache.size > TURN_CACHE_MAX) {
			const oldest = turnCache.keys().next().value;
			if (oldest !== undefined) turnCache.delete(oldest);
		}
	}

	let lastTurnCount = 0;
	// A new chat is read the moment it gets its id, often before the server has the
	// reply. A chat that has produced no count is read again a few times (tick).
	let countSeen = false;
	let emptyRefreshes = 0;
	let lastEmptyRefreshMs = 0;

	/** The chat's turns, oldest first; `truncated` when older ones were not read. */
	async function fetchTurns(conversationId, { full = false } = {}) {
		const cached = !full ? turnCache.get(conversationId) : null;
		const knownTurnIds = cached && cached.complete && cached.turns.length > 0
			? cached.turns.map((t) => t.id).filter(Boolean)
			: [];
		const data = knownTurnIds.length > 0
			? await GC.bridge.requestConversation(conversationId, { knownTurnIds })
			: await GC.bridge.requestConversation(conversationId);
		const incoming = GC.conversation.parseConversation(data);
		const turns = data?.partial === true && cached && typeof GC.conversation.mergeTurns === 'function'
			? GC.conversation.mergeTurns(cached.turns, incoming)
			: incoming;
		setTurnCache(conversationId, { turns: turns.slice(), complete: data?.truncated !== true });
		turns.truncated = data?.truncated === true;
		return turns;
	}

	// Several things read the same chat (a reply's end, its retry, the empty-chat
	// re-read); only the newest read may set the count, or a slow older one would
	// land last and take it back down.
	let readSeq = 0;

	async function refreshConversation() {
		const id = currentConversationId;
		const seq = ++readSeq;
		if (!id) {
			pendingConversationRefresh = false;
			ui.setConversationMetrics();
			outline?.setTurns([]);
			return null;
		}
		if (document.hidden) {
			pendingConversationRefresh = true;
			return null;
		}
		pendingConversationRefresh = false;
		let turns;
		try {
			turns = await fetchTurns(id);
		} catch (e) {
			GC.noteError('conversation', e);
			return null;
		}
		// Navigated away while it loaded, or a newer read was started: not ours to show.
		if (id !== currentConversationId || seq !== readSeq) return null;
		const metrics = GC.conversation.computeMetrics(turns);
		if (metrics.totalTokens > 0) countSeen = true;
		lastTurnCount = turns.length;
		ui.setConversationMetrics({ ...metrics, truncated: turns.truncated });
		outline?.setTurns(turns);
		return turns;
	}

	/** The title Gemini gives the tab, without its " - Google Gemini" suffix. */
	function chatTitle() {
		return document.title.replace(/\s*[-|]\s*(Google\s+)?Gemini\s*$/i, '').trim() || 'Gemini conversation';
	}

	async function exportConversation(format) {
		const id = currentConversationId;
		if (!id) return;
		// Fresh full read rather than the cached slice, so the export has every turn.
		const turns = await fetchTurns(id, { full: true });
		// Nothing readable is a failure to show, not a silent no-op.
		if (!turns.some((t) => t.prompt || t.reply || t.docs.length || t.files.length)) throw new Error('nothing to export');
		GC.exportChat.download(turns, chatTitle(), format, { truncated: turns.truncated });
	}

	// --- draft token counting -------------------------------------------------

	const DRAFT_DEBOUNCE_MS = 120;
	let draftTokens = 0;
	let lastDraftText = '';
	let draftTimer = null;

	function readDraftRaw() {
		if (!GC.DOM.CHAT_INPUT) return '';
		const inputEl = document.querySelector(GC.DOM.CHAT_INPUT);
		return inputEl ? (inputEl.textContent || '') : '';
	}

	function applyDraftTokens(count) {
		const next = typeof count === 'number' && Number.isFinite(count) && count > 0 ? count : 0;
		if (next === draftTokens) return;
		draftTokens = next;
		ui.setDraftTokens?.(draftTokens);
	}

	function syncDraftTokens(force = false) {
		const raw = readDraftRaw();
		if (!force && raw === lastDraftText) return;
		lastDraftText = raw;
		if (!raw.trim()) {
			applyDraftTokens(0);
			return;
		}
		applyDraftTokens(GC.conversation.countDraftTokens?.(raw) || 0);
	}

	function resetDraftTokens() {
		clearTimeout(draftTimer);
		draftTimer = null;
		lastDraftText = readDraftRaw();
		applyDraftTokens(0);
	}

	function scheduleDraftUpdate() {
		clearTimeout(draftTimer);
		draftTimer = setTimeout(() => {
			draftTimer = null;
			syncDraftTokens(true);
		}, DRAFT_DEBOUNCE_MS);
	}

	function watchDraft() {
		const onEdit = (e) => {
			const target = e?.target;
			const el = target?.closest ? target : target?.parentElement;
			if (!GC.DOM.CHAT_INPUT || !el?.closest?.(GC.DOM.CHAT_INPUT)) return;
			scheduleDraftUpdate();
		};
		for (const evt of ['input', 'keyup', 'paste', 'cut']) {
			document.addEventListener(evt, onEdit, true);
		}
	}

	/**
	 * A reply has finished. Gemini renders it from its own channel and does not
	 * re-read the conversation, so this is what moves the count between page loads.
	 * The server can lag the screen by a moment: if the read does not yet have a new
	 * turn, or failed, it is tried once more.
	 */
	async function handleReplyEnd() {
		const before = lastTurnCount;
		emptyRefreshes = 0;
		resetDraftTokens();
		syncModelInfo();
		refreshUsage();
		if (document.hidden) {
			pendingConversationRefresh = true;
			return;
		}
		const turns = await refreshConversation();
		if (!turns || turns.length <= before) setTimeout(refreshConversation, GC.CONST.REPLY_RETRY_MS);
	}

	/**
	 * Gemini marks a reply in progress with `aria-busy="true"` on its text, an
	 * attribute rather than words, so it holds in every language. The flag drops for
	 * a few milliseconds as a reply starts (and during Thinking while the Stop button
	 * stays visible), so the end is both signals staying down for REPLY_SETTLE_MS. A
	 * one-word reply can raise and drop it between two looks, so the mutation records
	 * are read too.
	 */
	let checkReplyState = null;

	function watchReplies() {
		let busy = false;
		let sawBusy = false;
		let checkTimer = null;
		let settleTimer = null;
		const isBusy = () => !!(document.querySelector(GC.DOM.BUSY) || (GC.DOM.STOP_BUTTON && document.querySelector(GC.DOM.STOP_BUTTON)));
		const check = () => {
			clearTimeout(checkTimer);
			checkTimer = null;
			const now = isBusy();
			if (now) {
				if (!busy) resetDraftTokens();
				busy = true;
				sawBusy = false;
				clearTimeout(settleTimer);
				settleTimer = null;
				return;
			}
			if (!busy && !sawBusy) return;
			busy = false;
			sawBusy = false;
			clearTimeout(settleTimer);
			settleTimer = setTimeout(() => {
				settleTimer = null;
				if (!isBusy()) handleReplyEnd();
				else busy = true;
			}, GC.CONST.REPLY_SETTLE_MS);
		};
		checkReplyState = check;
		new MutationObserver((records) => {
			if (records.some((r) => r.type === 'attributes' && (r.oldValue === 'true' || r.target?.getAttribute?.('aria-busy') === 'true'))) {
				if (!busy && !sawBusy) resetDraftTokens();
				sawBusy = true;
			}
			if (!checkTimer) checkTimer = setTimeout(check, 150);
		}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-busy'] });
	}

	// --- navigation -----------------------------------------------------------

	let lastPath = null;

	function handleUrlChange() {
		const path = window.location.pathname;
		if (path === lastPath) return;
		const navigated = lastPath !== null;
		lastPath = path;
		if (navigated) resetDraftTokens();
		const previous = currentConversationId;
		currentConversationId = getConversationId();
		abortDefaultSwitch();
		abortModelProbe();
		if (!currentConversationId) {
			defaultAppliedForVisit = false;
			defaultApplyAttempts = 0;
		}
		ui.attachUsageLine();
		ui.attachHeader();
		syncModelInfo();
		if (!currentConversationId) scheduleDefaultModelSwitch();
		if (currentConversationId === previous) return;
		countSeen = false;
		emptyRefreshes = 0;
		lastEmptyRefreshMs = Date.now();
		lastTurnCount = 0;
		// The last chat's count is not this one's, and would stay if this read failed.
		ui.setConversationMetrics();
		outline?.setTurns([]);
		refreshConversation();
	}

	// --- settings -------------------------------------------------------------

	function applySettingsState(raw) {
		currentSettings = { ...GC.SETTINGS_DEFAULTS, ...(raw || {}) };
		ui.applySettings(currentSettings);
		outline?.applySettings(currentSettings);
		const nextDefault = typeof currentSettings.defaultModel === 'string'
			? currentSettings.defaultModel.replace(/\s+/g, ' ').trim().slice(0, MODEL_NAME_MAX_LEN)
			: '';
		const parsedThinking = typeof currentSettings.defaultThinkingLevel === 'string' && GC.parseThinkingLevel
			? GC.parseThinkingLevel(currentSettings.defaultThinkingLevel)?.canonical || ''
			: '';
		const modelChanged = nextDefault !== defaultModel;
		const thinkingChanged = parsedThinking !== defaultThinkingLevel;
		if (modelChanged || thinkingChanged) {
			defaultModel = nextDefault;
			defaultThinkingLevel = parsedThinking;
			if (hasDefaultPreference() && !currentConversationId) {
				abortDefaultSwitch();
				abortModelProbe();
				defaultAppliedForVisit = false;
				defaultApplyAttempts = 0;
				maybeApplyDefaultModel();
			} else if (!hasDefaultPreference()) {
				abortDefaultSwitch();
				abortModelProbe();
			}
		}
	}

	async function loadSettings() {
		applySettingsState((await GC.storageGet(GC.SETTINGS_KEY))?.[GC.SETTINGS_KEY]);
	}

	globalThis.chrome?.storage?.onChanged?.addListener?.((changes, area) => {
		if (area === 'local' && changes[GC.SETTINGS_KEY]) applySettingsState(changes[GC.SETTINGS_KEY].newValue);
	});

	// --- diagnostics ----------------------------------------------------------
	// Their own key, so a report carries them even before any usage was read.

	let lastDiag = '';
	function publishDiagnostics() {
		const storage = GC.getStorage();
		if (!storage) return;
		try {
			const diag = { ...ui.getDiagnostics(), build, plan, usageFrom: usageSource, account: account() };
			const text = JSON.stringify(diag);
			if (text === lastDiag) return;
			lastDiag = text;
			Promise.resolve(storage.set({ [GC.DIAG_KEY]: diag })).catch(() => {});
		} catch (e) {
			GC.noteError('diagnostics', e);
		}
	}

	// --- clock ----------------------------------------------------------------

	let ticks = 0;
	function tick() {
		// Angular navigates with pushState, which a content script cannot hear; a
		// look once a second costs nothing and catches every way of changing chats.
		handleUrlChange();
		const now = Date.now();

		// The sidebar can render after the first usage reading; the snapshot is
		// written again once the plan is known, so the popup heading gets it.
		if (!plan || plan === 'FREE') {
			const read = readPlan();
			if (read && read !== plan) {
				plan = read;
				ui.setPlan(plan);
				if (usageState && !usageIsSeeded) persistSnapshot(usageState);
			}
		}

		syncModelInfo();

		if (!document.hidden) {
			if (!defaultSwitchTimer) maybeApplyDefaultModel();
			if (!menuProbedThisLoad && !defaultSwitching) maybeProbeModelOptions();
			syncDraftTokens();
			if (checkReplyState) checkReplyState();
			ui.tick();
			outline?.tick();
			if (ticks++ % 5 === 0) publishDiagnostics();

			if (pendingConversationRefresh && currentConversationId) refreshConversation();
			else if (currentConversationId && !countSeen && emptyRefreshes < GC.CONST.EMPTY_REFRESH_MAX &&
				now - lastEmptyRefreshMs >= GC.CONST.EMPTY_REFRESH_MS) {
				lastEmptyRefreshMs = now;
				emptyRefreshes++;
				refreshConversation();
			}

			if (pendingUsageRefresh || now - Math.max(lastUsageUpdateMs, lastUsageAttemptMs) >= GC.CONST.USAGE_POLL_MS) refreshUsage();
		}

		// A window that ends while the page is open rolls straight into the next
		// (Gemini's do not wait for a message), and usage is read to confirm it.
		for (const key of ['session', 'weekly']) {
			const w = usageState?.[key];
			const resetMs = w?.resets_at ? Date.parse(w.resets_at) : null;
			if (resetMs && now >= resetMs && rolloverHandled[key] !== resetMs) {
				rolloverHandled[key] = resetMs;
				usageState = { ...usageState, [key]: GC.currentWindow(w, key) };
				ui.setUsage(usageState);
				refreshUsage();
			}
		}
	}

	loadSettings();
	loadKnownModels();
	watchReplies();
	watchDraft();
	watchModelPicker();
	window.addEventListener('popstate', handleUrlChange);
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) return;
		if (pendingConversationRefresh && currentConversationId) refreshConversation();
		if (pendingUsageRefresh) refreshUsage();
	});
	seedFromSnapshot().finally(refreshUsage);
	handleUrlChange();

	// Exposed for tests: this file is one IIFE with no other seam.
	GC.main = {
		tick,
		handleReplyEnd,
		refreshUsage,
		applyDefaultModel: maybeApplyDefaultModel,
		readState: () => ({
			usage: usageState,
			seeded: usageIsSeeded,
			conversationId: currentConversationId,
			plan,
			usageFrom: usageSource,
			activeModel,
			activeThinkingLevel,
			availableModels: [...availableModels],
			availableThinkingLevels: [...availableThinkingLevels],
			defaultModel,
			defaultThinkingLevel,
			draftTokens
		})
	};

	setInterval(tick, 1000);
})();
