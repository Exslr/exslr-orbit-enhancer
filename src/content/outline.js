(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	// Viewport narrower than this leaves no clean gutter beside Gemini's chat column.
	const NARROW_VIEWPORT_PX = 840;
	// Long enough to carry the pointer from a dot across the gap onto its preview card.
	const HIDE_GRACE_MS = 160;
	const SCROLL_THROTTLE_MS = 120;
	const DOM_SYNC_DEBOUNCE_MS = 180;
	const FLASH_DURATION_MS = 900;
	const DENSE_THRESHOLD = 30;
	const MAX_PROMPT_CHARS = 200;
	const MAX_REPLY_CHARS = 320;
	const PROMPT_MATCH_LEN = 80;
	const BOTTOM_SNAP_THRESHOLD_PX = 24;
	const SCROLL_BOTTOM_SHOW_PX = 180;
	const MAX_LOAD_BATCHES = 36;
	const MAX_STALL_POLLS = 5;
	const LOAD_POLL_INTERVAL_MS = 850;
	const LOAD_BATCH_SETTLE_MS = 180;
	const SVG_NS = 'http://www.w3.org/2000/svg';
	const CHAT_SCROLLER_SELECTOR = [
		GC.DOM?.CHAT_SCROLLER,
		'infinite-scroller.chat-history, infinite-scroller[data-test-id="chat-history-container"], [data-test-id="chat-history-container"], .chat-history'
	].filter(Boolean).join(', ');
	const NATIVE_SKIP_SELECTOR = 'button[data-test-id*="answer-now" i], button[data-test-id*="skip-thinking" i], button[data-test-id*="skip_thinking" i], [data-test-id="answer-now-button"], button.answer-now-button';
	const NATIVE_SKIP_TEXT_RE = /^(?:answer\s+now|skip\s+thinking|立即回答|直接回答|跳过思考)$/i;

	function normalizeMatchText(raw) {
		if (typeof raw !== 'string' || !raw) return '';
		return raw.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, PROMPT_MATCH_LEN);
	}

	function stripResponsePrefix(id) {
		return typeof id === 'string' ? id.replace(/^(?:r_|response-|gateway:)/i, '') : '';
	}

	function readDomTurnId(el) {
		if (!el) return '';
		const direct = el.id || el.getAttribute?.('id') || el.getAttribute?.('data-turn-id') || el.getAttribute?.('data-plane-row') || el.dataset?.turnId || '';
		if (direct) return String(direct).trim();
		const planeParent = typeof el.closest === 'function' ? el.closest('[data-plane-row]') : null;
		const planeId = planeParent?.getAttribute?.('data-plane-row') || '';
		if (planeId) return String(planeId).trim();
		if (typeof el.querySelector === 'function') {
			const tagged = el.querySelector('[data-turn-id], [id^="r_"], [id^="response-"]');
			if (tagged) {
				const found = tagged.getAttribute?.('data-turn-id') || tagged.id || tagged.getAttribute?.('id') || '';
				if (found) return String(found).trim();
			}
		}
		return '';
	}

	function readDomPromptText(el) {
		if (!el) return '';
		if (typeof el.querySelector === 'function') {
			const vegaBubble = el.querySelector('[data-testid="user-prompt-bubble"]');
			if (vegaBubble) return String(vegaBubble.textContent || '').replace(/\s+/g, ' ').trim();
		}
		const userSel = GC.DOM?.USER_TURN;
		if (userSel && typeof el.querySelector === 'function') {
			const userEl = el.querySelector(userSel);
			if (userEl) {
				const innerBubble = typeof userEl.querySelector === 'function' ? userEl.querySelector('[data-testid="user-prompt-bubble"]') : null;
				if (innerBubble) return String(innerBubble.textContent || '').replace(/\s+/g, ' ').trim();
				return String(userEl.textContent || '').replace(/\s+/g, ' ').trim();
			}
		}
		return String(el.textContent || '').replace(/\s+/g, ' ').trim();
	}

	function readDomReplyText(el) {
		if (!el) return '';
		const modelSel = GC.DOM?.MODEL_TURN;
		if (modelSel && typeof el.querySelector === 'function') {
			const modelEl = el.querySelector(modelSel);
			if (modelEl) return String(modelEl.textContent || '').replace(/\s+/g, ' ').trim();
		}
		return '';
	}

	function isValidTurnContainer(el) {
		if (!el) return false;
		if (typeof el.querySelector === 'function') {
			const userSel = GC.DOM?.USER_TURN;
			const modelSel = GC.DOM?.MODEL_TURN;
			if ((userSel && el.querySelector(userSel)) || (modelSel && el.querySelector(modelSel))) {
				return true;
			}
		}
		if (String(el.textContent || '').trim().length > 0) return true;
		if (readDomTurnId(el)) return true;
		if (typeof el.getBoundingClientRect === 'function') {
			const rect = el.getBoundingClientRect();
			if (rect && rect.height > 0) return true;
		}
		return false;
	}

	function isScrollableContainer(node) {
		if (!node || node === document.body || node === document.documentElement) return false;
		const scrollH = node.scrollHeight;
		const clientH = node.clientHeight;
		if (typeof scrollH !== 'number' || typeof clientH !== 'number' || scrollH <= clientH + 2) return false;
		let overflowY;
		try {
			overflowY = typeof window.getComputedStyle === 'function' ? (window.getComputedStyle(node)?.overflowY || '') : '';
		} catch {
			overflowY = '';
		}
		return !overflowY || /(auto|scroll|overlay)/i.test(overflowY);
	}

	function findScrollContainer(el) {
		if (el && typeof el.closest === 'function') {
			try {
				const known = el.closest(CHAT_SCROLLER_SELECTOR);
				if (isScrollableContainer(known)) return known;
			} catch {
				// Ignore selector errors in minimal harnesses.
			}
		}
		let cur = el?.parentElement || null;
		while (cur && cur !== document.body && cur !== document.documentElement) {
			if (isScrollableContainer(cur)) return cur;
			cur = cur.parentElement;
		}
		if (typeof document.querySelector === 'function') {
			try {
				const fallback = document.querySelector(CHAT_SCROLLER_SELECTOR);
				if (isScrollableContainer(fallback)) return fallback;
			} catch {
				// Ignore selector errors.
			}
		}
		return document.scrollingElement || document.documentElement || document.body || null;
	}

	function getScrollMetrics(scroller) {
		if (!scroller) return { scrollTop: 0, scrollHeight: 0, clientHeight: 0, distBottom: 0, scrollable: false };
		const scrollH = typeof scroller.scrollHeight === 'number' ? scroller.scrollHeight : 0;
		const clientH = typeof scroller.clientHeight === 'number' && scroller.clientHeight > 0
			? scroller.clientHeight
			: (typeof window.innerHeight === 'number' ? window.innerHeight : 0);
		const scrollTop = typeof scroller.scrollTop === 'number' ? scroller.scrollTop : 0;
		const scrollable = scrollH > clientH + 2;
		const distBottom = scrollable ? Math.max(0, scrollH - scrollTop - clientH) : 0;
		return { scrollTop, scrollHeight: scrollH, clientHeight: clientH, distBottom, scrollable };
	}

	function isElementActuallyVisible(el) {
		if (!el || el.hidden || el.getAttribute?.('aria-hidden') === 'true') return false;
		if (typeof window.getComputedStyle === 'function') {
			try {
				const cs = window.getComputedStyle(el);
				if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)) return false;
			} catch {
				// Ignore computed style errors in headless harnesses.
			}
		}
		if (typeof el.getBoundingClientRect === 'function') {
			const rect = el.getBoundingClientRect();
			if (rect && rect.width <= 0 && rect.height <= 0) return false;
		}
		return true;
	}

	/**
	 * Detect Gemini's native centered floating capsule above the composer (e.g. "Answer now" / "立即回答")
	 * so Orbit's scroll-to-bottom button yields cleanly and never overlaps it.
	 */
	function hasNativeAnswerNowCapsule(composerRect) {
		if (typeof document.querySelectorAll !== 'function') return false;
		const seen = new Set();
		const checkBtn = (btn) => {
			if (!btn || seen.has(btn)) return false;
			seen.add(btn);
			if (btn.classList?.contains?.('gc-scrollBottom') || btn.closest?.('.gc-outline, .gc-popover, .gc-toast')) return false;
			if (!isElementActuallyVisible(btn)) return false;
			if (composerRect && typeof btn.getBoundingClientRect === 'function') {
				const r = btn.getBoundingClientRect();
				if (r && (r.width > 0 || r.height > 0)) {
					// If layout rects exist, ignore unrelated buttons far away from the composer's top edge.
					const verticallyNear = r.bottom >= composerRect.top - 140 && r.top <= composerRect.bottom + 20;
					if (!verticallyNear) return false;
				}
			}
			return true;
		};
		try {
			for (const btn of document.querySelectorAll(NATIVE_SKIP_SELECTOR)) {
				if (checkBtn(btn)) return true;
			}
		} catch {
			// Ignore selector errors in minimal harnesses.
		}
		try {
			const buttons = document.querySelectorAll('button');
			for (const btn of buttons) {
				if (!btn || seen.has(btn)) continue;
				const label = String(btn.textContent || '').replace(/\s+/g, ' ').trim();
				const aria = String(btn.getAttribute?.('aria-label') || '').replace(/\s+/g, ' ').trim();
				if (NATIVE_SKIP_TEXT_RE.test(label) || NATIVE_SKIP_TEXT_RE.test(aria)) {
					if (checkBtn(btn)) return true;
				}
			}
		} catch {
			// Ignore query errors.
		}
		return false;
	}

	function makeArrowSvg(direction, size = 14) {
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('width', String(size));
		svg.setAttribute('height', String(size));
		svg.setAttribute('fill', 'none');
		svg.setAttribute('stroke', 'currentColor');
		svg.setAttribute('stroke-width', '2');
		svg.setAttribute('stroke-linecap', 'round');
		svg.setAttribute('stroke-linejoin', 'round');
		svg.setAttribute('aria-hidden', 'true');
		const line = document.createElementNS(SVG_NS, 'path');
		const head = document.createElementNS(SVG_NS, 'polyline');
		if (direction === 'up') {
			line.setAttribute('d', 'M12 19V5');
			head.setAttribute('points', '6.5 10.5 12 5 17.5 10.5');
		} else {
			line.setAttribute('d', 'M12 5v14');
			head.setAttribute('points', '6.5 13.5 12 19 17.5 13.5');
		}
		svg.append(line, head);
		return svg;
	}

	/** Lightly strip markdown syntax for crisp readable plain-text previews. */
	function stripMarkdown(raw) {
		if (typeof raw !== 'string' || !raw) return '';
		let text = typeof GC.conversation?.cleanReply === 'function' ? GC.conversation.cleanReply(raw) : raw;
		text = text
			.replace(/```[^\r\n]*/g, ' ')
			.replace(/`([^`\r\n]+)`/g, '$1')
			.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
			.replace(/^\s{0,3}#{1,6}\s+/gm, '')
			.replace(/^\s*>\s?/gm, '')
			.replace(/^\s*([-*_]){3,}\s*$/gm, ' ')
			.replace(/\*\*(.+?)\*\*/g, '$1')
			.replace(/__(.+?)__/g, '$1')
			.replace(/\*([^*\r\n]+)\*/g, '$1')
			.replace(/(^|[\s(])_([^_\r\n]+)_(?=$|[\s).,!?;:])/g, '$1$2')
			.replace(/~~([^~]+)~~/g, '$1')
			.replace(/\s+/g, ' ')
			.trim();
		return text.length > MAX_REPLY_CHARS ? text.slice(0, MAX_REPLY_CHARS) : text;
	}

	const tr = (key, fallback, vars) => {
		if (typeof GC.t === 'function') return GC.t(key, vars);
		let out = fallback;
		if (vars && typeof vars === 'object') {
			for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v ?? ''));
		}
		return out;
	};

	function formatPromptTitle(turn, index) {
		const prompt = typeof turn?.prompt === 'string' ? turn.prompt.replace(/\s+/g, ' ').trim() : '';
		if (prompt) return prompt.length > MAX_PROMPT_CHARS ? prompt.slice(0, MAX_PROMPT_CHARS) : prompt;
		if (Array.isArray(turn?.files) && turn.files.length > 0) return tr('outlineAttachment', 'Attachment');
		return tr('outlineMessage', 'Message {n}', { n: index + 1 });
	}

	function formatReplyPreview(turn) {
		const reply = stripMarkdown(turn?.reply);
		if (reply) return reply;
		const firstDoc = Array.isArray(turn?.docs) ? turn.docs[0] : null;
		if (firstDoc) {
			return stripMarkdown(firstDoc.title || firstDoc.text || '');
		}
		return '';
	}

	function formatTime(createdAt) {
		if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || Math.abs(createdAt) > 8.64e15) return '';
		const date = new Date(createdAt);
		if (Number.isNaN(date.getTime())) return '';
		const hh = String(date.getHours()).padStart(2, '0');
		const mm = String(date.getMinutes()).padStart(2, '0');
		return `${hh}:${mm}`;
	}

	class ChatOutline {
		constructor() {
			this.enabled = true;
			this.suppressed = false;
			this.turns = [];
			this.entries = [];
			this.totalTurns = 0;
			this.dots = [];
			this.activeIndex = -1;
			this.hoveredIndex = -1;

			this.rail = null;
			this.topBtn = null;
			this.dotsWrap = null;
			this.card = null;
			this.loader = null;
			this._loaderText = null;
			this._loaderCancel = null;
			this.scrollBottomBtn = null;

			this._cardPrompt = null;
			this._cardReply = null;
			this._cardCount = null;
			this._cardTime = null;
			this._cardHint = null;

			this._hideTimer = null;
			this._scrollScheduled = false;
			this._scrollTimer = null;
			this._domSyncTimer = null;
			this._flashTimer = null;
			this._flashedEl = null;
			this._loadState = null;
			this._initialized = false;
		}

		initialize() {
			if (this._initialized) return;
			this._initialized = true;

			this.rail = document.createElement('nav');
			this.rail.className = 'gc-outline gc-hidden';
			this.rail.setAttribute('aria-label', tr('outlineAriaLabel', 'Chat Timeline Navigator'));

			this.topBtn = document.createElement('button');
			this.topBtn.type = 'button';
			this.topBtn.className = 'gc-outline__topBtn';
			this.topBtn.setAttribute('aria-label', tr('outlineJumpTop', 'Jump to first turn'));
			this.topBtn.title = tr('outlineJumpTop', 'Jump to first turn');
			this.topBtn.appendChild(makeArrowSvg('up', 12));
			this.topBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				if (this.entries.length > 0) this._jumpTo(0);
			});

			this.dotsWrap = document.createElement('div');
			this.dotsWrap.className = 'gc-outline__dots';
			this.rail.append(this.topBtn, this.dotsWrap);

			this.card = document.createElement('div');
			this.card.className = 'gc-outline__card gc-hidden';
			this.card.setAttribute('role', 'tooltip');

			this._cardPrompt = document.createElement('div');
			this._cardPrompt.className = 'gc-outline__prompt';

			this._cardReply = document.createElement('div');
			this._cardReply.className = 'gc-outline__reply';

			const meta = document.createElement('div');
			meta.className = 'gc-outline__meta';
			this._cardCount = document.createElement('span');
			this._cardCount.className = 'gc-outline__count';
			this._cardTime = document.createElement('span');
			this._cardTime.className = 'gc-outline__time';
			meta.append(this._cardCount, this._cardTime);

			this._cardHint = document.createElement('div');
			this._cardHint.className = 'gc-outline__hint gc-hidden';

			this.card.append(this._cardPrompt, this._cardReply, meta, this._cardHint);

			// Compact progress capsule shown while multi-batch upward lazy-loading runs.
			this.loader = document.createElement('div');
			this.loader.className = 'gc-outline__loader gc-hidden';
			this.loader.setAttribute('role', 'status');
			this.loader.setAttribute('aria-live', 'polite');
			const loaderDot = document.createElement('span');
			loaderDot.className = 'gc-outline__loaderDot';
			loaderDot.setAttribute('aria-hidden', 'true');
			this._loaderText = document.createElement('span');
			this._loaderText.className = 'gc-outline__loaderText';
			this._loaderCancel = document.createElement('button');
			this._loaderCancel.type = 'button';
			this._loaderCancel.className = 'gc-outline__loaderCancel';
			this._loaderCancel.textContent = tr('outlineCancelLoad', 'Cancel');
			this._loaderCancel.addEventListener('click', (e) => {
				e.stopPropagation();
				this._cancelUpwardLoad();
			});
			this.loader.append(loaderDot, this._loaderText, this._loaderCancel);

			// Frosted circular scroll-to-bottom button centered above the composer.
			this.scrollBottomBtn = document.createElement('button');
			this.scrollBottomBtn.type = 'button';
			this.scrollBottomBtn.className = 'gc-scrollBottom gc-hidden';
			this.scrollBottomBtn.setAttribute('aria-label', tr('scrollToBottomLabel', 'Scroll to bottom'));
			this.scrollBottomBtn.title = tr('scrollToBottomLabel', 'Scroll to bottom');
			this.scrollBottomBtn.appendChild(makeArrowSvg('down', 16));
			this.scrollBottomBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				this.scrollToBottom();
			});

			const keepOpen = () => {
				clearTimeout(this._hideTimer);
				this._hideTimer = null;
			};
			this.card.addEventListener('pointerenter', keepOpen);
			this.card.addEventListener('mouseenter', keepOpen);
			this.card.addEventListener('pointerleave', () => this._scheduleHideCard());
			this.card.addEventListener('mouseleave', () => this._scheduleHideCard());
			this.card.addEventListener('click', (e) => {
				e.stopPropagation();
				if (this.hoveredIndex >= 0 && this.hoveredIndex < this.entries.length) {
					this._jumpTo(this.hoveredIndex);
				}
			});

			this.rail.addEventListener('keydown', (e) => {
				if (!this.dots.length) return;
				const current = this.dots.indexOf(document.activeElement);
				if (current < 0) return;
				if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
					e.preventDefault();
					const next = (current + (e.key === 'ArrowDown' ? 1 : this.dots.length - 1)) % this.dots.length;
					this.dots[next]?.focus?.();
				} else if (e.key === 'Home') {
					e.preventDefault();
					this.dots[0]?.focus?.();
				} else if (e.key === 'End') {
					e.preventDefault();
					this.dots[this.dots.length - 1]?.focus?.();
				}
			});

			const onRailScroll = () => {
				if (this.hoveredIndex >= 0 && this.dots[this.hoveredIndex]) {
					this._positionCard(this.dots[this.hoveredIndex]);
				}
			};
			this.rail.addEventListener('scroll', onRailScroll, { passive: true });
			this.dotsWrap.addEventListener('scroll', onRailScroll, { passive: true });

			document.body.appendChild(this.rail);
			document.body.appendChild(this.card);
			document.body.appendChild(this.loader);
			document.body.appendChild(this.scrollBottomBtn);

			const onScroll = () => {
				if (this._scrollScheduled) return;
				this._scrollScheduled = true;
				const finish = () => {
					this._scrollScheduled = false;
					this._scrollTimer = null;
					if (this._isVisible()) this._updateActive();
					this._syncScrollBottom();
				};
				this._scrollTimer = setTimeout(() => {
					const raf = window.requestAnimationFrame;
					if (typeof raf === 'function') raf(finish);
					else finish();
				}, SCROLL_THROTTLE_MS);
			};

			// Gemini scrolls an inner container rather than window; capture hears both.
			window.addEventListener('scroll', onScroll, { passive: true });
			document.addEventListener('scroll', onScroll, { passive: true, capture: true });
			document.addEventListener('wheel', (e) => {
				if (!this._loadState || typeof e?.deltaY !== 'number') return;
				const dir = this._loadState.direction || 'up';
				if ((dir === 'up' && e.deltaY > 0) || (dir === 'down' && e.deltaY < 0)) {
					this._cancelUpwardLoad();
				}
			}, { passive: true });
			document.addEventListener('touchmove', () => {
				if (this._loadState) this._cancelUpwardLoad();
			}, { passive: true });
			window.addEventListener('resize', () => {
				this._syncVisibility();
				this._syncScrollBottom();
				if (this.hoveredIndex >= 0 && this.dots[this.hoveredIndex]) {
					this._positionCard(this.dots[this.hoveredIndex]);
				}
			}, { passive: true });
			document.addEventListener('keydown', (e) => {
				if (e.key === 'Escape') {
					this._hideCard();
					if (this._loadState) this._cancelUpwardLoad();
				} else if (this._loadState) {
					const dir = this._loadState.direction || 'up';
					if (dir === 'up' && (e.key === 'PageDown' || e.key === 'ArrowDown' || e.key === 'End')) {
						this._cancelUpwardLoad();
					} else if (dir === 'down' && (e.key === 'PageUp' || e.key === 'ArrowUp' || e.key === 'Home')) {
						this._cancelUpwardLoad();
					}
				}
			});

			// Watch for Gemini lazy-loading older turns or toggling native "Answer now" capsules.
			if (typeof MutationObserver === 'function' && document.body) {
				try {
					new MutationObserver((records) => {
						const relevant = records.some((r) => {
							const tgt = r?.target;
							if (!tgt) return true;
							if (tgt === this.rail || tgt === this.card || tgt === this.loader || tgt === this.scrollBottomBtn) return false;
							if (this.rail?.contains?.(tgt) || this.card?.contains?.(tgt) || this.loader?.contains?.(tgt) || this.scrollBottomBtn?.contains?.(tgt)) {
								return false;
							}
							return true;
						});
						if (!relevant) return;
						if (this.enabled && this.turns.length >= 2) this._scheduleDomSync();
						else this._syncScrollBottom();
					}).observe(document.body, { childList: true, subtree: true });
				} catch {
					// Ignore observer errors in minimal environments; tick() still syncs.
				}
			}
		}

		_scheduleDomSync() {
			if (this._domSyncTimer) return;
			this._domSyncTimer = setTimeout(() => {
				this._domSyncTimer = null;
				if (!this.enabled || this.turns.length < 2) {
					this._syncScrollBottom();
					return;
				}
				this._syncEntries();
				this._syncScrollBottom();
			}, DOM_SYNC_DEBOUNCE_MS);
		}

		applySettings(settings) {
			this.enabled = settings?.chatOutline !== false;
			if (!this.enabled) {
				this._cancelUpwardLoad();
				this._hideCard();
				this.rail?.classList.add('gc-hidden');
				this._syncScrollBottom();
				return;
			}
			this._syncEntries();
			this._syncScrollBottom();
		}

		setSuppressed(suppressed) {
			const next = suppressed === true;
			if (this.suppressed === next) return;
			this.suppressed = next;
			if (next) {
				this._cancelUpwardLoad();
				this._hideCard();
				this.rail?.classList.add('gc-hidden');
				this.scrollBottomBtn?.classList.remove('gc-scrollBottom--visible');
				this.scrollBottomBtn?.classList.add('gc-hidden');
				return;
			}
			this._syncVisibility();
			this._syncScrollBottom();
		}

		setTurns(turns) {
			const list = Array.isArray(turns) ? turns.filter((t) => t && typeof t === 'object') : [];
			const prevFirstId = this.turns[0]?.id || '';
			const nextFirstId = list[0]?.id || '';
			if (list.length === 0 || (prevFirstId && nextFirstId && prevFirstId !== nextFirstId)) {
				this._cancelUpwardLoad();
			}
			this.turns = list;
			this._hideCard();
			if (!this.rail) return;
			this._ensureAttached();
			this._syncEntries({ forceRebuild: true });
			this._syncScrollBottom();
		}

		tick() {
			if (!this.rail) return;
			this._ensureAttached();
			if (this.enabled && this.turns.length >= 2) {
				this._syncEntries({ checkChatInput: true });
			} else {
				this._syncVisibility({ checkChatInput: true });
			}
			this._syncScrollBottom();
		}

		_alignDomToTurns(domEls, turns) {
			const totalRpc = turns.length;
			const domCount = domEls.length;
			if (domCount === 0 && totalRpc === 0) return { entries: [], totalTurns: 0 };

			// Build lookup maps for Tier 1 (turn ID) and Tier 2 (normalized prompt text).
			const idToIndex = new Map();
			const promptNorms = new Array(totalRpc);
			for (let i = 0; i < totalRpc; i++) {
				const tid = typeof turns[i]?.id === 'string' ? turns[i].id.trim() : '';
				if (tid) {
					idToIndex.set(tid, i);
					const bare = stripResponsePrefix(tid);
					if (bare && !idToIndex.has(bare)) idToIndex.set(bare, i);
				}
				promptNorms[i] = normalizeMatchText(turns[i]?.prompt);
			}

			const matched = new Array(domCount).fill(-1);

			// Tier 1: Direct response/turn ID match (strictly monotonic).
			let lastIdIdx = -1;
			for (let d = 0; d < domCount; d++) {
				const rawId = readDomTurnId(domEls[d]);
				if (!rawId) continue;
				const idx = idToIndex.has(rawId) ? idToIndex.get(rawId) : idToIndex.get(stripResponsePrefix(rawId));
				if (typeof idx === 'number' && idx > lastIdIdx) {
					matched[d] = idx;
					lastIdIdx = idx;
				}
			}

			// Tier 2: Normalized prompt fingerprint match within monotonic anchor bounds,
			// biased toward the expected tail position (newest turns live at the bottom).
			const tailOffset = Math.max(0, totalRpc - domCount);
			for (let d = 0; d < domCount; d++) {
				if (matched[d] >= 0) continue;
				const domPrompt = normalizeMatchText(readDomPromptText(domEls[d]));
				if (domPrompt.length < 6) continue;

				let lower = 0;
				for (let p = d - 1; p >= 0; p--) {
					if (matched[p] >= 0) {
						lower = matched[p] + (d - p);
						break;
					}
				}
				let upper = totalRpc - 1;
				for (let n = d + 1; n < domCount; n++) {
					if (matched[n] >= 0) {
						upper = matched[n] - (n - d);
						break;
					}
				}
				if (lower > upper) continue;

				const expected = tailOffset + d;
				let bestIdx = -1;
				let bestDist = Infinity;
				for (let g = lower; g <= upper; g++) {
					const pn = promptNorms[g];
					if (!pn) continue;
					if (pn === domPrompt || (pn.length >= 12 && domPrompt.startsWith(pn)) || (domPrompt.length >= 12 && pn.startsWith(domPrompt))) {
						const dist = Math.abs(g - expected);
						if (dist < bestDist) {
							bestDist = dist;
							bestIdx = g;
						}
					}
				}
				if (bestIdx >= 0) matched[d] = bestIdx;
			}

			// Tier 3: Anchor propagation + tail-aligned fallback so newest DOM turns always align to the tail.
			const anchors = [];
			for (let d = 0; d < domCount; d++) {
				if (matched[d] >= 0) anchors.push({ d, g: matched[d] });
			}

			let prevAssigned = -1;
			const mountedByGlobal = new Map();
			for (let d = 0; d < domCount; d++) {
				let g = matched[d];
				if (g < 0) {
					if (anchors.length > 0) {
						let nearest = anchors[anchors.length - 1];
						let minDelta = Math.abs(d - nearest.d);
						for (const a of anchors) {
							const delta = Math.abs(d - a.d);
							if (delta < minDelta || (delta === minDelta && a.d > nearest.d)) {
								nearest = a;
								minDelta = delta;
							}
						}
						g = nearest.g + (d - nearest.d);
					} else if (domCount <= totalRpc) {
						g = (totalRpc - domCount) + d;
					} else {
						g = d;
					}
				}
				if (g <= prevAssigned) g = prevAssigned + 1;
				prevAssigned = g;

				const turn = g >= 0 && g < totalRpc
					? turns[g]
					: { prompt: readDomPromptText(domEls[d]), reply: readDomReplyText(domEls[d]), createdAt: null };
				mountedByGlobal.set(g, { el: domEls[d], turn, globalIndex: g, mounted: true });
			}

			const maxMountedGlobal = prevAssigned;
			const totalTurns = Math.max(totalRpc, maxMountedGlobal + 1);

			// Build full 1..N history list combining RPC turns and currently mounted DOM nodes.
			const entries = [];
			for (let g = 0; g < totalTurns; g++) {
				if (mountedByGlobal.has(g)) {
					entries.push(mountedByGlobal.get(g));
				} else if (g < totalRpc) {
					entries.push({ el: null, turn: turns[g], globalIndex: g, mounted: false });
				}
			}

			return { entries, totalTurns };
		}

		_entriesMatch(nextEntries, nextTotal) {
			if (nextTotal !== this.totalTurns || nextEntries.length !== this.entries.length) return false;
			for (let i = 0; i < nextEntries.length; i++) {
				const a = nextEntries[i];
				const b = this.entries[i];
				if (a.el !== b.el || a.globalIndex !== b.globalIndex || a.mounted !== b.mounted) return false;
				if (a.turn !== b.turn && (a.turn?.prompt !== b.turn?.prompt || a.turn?.reply !== b.turn?.reply)) {
					return false;
				}
			}
			return true;
		}

		_syncEntries({ forceRebuild = false, checkChatInput = false } = {}) {
			if (!this.rail) return;
			const domEls = this._findTurnElements();
			const { entries, totalTurns } = this._alignDomToTurns(domEls, this.turns);

			if (!forceRebuild && this._entriesMatch(entries, totalTurns)) {
				if (this._syncVisibility({ checkChatInput })) {
					this._updateActive();
				}
				return;
			}

			this.entries = entries;
			this.totalTurns = totalTurns;
			this.activeIndex = -1;
			this._hideCard();

			const dots = [];
			for (let i = 0; i < entries.length; i++) {
				const entry = entries[i];
				const dot = document.createElement('button');
				dot.type = 'button';
				dot.className = entry.mounted ? 'gc-outline__dot' : 'gc-outline__dot gc-outline__dot--unmounted';
				dot.dataset.index = String(i);
				dot.dataset.globalIndex = String(entry.globalIndex);
				if (!entry.mounted) dot.dataset.unmounted = 'true';
				const label = formatPromptTitle(entry.turn, entry.globalIndex).slice(0, 80);
				dot.setAttribute('aria-label', `Message ${entry.globalIndex + 1} of ${totalTurns}: ${label}`);

				const onEnter = () => this._showCard(i, dot);
				const onLeave = () => this._scheduleHideCard();
				dot.addEventListener('pointerenter', onEnter);
				dot.addEventListener('mouseenter', onEnter);
				dot.addEventListener('pointerleave', onLeave);
				dot.addEventListener('mouseleave', onLeave);
				dot.addEventListener('focus', onEnter);
				dot.addEventListener('blur', onLeave);
				dot.addEventListener('click', (e) => {
					e.stopPropagation();
					this._jumpTo(i);
				});
				dots.push(dot);
			}

			this.dots = dots;
			if (this.dotsWrap) this.dotsWrap.replaceChildren(...dots);
			else this.rail.replaceChildren(...dots);
			this.rail.classList.toggle('gc-outline--dense', entries.length > DENSE_THRESHOLD);

			if (this._syncVisibility({ checkChatInput })) {
				this._updateActive();
			}
		}

		_ensureAttached() {
			if (this.rail && !this.rail.parentElement && document.body) {
				document.body.appendChild(this.rail);
			}
			if (this.card && !this.card.parentElement && document.body) {
				document.body.appendChild(this.card);
			}
			if (this.loader && !this.loader.parentElement && document.body) {
				document.body.appendChild(this.loader);
			}
			if (this.scrollBottomBtn && !this.scrollBottomBtn.parentElement && document.body) {
				document.body.appendChild(this.scrollBottomBtn);
			}
		}

		_isNarrow() {
			return typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth < NARROW_VIEWPORT_PX;
		}

		_isVisible() {
			return Boolean(this.rail && !this.rail.classList.contains('gc-hidden'));
		}

		_syncVisibility({ checkChatInput = false } = {}) {
			if (!this.rail) return false;
			if (this.suppressed) {
				this.rail.classList.add('gc-hidden');
				this._hideCard();
				return false;
			}
			const missingChat = checkChatInput && Boolean(GC.DOM?.CHAT_INPUT) && !document.querySelector(GC.DOM.CHAT_INPUT);
			const show = this.enabled && this.entries.length >= 2 && !this._isNarrow() && !missingChat;
			this.rail.classList.toggle('gc-hidden', !show);
			if (!show) this._hideCard();
			return show;
		}

		_findTurnElements() {
			if (typeof document.querySelectorAll !== 'function') return [];
			const selectors = [GC.DOM?.TURN_CONTAINER, GC.DOM?.USER_TURN, GC.DOM?.MODEL_TURN];
			for (let s = 0; s < selectors.length; s++) {
				const sel = selectors[s];
				if (!sel) continue;
				const nodes = document.querySelectorAll(sel);
				if (nodes && nodes.length > 0) {
					const list = Array.from(nodes);
					// Filter trailing empty placeholder `.conversation-container` nodes Gemini keeps in DOM.
					const filtered = s === 0 ? list.filter(isValidTurnContainer) : list;
					if (filtered.length > 0) {
						// Virtualized scrollers (e.g. Grok's plane renderer) can recycle DOM nodes out of
						// visual order; sort by vertical coordinate when opted in by the platform.
						if (GC.PLATFORM?.sortDomTurnsByRect && filtered.length > 1) {
							const withRects = filtered.map((el, idx) => {
								const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
								const top = rect && Number.isFinite(rect.top) ? rect.top : 0;
								return { el, idx, top, hasPos: Boolean(rect && (rect.top !== 0 || rect.height !== 0)) };
							});
							if (withRects.some((r) => r.top !== 0) && withRects.every((r) => r.hasPos)) {
								withRects.sort((a, b) => (a.top - b.top) || (a.idx - b.idx));
								return withRects.map((r) => r.el);
							}
						}
						return filtered;
					}
				}
			}
			return [];
		}

		_findPrimaryScroller() {
			for (let i = this.entries.length - 1; i >= 0; i--) {
				if (this.entries[i]?.el) return findScrollContainer(this.entries[i].el);
			}
			const domEls = this._findTurnElements();
			if (domEls.length > 0) return findScrollContainer(domEls[domEls.length - 1]);
			const col = GC.DOM?.CHAT_COLUMN ? document.querySelector(GC.DOM.CHAT_COLUMN) : null;
			if (col) return findScrollContainer(col);
			return document.scrollingElement || document.documentElement || document.body || null;
		}

		_updateActive() {
			if (this.entries.length === 0 || this.dots.length === 0) return;
			const viewportH = typeof window.innerHeight === 'number' && window.innerHeight > 0 ? window.innerHeight : 900;
			const threshold = viewportH * 0.38;

			let firstMounted = -1;
			let lastMounted = -1;
			let hasLayout = false;
			let active = -1;
			let lastMountedRect = null;

			for (let i = 0; i < this.entries.length; i++) {
				const el = this.entries[i]?.el;
				if (!el) continue;
				if (firstMounted < 0) firstMounted = i;
				lastMounted = i;
				if (typeof el.getBoundingClientRect !== 'function') continue;
				const rect = el.getBoundingClientRect();
				if (!rect) continue;
				lastMountedRect = rect;
				if (rect.width > 0 || rect.height > 0 || rect.top !== 0 || rect.bottom !== 0) {
					hasLayout = true;
				}
				if (rect.top <= threshold) {
					active = i;
				}
			}

			if (lastMounted < 0) {
				this._setActive(this.entries.length - 1);
				return;
			}

			// Fix widescreen bottom highlight: when scrolled to the bottom and the last turn is visible,
			// lock onto the last mounted turn even if a short final reply sits below the 38% line.
			const scroller = findScrollContainer(this.entries[lastMounted].el);
			const metrics = getScrollMetrics(scroller);
			const atBottom = metrics.scrollable && metrics.distBottom <= BOTTOM_SNAP_THRESHOLD_PX;
			const lastVisible = !hasLayout || !lastMountedRect || (lastMountedRect.bottom > 0 && lastMountedRect.top < viewportH);

			let nextIndex;
			if (!hasLayout || (atBottom && lastVisible)) {
				nextIndex = lastMounted;
			} else if (active < 0) {
				nextIndex = firstMounted;
			} else {
				nextIndex = Math.min(active, lastMounted);
			}

			this._setActive(nextIndex);
		}

		_setActive(index) {
			if (index === this.activeIndex) return;
			const prev = this.dots[this.activeIndex];
			if (prev) {
				prev.classList.remove('gc-outline__dot--active');
				prev.removeAttribute('aria-current');
			}
			this.activeIndex = index;
			const next = this.dots[index];
			if (next) {
				next.classList.add('gc-outline__dot--active');
				next.setAttribute('aria-current', 'true');
				this._scrollDotIntoRail(next);
			}
		}

		_scrollDotIntoRail(dot) {
			const container = this.dotsWrap || this.rail;
			if (!container || !dot) return;
			const scrollH = container.scrollHeight;
			const clientH = container.clientHeight;
			if (typeof scrollH !== 'number' || typeof clientH !== 'number' || scrollH <= clientH) return;
			const dotTop = typeof dot.offsetTop === 'number' ? dot.offsetTop : 0;
			const dotH = typeof dot.offsetHeight === 'number' && dot.offsetHeight > 0 ? dot.offsetHeight : 20;
			const targetTop = Math.max(0, Math.min(scrollH - clientH, dotTop - clientH / 2 + dotH / 2));
			if (typeof container.scrollTo === 'function') {
				container.scrollTo({ top: targetTop, behavior: 'smooth' });
			} else {
				container.scrollTop = targetTop;
			}
		}

		_scrollContainerToTop(el, behavior = 'smooth') {
			const scroller = el ? findScrollContainer(el) : this._findPrimaryScroller();
			if (!scroller) return null;
			if (typeof scroller.scrollTo === 'function') {
				scroller.scrollTo({ top: 0, behavior });
			} else if (typeof scroller.scrollTop === 'number') {
				scroller.scrollTop = 0;
			}
			return scroller;
		}

		_focusMountedEntry(index) {
			const entry = this.entries[index];
			if (!entry?.el) return;
			this._setActive(index);
			const el = entry.el;
			el.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
			if (this._flashedEl && this._flashedEl !== el) {
				this._flashedEl.classList?.remove('gc-outline__flash');
			}
			clearTimeout(this._flashTimer);
			el.classList?.remove('gc-outline__flash');
			el.classList?.add('gc-outline__flash');
			this._flashedEl = el;
			this._flashTimer = setTimeout(() => {
				this._flashTimer = null;
				el.classList?.remove('gc-outline__flash');
				if (this._flashedEl === el) this._flashedEl = null;
			}, FLASH_DURATION_MS);
		}

		_mountedCount() {
			let n = 0;
			for (const entry of this.entries) {
				if (entry?.mounted && entry.el) n++;
			}
			return n;
		}

		_earliestMountedGlobalIndex() {
			for (const entry of this.entries) {
				if (entry?.mounted && entry.el) return entry.globalIndex;
			}
			return Infinity;
		}

		_latestMountedGlobalIndex() {
			for (let i = this.entries.length - 1; i >= 0; i--) {
				if (this.entries[i]?.mounted && this.entries[i].el) return this.entries[i].globalIndex;
			}
			return -1;
		}

		_nudgeScrollerDown(scroller, state, isLastTarget = false) {
			if (!scroller) return;
			const maxTop = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
			const curTop = typeof scroller.scrollTop === 'number' ? scroller.scrollTop : 0;
			const step = Math.max(Math.round((scroller.clientHeight || 800) * 0.85), 500);
			const nextTop = isLastTarget ? maxTop : Math.min(maxTop, curTop + step);
			if (typeof scroller.scrollTo === 'function') {
				scroller.scrollTo({ top: nextTop, behavior: 'auto' });
			} else if (typeof scroller.scrollTop === 'number') {
				scroller.scrollTop = nextTop;
			}
			try {
				if (typeof globalThis.Event === 'function' && typeof scroller.dispatchEvent === 'function') {
					scroller.dispatchEvent(new globalThis.Event('scroll'));
				}
			} catch {
				// Ignore synthetic scroll errors in minimal harnesses.
			}
		}

		_updateLoaderLabel(targetGlobalIndex) {
			if (!this._loaderText) return;
			const loaded = this._mountedCount();
			const total = Math.max(this.totalTurns, this.entries.length, loaded);
			this._loaderText.textContent = tr('outlineLoadingTurn', 'Loading turn {n}\u2026 ({loaded}/{total})', {
				n: targetGlobalIndex + 1,
				loaded,
				total
			});
		}

		_nudgeScrollerUp(scroller, state) {
			if (!scroller) return;
			const maxTop = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
			const curTop = typeof scroller.scrollTop === 'number' ? scroller.scrollTop : 0;
			const scrollToZero = () => {
				if (state && this._loadState !== state) return;
				if (typeof scroller.scrollTo === 'function') {
					scroller.scrollTo({ top: 0, behavior: 'auto' });
				} else if (typeof scroller.scrollTop === 'number') {
					scroller.scrollTop = 0;
				}
				try {
					if (typeof globalThis.Event === 'function' && typeof scroller.dispatchEvent === 'function') {
						scroller.dispatchEvent(new globalThis.Event('scroll'));
					}
				} catch {
					// Ignore synthetic scroll errors in minimal harnesses.
				}
			};
			// If already pinned at top=0, step down briefly across a paint frame before returning to 0
			// so top IntersectionObserver sentinels and scroll listeners reliably re-fire.
			if (curTop <= 2 && maxTop > 8) {
				const nudge = Math.min(80, maxTop);
				if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: nudge, behavior: 'auto' });
				else if (typeof scroller.scrollTop === 'number') scroller.scrollTop = nudge;
				try {
					if (typeof globalThis.Event === 'function' && typeof scroller.dispatchEvent === 'function') {
						scroller.dispatchEvent(new globalThis.Event('scroll'));
					}
				} catch {
					// Ignore synthetic scroll errors.
				}
				if (state) {
					clearTimeout(state.nudgeTimer);
					state.nudgeTimer = setTimeout(() => {
						state.nudgeTimer = null;
						scrollToZero();
					}, 60);
				} else {
					scrollToZero();
				}
				return;
			}
			scrollToZero();
		}

		_findEntryIndexByGlobal(globalIndex) {
			for (let i = 0; i < this.entries.length; i++) {
				if (this.entries[i]?.globalIndex === globalIndex) return i;
			}
			return -1;
		}

		_startUpwardLoad(targetGlobalIndex, opts = {}) {
			this._cancelUpwardLoad();
			const scroller = this._findPrimaryScroller();
			if (!scroller) return;

			const direction = opts?.direction === 'down' ? 'down' : 'up';
			const targetPlaneY = typeof opts?.targetPlaneY === 'number' && Number.isFinite(opts.targetPlaneY)
				? opts.targetPlaneY
				: null;

			const state = {
				targetGlobalIndex,
				direction,
				targetPlaneY,
				batch: 0,
				stallPolls: 0,
				lastMountedCount: this._mountedCount(),
				lastEarliestGlobal: this._earliestMountedGlobalIndex(),
				lastLatestGlobal: this._latestMountedGlobalIndex(),
				lastScrollTop: typeof scroller.scrollTop === 'number' ? scroller.scrollTop : 0,
				scroller,
				timer: null,
				settleTimer: null,
				nudgeTimer: null,
				observer: null
			};

			this._loadState = state;
			this._updateLoaderLabel(targetGlobalIndex);
			this.loader?.classList.remove('gc-hidden');

			const finishToIndex = (idx, scrollTopZero = false) => {
				this._cancelUpwardLoad();
				if (idx >= 0) {
					this._focusMountedEntry(idx);
					const targetEl = this.entries[idx]?.el;
					if (scrollTopZero && targetEl) {
						this._scrollContainerToTop(targetEl, 'smooth');
					}
					// Re-confirm scroll position after a brief frame so browser scroll-anchoring
					// from the freshly prepended batch cannot pull the viewport away from the target.
					if (targetEl) {
						setTimeout(() => {
							if (scrollTopZero) this._scrollContainerToTop(targetEl, 'smooth');
							else targetEl.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
						}, 60);
					}
				}
			};

			const evaluate = ({ fromMutation = false } = {}) => {
				if (this._loadState !== state) return;
				clearTimeout(state.timer);
				state.timer = null;
				clearTimeout(state.settleTimer);
				state.settleTimer = null;

				this._syncEntries();
				this._updateLoaderLabel(state.targetGlobalIndex);

				const hitIndex = this._findEntryIndexByGlobal(state.targetGlobalIndex);
				if (hitIndex >= 0 && this.entries[hitIndex]?.mounted && this.entries[hitIndex].el) {
					finishToIndex(hitIndex, state.targetGlobalIndex === 0);
					return;
				}

				const activeScroller = this._findPrimaryScroller() || state.scroller;
				state.scroller = activeScroller;
				const nowMounted = this._mountedCount();
				const nowEarliest = this._earliestMountedGlobalIndex();
				const nowLatest = this._latestMountedGlobalIndex();
				const curTop = typeof activeScroller?.scrollTop === 'number' ? activeScroller.scrollTop : 0;
				const progressed = state.direction === 'down'
					? (nowMounted > state.lastMountedCount || nowLatest > state.lastLatestGlobal || curTop > state.lastScrollTop + 2)
					: (nowMounted > state.lastMountedCount || nowEarliest < state.lastEarliestGlobal || (GC.PLATFORM?.sortDomTurnsByRect && curTop < state.lastScrollTop - 2));

				if (progressed) {
					state.lastMountedCount = nowMounted;
					state.lastEarliestGlobal = nowEarliest;
					state.lastLatestGlobal = nowLatest;
					state.lastScrollTop = curTop;
					state.stallPolls = 0;
				} else if (!fromMutation && state.batch > 0) {
					state.stallPolls++;
				}

				if (state.batch >= MAX_LOAD_BATCHES || state.stallPolls >= MAX_STALL_POLLS) {
					const fallbackIdx = state.direction === 'down'
						? (() => {
							for (let i = this.entries.length - 1; i >= 0; i--) {
								if (this.entries[i]?.mounted && this.entries[i].el) return i;
							}
							return -1;
						})()
						: this.entries.findIndex((e) => e?.mounted && e.el);
					finishToIndex(fallbackIdx, false);
					return;
				}

				const isFirstBatch = state.batch === 0;
				state.batch++;
				if (isFirstBatch && state.targetPlaneY !== null && activeScroller) {
					const destTop = Math.max(0, state.targetPlaneY - 80);
					if (typeof activeScroller.scrollTo === 'function') {
						activeScroller.scrollTo({ top: destTop, behavior: 'auto' });
					} else if (typeof activeScroller.scrollTop === 'number') {
						activeScroller.scrollTop = destTop;
					}
					try {
						if (typeof globalThis.Event === 'function' && typeof activeScroller.dispatchEvent === 'function') {
							activeScroller.dispatchEvent(new globalThis.Event('scroll'));
						}
					} catch {
						// Ignore synthetic scroll errors.
					}
				} else if (state.direction === 'down') {
					const isLastTarget = state.targetGlobalIndex >= Math.max(this.totalTurns, this.entries.length) - 1;
					this._nudgeScrollerDown(activeScroller, state, isLastTarget);
				} else {
					this._nudgeScrollerUp(activeScroller, state);
				}
				state.timer = setTimeout(() => evaluate({ fromMutation: false }), LOAD_POLL_INTERVAL_MS);
			};

			// Watch DOM additions inside the scroller so each prepended batch triggers the next step
			// promptly instead of waiting for a fixed poll timeout — never cancelled by scroll anchoring.
			if (typeof MutationObserver === 'function' && scroller) {
				try {
					state.observer = new MutationObserver(() => {
						if (this._loadState !== state || state.settleTimer) return;
						state.settleTimer = setTimeout(() => {
							state.settleTimer = null;
							evaluate({ fromMutation: true });
						}, LOAD_BATCH_SETTLE_MS);
					});
					state.observer.observe(scroller, { childList: true, subtree: true });
				} catch {
					state.observer = null;
				}
			}

			evaluate({ fromMutation: false });
		}

		_cancelUpwardLoad() {
			const state = this._loadState;
			this._loadState = null;
			if (state) {
				clearTimeout(state.timer);
				clearTimeout(state.settleTimer);
				clearTimeout(state.nudgeTimer);
				state.observer?.disconnect?.();
			}
			this.loader?.classList.add('gc-hidden');
		}

		_jumpTo(index) {
			if (index < 0 || index >= this.entries.length) return;
			const entry = this.entries[index];
			if (!entry) return;
			if (entry.mounted && entry.el) {
				this._cancelUpwardLoad();
				this._focusMountedEntry(index);
				const firstMounted = this.entries.findIndex((e) => e?.mounted && e.el);
				if (entry.globalIndex === 0 || (index === firstMounted && entry.globalIndex > 0)) {
					this._scrollContainerToTop(entry.el);
				}
				return;
			}
			const lastMounted = this._latestMountedGlobalIndex();
			const direction = lastMounted >= 0 && entry.globalIndex > lastMounted ? 'down' : 'up';
			const targetPlaneY = typeof entry.turn?.planeY === 'number' && Number.isFinite(entry.turn.planeY)
				? entry.turn.planeY
				: null;
			this._startUpwardLoad(entry.globalIndex, { direction, targetPlaneY });
		}

		scrollToBottom() {
			this._cancelUpwardLoad();
			const scroller = this._findPrimaryScroller();
			if (!scroller) return;
			const top = typeof scroller.scrollHeight === 'number' ? scroller.scrollHeight : 0;
			if (typeof scroller.scrollTo === 'function') {
				scroller.scrollTo({ top, behavior: 'smooth' });
			} else if (typeof scroller.scrollTop === 'number') {
				scroller.scrollTop = top;
			}
			this._syncScrollBottom();
		}

		_syncScrollBottom() {
			if (!this.scrollBottomBtn) return;
			if (this.suppressed) {
				this.scrollBottomBtn.classList.add('gc-hidden');
				this.scrollBottomBtn.classList.remove('gc-scrollBottom--visible');
				return;
			}
			const composer = (GC.DOM?.INPUT_AREA && document.querySelector(GC.DOM.INPUT_AREA))
				|| (GC.DOM?.INPUT_CONTAINER && document.querySelector(GC.DOM.INPUT_CONTAINER))
				|| document.querySelector('[data-testid="vega-composer"]')
				|| (GC.DOM?.CHAT_INPUT && document.querySelector(GC.DOM.CHAT_INPUT)?.closest?.('form'));
			if (!composer) {
				this.scrollBottomBtn.classList.add('gc-hidden');
				this.scrollBottomBtn.classList.remove('gc-scrollBottom--visible');
				return;
			}
			const scroller = this._findPrimaryScroller();
			const metrics = getScrollMetrics(scroller);
			const composerRect = typeof composer.getBoundingClientRect === 'function' ? composer.getBoundingClientRect() : null;
			const hasNativeCapsule = hasNativeAnswerNowCapsule(composerRect);

			const shouldShow = metrics.scrollable && metrics.distBottom > SCROLL_BOTTOM_SHOW_PX && !hasNativeCapsule;
			if (!shouldShow) {
				this.scrollBottomBtn.classList.remove('gc-scrollBottom--visible');
				this.scrollBottomBtn.classList.add('gc-hidden');
				return;
			}

			if (composerRect && composerRect.width > 0) {
				const centerX = composerRect.left + composerRect.width / 2;
				const topY = Math.max(16, composerRect.top - 48);
				this.scrollBottomBtn.style.left = `${Math.round(centerX)}px`;
				this.scrollBottomBtn.style.top = `${Math.round(topY)}px`;
			}
			this.scrollBottomBtn.classList.remove('gc-hidden');
			this.scrollBottomBtn.classList.add('gc-scrollBottom--visible');
		}

		_showCard(index, dot) {
			if (!this.card || !this.enabled) return;
			const entry = this.entries[index];
			if (!entry?.turn) return;
			clearTimeout(this._hideTimer);
			this._hideTimer = null;

			this.hoveredIndex = index;
			this._cardPrompt.textContent = formatPromptTitle(entry.turn, entry.globalIndex);

			const replyText = formatReplyPreview(entry.turn);
			this._cardReply.textContent = replyText;
			this._cardReply.classList.toggle('gc-hidden', !replyText);

			const total = Math.max(this.totalTurns, entry.globalIndex + 1);
			this._cardCount.textContent = tr('outlineCounter', '{current} of {total}', { current: entry.globalIndex + 1, total });
			const timeText = formatTime(entry.turn.createdAt);
			this._cardTime.textContent = timeText;
			this._cardTime.classList.toggle('gc-hidden', !timeText);

			if (this._cardHint) {
				const showHint = !entry.mounted;
				this._cardHint.textContent = showHint ? tr('outlineUnmountedHint', 'Earlier turn \u00b7 click to load') : '';
				this._cardHint.classList.toggle('gc-hidden', !showHint);
			}

			this.card.classList.remove('gc-hidden');
			this._positionCard(dot || this.dots[index]);
		}

		_positionCard(dot) {
			if (!this.card || !dot) return;
			const viewportW = typeof window.innerWidth === 'number' && window.innerWidth > 0 ? window.innerWidth : 1400;
			const viewportH = typeof window.innerHeight === 'number' && window.innerHeight > 0 ? window.innerHeight : 900;
			const dotRect = typeof dot.getBoundingClientRect === 'function'
				? dot.getBoundingClientRect()
				: { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
			const cardRect = typeof this.card.getBoundingClientRect === 'function'
				? this.card.getBoundingClientRect()
				: { width: 0, height: 0 };

			const cardW = cardRect.width > 0 ? cardRect.width : 296;
			const cardH = cardRect.height > 0 ? cardRect.height : 112;
			const gap = 12;
			const margin = 12;

			const anchorLeft = dotRect.left > 0 ? dotRect.left : viewportW - 36;
			const left = Math.max(margin, Math.min(anchorLeft - cardW - gap, viewportW - cardW - margin));

			const anchorCenterY = dotRect.height > 0 || dotRect.top > 0
				? dotRect.top + dotRect.height / 2
				: viewportH / 2;
			const top = Math.max(margin, Math.min(anchorCenterY - cardH / 2, viewportH - cardH - margin));

			this.card.style.left = `${Math.round(left)}px`;
			this.card.style.top = `${Math.round(top)}px`;
		}

		_scheduleHideCard() {
			clearTimeout(this._hideTimer);
			this._hideTimer = setTimeout(() => {
				this._hideTimer = null;
				this._hideCard();
			}, HIDE_GRACE_MS);
		}

		refreshLocale() {
			this.rail?.setAttribute?.('aria-label', tr('outlineAriaLabel', 'Chat Timeline Navigator'));
			const topLabel = tr('outlineJumpTop', 'Jump to first turn');
			this.topBtn?.setAttribute?.('aria-label', topLabel);
			if (this.topBtn) this.topBtn.title = topLabel;
			if (this._loaderCancel) this._loaderCancel.textContent = tr('outlineCancelLoad', 'Cancel');
			const bottomLabel = tr('scrollToBottomLabel', 'Scroll to bottom');
			this.scrollBottomBtn?.setAttribute?.('aria-label', bottomLabel);
			if (this.scrollBottomBtn) this.scrollBottomBtn.title = bottomLabel;
			if (this.hoveredIndex >= 0 && this.card && !this.card.classList.contains('gc-hidden')) {
				this._showCard(this.hoveredIndex, this.dots[this.hoveredIndex]);
			}
		}

		_hideCard() {
			clearTimeout(this._hideTimer);
			this._hideTimer = null;
			this.hoveredIndex = -1;
			this.card?.classList.add('gc-hidden');
		}
	}

	GC.outline = { ChatOutline };
})();
