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

	function normalizeMatchText(raw) {
		if (typeof raw !== 'string' || !raw) return '';
		return raw.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, PROMPT_MATCH_LEN);
	}

	function stripResponsePrefix(id) {
		return typeof id === 'string' ? id.replace(/^r_/i, '') : '';
	}

	function readDomTurnId(el) {
		if (!el) return '';
		const direct = el.id || el.getAttribute?.('id') || el.getAttribute?.('data-turn-id') || el.dataset?.turnId || '';
		if (direct) return String(direct).trim();
		if (typeof el.querySelector === 'function') {
			const tagged = el.querySelector('[data-turn-id], [id^="r_"]');
			if (tagged) {
				const found = tagged.getAttribute?.('data-turn-id') || tagged.id || tagged.getAttribute?.('id') || '';
				if (found) return String(found).trim();
			}
		}
		return '';
	}

	function readDomPromptText(el) {
		if (!el) return '';
		const userSel = GC.DOM?.USER_TURN;
		if (userSel && typeof el.querySelector === 'function') {
			const userEl = el.querySelector(userSel);
			if (userEl) return String(userEl.textContent || '').replace(/\s+/g, ' ').trim();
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

	function findScrollContainer(el) {
		let cur = el?.parentElement || null;
		while (cur && cur !== document.body && cur !== document.documentElement) {
			const scrollH = cur.scrollHeight;
			const clientH = cur.clientHeight;
			const canScroll = typeof scrollH === 'number' && typeof clientH === 'number' && scrollH > clientH + 2;
			if (canScroll) {
				let overflowY;
				try {
					overflowY = typeof window.getComputedStyle === 'function' ? (window.getComputedStyle(cur)?.overflowY || '') : '';
				} catch {
					overflowY = '';
				}
				if (!overflowY || /(auto|scroll|overlay)/i.test(overflowY)) return cur;
			}
			cur = cur.parentElement;
		}
		return document.scrollingElement || document.documentElement || document.body || null;
	}

	/** Lightly strip markdown syntax for crisp readable plain-text previews. */
	function stripMarkdown(raw) {
		if (typeof raw !== 'string' || !raw) return '';
		let text = typeof GC.conversation?.cleanReply === 'function' ? GC.conversation.cleanReply(raw) : raw;
		text = text
			// Code fence markers (keep inner snippet readable without backticks).
			.replace(/```[^\r\n]*/g, ' ')
			// Inline code.
			.replace(/`([^`\r\n]+)`/g, '$1')
			// Images: keep alt text when present.
			.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
			// Links: keep label, drop URL.
			.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
			// ATX headings, blockquotes, and horizontal rules.
			.replace(/^\s{0,3}#{1,6}\s+/gm, '')
			.replace(/^\s*>\s?/gm, '')
			.replace(/^\s*([-*_]){3,}\s*$/gm, ' ')
			// Bold, italic, strikethrough.
			.replace(/\*\*(.+?)\*\*/g, '$1')
			.replace(/__(.+?)__/g, '$1')
			.replace(/\*([^*\r\n]+)\*/g, '$1')
			.replace(/(^|[\s(])_([^_\r\n]+)_(?=$|[\s).,!?;:])/g, '$1$2')
			.replace(/~~([^~]+)~~/g, '$1')
			// Collapse whitespace.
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
			this.turns = [];
			this.entries = [];
			this.totalTurns = 0;
			this.dots = [];
			this.activeIndex = -1;
			this.hoveredIndex = -1;

			this.rail = null;
			this.card = null;
			this._cardPrompt = null;
			this._cardReply = null;
			this._cardCount = null;
			this._cardTime = null;

			this._hideTimer = null;
			this._scrollScheduled = false;
			this._scrollTimer = null;
			this._domSyncTimer = null;
			this._flashTimer = null;
			this._flashedEl = null;
			this._initialized = false;
		}

		initialize() {
			if (this._initialized) return;
			this._initialized = true;

			this.rail = document.createElement('nav');
			this.rail.className = 'gc-outline gc-hidden';
			this.rail.setAttribute('aria-label', tr('outlineAriaLabel', 'Conversation outline'));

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

			this.card.append(this._cardPrompt, this._cardReply, meta);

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

			this.rail.addEventListener('scroll', () => {
				if (this.hoveredIndex >= 0 && this.dots[this.hoveredIndex]) {
					this._positionCard(this.dots[this.hoveredIndex]);
				}
			}, { passive: true });

			document.body.appendChild(this.rail);
			document.body.appendChild(this.card);

			const onScroll = () => {
				if (this._scrollScheduled || !this._isVisible()) return;
				this._scrollScheduled = true;
				const finish = () => {
					this._scrollScheduled = false;
					this._scrollTimer = null;
					this._updateActive();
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
			window.addEventListener('resize', () => {
				this._syncVisibility();
				if (this.hoveredIndex >= 0 && this.dots[this.hoveredIndex]) {
					this._positionCard(this.dots[this.hoveredIndex]);
				}
			}, { passive: true });
			document.addEventListener('keydown', (e) => {
				if (e.key === 'Escape') this._hideCard();
			});

			// Watch for Gemini lazy-loading older turns into the DOM when scrolling up.
			if (typeof MutationObserver === 'function' && document.body) {
				try {
					new MutationObserver((records) => {
						if (!this.enabled || this.turns.length < 2) return;
						const relevant = records.some((r) => {
							const tgt = r?.target;
							if (!tgt) return true;
							if (tgt === this.rail || tgt === this.card) return false;
							if (this.rail?.contains?.(tgt) || this.card?.contains?.(tgt)) return false;
							return true;
						});
						if (relevant) this._scheduleDomSync();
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
				if (!this.enabled || this.turns.length < 2) return;
				this._syncEntries();
			}, DOM_SYNC_DEBOUNCE_MS);
		}

		applySettings(settings) {
			this.enabled = settings?.chatOutline !== false;
			if (!this.enabled) {
				this._hideCard();
				this.rail?.classList.add('gc-hidden');
				return;
			}
			this._syncEntries();
		}

		setTurns(turns) {
			const list = Array.isArray(turns) ? turns.filter((t) => t && typeof t === 'object') : [];
			this.turns = list;
			this._hideCard();
			if (!this.rail) return;
			this._ensureAttached();
			this._syncEntries({ forceRebuild: true });
		}

		tick() {
			if (!this.rail) return;
			this._ensureAttached();
			if (this.enabled && this.turns.length >= 2) {
				this._syncEntries({ checkChatInput: true });
			} else {
				this._syncVisibility({ checkChatInput: true });
			}
		}

		_alignDomToTurns(domEls, turns) {
			const totalRpc = turns.length;
			const domCount = domEls.length;
			if (domCount === 0) return { entries: [], totalTurns: totalRpc };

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
			const entries = [];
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
				entries.push({ el: domEls[d], turn, globalIndex: g });
			}

			const lastGlobal = entries.length > 0 ? entries[entries.length - 1].globalIndex : -1;
			return { entries, totalTurns: Math.max(totalRpc, lastGlobal + 1) };
		}

		_entriesMatch(nextEntries, nextTotal) {
			if (nextTotal !== this.totalTurns || nextEntries.length !== this.entries.length) return false;
			for (let i = 0; i < nextEntries.length; i++) {
				const a = nextEntries[i];
				const b = this.entries[i];
				if (a.el !== b.el || a.globalIndex !== b.globalIndex) return false;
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
				dot.className = 'gc-outline__dot';
				dot.dataset.index = String(i);
				dot.dataset.globalIndex = String(entry.globalIndex);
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
			this.rail.replaceChildren(...dots);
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
		}

		_isNarrow() {
			return typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth < NARROW_VIEWPORT_PX;
		}

		_isVisible() {
			return Boolean(this.rail && !this.rail.classList.contains('gc-hidden'));
		}

		_syncVisibility({ checkChatInput = false } = {}) {
			if (!this.rail) return false;
			const missingChat = checkChatInput && Boolean(GC.DOM?.CHAT_INPUT) && !document.querySelector(GC.DOM.CHAT_INPUT);
			const show = this.enabled && this.entries.length >= 2 && !this._isNarrow() && !missingChat;
			this.rail.classList.toggle('gc-hidden', !show);
			if (!show) this._hideCard();
			return show;
		}

		_findTurnElements() {
			if (typeof document.querySelectorAll !== 'function') return [];
			const selectors = [GC.DOM?.TURN_CONTAINER, GC.DOM?.USER_TURN, GC.DOM?.MODEL_TURN];
			for (const sel of selectors) {
				if (!sel) continue;
				const nodes = document.querySelectorAll(sel);
				if (nodes && nodes.length > 0) return Array.from(nodes);
			}
			return [];
		}

		_updateActive() {
			if (this.entries.length === 0 || this.dots.length === 0) return;
			const viewportH = typeof window.innerHeight === 'number' && window.innerHeight > 0 ? window.innerHeight : 900;
			const threshold = viewportH * 0.38;

			let hasLayout = false;
			let active = -1;
			for (let i = 0; i < this.entries.length; i++) {
				const el = this.entries[i]?.el;
				if (typeof el?.getBoundingClientRect !== 'function') continue;
				const rect = el.getBoundingClientRect();
				if (!rect) continue;
				if (rect.width > 0 || rect.height > 0 || rect.top !== 0 || rect.bottom !== 0) {
					hasLayout = true;
				}
				if (rect.top <= threshold) {
					active = i;
				}
			}

			let nextIndex;
			if (!hasLayout) {
				nextIndex = this.entries.length - 1;
			} else if (active < 0) {
				nextIndex = 0;
			} else {
				nextIndex = Math.min(active, this.entries.length - 1);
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
			if (!this.rail || !dot) return;
			const scrollH = this.rail.scrollHeight;
			const clientH = this.rail.clientHeight;
			if (typeof scrollH !== 'number' || typeof clientH !== 'number' || scrollH <= clientH) return;
			const dotTop = typeof dot.offsetTop === 'number' ? dot.offsetTop : 0;
			const dotH = typeof dot.offsetHeight === 'number' && dot.offsetHeight > 0 ? dot.offsetHeight : 20;
			const targetTop = Math.max(0, Math.min(scrollH - clientH, dotTop - clientH / 2 + dotH / 2));
			if (typeof this.rail.scrollTo === 'function') {
				this.rail.scrollTo({ top: targetTop, behavior: 'smooth' });
			} else {
				this.rail.scrollTop = targetTop;
			}
		}

		_scrollContainerToTop(el) {
			const scroller = findScrollContainer(el);
			if (!scroller) return;
			if (typeof scroller.scrollTo === 'function') {
				scroller.scrollTo({ top: 0, behavior: 'smooth' });
			} else if (typeof scroller.scrollTop === 'number') {
				scroller.scrollTop = 0;
			}
		}

		_jumpTo(index) {
			if (index < 0 || index >= this.entries.length) return;
			const entry = this.entries[index];
			if (!entry?.el) return;
			this._setActive(index);
			const el = entry.el;
			el.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
			// Clicking the topmost loaded dot when earlier unloaded turns exist also nudges the
			// scroll container to top=0 so Gemini's native upward lazy loader wakes up reliably.
			if (index === 0 && entry.globalIndex > 0) {
				this._scrollContainerToTop(el);
			}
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
			this.rail?.setAttribute?.('aria-label', tr('outlineAriaLabel', 'Conversation outline'));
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
