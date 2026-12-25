(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const tr = (key, fallback, vars) => {
		if (typeof GC.t === 'function') return GC.t(key, vars);
		let out = fallback;
		if (vars && typeof vars === 'object') {
			for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v ?? ''));
		}
		return out;
	};

	function formatResetCountdown(timestampMs) {
		const diffMs = timestampMs - Date.now();
		if (diffMs <= 0) return '0s';
		const totalSeconds = Math.floor(diffMs / 1000);
		if (totalSeconds < 60) return `${totalSeconds}s`;
		const totalMinutes = Math.round(totalSeconds / 60);
		if (totalMinutes < 60) return `${totalMinutes}m`;
		const hours = Math.floor(totalMinutes / 60);
		if (hours < 24) return `${hours}h ${totalMinutes % 60}m`;
		return `${Math.floor(hours / 24)}d ${hours % 24}h`;
	}

	/** "4 minutes ago", for a figure that could not be refreshed. */
	function formatAgo(ms) {
		const minutes = Math.max(0, Math.round((Date.now() - ms) / 60000));
		if (minutes < 1) return tr('agoJustNow', 'just now');
		if (minutes < 60) return tr('agoMinutes', '{n} minute{plural} ago', { n: minutes, plural: minutes === 1 ? '' : 's' });
		const hours = Math.round(minutes / 60);
		return tr('agoHours', '{n} hour{plural} ago', { n: hours, plural: hours === 1 ? '' : 's' });
	}

	const CONTEXT_PLANS = Array.isArray(GC.PLATFORM?.planOrder) ? GC.PLATFORM.planOrder : ['FREE', 'PLUS', 'PRO', 'ULTRA'];
	const PLAN_LABELS = GC.PLATFORM?.planLabels || { FREE: 'Free', PLUS: 'Plus', PRO: 'Pro', ULTRA: 'Ultra' };
	const FALLBACK_PLAN_WINDOWS = GC.PLATFORM?.planWindows || { FREE: 32000, PLUS: 128000, PRO: 1000000, ULTRA: 1000000 };
	const USAGE_LABELS = GC.PLATFORM?.usageLabels || {};

	function getPlanWindow(plan) {
		if (typeof GC.planWindow === 'function') return GC.planWindow(plan);
		const map = GC.PLAN_WINDOWS || FALLBACK_PLAN_WINDOWS;
		return plan && Object.prototype.hasOwnProperty.call(map, plan) ? map[plan] : null;
	}

	function compactTokens(n) {
		if (typeof GC.formatCompactTokens === 'function') return GC.formatCompactTokens(n);
		if (typeof n !== 'number' || !Number.isFinite(n)) return '0';
		if (n >= 1000000) return `${+(n / 1000000).toFixed(1)}M`;
		if (n >= 1000) return `${+(n / 1000).toFixed(1)}K`;
		return String(Math.round(n));
	}

	function chipTokens(n) {
		if (typeof GC.formatChipTokens === 'function') return GC.formatChipTokens(n);
		const num = Number(n);
		if (!Number.isFinite(num) || num <= 0) return '0';
		return num >= 10000 ? compactTokens(num) : Math.round(num).toLocaleString();
	}

	function formatPct(pct) {
		if (!Number.isFinite(pct) || pct <= 0) return '0%';
		if (pct < 0.1) return '<0.1%';
		if (pct < 9.95) return `${pct.toFixed(1)}%`;
		return `${Math.round(pct)}%`;
	}

	// One tooltip for the whole UI, drawn to Gemini's own tooltip spec (styles.css).
	const TOOLTIP_DELAY_MS = 300;
	// Long enough to carry the pointer from the element onto its tooltip.
	const TOOLTIP_GRACE_MS = 200;
	let sharedTip = null;
	let tipOwner = null;
	let tipAction = null;
	let tipGraceTimer = null;

	function tipElement() {
		if (!sharedTip) {
			sharedTip = document.createElement('div');
			sharedTip.className = 'gc-tooltip';
			sharedTip.id = 'gc-tooltip';
			sharedTip.setAttribute('role', 'tooltip');
			// A tooltip that offers an action has to be reachable: it stays while the
			// pointer is on it, and clicking it does what it says.
			sharedTip.addEventListener('pointerenter', () => clearTimeout(tipGraceTimer));
			sharedTip.addEventListener('pointerleave', () => hideTip(tipOwner));
			sharedTip.addEventListener('click', (e) => tipAction?.(e));
		}
		if (!sharedTip.parentElement) document.body.appendChild(sharedTip);
		return sharedTip;
	}

	function hideTip(owner) {
		clearTimeout(tipGraceTimer);
		if (!sharedTip || (owner && tipOwner !== owner)) return;
		sharedTip.classList.remove('gc-tooltip--on', 'gc-tooltip--action');
		tipOwner?.removeAttribute?.('aria-describedby');
		tipOwner = null;
		tipAction = null;
	}

	/**
	 * Place a floating box beside `anchor`, kept inside the window: below it by
	 * default when `below`, above otherwise, flipping when there is no room.
	 */
	function placeNear(box, anchor, gap, below = false) {
		box.style.left = '0px';
		box.style.top = '0px';
		const a = anchor.getBoundingClientRect();
		const b = box.getBoundingClientRect();
		const left = Math.max(8, Math.min(a.left + a.width / 2 - b.width / 2, window.innerWidth - b.width - 8));
		const under = a.bottom + gap;
		const over = a.top - b.height - gap;
		let top;
		if (below) top = under + b.height > window.innerHeight - 8 && over >= 8 ? over : under;
		else top = over < 8 ? under : over;
		box.style.left = `${left}px`;
		box.style.top = `${top}px`;
	}

	function showTip(owner, text, hint, action) {
		const tip = tipElement();
		clearTimeout(tipGraceTimer);
		tip.replaceChildren(document.createTextNode(text));
		if (hint) tip.appendChild(Object.assign(document.createElement('span'), { className: 'gc-tooltip__hint', textContent: hint }));
		if (tipOwner && tipOwner !== owner) tipOwner.removeAttribute?.('aria-describedby');
		tipOwner = owner;
		tipAction = action;
		// Read out with its owner while shown.
		owner.setAttribute('aria-describedby', tip.id);
		// Below what sits in the top bar, above what sits in the composer.
		placeNear(tip, owner, 6, owner.getBoundingClientRect().top < window.innerHeight / 2);
		tip.classList.toggle('gc-tooltip--action', !!action);
		tip.classList.add('gc-tooltip--on');
	}

	/**
	 * Explain `element` on hover. With `hint` and `action`, the tooltip carries a
	 * cue ("Click for details") and is itself clickable: the cue is not decoration.
	 */
	function setupTooltip(element, text, hint = '', action = null) {
		if (!element) return;
		element.classList.add('gc-tooltipTrigger');
		let showTimer;
		let pressTimer;
		let hideTimer;
		const hide = () => {
			clearTimeout(showTimer);
			clearTimeout(pressTimer);
			clearTimeout(hideTimer);
			hideTip(element);
		};
		const show = () => showTip(element, typeof text === 'function' ? text() : text, typeof hint === 'function' ? hint() : hint, action);

		element.addEventListener('pointerenter', (e) => {
			if (e.pointerType !== 'mouse') return;
			clearTimeout(showTimer);
			clearTimeout(tipGraceTimer);
			showTimer = setTimeout(show, TOOLTIP_DELAY_MS);
		});
		element.addEventListener('pointerleave', (e) => {
			if (e.pointerType !== 'mouse') return;
			if (!action) return hide();
			clearTimeout(showTimer);
			clearTimeout(tipGraceTimer);
			tipGraceTimer = setTimeout(() => hideTip(element), TOOLTIP_GRACE_MS);
		});
		element.addEventListener('pointerdown', (e) => {
			if (e.pointerType === 'touch' || e.pointerType === 'pen') {
				pressTimer = setTimeout(() => {
					show();
					hideTimer = setTimeout(hide, 3000);
				}, 500);
			} else {
				hide(); // a click is its own answer
			}
		});
		element.addEventListener('pointerup', () => clearTimeout(pressTimer));
		element.addEventListener('pointercancel', hide);
		element.addEventListener('focus', () => {
			if (element.matches?.(':focus-visible')) show();
		});
		element.addEventListener('blur', hide);
	}

	const SVG_NS = 'http://www.w3.org/2000/svg';
	const CHIP_ARC_R = 6.5;
	const CHIP_ARC_CIRC = 2 * Math.PI * CHIP_ARC_R;
	const POPOVER_ARC_R = 56;
	const POPOVER_ARC_CIRC = 2 * Math.PI * POPOVER_ARC_R;
	const POPOVER_ARC_SWEEP = POPOVER_ARC_CIRC * (240 / 360);

	function svgEl(tag, attrs = {}) {
		const node = document.createElementNS(SVG_NS, tag);
		for (const [k, v] of Object.entries(attrs)) {
			const val = String(v);
			node.setAttribute(k, val);
			if (k === 'class' && node.classList) {
				for (const cls of val.split(/\s+/).filter(Boolean)) node.classList.add(cls);
			}
		}
		return node;
	}

	/** Slim rounded horizontal bar with a vertical elapsed-time pace marker for the composer usage dock. */
	function makeUsageBar() {
		const track = document.createElement('div');
		track.className = 'gc-usageBar';
		track.setAttribute('aria-hidden', 'true');
		const fill = document.createElement('div');
		fill.className = 'gc-usageBar__fill';
		const marker = document.createElement('span');
		marker.className = 'gc-usageBar__marker gc-hidden';
		track.append(fill, marker);
		return { bar: track, fill, marker };
	}

	/** Miniature orbital ring embedded inside the top-left context chip. */
	function makeChipArc() {
		const svg = svgEl('svg', {
			class: 'gc-chipArc',
			viewBox: '0 0 18 18',
			width: '16',
			height: '16',
			'aria-hidden': 'true'
		});
		const track = svgEl('circle', {
			class: 'gc-chipArc__track',
			cx: '9',
			cy: '9',
			r: String(CHIP_ARC_R)
		});
		const fill = svgEl('circle', {
			class: 'gc-chipArc__fill',
			cx: '9',
			cy: '9',
			r: String(CHIP_ARC_R)
		});
		svg.append(track, fill);
		return { svg, fill };
	}

	const CONTEXT_REDLINE_PCT = () => (typeof GC.CONTEXT_REDLINE_PCT === 'number' && GC.CONTEXT_REDLINE_PCT > 0 ? GC.CONTEXT_REDLINE_PCT : 60);

	function hasAttentionRedline(windowLimit) {
		if (typeof GC.hasAttentionRedline === 'function') return GC.hasAttentionRedline(windowLimit);
		return typeof windowLimit === 'number' && Number.isFinite(windowLimit) && windowLimit >= 512000;
	}

	function contextUrgency(pct, windowLimit = null) {
		const redline = CONTEXT_REDLINE_PCT();
		if (typeof GC.contextLevel === 'function') return GC.contextLevel(pct, { windowLimit, redlinePct: redline });
		if (!Number.isFinite(pct) || pct <= 0) return '';
		if (typeof windowLimit === 'number' && windowLimit > 0 && !hasAttentionRedline(windowLimit)) {
			if (pct >= 90) return 'warn';
			if (pct >= 75) return 'caution';
			return '';
		}
		if (pct >= redline) return 'warn';
		if (pct >= redline * 0.75) return 'caution';
		return '';
	}

	/** Large 240-deg orbital arc context window meter with 60% optimal attention redline tick. */
	function makeContextArcMeter(pct, level, countText, redlinePct = CONTEXT_REDLINE_PCT()) {
		const clamped = Math.max(0, Math.min(100, pct));
		const wrap = document.createElement('div');
		wrap.className = 'gc-popover__meter gc-arcMeter';

		const ringWrap = document.createElement('div');
		ringWrap.className = 'gc-arcMeter__ring';

		const svg = svgEl('svg', {
			class: 'gc-arcMeter__svg',
			viewBox: '0 0 152 108',
			'aria-hidden': 'true'
		});
		const defs = svgEl('defs');
		const grad = svgEl('linearGradient', {
			id: 'gcOrbitContextGrad',
			x1: '0%',
			y1: '100%',
			x2: '100%',
			y2: '0%'
		});
		grad.append(
			svgEl('stop', { offset: '0%', 'stop-color': 'var(--gc-arc-stop-0, #00849A)' }),
			svgEl('stop', { offset: '58%', 'stop-color': 'var(--gc-arc-stop-1, #00C8DC)' }),
			svgEl('stop', { offset: '100%', 'stop-color': 'var(--gc-arc-stop-2, #2CF5FF)' })
		);
		defs.appendChild(grad);
		svg.appendChild(defs);

		const track = svgEl('circle', {
			class: 'gc-arcMeter__track',
			cx: '76',
			cy: '72',
			r: String(POPOVER_ARC_R)
		});
		const fill = svgEl('circle', {
			class: `gc-arcMeter__fill${level ? ` gc-${level}` : ''}`,
			cx: '76',
			cy: '72',
			r: String(POPOVER_ARC_R)
		});
		const filledLen = clamped > 0 ? Math.max((clamped / 100) * POPOVER_ARC_SWEEP, 6) : 0;
		fill.style.strokeDasharray = `${filledLen.toFixed(2)} ${POPOVER_ARC_CIRC.toFixed(2)}`;
		svg.append(track, fill);

		if (typeof redlinePct === 'number' && redlinePct > 0 && redlinePct < 100) {
			const deg = -120 + (redlinePct / 100) * 240;
			const crossed = pct >= redlinePct;
			const redlineGroup = svgEl('g', {
				class: `gc-arcMeter__redline${crossed ? ' gc-arcMeter__redline--crossed' : ''}`
			});
			redlineGroup.style.transform = `rotate(${deg.toFixed(1)}deg)`;
			redlineGroup.appendChild(svgEl('line', {
				class: 'gc-arcMeter__redlineTick',
				x1: '76',
				y1: '9',
				x2: '76',
				y2: '23'
			}));
			svg.appendChild(redlineGroup);
		}

		const center = document.createElement('div');
		center.className = 'gc-arcMeter__center';
		center.append(
			Object.assign(document.createElement('span'), {
				className: `gc-arcMeter__pct${level ? ` gc-${level}` : ''}`,
				textContent: formatPct(pct)
			}),
			Object.assign(document.createElement('span'), {
				className: 'gc-arcMeter__eyebrow',
				textContent: tr('contextWindowEyebrow', 'CONTEXT WINDOW')
			})
		);

		ringWrap.append(svg, center);

		const caption = document.createElement('div');
		caption.className = 'gc-popover__meterCaption';
		caption.append(
			Object.assign(document.createElement('span'), { textContent: countText }),
			document.createTextNode(' '),
			Object.assign(document.createElement('span'), {
				className: `gc-popover__meterPct${level ? ` gc-${level}` : ''}`,
				textContent: `(${formatPct(pct)})`
			})
		);

		wrap.append(ringWrap, caption);
		return wrap;
	}

	function dockUrgency(pct) {
		if (typeof GC.dockUsageLevel === 'function') return GC.dockUsageLevel(pct);
		return pct >= 85 ? 'warn' : pct >= 70 ? 'caution' : '';
	}

	/**
	 * Paint one anti-anxiety horizontal usage bar:
	 * - Reset countdown stays visible as calm utility info whenever a reset time exists.
	 * - Percentage obeys anti-anxiety thresholds:
	 *   - < 70%: calm cyan bar, percentage hidden inline (full detail in tooltip/aria-label)
	 *   - 70%–84%: amber warning, auto-expands percentage alongside countdown
	 *   - >= 85%: red critical alert, keeps percentage + countdown expanded
	 * Returns the reset timestamp in ms, or null.
	 */
	function paintWindow(win, label, group, labelEl, metaEl, pctEl, resetEl, fill) {
		if (labelEl) labelEl.textContent = label;
		if (typeof win?.utilization !== 'number') {
			fill.style.width = '0%';
			fill.classList.remove('gc-caution', 'gc-warn');
			group.classList.remove('gc-usageGroup--calm', 'gc-usageGroup--caution', 'gc-usageGroup--warn');
			pctEl.textContent = '\u2014';
			pctEl.classList.remove('gc-hidden');
			resetEl.textContent = '';
			resetEl.classList.add('gc-hidden');
			metaEl.classList.remove('gc-hidden');
			group.setAttribute('aria-label', `${label}: ${tr('usageTipNoData', 'No reading yet.')}`);
			return null;
		}
		const pct = Math.max(0, Math.min(100, win.utilization));
		const rounded = Math.round(pct);
		const remaining = Math.max(0, 100 - rounded);
		const resetMs = win.resets_at ? Date.parse(win.resets_at) : null;
		const countdown = resetMs ? formatResetCountdown(resetMs) : '';
		const resetStr = resetMs ? tr('resetsIn', 'resets in {time}', { time: countdown }) : '';
		const level = dockUrgency(pct);
		const showPct = level === 'caution' || level === 'warn';

		fill.style.width = `${pct.toFixed(1)}%`;
		fill.classList.toggle('gc-caution', level === 'caution');
		fill.classList.toggle('gc-warn', level === 'warn');

		group.classList.toggle('gc-usageGroup--calm', !showPct);
		group.classList.toggle('gc-usageGroup--caution', level === 'caution');
		group.classList.toggle('gc-usageGroup--warn', level === 'warn');

		pctEl.textContent = `${rounded}%`;
		pctEl.classList.toggle('gc-hidden', !showPct);

		resetEl.textContent = countdown ? (showPct ? `\u00b7 ${countdown}` : countdown) : '';
		resetEl.classList.toggle('gc-hidden', !countdown);

		metaEl.classList.toggle('gc-hidden', !showPct && !countdown);
		group.setAttribute('aria-label', `${label}: ${rounded}% (${remaining}%${resetStr ? `, ${resetStr}` : ''})`);
		return resetMs;
	}

	function formatUsageTooltip(win, baseTip, staleSuffix) {
		if (typeof win?.utilization !== 'number') {
			return `${tr('usageTipNoData', 'No reading yet.')} ${baseTip}${staleSuffix}`;
		}
		const rounded = Math.round(Math.max(0, Math.min(100, win.utilization)));
		const rem = Math.max(0, 100 - rounded);
		const resetMs = win.resets_at ? Date.parse(win.resets_at) : null;
		const reset = resetMs ? `, ${tr('resetsIn', 'resets in {time}', { time: formatResetCountdown(resetMs) })}` : '';
		const detail = tr('usageTipDetail', '{pct}% used ({rem}% remaining{reset}).', { pct: rounded, rem, reset });
		return `${detail} ${baseTip}${staleSuffix}`;
	}

	/** Build an icon through the DOM, so no markup is ever parsed from a string. */
	// Drawn light and round, as Gemini's own icons are (its symbol font at weight
	// 300-320 with full rounding): a thin stroke with round ends and joins.
	function svgIcon(className, size, shapes, strokeWidth = 1.6) {
		const svg = document.createElementNS(SVG_NS, 'svg');
		const base = {
			class: className, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
			'stroke-width': String(strokeWidth), 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
			width: String(size), height: String(size), 'aria-hidden': 'true'
		};
		for (const [name, value] of Object.entries(base)) svg.setAttribute(name, value);
		for (const [tag, attrs] of shapes) {
			const shape = document.createElementNS(SVG_NS, tag);
			for (const [name, value] of Object.entries(attrs)) shape.setAttribute(name, value);
			svg.appendChild(shape);
		}
		return svg;
	}

	// Gemini draws its icons with its own symbol font, "Luminous Symbols", which it
	// loads on every page (seen 2026-10-19: its "Download PDF" item is the `download`
	// glyph at opsz 20, wght 320; the top bar's at opsz 24, wght 300). Ours use the
	// same glyphs, so they are Gemini's icons, not lookalikes. The glyph is drawn by
	// `::before { content: attr(data-glyph) }` (styles.css), so no icon name lands
	// in the page's text. Until the font is known to be loaded, and on a page where
	// it never is, the SVG drawn to match is shown instead.
	const SYMBOL_FONT = 'Luminous Symbols';
	const symbols = new Set();
	let symbolFontReady = false;

	function symbolIcon(className, size, glyph, shapes, strokeWidth) {
		const box = document.createElement('span');
		box.className = `gc-sym ${className}`;
		box.setAttribute('aria-hidden', 'true');
		box.style.setProperty('--gc-sym-size', `${size}px`);
		box.dataset.name = glyph;
		box.appendChild(svgIcon('gc-sym__svg', size, shapes, strokeWidth));
		symbols.add(box);
		upgradeSymbols();
		return box;
	}

	/** Switch every icon to Gemini's glyph once its font is loaded. */
	function upgradeSymbols() {
		if (!symbolFontReady) {
			try {
				// Not fonts.check(): it answers true for a font the page never declared.
				symbolFontReady = [...(document.fonts || [])].some((f) => f.family.replace(/["']/g, '') === SYMBOL_FONT && f.status === 'loaded');
			} catch {
				symbolFontReady = false;
			}
			if (!symbolFontReady) return;
		}
		for (const box of symbols) if (!box.dataset.glyph) box.dataset.glyph = box.dataset.name;
	}
	try {
		document.fonts?.addEventListener?.('loadingdone', upgradeSymbols);
	} catch {
		/* no FontFaceSet: the SVGs stay */
	}

	/** Text for screen readers only: the label the chip does not show. */
	function srText(text) {
		return Object.assign(document.createElement('span'), { className: 'gc-sr', textContent: text });
	}

	/**
	 * The input card by its look rather than its name, for a composer that ships
	 * without `input-area-v2`: the nearest ancestor of the text box that is a flex
	 * box with a real corner radius and a painted background.
	 */
	function findComposerCard(input) {
		let el = input?.parentElement;
		for (let hops = 0; el && el !== document.body && hops < 10; hops++, el = el.parentElement) {
			const style = window.getComputedStyle(el);
			if (style.display !== 'flex') continue;
			if (parseFloat(style.borderRadius) < 8) continue;
			const bg = style.backgroundColor;
			if (!bg || bg === 'transparent' || bg.replace(/\s/g, '') === 'rgba(0,0,0,0)') continue;
			return el;
		}
		return null;
	}

	// How long a floating part waits before trying its real place again.
	const FLOAT_RETRY_MS = 30000;

	class CounterUI {
		constructor({ onUsageRefresh, onExport } = {}) {
			this.onUsageRefresh = onUsageRefresh || null;
			this.onExport = onExport || null;
			this.settings = { ...GC.SETTINGS_DEFAULTS };

			this.totalTokens = 0;
			this.weightedTotalTokens = 0;
			this.draftTokens = 0;
			this.turnCount = 0;
			this.truncated = false;
			this.breakdown = null;
			this.attachments = { imageCount: 0, richDocCount: 0, textFileCount: 0, pastedExactCount: 0, otherFileCount: 0, totalFiles: 0 };
			this.conversationModels = [];
			this.latestModel = null;
			this.activeModel = null;
			this.activeThinkingLevel = '';
			this.plan = null;
			// When the last good usage reading came, while a later one has failed; else null.
			this.usageStaleSince = null;

			this.hasSessionData = false;
			this.hasWeeklyData = false;
			this.hasLeftSlot = false;
			this.lastUsage = null;
			this.sessionResetMs = null;
			this.weeklyResetMs = null;
			// Latched the moment a reading proves the nominal window length wrong, and
			// never cleared: the contradiction is visible only early in such a window.
			this.sessionWindowLengthUnknown = false;
			this.weeklyWindowLengthUnknown = false;
			this.refreshingUsage = false;
			this.exporting = false;

			this.headerTier = 'none';
			this.chipTier = 'none';
			this.usageTier = 'none';
			this.suppressContextUi = false;
			this.unseen = { chip: 0, usage: 0 };
			this.floatRetryAt = { chip: 0, usage: 0 };
		}

		initialize() {
			// The export button's container, in Gemini's top-right action group.
			this.headerContainer = document.createElement('div');
			this.headerContainer.className = 'gc-header';

			// The token chip, styled as a borderless Exslr Orbit capsule with a live mini arc ring.
			this.chipBox = document.createElement('div');
			this.chipBox.className = 'gc-chipBox';
			this.chip = document.createElement('span');
			this.chip.className = 'gc-chip';
			({ svg: this.chipArcSvg, fill: this.chipArcFill } = makeChipArc());
			this.chipValue = document.createElement('span');
			this.chipValue.className = 'gc-chip__val';
			this.chipSr = srText(tr('tokenCounterSr', 'Token Counter: '));
			this.chip.append(this.chipArcSvg, this.chipSr, this.chipValue);

			this._initUsageLine();
			this._initExportButton();
			this._initContextPopover();
			this._setupTooltips();
			this._observeDom();
		}

		/** Apply a settings change without needing fresh data. */
		applySettings(settings) {
			this.settings = { ...GC.SETTINGS_DEFAULTS, ...(settings || {}) };
			this.settings.contextEstimateMode = GC.normalizeContextEstimateMode
				? GC.normalizeContextEstimateMode(this.settings.contextEstimateMode)
				: (this.settings.contextEstimateMode === 'exact' ? 'exact' : 'weighted');
			this._syncUsageVisibility();
			this._renderChip();
			this._renderHeader();
			this._refreshOpenPopover();
		}

		_isWeightedMode() {
			return this.settings?.contextEstimateMode !== 'exact';
		}

		_activeChatTokens() {
			if (this._isWeightedMode() && this.weightedTotalTokens > 0) return this.weightedTotalTokens;
			return this.totalTokens;
		}

		_hasWeightedEstimateDelta() {
			return this._isWeightedMode() && this.weightedTotalTokens > this.totalTokens;
		}

		_observeDom() {
			// At most one search a second: this runs on every mutation batch, which
			// while a reply streams is hundreds a second.
			const RETRY_MS = 1000;
			let last = 0;
			let retryTimer = null;
			const check = () => {
				retryTimer = null;
				const now = Date.now();
				const usageFloating = this.usageLine.classList.contains('gc-floating');
				const chipFloating = this.chipBox.classList.contains('gc-floating');
				const wants =
					!document.contains(this.usageLine) || !document.contains(this.headerContainer) ||
					(!document.contains(this.chipBox) && !this.chipBox.classList.contains('gc-floating')) ||
					(usageFloating && now >= this.floatRetryAt.usage) ||
					(chipFloating && now >= this.floatRetryAt.chip);
				if (!wants) return;
				if (now - last >= RETRY_MS) {
					last = now;
					if (usageFloating) this.floatRetryAt.usage = now + FLOAT_RETRY_MS;
					if (chipFloating) this.floatRetryAt.chip = now + FLOAT_RETRY_MS;
					this.attachUsageLine();
					this.attachHeader();
				} else if (!retryTimer) {
					// The batch inside the throttle may be the one that brought the anchor,
					// and an idle page sends no second batch to look again on.
					retryTimer = setTimeout(check, RETRY_MS);
				}
			};
			new MutationObserver(check).observe(document.body, { childList: true, subtree: true });
		}

		_initUsageLine() {
			this.usageLine = document.createElement('div');
			this.usageLine.className = 'gc-usageRow gc-hidden';

			// Left slot inside the composer dock (placed before the usage bars for the prompt library pill).
			this.usageLeftSlot = document.createElement('div');
			this.usageLeftSlot.className = 'gc-usageLeftSlot gc-hidden';

			this.sessionLabelSpan = Object.assign(document.createElement('span'), { className: 'gc-usageLabel' });
			this.weeklyLabelSpan = Object.assign(document.createElement('span'), { className: 'gc-usageLabel' });
			this.sessionPctSpan = Object.assign(document.createElement('span'), { className: 'gc-usagePct gc-hidden' });
			this.weeklyPctSpan = Object.assign(document.createElement('span'), { className: 'gc-usagePct gc-hidden' });
			this.sessionResetSpan = Object.assign(document.createElement('span'), { className: 'gc-usageReset gc-hidden' });
			this.weeklyResetSpan = Object.assign(document.createElement('span'), { className: 'gc-usageReset gc-hidden' });
			this.sessionUsageSpan = Object.assign(document.createElement('span'), { className: 'gc-usageMeta gc-hidden' });
			this.weeklyUsageSpan = Object.assign(document.createElement('span'), { className: 'gc-usageMeta gc-hidden' });
			this.sessionUsageSpan.append(this.sessionPctSpan, this.sessionResetSpan);
			this.weeklyUsageSpan.append(this.weeklyPctSpan, this.weeklyResetSpan);
			({ bar: this.sessionBar, fill: this.sessionBarFill, marker: this.sessionMarker } = makeUsageBar());
			({ bar: this.weeklyBar, fill: this.weeklyBarFill, marker: this.weeklyMarker } = makeUsageBar());

			this.sessionGroup = document.createElement('div');
			this.sessionGroup.className = 'gc-usageGroup';
			this.sessionGroup.setAttribute('tabindex', '0');
			this.sessionGroup.append(this.sessionLabelSpan, this.sessionBar, this.sessionUsageSpan);

			this.weeklyGroup = document.createElement('div');
			this.weeklyGroup.className = 'gc-usageGroup gc-usageGroup--weekly';
			this.weeklyGroup.setAttribute('tabindex', '0');
			this.weeklyGroup.append(this.weeklyLabelSpan, this.weeklyBar, this.weeklyUsageSpan);

			this.refreshBtn = document.createElement('button');
			this.refreshBtn.className = 'gc-iconBtn gc-refreshBtn';
			this.refreshBtn.type = 'button';
			this.refreshBtn.setAttribute('aria-label', 'Refresh usage');
			this.refreshBtn.appendChild(symbolIcon('gc-refreshIcon', 18, 'refresh', [
				['path', { d: 'M19 12a7 7 0 1 1-2.05-4.95' }],
				['polyline', { points: '19 4.5 19 8.5 15 8.5' }]
			], 2));
			this.refreshBtn.addEventListener('click', async (e) => {
				e.stopPropagation();
				if (!this.onUsageRefresh || this.refreshingUsage) return;
				this.refreshingUsage = true;
				this.refreshBtn.classList.add('gc-refreshBtn--spinning');
				this.usageLine.classList.add('gc-usageRow--dim');
				let ok = false;
				try {
					ok = (await this.onUsageRefresh()) !== false;
				} catch (err) {
					GC.noteError('usage refresh', err);
				} finally {
					this.refreshBtn.classList.remove('gc-refreshBtn--spinning');
					this.usageLine.classList.remove('gc-usageRow--dim');
					this.refreshingUsage = false;
				}
				// A spinner that stops on the same figures reads as "refreshed": say it failed.
				if (!ok) {
					this.refreshBtn.classList.add('gc-refreshBtn--error');
					setTimeout(() => this.refreshBtn?.classList.remove('gc-refreshBtn--error'), 2500);
				}
			});

			this.usageLine.append(this.usageLeftSlot, this.sessionGroup, this.weeklyGroup, this.refreshBtn);
		}

		setUsageLeftControl(el) {
			if (!this.usageLeftSlot) return;
			if (el) {
				this.usageLeftSlot.replaceChildren(el);
				this.hasLeftSlot = true;
				this.usageLeftSlot.classList.remove('gc-hidden');
			} else {
				this.usageLeftSlot.replaceChildren();
				this.hasLeftSlot = false;
				this.usageLeftSlot.classList.add('gc-hidden');
			}
			this._syncUsageVisibility();
		}

		_initExportButton() {
			this.exportBtn = document.createElement('button');
			this.exportBtn.className = 'gc-iconBtn gc-exportBtn';
			this.exportBtn.type = 'button';
			this.exportBtn.setAttribute('aria-label', 'Export conversation');
			this.exportBtn.setAttribute('aria-haspopup', 'menu');
			this.exportBtn.setAttribute('aria-expanded', 'false');
			this.exportBtn.appendChild(symbolIcon('gc-exportIcon', 24, 'download', [
				['path', { d: 'M12 4.5v10' }],
				['polyline', { points: '7.5 10.5 12 15 16.5 10.5' }],
				['path', { d: 'M5 15.5v2.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-2.5' }]
			], 1.6));

			this.exportMenu = document.createElement('div');
			this.exportMenu.className = 'gc-menu gc-hidden';
			this.exportMenu.setAttribute('role', 'menu');
			// Each row leads with a 20px icon, as the rows of Gemini's own menus do.
			const MENU_ICONS = {
				md: [
					['rect', { x: '3', y: '5.5', width: '18', height: '13', rx: '2.5' }],
					['polyline', { points: '6.5 15 6.5 9 9 12 11.5 9 11.5 15' }],
					['path', { d: 'M16.5 9v6' }],
					['polyline', { points: '14.5 13 16.5 15 18.5 13' }]
				],
				txt: [
					['path', { d: 'M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5z' }],
					['polyline', { points: '14 3.5 14 7.5 18 7.5' }],
					['path', { d: 'M9 12h6M9 15.5h6' }]
				]
			};
			// Gemini's own glyphs for them: a page of text for Markdown, plain lines for text.
			const MENU_GLYPHS = { md: 'article', txt: 'notes' };
			this.exportMenuLabels = {};
			for (const [format, key, fallback] of [['md', 'exportMarkdown', 'Markdown (.md)'], ['txt', 'exportPlainText', 'Plain text (.txt)']]) {
				const item = document.createElement('button');
				item.className = 'gc-menuItem';
				item.type = 'button';
				item.setAttribute('role', 'menuitem');
				const labelEl = document.createElement('span');
				labelEl.textContent = tr(key, fallback);
				this.exportMenuLabels[format] = labelEl;
				item.append(symbolIcon('gc-menuIcon', 20, MENU_GLYPHS[format], MENU_ICONS[format], 1.6), labelEl);
				item.addEventListener('click', (e) => {
					e.stopPropagation();
					this._closeExportMenu(this.exportMenu.contains(document.activeElement));
					this._runExport(format);
				});
				this.exportMenu.appendChild(item);
			}
			// What role="menu" promises a keyboard user: arrows move, Tab leaves.
			this.exportMenu.addEventListener('keydown', (e) => {
				const items = [...this.exportMenu.children];
				const i = items.indexOf(document.activeElement);
				if (e.key === 'Enter' && e.repeat) e.preventDefault();
				else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
					e.preventDefault();
					items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus?.();
				} else if (e.key === 'Tab') {
					e.preventDefault();
					this._closeExportMenu(true);
				}
			});
			document.body.appendChild(this.exportMenu);

			this.exportBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				if (this.exportMenu.classList.contains('gc-hidden')) this._openExportMenu();
				else this._closeExportMenu();
			});
			document.addEventListener('click', () => this._closeFloaters());
			document.addEventListener('keydown', (e) => {
				if (e.key !== 'Escape') return;
				const menuOpen = !this.exportMenu.classList.contains('gc-hidden');
				this._closeFloaters();
				if (menuOpen) this._closeExportMenu(true);
			});
		}

		/** The chip's click popover: active model, context bar, breakdown, detected models and plan windows. */
		_initContextPopover() {
			const pop = document.createElement('div');
			pop.className = 'gc-popover gc-hidden';
			pop.setAttribute('role', 'dialog');
			pop.setAttribute('aria-label', 'Context window');
			pop.addEventListener('click', (e) => e.stopPropagation());
			document.body.appendChild(pop);
			this.contextPopover = pop;

			const trigger = this.chip;
			trigger.setAttribute('role', 'button');
			trigger.setAttribute('tabindex', '0');
			trigger.setAttribute('aria-haspopup', 'dialog');
			trigger.setAttribute('aria-expanded', 'false');
			this._toggleContext = (e) => {
				e.stopPropagation();
				const opening = pop.classList.contains('gc-hidden');
				this._closeFloaters();
				if (!opening) return;
				hideTip(trigger);
				this._renderContextPopover();
				pop.classList.remove('gc-hidden');
				trigger.setAttribute('aria-expanded', 'true');
				placeNear(pop, trigger, 6, true);
			};
			trigger.addEventListener('click', this._toggleContext);
			// Tabbing on from the chip leaves the popover behind otherwise.
			trigger.addEventListener('focusout', (e) => {
				if (!pop.contains(e.relatedTarget)) {
					pop.classList.add('gc-hidden');
					trigger.setAttribute('aria-expanded', 'false');
				}
			});
			trigger.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					this._toggleContext(e);
				}
			});
		}

		_renderContextPopover() {
			if (!this.contextPopover) return;
			const nodes = [];
			const windowLimit = getPlanWindow(this.plan);
			const isWeighted = this._isWeightedMode();
			const baseChatTokens = this._activeChatTokens();
			const hasEstPrefix = this._hasWeightedEstimateDelta();
			const effectiveTotal = baseChatTokens + this.draftTokens;
			const redlinePct = CONTEXT_REDLINE_PCT();

			// Header: active model + plan badge.
			const isTaskMode = document.documentElement?.dataset?.gcMode === 'task';
			const formatModelWithThinking = (rawName, fallbackThinking = '') => {
				const raw = typeof rawName === 'string' ? rawName.trim() : '';
				if (!raw) return '';
				const split = typeof GC.splitModelAndThinking === 'function'
					? GC.splitModelAndThinking(raw)
					: { model: raw, thinkingLevel: '' };
				const base = split.model || raw;
				const lvl = split.thinkingLevel || fallbackThinking || '';
				if (!lvl) return base;
				const lvlLabel = typeof GC.formatThinkingLabel === 'function'
					? GC.formatThinkingLabel(lvl)
					: lvl;
				return lvlLabel ? `${base} \u00b7 ${lvlLabel}` : base;
			};
			const head = document.createElement('div');
			head.className = 'gc-popover__head';
			const rawHeadModel = this.latestModel || this.activeModel || '';
			const modelLabel = rawHeadModel
				? formatModelWithThinking(rawHeadModel, !isTaskMode ? this.activeThinkingLevel : '')
				: tr('currentChat', 'Current chat');
			const planLabel = this.plan
				? (windowLimit ? `${PLAN_LABELS[this.plan] || this.plan} \u00b7 ${compactTokens(windowLimit)}` : (PLAN_LABELS[this.plan] || this.plan))
				: tr('contextWindowTitle', 'Context window');
			head.append(
				Object.assign(document.createElement('span'), { className: 'gc-popover__model', textContent: modelLabel }),
				Object.assign(document.createElement('span'), {
					className: `gc-popover__planBadge${this.plan ? '' : ' gc-popover__planBadge--neutral'}`,
					textContent: planLabel
				})
			);
			nodes.push(head);

			// Signature 240-deg orbital arc context window meter; 60% attention redline applies to >= 512K windows.
			if (windowLimit) {
				const pct = (effectiveTotal / windowLimit) * 100;
				const level = contextUrgency(pct, windowLimit);
				const showRedline = hasAttentionRedline(windowLimit);
				const unit = tr('tokensUnit', 'tokens');
				const prefix = `${this.truncated ? '\u2265 ' : ''}${hasEstPrefix ? '~' : ''}`;

				let countText;
				if (baseChatTokens > 0) {
					countText = `${prefix}${baseChatTokens.toLocaleString()}`;
					if (this.draftTokens > 0) countText += ` + ${this.draftTokens.toLocaleString()}`;
					countText += ` / ${windowLimit.toLocaleString()} ${unit}`;
				} else if (this.draftTokens > 0) {
					countText = `${tr('draftLabel', 'Draft')} ${this.draftTokens.toLocaleString()} / ${windowLimit.toLocaleString()} ${unit}`;
				} else {
					countText = `0 / ${windowLimit.toLocaleString()} ${unit}`;
				}

				nodes.push(makeContextArcMeter(pct, level, countText, showRedline ? redlinePct : null));

				if (showRedline) {
					// Concise 60% optimal attention redline explanation card for ultra-long windows.
					const redlineTokens = Math.round(windowLimit * (redlinePct / 100));
					const redlineBox = document.createElement('div');
					redlineBox.className = `gc-popover__redlineNote${level ? ` gc-popover__redlineNote--${level}` : ''}`;
					const rlHead = document.createElement('div');
					rlHead.className = 'gc-popover__redlineHead';
					const rlTitleWrap = document.createElement('span');
					rlTitleWrap.className = 'gc-popover__redlineTitle';
					const rlDot = document.createElement('span');
					rlDot.className = 'gc-popover__redlineDot';
					rlDot.setAttribute('aria-hidden', 'true');
					rlTitleWrap.append(
						rlDot,
						document.createTextNode(tr('redlineTitle', 'Optimal attention redline \u00b7 {pct}% ({tokens})', {
							pct: redlinePct,
							tokens: compactTokens(redlineTokens)
						}))
					);
					rlHead.appendChild(rlTitleWrap);
					if (level === 'warn' || level === 'caution') {
						const badge = document.createElement('span');
						badge.className = `gc-popover__redlineBadge gc-popover__redlineBadge--${level}`;
						badge.textContent = level === 'warn'
							? tr('redlineOverBadge', 'Over redline')
							: tr('redlineNearBadge', 'Near redline');
						rlHead.appendChild(badge);
					}
					const rlDesc = document.createElement('div');
					rlDesc.className = 'gc-popover__redlineDesc';
					rlDesc.textContent = tr('redlineDesc', 'Web-app recall often fades past {pct}% context, so the arc turns red early while % stays true to your full window.', {
						pct: redlinePct
					});
					redlineBox.append(rlHead, rlDesc);
					nodes.push(redlineBox);
				}
			}

			const makeKvAdder = (sec) => (label, value, mod = '') => {
				const row = document.createElement('div');
				row.className = `gc-popover__kv${mod ? ` ${mod}` : ''}`;
				row.append(
					Object.assign(document.createElement('span'), { className: 'gc-popover__kvLabel', textContent: label }),
					document.createTextNode(' '),
					Object.assign(document.createElement('span'), { className: 'gc-popover__kvVal', textContent: value })
				);
				sec.appendChild(row);
			};

			// Section 1: Visible text (exact local o200k_base count).
			if (this.breakdown || this.draftTokens > 0) {
				const sec = document.createElement('div');
				sec.className = 'gc-popover__section';
				sec.appendChild(Object.assign(document.createElement('div'), {
					className: 'gc-popover__sectionTitle',
					textContent: tr('visibleExactSection', 'Visible text (exact)')
				}));
				const addKv = makeKvAdder(sec);
				if (this.breakdown) {
					addKv(tr('promptsLabel', 'Prompts'), this.breakdown.promptTokens.toLocaleString());
					addKv(tr('repliesLabel', 'Replies'), this.breakdown.replyTokens.toLocaleString());
					if (this.breakdown.docsTokens > 0) {
						addKv(tr('canvasDocsLabel', 'Canvas / Docs'), this.breakdown.docsTokens.toLocaleString());
					}
				}
				if (this.draftTokens > 0) {
					addKv(tr('draftUnsentLabel', 'Draft (unsent)'), `+${this.draftTokens.toLocaleString()}`, 'gc-popover__kv--draft');
				}
				if (this.breakdown && this.breakdown.thinkingTokens > 0 && !isWeighted) {
					addKv(
						tr('thinkingSummaryLabel', 'Thinking summary'),
						tr('notResentSuffix', '{count} (not resent)', { count: this.breakdown.thinkingTokens.toLocaleString() }),
						'gc-popover__kv--muted'
					);
				}
				nodes.push(sec);
			}

			// Section 2: Attachments & hidden overhead (estimated in weighted mode; shown muted in exact mode).
			const b = this.breakdown;
			const hasOverhead = Boolean(
				this.attachments.totalFiles > 0 ||
				(b && (b.hiddenOverheadTokens > 0 || b.systemOverheadTokens > 0 || b.reasoningEstimatedTokens > 0))
			);
			if (hasOverhead) {
				const sec = document.createElement('div');
				sec.className = `gc-popover__section${isWeighted ? '' : ' gc-popover__section--muted'}`;
				sec.appendChild(Object.assign(document.createElement('div'), {
					className: 'gc-popover__sectionTitle',
					textContent: isWeighted
						? tr('hiddenOverheadSection', 'Attachments & hidden overhead (est.)')
						: tr('hiddenOverheadExcluded', 'Attachments & overhead (not counted in Exact mode)')
				}));
				const addKv = makeKvAdder(sec);
				const mod = isWeighted ? '' : 'gc-popover__kv--muted';

				if (this.attachments.imageCount > 0) {
					const est = b?.imageEstimatedTokens || 0;
					addKv(
						`${tr('imagesLabel', 'Images')} (${this.attachments.imageCount})`,
						est > 0 ? `~${est.toLocaleString()}` : tr('notCountedSuffix', 'not counted'),
						mod
					);
				}
				if (this.attachments.richDocCount > 0) {
					const est = b?.richDocEstimatedTokens || 0;
					addKv(
						`${tr('richDocsLabel', 'PDFs / Rich docs')} (${this.attachments.richDocCount})`,
						est > 0 ? `~${est.toLocaleString()}` : tr('notCountedSuffix', 'not counted'),
						mod
					);
				}
				if (this.attachments.pastedExactCount > 0) {
					const exact = b?.pastedFileExactTokens || 0;
					addKv(
						`${tr('pastedFilesLabel', 'Smart-pasted .txt (exact)')} (${this.attachments.pastedExactCount})`,
						exact.toLocaleString(),
						mod
					);
				}
				if (this.attachments.textFileCount > 0) {
					const est = b?.textFileEstimatedTokens || 0;
					addKv(
						`${tr('textFilesLabel', 'Text / Code files')} (${this.attachments.textFileCount})`,
						est > 0 ? `~${est.toLocaleString()}` : tr('notCountedSuffix', 'not counted'),
						mod
					);
				} else if (this.attachments.otherFileCount > 0 && this.attachments.richDocCount === 0 && this.attachments.pastedExactCount === 0) {
					addKv(
						`${tr('attachmentsLabel', 'Attachments')} (${this.attachments.otherFileCount})`,
						tr('notCountedSuffix', 'not counted'),
						'gc-popover__kv--muted'
					);
				}
				if (b && b.systemOverheadTokens > 0) {
					addKv(tr('systemOverheadLabel', 'System & turn framing'), `~${b.systemOverheadTokens.toLocaleString()}`, mod);
				}
				if (b && b.reasoningEstimatedTokens > 0) {
					addKv(tr('reasoningOverheadLabel', 'Hidden reasoning'), `~${b.reasoningEstimatedTokens.toLocaleString()}`, mod);
				}
				nodes.push(sec);
			}

			// Read-only summary of all models used in this chat (thinking level merged inline when present).
			const modelEntries = this.conversationModels.length > 0
				? [...this.conversationModels].sort((left, right) => right.turns - left.turns)
				: (rawHeadModel ? [{ name: rawHeadModel, turns: 0 }] : []);
			if (modelEntries.length > 0) {
				const sec = document.createElement('div');
				sec.className = 'gc-popover__section';
				sec.appendChild(Object.assign(document.createElement('div'), {
					className: 'gc-popover__sectionTitle',
					textContent: modelEntries.length > 1
						? tr('modelsUsed', 'Models used')
						: tr('primaryModel', 'Primary model')
				}));
				const list = document.createElement('div');
				list.className = 'gc-popover__models';
				for (const entry of modelEntries) {
					const displayName = formatModelWithThinking(entry.name);
					if (!displayName) continue;
					const turnUnit = entry.turns === 1 ? tr('turnSingular', 'turn') : tr('turnPlural', 'turns');
					const label = entry.turns > 0
						? `${displayName} \u00b7 ${entry.turns} ${turnUnit}`
						: displayName;
					list.appendChild(Object.assign(document.createElement('span'), {
						className: 'gc-popover__badge gc-popover__badge--model',
						textContent: label
					}));
				}
				sec.appendChild(list);
				nodes.push(sec);
			}

			// Plan windows reference strip.
			const planSec = document.createElement('div');
			planSec.className = 'gc-popover__section';
			planSec.appendChild(Object.assign(document.createElement('div'), {
				className: 'gc-popover__sectionTitle',
				textContent: tr('planWindow', 'Plan window')
			}));
			const strip = document.createElement('div');
			strip.className = 'gc-popover__plans';
			for (const planKey of CONTEXT_PLANS) {
				const cell = document.createElement('div');
				cell.className = 'gc-popover__plan';
				if (planKey === this.plan) cell.classList.add('gc-popover__plan--current');
				cell.append(
					Object.assign(document.createElement('span'), { className: 'gc-popover__planName', textContent: PLAN_LABELS[planKey] || planKey }),
					document.createTextNode(' '),
					Object.assign(document.createElement('span'), { className: 'gc-popover__planSize', textContent: compactTokens(getPlanWindow(planKey)) })
				);
				strip.appendChild(cell);
			}
			planSec.appendChild(strip);
			nodes.push(planSec);

			// Task mode transparency note when background agent steps cannot be measured.
			if (isTaskMode) {
				nodes.push(Object.assign(document.createElement('div'), {
					className: 'gc-popover__taskNote',
					textContent: tr('taskContextNote', 'Task mode note: Many background agent steps and tool outputs cannot be counted from the page, and Gemini may compact context automatically, so this context window count is only a rough reference.')
				}));
			}

			// Footer note.
			nodes.push(Object.assign(document.createElement('div'), {
				className: 'gc-popover__note',
				textContent: isWeighted
					? tr('popoverFooterNoteWeighted', 'Visible text is counted locally with o200k_base; attachments, system framing, and hidden reasoning are local estimates.')
					: tr('popoverFooterNote', 'Estimated locally with o200k_base. Uploaded file contents, system prompts, and tool calls are not included.')
			}));

			this.contextPopover.replaceChildren(...nodes);
		}

		_refreshOpenPopover() {
			if (!this.contextPopover || this.contextPopover.classList.contains('gc-hidden')) return;
			this._renderContextPopover();
			placeNear(this.contextPopover, this.chip, 6, true);
		}

		_openExportMenu() {
			this._closeFloaters();
			this.exportMenu.classList.remove('gc-hidden');
			this.exportBtn.setAttribute('aria-expanded', 'true');
			placeNear(this.exportMenu, this.exportBtn, 6, true);
			// The menu sits at the end of the page, a whole document of tab stops away.
			this.exportMenu.firstElementChild?.focus?.();
		}

		_closeExportMenu(refocus = false) {
			this.exportMenu?.classList.add('gc-hidden');
			this.exportBtn?.setAttribute('aria-expanded', 'false');
			if (refocus) this.exportBtn?.focus?.();
		}

		_closeFloaters() {
			this._closeExportMenu();
			this.contextPopover?.classList.add('gc-hidden');
			this.chip?.setAttribute('aria-expanded', 'false');
		}

		async _runExport(format) {
			if (!this.onExport || this.exporting) return;
			this.exporting = true;
			this.exportBtn.classList.add('gc-exportBtn--busy');
			try {
				await this.onExport(format);
			} catch (e) {
				GC.noteError('export', e);
				// A click that silently does nothing is worse than a visible failure.
				this.exportBtn.classList.add('gc-exportBtn--error');
				setTimeout(() => this.exportBtn?.classList.remove('gc-exportBtn--error'), 2000);
			} finally {
				this.exportBtn.classList.remove('gc-exportBtn--busy');
				this.exporting = false;
			}
		}

		_chipTooltipText() {
			const model = this.latestModel || this.activeModel;
			const parts = [];
			if (model) parts.push(tr('chipTipModel', 'Model: {model}.', { model }));
			parts.push(this._isWeightedMode()
				? tr('chipTipWeighted', 'Weighted estimate: exact visible text plus estimated attachments, framing, and hidden reasoning.')
				: tr('chipTipExact', 'Exact mode: local o200k_base count of visible prompts, replies, and documents only.'));
			const windowLimit = getPlanWindow(this.plan);
			if (windowLimit && hasAttentionRedline(windowLimit)) {
				const pct = ((this._activeChatTokens() + this.draftTokens) / windowLimit) * 100;
				const redlinePct = CONTEXT_REDLINE_PCT();
				if (pct >= redlinePct) {
					parts.push(tr('chipTipOverRedline', 'Past the {pct}% optimal attention redline \u2014 consider a fresh chat for sharper recall.', { pct: redlinePct }));
				}
			}
			if (this.attachments.totalFiles > 0) {
				const n = this.attachments.totalFiles;
				parts.push(tr('chipTipAttachments', '{count} attachment{plural} estimated locally.', { count: n, plural: n === 1 ? '' : 's' }));
			}
			return parts.join(' ');
		}

		_setupTooltips() {
			setupTooltip(this.chip, () => this._chipTooltipText(), () => tr('clickForDetails', 'Click for details'), (e) => this._toggleContext(e));
			setupTooltip(this.exportBtn, () => tr('exportTip', 'Export as Markdown or plain text'));
			setupTooltip(this.refreshBtn, () => tr('refreshUsageLabel', 'Refresh usage'));
			const stale = () => (this.usageStaleSince ? tr('staleUsageSuffix', ' Could not refresh: these figures are from {ago}.', { ago: formatAgo(this.usageStaleSince) }) : '');
			setupTooltip(this.sessionGroup, () => formatUsageTooltip(
				this.lastUsage?.session,
				tr(USAGE_LABELS.sessionTipKey || 'sessionWindowTip', USAGE_LABELS.sessionTipFallback || '5-hour session window. The pace line shows how far through it you are.'),
				stale()
			));
			setupTooltip(this.weeklyGroup, () => formatUsageTooltip(
				this.lastUsage?.weekly,
				tr(USAGE_LABELS.weeklyTipKey || 'weeklyWindowTip', USAGE_LABELS.weeklyTipFallback || '7-day usage window. The pace line shows how far through it you are.'),
				stale()
			));
		}

		/**
		 * The export button goes in Gemini's top-right action group, right before the
		 * last child (the one holding the conversation menu), as a sibling: the
		 * group spaces its children 12px apart, which is how its own buttons sit. Not
		 * first: an empty upsell container sits between, and the gap either side of it
		 * left a hole (seen 2026-10-18). Its right-hand section is the first choice,
		 * the group itself the second.
		 */
		attachHeader() {
			this._attachChip();
			const right = document.querySelector(GC.DOM.TOP_BAR_RIGHT);
			const host = right || document.querySelector(GC.DOM.TOP_BAR);
			if (!host) {
				// No top bar: beside the chip rather than nowhere.
				if (this.headerContainer.parentElement !== this.chipBox) this.chipBox.appendChild(this.headerContainer);
				this.headerTier = 'chip';
				this._renderHeader();
				return;
			}
			this.headerTier = right ? 'topbar' : 'topbar-host';
			const kids = [...host.children].filter((c) => c !== this.headerContainer);
			const before = kids[kids.length - 1] || null;
			if (this.headerContainer.parentElement !== host || this.headerContainer.nextElementSibling !== before) host.insertBefore(this.headerContainer, before);
			this._renderHeader();
		}

		/**
		 * The chip goes in the chat column, `.main-content`, held to its top left and
		 * level with Gemini's top-right buttons (see _alignChip). Falls back to the
		 * floating pill when the column is not there.
		 */
		_attachChip() {
			if (GC.PLATFORM?.chipMode === 'fixed-header') {
				if (!document.body) return;
				this.chipTier = 'fixed-header';
				if (this.chipBox.parentElement !== document.body) document.body.appendChild(this.chipBox);
				this.chipBox.classList.remove('gc-floating');
				this.chipBox.classList.add('gc-chipBox--fixed');
				this._alignChip();
				return;
			}
			const column = document.querySelector(GC.DOM.CHAT_COLUMN);
			if (!column) {
				if (!this.chipBox.classList.contains('gc-floating')) this.chipTier = 'none';
				return;
			}
			this.chipTier = 'column';
			if (column.firstElementChild !== this.chipBox) column.insertBefore(this.chipBox, column.firstElementChild);
			this.chipBox.classList.remove('gc-floating', 'gc-chipBox--fixed');
			this._alignChip();
		}

		/**
		 * Level with the top bar's buttons, and clear of the sidebar's own button,
		 * which floats over the top left of the column when the sidebar is closed.
		 */
		_alignChip() {
			if (GC.PLATFORM?.chipMode === 'fixed-header' || this.chipBox.classList.contains('gc-chipBox--fixed')) {
				this.chipBox.classList.remove('gc-floating');
				this.chipBox.classList.add('gc-chipBox--fixed');
				const sidebar = GC.DOM.SIDE_NAV ? document.querySelector(GC.DOM.SIDE_NAV)?.getBoundingClientRect?.() : null;
				const nav = GC.DOM.SIDE_NAV_BUTTON ? document.querySelector(GC.DOM.SIDE_NAV_BUTTON)?.getBoundingClientRect?.() : null;
				const box = this.chipBox.getBoundingClientRect();
				const sidebarRight = sidebar && sidebar.width > 40 && sidebar.left < 100 ? sidebar.right : 0;
				const navRight = nav && nav.width > 0 && nav.right < 420 && nav.top < 72 ? nav.right : 0;
				const left = Math.max(16, sidebarRight ? sidebarRight + 16 : 0, navRight ? navRight + 12 : 0);
				const top = nav && nav.height > 0 && nav.top < 64
					? Math.max(8, nav.top + nav.height / 2 - (box.height || 36) / 2)
					: 12;
				const next = [`${Math.round(top)}px`, `${Math.round(left)}px`];
				if (this.chipBox.style.top !== next[0]) this.chipBox.style.top = next[0];
				if (this.chipBox.style.left !== next[1]) this.chipBox.style.left = next[1];
				return;
			}
			if (this.chipBox.classList.contains('gc-floating') || !document.contains(this.chipBox)) return;
			const column = this.chipBox.parentElement?.getBoundingClientRect?.();
			const bar = document.querySelector(GC.DOM.TOP_BAR)?.getBoundingClientRect?.();
			const nav = document.querySelector(GC.DOM.SIDE_NAV_BUTTON)?.getBoundingClientRect?.();
			const box = this.chipBox.getBoundingClientRect();
			if (!column || !box.height) return;
			const navOver = nav?.width && nav.right > column.left;
			// Level with the sidebar's button while it sits beside the chip, else with the top bar.
			const level = navOver ? nav : bar;
			const top = level?.height ? level.top + level.height / 2 - box.height / 2 - column.top : 16;
			const clear = navOver ? nav.right + 12 - column.left : 0;
			const left = Math.max(24, clear);
			const next = [`${Math.round(top)}px`, `${Math.round(left)}px`];
			if (this.chipBox.style.top !== next[0]) this.chipBox.style.top = next[0];
			if (this.chipBox.style.left !== next[1]) this.chipBox.style.left = next[1];
		}

		/**
		 * The usage row goes inside the input card, on its own line under the text
		 * field, so the card grows to hold it. Gemini's card is a flex row whose one
		 * child, `.input-area`, is a plain block: appended there, the row stacks below
		 * the field. Fallbacks, in order: right under the card's container, right
		 * under the card, right under whatever ancestor of the text box looks like a
		 * card. Only the first is inside.
		 */
		setContextUiSuppressed(suppressed) {
			const next = suppressed === true;
			if (this.suppressContextUi === next) return;
			this.suppressContextUi = next;
			if (next) {
				this.contextPopover?.classList.add('gc-hidden');
				this.chip?.setAttribute('aria-expanded', 'false');
				const hasExportInChipBox = this.headerContainer?.parentElement === this.chipBox && this.headerContainer.children.length > 0;
				if (this.chipBox?.classList?.contains('gc-floating') && !hasExportInChipBox) {
					this.chipBox.classList.remove('gc-floating');
					this.chipBox.remove();
					this.chipTier = 'none';
				}
			}
			this._renderHeader();
		}

		attachUsageLine() {
			const input = document.querySelector(GC.DOM.CHAT_INPUT);
			if (!input) return;
			const area = GC.DOM.INPUT_AREA ? input.closest(GC.DOM.INPUT_AREA) : null;
			const body = GC.DOM.INPUT_AREA_BODY ? input.closest(GC.DOM.INPUT_AREA_BODY) : null;
			const container = GC.DOM.INPUT_CONTAINER ? area?.closest(GC.DOM.INPUT_CONTAINER) : null;
			const form = !area && typeof input.closest === 'function' ? input.closest('form') : null;
			const card = area || findComposerCard(input) || form;
			this.usageCard = card;
			this.usageLine.classList.remove('gc-floating');
			this.usageLine.classList.toggle('gc-usageRow--inCard', !!body);
			if (body) {
				this.usageTier = 'in-card';
				if (body.lastElementChild !== this.usageLine) body.appendChild(this.usageLine);
				this._alignToCard();
				return;
			}
			const anchor = container || form || card;
			if (!anchor?.parentElement) return;
			this.usageTier = container ? 'container' : area ? 'input-area' : form ? 'form' : 'shape';
			if (anchor.nextElementSibling !== this.usageLine) anchor.after(this.usageLine);
			this._alignToCard();
		}

		/**
		 * Under the card, the row's container is wider than the card; line the row up
		 * with it. Re-measured every tick, since the card changes width with the window.
		 * Inside the card there is nothing to line up.
		 */
		_alignToCard() {
			const rect = this.usageCard?.getBoundingClientRect?.();
			const inCard = this.usageLine.classList.contains('gc-usageRow--inCard');
			if (inCard || !rect || rect.width < 200 || this.usageLine.classList.contains('gc-floating')) {
				this.usageLine.style.maxWidth = '';
				return;
			}
			const width = `${Math.round(rect.width)}px`;
			if (this.usageLine.style.maxWidth !== width) this.usageLine.style.maxWidth = width;
		}

		setPlan(plan) {
			const next = typeof plan === 'string' && plan.trim() ? plan.trim().toUpperCase() : null;
			if (this.plan === next) return;
			this.plan = next;
			this._renderChip();
			this._refreshOpenPopover();
		}

		setModelInfo({ activeModel, activeThinkingLevel } = {}) {
			this.activeModel = typeof activeModel === 'string' && activeModel.trim() ? activeModel.trim() : null;
			this.activeThinkingLevel = typeof activeThinkingLevel === 'string' ? activeThinkingLevel.trim() : '';
			this._refreshOpenPopover();
		}

		setDraftTokens(tokens) {
			const next = typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? Math.round(tokens) : 0;
			if (this.draftTokens === next) return;
			this.draftTokens = next;
			this._renderChip();
			this._renderHeader();
			this._refreshOpenPopover();
		}

		setConversationMetrics(metrics = {}) {
			const m = metrics && typeof metrics === 'object' ? metrics : {};
			this.totalTokens = typeof m.totalTokens === 'number' && Number.isFinite(m.totalTokens) && m.totalTokens > 0 ? m.totalTokens : 0;
			this.weightedTotalTokens = typeof m.weightedTotalTokens === 'number' && Number.isFinite(m.weightedTotalTokens) && m.weightedTotalTokens > 0
				? m.weightedTotalTokens
				: this.totalTokens;
			this.turnCount = typeof m.turns === 'number' && Number.isFinite(m.turns) && m.turns > 0 ? m.turns : 0;
			this.truncated = m.truncated === true;

			if (m.breakdown && typeof m.breakdown === 'object') {
				const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
				this.breakdown = {
					promptTokens: num(m.breakdown.promptTokens),
					replyTokens: num(m.breakdown.replyTokens),
					docsTokens: num(m.breakdown.docsTokens),
					thinkingTokens: num(m.breakdown.thinkingTokens),
					imageEstimatedTokens: num(m.breakdown.imageEstimatedTokens),
					richDocEstimatedTokens: num(m.breakdown.richDocEstimatedTokens),
					textFileEstimatedTokens: num(m.breakdown.textFileEstimatedTokens),
					pastedFileExactTokens: num(m.breakdown.pastedFileExactTokens),
					attachmentsEstimatedTokens: num(m.breakdown.attachmentsEstimatedTokens),
					systemOverheadTokens: num(m.breakdown.systemOverheadTokens),
					reasoningEstimatedTokens: num(m.breakdown.reasoningEstimatedTokens),
					hiddenOverheadTokens: num(m.breakdown.hiddenOverheadTokens)
				};
			} else {
				this.breakdown = null;
			}

			if (m.attachments && typeof m.attachments === 'object') {
				const cnt = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
				const imageCount = cnt(m.attachments.imageCount);
				const richDocCount = cnt(m.attachments.richDocCount);
				const textFileCount = cnt(m.attachments.textFileCount);
				const pastedExactCount = cnt(m.attachments.pastedExactCount);
				const otherFileCount = cnt(m.attachments.otherFileCount) || (richDocCount + textFileCount + pastedExactCount);
				const totalFiles = cnt(m.attachments.totalFiles) || (imageCount + otherFileCount);
				this.attachments = { imageCount, richDocCount, textFileCount, pastedExactCount, otherFileCount, totalFiles };
			} else {
				this.attachments = { imageCount: 0, richDocCount: 0, textFileCount: 0, pastedExactCount: 0, otherFileCount: 0, totalFiles: 0 };
			}

			this.conversationModels = Array.isArray(m.models)
				? m.models
					.filter((entry) => entry && typeof entry.name === 'string' && entry.name.trim())
					.map((entry) => ({
						name: entry.name.trim(),
						turns: typeof entry.turns === 'number' && Number.isFinite(entry.turns) && entry.turns > 0 ? Math.round(entry.turns) : 0
					}))
				: [];

			this.latestModel = typeof m.latestModel === 'string' && m.latestModel.trim() ? m.latestModel.trim() : null;

			this._renderChip();
			this._renderHeader();
			this._refreshOpenPopover();
		}

		_renderChip() {
			if (!this.chip || !this.chipValue) return;
			const baseChatTokens = this._activeChatTokens();
			const hasEstPrefix = this._hasWeightedEstimateDelta();
			const effectiveTotal = baseChatTokens + this.draftTokens;
			const windowLimit = getPlanWindow(this.plan);
			const compactWindow = windowLimit ? compactTokens(windowLimit) : null;
			let text = '';
			let level = '';

			let pctForArc = 0;

			// An empty conversation (a new chat before the server has it) has nothing
			// to count unless the user is typing a draft. A chat too long to read whole
			// is counted from its newest turns, so the figure is a floor.
			const unit = tr('tokensUnit', 'tokens');
			const draftWord = tr('draftLabel', 'Draft');
			if (baseChatTokens > 0) {
				const prefix = `${this.truncated ? '\u2265 ' : ''}${hasEstPrefix ? '~' : ''}`;
				let base = `${prefix}${chipTokens(baseChatTokens)}`;
				if (this.draftTokens > 0) base += ` + ${chipTokens(this.draftTokens)}`;
				if (windowLimit) {
					const pct = (effectiveTotal / windowLimit) * 100;
					pctForArc = Math.max(0, Math.min(100, pct));
					text = `${base} / ${compactWindow} (${formatPct(pct)})`;
					level = contextUrgency(pct, windowLimit);
				} else {
					text = `${base} ${unit}`;
				}
			} else if (this.draftTokens > 0) {
				if (windowLimit) {
					const pct = (effectiveTotal / windowLimit) * 100;
					pctForArc = Math.max(0, Math.min(100, pct));
					text = `${draftWord} ${chipTokens(this.draftTokens)} / ${compactWindow}`;
					level = contextUrgency(pct, windowLimit);
				} else {
					text = `${draftWord} ${chipTokens(this.draftTokens)} ${unit}`;
				}
			}

			this.chipValue.textContent = text;
			if (this.chipArcFill) {
				const len = pctForArc > 0 ? Math.max((pctForArc / 100) * CHIP_ARC_CIRC, 2.2) : (effectiveTotal > 0 ? 4 : 0);
				this.chipArcFill.style.strokeDasharray = `${len.toFixed(2)} ${CHIP_ARC_CIRC.toFixed(2)}`;
				this.chipArcFill.classList.toggle('gc-caution', level === 'caution');
				this.chipArcFill.classList.toggle('gc-warn', level === 'warn');
			}
			this.chip.classList.toggle('gc-chip--caution', level === 'caution');
			this.chip.classList.toggle('gc-chip--warn', level === 'warn');
		}

		/** Mark the usage figures as left over from `since` (ms) after a failed read; false clears it. */
		setUsageStale(since) {
			this.usageStaleSince = since || null;
			this.usageLine.classList.toggle('gc-usageRow--stale', !!since);
		}

		/**
		 * The chip in its box, the export button in the top bar, each only when its
		 * setting allows: the chip for a chat with a count or an active draft, export
		 * for a chat with turns (one of only uploads or images counts 0 and is still
		 * worth exporting).
		 */
		_renderHeader() {
			if (!this.chipBox || !this.headerContainer) return;
			const sync = (host, el, show) => {
				const has = el.parentElement === host;
				if (show && !has) host.prepend(el);
				else if (!show && has) el.remove();
			};
			const showChip = !this.suppressContextUi && (this._activeChatTokens() > 0 || this.draftTokens > 0) && this.settings.tokenCounter;
			sync(this.chipBox, this.chip, showChip);
			sync(this.headerContainer, this.exportBtn, (this.turnCount > 0 || this.totalTokens > 0) && this.settings.exportButton);
			if (!showChip && this.contextPopover && !this.contextPopover.classList.contains('gc-hidden')) {
				this.contextPopover.classList.add('gc-hidden');
				this.chip?.setAttribute('aria-expanded', 'false');
			}
			this._alignChip();
		}

		setUsage(usage) {
			const sKey = USAGE_LABELS.sessionKey || 'hourlyLabel';
			const sFallback = USAGE_LABELS.sessionFallback || 'Hourly';
			const wKey = USAGE_LABELS.weeklyKey || 'weeklyLabel';
			const wFallback = USAGE_LABELS.weeklyFallback || 'Weekly';
			this.lastUsage = usage || null;
			this.hasSessionData = typeof usage?.session?.utilization === 'number';
			this.hasWeeklyData = typeof usage?.weekly?.utilization === 'number';
			this.sessionResetMs = paintWindow(usage?.session, tr(sKey, sFallback), this.sessionGroup, this.sessionLabelSpan, this.sessionUsageSpan, this.sessionPctSpan, this.sessionResetSpan, this.sessionBarFill);
			this.weeklyResetMs = paintWindow(usage?.weekly, tr(wKey, wFallback), this.weeklyGroup, this.weeklyLabelSpan, this.weeklyUsageSpan, this.weeklyPctSpan, this.weeklyResetSpan, this.weeklyBarFill);
			this._syncUsageVisibility();
			this._updateMarkers();
		}

		refreshLocale() {
			const sKey = USAGE_LABELS.sessionKey || 'hourlyLabel';
			const sFallback = USAGE_LABELS.sessionFallback || 'Hourly';
			const wKey = USAGE_LABELS.weeklyKey || 'weeklyLabel';
			const wFallback = USAGE_LABELS.weeklyFallback || 'Weekly';
			if (this.chipSr) this.chipSr.textContent = tr('tokenCounterSr', 'Token Counter: ');
			this.refreshBtn?.setAttribute?.('aria-label', tr('refreshUsageLabel', 'Refresh usage'));
			this.exportBtn?.setAttribute?.('aria-label', tr('exportConversationLabel', 'Export conversation'));
			this.contextPopover?.setAttribute?.('aria-label', tr('contextWindowTitle', 'Context window'));
			if (this.exportMenuLabels?.md) this.exportMenuLabels.md.textContent = tr('exportMarkdown', 'Markdown (.md)');
			if (this.exportMenuLabels?.txt) this.exportMenuLabels.txt.textContent = tr('exportPlainText', 'Plain text (.txt)');
			this._renderChip();
			if (this.lastUsage) {
				this.sessionResetMs = paintWindow(this.lastUsage.session, tr(sKey, sFallback), this.sessionGroup, this.sessionLabelSpan, this.sessionUsageSpan, this.sessionPctSpan, this.sessionResetSpan, this.sessionBarFill);
				this.weeklyResetMs = paintWindow(this.lastUsage.weekly, tr(wKey, wFallback), this.weeklyGroup, this.weeklyLabelSpan, this.weeklyUsageSpan, this.weeklyPctSpan, this.weeklyResetSpan, this.weeklyBarFill);
			}
			this._refreshOpenPopover();
		}

		_syncUsageVisibility() {
			const { sessionBar, weeklyBar, usageRefresh } = this.settings;
			const singlePool = GC.PLATFORM?.supportsSessionPool === false;
			const hasData = singlePool ? this.hasWeeklyData : (this.hasSessionData || this.hasWeeklyData);
			const showSession = !singlePool && hasData && sessionBar;
			const showWeekly = hasData && weeklyBar;
			const showUsageBars = showSession || showWeekly;
			this.usageLeftSlot?.classList.toggle('gc-hidden', !this.hasLeftSlot);
			this.sessionGroup.classList.toggle('gc-hidden', !showSession);
			this.weeklyGroup.classList.toggle('gc-hidden', !showWeekly);
			this.sessionGroup.classList.toggle('gc-usageGroup--single', !showWeekly);
			this.weeklyGroup.classList.toggle('gc-usageGroup--single', !showSession);
			this.sessionUsageSpan.classList.toggle('gc-usageUnknown', !this.hasSessionData);
			this.weeklyUsageSpan.classList.toggle('gc-usageUnknown', !this.hasWeeklyData);
			this.refreshBtn.classList.toggle('gc-hidden', !showUsageBars || !usageRefresh);
			this.usageLine.classList.toggle('gc-hidden', !showUsageBars && !this.hasLeftSlot);
		}

		/**
		 * Place both elapsed-time markers, or withdraw them (`GC.windowElapsed`). A
		 * reading that proves the nominal length wrong hides the marker for good
		 * (latched: later readings look ordinary while the marker would be badly
		 * misplaced).
		 */
		_updateMarkers() {
			const place = (marker, resetMs, key, latchKey) => {
				const at = GC.windowElapsed(resetMs, key);
				if (at?.tooLong) this[latchKey] = true;
				const hide = this[latchKey] || typeof at?.pct !== 'number';
				if (!hide) {
					marker.style.left = `${at.pct.toFixed(1)}%`;
				}
				marker.classList.toggle('gc-hidden', hide);
			};
			place(this.sessionMarker, this.sessionResetMs, 'session', 'sessionWindowLengthUnknown');
			place(this.weeklyMarker, this.weeklyResetMs, 'weekly', 'weeklyWindowLengthUnknown');
		}

		/**
		 * Last resort, for whenever Gemini changes its layout: a part with something to
		 * say that has not been painted for three ticks is lifted onto the page body and
		 * floated as a small pill, and its real place is tried again every 30 seconds.
		 * Only on a chat page: elsewhere there is nothing to show.
		 */
		_ensureShown() {
			if (GC.PLATFORM?.chipMode !== 'fixed-header') {
				const chipWanted = Boolean((!this.suppressContextUi && this.chipBox.contains(this.chip)) || (this.headerContainer.parentElement === this.chipBox && this.headerContainer.children.length > 0));
				this._keepSeen('chip', this.chipBox, chipWanted);
			}
			this._keepSeen('usage', this.usageLine, !this.usageLine.classList.contains('gc-hidden'));
		}

		_keepSeen(key, el, wanted) {
			const onChat = !!document.querySelector(GC.DOM.CHAT_INPUT);
			if (el.classList.contains('gc-floating')) {
				if (!onChat) {
					el.classList.remove('gc-floating');
					el.remove();
				}
				return;
			}
			if (!onChat) {
				this.unseen[key] = 0;
				return;
			}
			// No layout to ask (a non-rendering context) counts as painted: floating on a
			// guess would be worse than not floating.
			const rects = document.contains(el) ? el.getClientRects?.() : [];
			const painted = !wanted || (rects ? rects.length > 0 && rects[0].width > 0 : true);
			if (painted) {
				this.unseen[key] = 0;
				return;
			}
			if (++this.unseen[key] < 3) return;
			this.unseen[key] = 0;
			el.style.maxWidth = '';
			document.body.appendChild(el);
			el.classList.add('gc-floating');
			this.floatRetryAt[key] = Date.now() + FLOAT_RETRY_MS;
			if (key === 'chip') this.chipTier = 'floating';
			else this.usageTier = 'floating';
		}

		/** What a bug report needs: which anchors matched and what is painted. No ids, no text. */
		getDiagnostics() {
			const shown = (el) => !!(el && document.contains(el) && el.getBoundingClientRect().width > 0);
			return {
				export: this.headerTier,
				chip: this.chipTier,
				composer: this.usageTier,
				theme: document.body?.classList?.contains('dark-theme') ? 'dark' : 'light',
				tokens: shown(this.chip) && (this._activeChatTokens() > 0 || this.draftTokens > 0),
				usageRow: shown(this.usageLine),
				exportBtn: shown(this.exportBtn),
				floating: [['chip', this.chipBox], ['usage', this.usageLine]]
					.filter(([, el]) => el.classList.contains('gc-floating')).map(([k]) => k),
				disabled: Object.keys(this.settings).filter((k) => this.settings[k] === false),
				errors: GC.recentErrors()
			};
		}

		tick() {
			if (!symbolFontReady) upgradeSymbols();
			this._ensureShown();
			if (document.contains(this.usageLine)) this._alignToCard();
			if (this.lastUsage) {
				const sKey = USAGE_LABELS.sessionKey || 'hourlyLabel';
				const sFallback = USAGE_LABELS.sessionFallback || 'Hourly';
				const wKey = USAGE_LABELS.weeklyKey || 'weeklyLabel';
				const wFallback = USAGE_LABELS.weeklyFallback || 'Weekly';
				this.sessionResetMs = paintWindow(this.lastUsage.session, tr(sKey, sFallback), this.sessionGroup, this.sessionLabelSpan, this.sessionUsageSpan, this.sessionPctSpan, this.sessionResetSpan, this.sessionBarFill);
				this.weeklyResetMs = paintWindow(this.lastUsage.weekly, tr(wKey, wFallback), this.weeklyGroup, this.weeklyLabelSpan, this.weeklyUsageSpan, this.weeklyPctSpan, this.weeklyResetSpan, this.weeklyBarFill);
			}
			this._alignChip();
			// The markers move with the clock, not with usage.
			this._updateMarkers();
		}
	}

	GC.ui = { CounterUI };
})();
