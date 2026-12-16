(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const SVG_NS = 'http://www.w3.org/2000/svg';
	const CHAT_PATH_RE = /\/(?:u\/\d{1,2}\/)?(?:app|gem\/[^/]+)\/([0-9a-f]{8,64})(?:[/?#]|$)/;
	const COLLAPSED_VISIBLE_LIMIT = 5;
	const TOAST_TTL_MS = 2600;
	const TOAST_ACTION_TTL_MS = 5600;
	const NAV_SPA_SETTLE_MS = 500;
	const NAV_SPA_REDIRECT_CHECK_MS = 1500;
	const MOUNT_FAILSAFE_MS = 3500;
	const INITIAL_SCROLL_SETTLE_MS = 1200;
	const DELETE_CANDIDATE_TTL_MS = 20000;
	const DELETE_VERIFY_MS = 3000;
	const PENDING_NAV_KEY = 'gc:pendingFolderNav';
	const PENDING_NAV_TTL_MS = 12000;
	const APP_HOME_PATH_RE = /^\/(?:u\/\d{1,2}\/)?(?:app)?\/?$/;
	const DELETE_WORD_RE = /^(?:delete|confirm delete|remove|\u5220\u9664|\u522a\u9664|\u786e\u8ba4\u5220\u9664|\u78ba\u5b9a\u522a\u9664|supprimer|l\u00f6schen|eliminar|\u524a\u9664|\uc0ad\uc81c)$/i;
	const CANCEL_WORD_RE = /^(?:cancel|close|dismiss|keep|\u53d6\u6d88|\u5173\u95ed|\u95dc\u9589|annuler|abbrechen|cancelar|\u30ad\u30e3\u30f3\u30bb\u30eb|\ucde8\uc18c)$/i;

	const tr = (key, fallback, vars) => {
		if (typeof GC.t === 'function') return GC.t(key, vars);
		let out = fallback;
		if (vars && typeof vars === 'object') {
			for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v ?? ''));
		}
		return out;
	};

	function svgIcon(className, size, shapes, strokeWidth = 1.65) {
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('class', className);
		for (const cls of String(className || '').split(/\s+/).filter(Boolean)) {
			svg.classList?.add?.(cls);
		}
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('width', String(size));
		svg.setAttribute('height', String(size));
		svg.setAttribute('fill', 'none');
		svg.setAttribute('stroke', 'currentColor');
		svg.setAttribute('stroke-width', String(strokeWidth));
		svg.setAttribute('stroke-linecap', 'round');
		svg.setAttribute('stroke-linejoin', 'round');
		svg.setAttribute('aria-hidden', 'true');
		for (const [tag, attrs] of shapes) {
			const node = document.createElementNS(SVG_NS, tag);
			for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
			svg.appendChild(node);
		}
		return svg;
	}

	const makeChevronIcon = () => svgIcon('gc-folders__chevron', 14, [
		['path', { d: 'M6 9l6 6 6-6' }]
	], 1.8);

	const makePlusIcon = () => svgIcon('gc-folders__ico', 18, [
		['path', { d: 'M12 5v14' }],
		['path', { d: 'M5 12h14' }]
	], 1.6);

	const makeFolderIcon = () => svgIcon('gc-folders__ico', 18, [
		['path', { d: 'M3.5 6.5A2 2 0 0 1 5.5 4.5h4.1l2 2.2h6.9a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z' }]
	], 1.6);

	const makeDotsHIcon = () => svgIcon('gc-folders__ico', 18, [
		['circle', { cx: '6', cy: '12', r: '1.2', fill: 'currentColor', stroke: 'none' }],
		['circle', { cx: '12', cy: '12', r: '1.2', fill: 'currentColor', stroke: 'none' }],
		['circle', { cx: '18', cy: '12', r: '1.2', fill: 'currentColor', stroke: 'none' }]
	]);

	const makeDotsVIcon = () => svgIcon('gc-folders__moreIco', 18, [
		['circle', { cx: '12', cy: '6.5', r: '1.5', fill: 'currentColor', stroke: 'none' }],
		['circle', { cx: '12', cy: '12', r: '1.5', fill: 'currentColor', stroke: 'none' }],
		['circle', { cx: '12', cy: '17.5', r: '1.5', fill: 'currentColor', stroke: 'none' }]
	]);

	// Matches Gemini's native Luminous/Material Symbols flat-top pushpin (`keep`).
	const makePinIcon = () => svgIcon('gc-folders__pinIco', 17, [
		['path', { d: 'M8 4h8' }],
		['path', { d: 'M9.5 4v5.2L7.5 12v1.2h9V12l-2-2.8V4' }],
		['path', { d: 'M12 13.2V20' }]
	], 1.55);

	const makeChatIcon = () => svgIcon('gc-folders__chatIco', 14, [
		['path', { d: 'M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H10l-4 3.5V15a2.5 2.5 0 0 1-1-2z' }]
	], 1.55);

	const makeCloseIcon = () => svgIcon('gc-folders__removeIco', 13, [
		['path', { d: 'M6 6l12 12' }],
		['path', { d: 'M18 6l-12 12' }]
	], 1.8);

	function generateFolderId() {
		return `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	}

	function extractChatFromHref(rawHref) {
		if (typeof rawHref !== 'string' || !rawHref) return null;
		let pathname = rawHref;
		try {
			pathname = new URL(rawHref, 'https://gemini.google.com').pathname;
		} catch {
			// Keep relative path fallback.
		}
		const m = pathname.match(CHAT_PATH_RE);
		if (!m) return null;
		const id = m[1];
		// Strip account prefix when storing so links always adapt to the active `/u/<n>/` account.
		const cleanPath = pathname.replace(/^\/u\/\d{1,2}(?=\/)/, '');
		return { id, href: cleanPath || `/app/${id}` };
	}

	function buildAccountHref(storedHref, chatId) {
		const account = typeof GC.accountFromPath === 'function' ? GC.accountFromPath(window.location?.pathname || '') : '0';
		const prefix = account && account !== '0' ? `/u/${account}` : '';
		const clean = typeof storedHref === 'string' && storedHref.startsWith('/')
			? storedHref.replace(/^\/u\/\d{1,2}(?=\/)/, '')
			: `/app/${chatId}`;
		return `${prefix}${clean}`;
	}

	function cleanTitle(raw) {
		return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Untitled chat';
	}

	function isAppHomePath(pathname) {
		return APP_HOME_PATH_RE.test(String(pathname || '').trim());
	}

	function readPendingNav() {
		try {
			const raw = globalThis.sessionStorage?.getItem?.(PENDING_NAV_KEY);
			if (!raw) return null;
			const parsed = JSON.parse(raw);
			if (!parsed || typeof parsed.chatId !== 'string' || typeof parsed.ts !== 'number') return null;
			return parsed;
		} catch {
			return null;
		}
	}

	function writePendingNav(payload) {
		try {
			globalThis.sessionStorage?.setItem?.(PENDING_NAV_KEY, JSON.stringify(payload));
		} catch {
			// Ignore restricted sessionStorage environments.
		}
	}

	function clearPendingNav() {
		try {
			globalThis.sessionStorage?.removeItem?.(PENDING_NAV_KEY);
		} catch {
			// Ignore restricted sessionStorage environments.
		}
	}

	function readVisibleButtonText(el) {
		if (!el) return '';
		const kids = Array.from(el.children || []);
		if (kids.length > 0) {
			const parts = [];
			for (const child of kids) {
				const tag = String(child.tagName || '').toLowerCase();
				if (tag === 'mat-icon' || tag === 'svg' || child.getAttribute?.('aria-hidden') === 'true') continue;
				const t = readVisibleButtonText(child);
				if (t) parts.push(t);
			}
			const joined = parts.join(' ').replace(/\s+/g, ' ').trim();
			if (joined) return joined;
		}
		return String(el.textContent || '').replace(/\s+/g, ' ').trim();
	}

	function findAnchorInChatItem(el) {
		let cur = el;
		for (let depth = 0; cur && depth < 5; depth++, cur = cur.parentElement) {
			const tag = String(cur.tagName || '').toLowerCase();
			if (tag === 'expandable-section' || tag === 'infinite-scroller' || tag === 'bard-sidenav' || tag === 'body') break;
			if (typeof cur.querySelectorAll !== 'function') continue;
			const ids = new Set();
			for (const a of cur.querySelectorAll('a[href*="/app/"], a[href*="/gem/"]')) {
				if (a.closest?.('.gc-folders')) continue;
				const parsed = extractChatFromHref(a.getAttribute?.('href') || a.href || '');
				if (parsed?.id) ids.add(parsed.id);
				if (ids.size > 1) break;
			}
			if (ids.size === 1) return [...ids][0];
			if (ids.size > 1) break;
		}
		return '';
	}

	function readChatFromAnchor(anchor) {
		if (!anchor) return null;
		const href = anchor.getAttribute?.('href') || anchor.href || '';
		const parsed = extractChatFromHref(href);
		if (!parsed) return null;
		const titleEl = typeof anchor.querySelector === 'function'
			? anchor.querySelector('.conversation-title, [data-test-id="conversation-title"], .title, span')
			: null;
		const title = cleanTitle(titleEl?.textContent || anchor.getAttribute?.('aria-label') || anchor.textContent);
		return { id: parsed.id, title, href: parsed.href, el: anchor };
	}

	function placePopupNear(box, anchor) {
		if (!box || !anchor || typeof anchor.getBoundingClientRect !== 'function') return;
		box.style.left = '0px';
		box.style.top = '0px';
		const a = anchor.getBoundingClientRect();
		const b = typeof box.getBoundingClientRect === 'function' ? box.getBoundingClientRect() : { width: 200, height: 180 };
		const vw = window.innerWidth || 1280;
		const vh = window.innerHeight || 800;
		const w = b.width > 0 ? b.width : 200;
		const h = b.height > 0 ? b.height : 180;
		const left = Math.max(8, Math.min(a.right + 6, vw - w - 8));
		const top = Math.max(8, Math.min(a.top - 4, vh - h - 8));
		box.style.left = `${Math.round(left)}px`;
		box.style.top = `${Math.round(top)}px`;
	}

	class OrbitFolders {
		constructor({
			getCurrentChat,
			getAccountBucket,
			onChange,
			navSpaSettleMs = NAV_SPA_SETTLE_MS,
			navSpaVerifyMs = NAV_SPA_REDIRECT_CHECK_MS,
			mountFailsafeMs = MOUNT_FAILSAFE_MS,
			deleteVerifyMs = DELETE_VERIFY_MS
		} = {}) {
			this._getCurrentChat = typeof getCurrentChat === 'function' ? getCurrentChat : () => null;
			this._getAccountBucket = typeof getAccountBucket === 'function' ? getAccountBucket : () => 'default';
			this._onChange = typeof onChange === 'function' ? onChange : null;
			this._navSpaSettleMs = navSpaSettleMs;
			this._navSpaVerifyMs = navSpaVerifyMs;
			this._mountFailsafeMs = mountFailsafeMs;
			this._deleteVerifyMs = deleteVerifyMs;

			this.enabled = true;
			this._rawStore = { collapsedSection: false, showAll: false, folders: [] };
			this._activeBucket = 'default';
			this.state = { collapsedSection: false, showAll: false, folders: [] };
			this.creatingNew = false;
			this.renamingId = '';
			this.openMenuFolderId = '';
			this.batchFolderId = '';
			this.deleteConfirmFolderId = '';
			this.batchSelected = new Set();
			this.batchQuery = '';
			this._batchLoading = false;
			this._batchExhausted = false;
			this._batchStallCount = 0;
			this._batchTimer = null;
			this._batchNudgeTimer = null;
			this._batchObserver = null;
			this._batchListEl = null;
			this._batchRefreshList = null;
			this._draggedChat = null;

			this._sidebarReady = false;
			this._sidebarReadyAt = 0;
			this._mountFirstSeenAt = 0;
			this._boundScroller = null;
			this._userScrolledSidebar = false;

			this._navSeq = 0;
			this._navTimers = new Set();
			this._pendingNavChecked = false;

			this._pendingDeleteCandidate = null;
			this._deleteWatchTimer = null;
			this._deleteWatchObserver = null;

			this.sectionEl = null;
			this.headerBtn = null;
			this.headerTitle = null;
			this.bodyEl = null;
			this.menuEl = null;
			this.batchBackdrop = null;
			this.batchModal = null;
			this._toastEl = null;
			this._toastTimer = null;
			this._initialized = false;
		}

		initialize() {
			if (this._initialized) return;
			this._initialized = true;

			this.sectionEl = document.createElement('section');
			this.sectionEl.className = 'gc-folders gc-hidden';
			this.sectionEl.setAttribute('aria-label', tr('foldersSectionTitle', 'Folders'));

			const headerRow = document.createElement('div');
			headerRow.className = 'gc-folders__headerRow';
			this.headerBtn = document.createElement('button');
			this.headerBtn.type = 'button';
			this.headerBtn.className = 'gc-folders__header';
			this.headerBtn.setAttribute('aria-expanded', 'true');
			this.headerTitle = document.createElement('span');
			this.headerTitle.className = 'gc-folders__title';
			this.headerTitle.textContent = tr('foldersSectionTitle', 'Folders');
			this.headerBtn.append(this.headerTitle, makeChevronIcon());
			this.headerBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				this.state.collapsedSection = !this.state.collapsedSection;
				this._persist();
				this._render();
			});
			headerRow.appendChild(this.headerBtn);

			this.bodyEl = document.createElement('div');
			this.bodyEl.className = 'gc-folders__body';

			this.sectionEl.append(headerRow, this.bodyEl);

			// Context menu for the ⋮ three-dot button on each folder row.
			this.menuEl = document.createElement('div');
			this.menuEl.className = 'gc-folders__menu gc-hidden';
			this.menuEl.setAttribute('role', 'menu');
			this.menuEl.addEventListener('click', (e) => e.stopPropagation());
			document.body?.appendChild(this.menuEl);

			// Batch archive modal (frosted glass overlay).
			this.batchBackdrop = document.createElement('div');
			this.batchBackdrop.className = 'gc-folders__backdrop gc-hidden';
			this.batchBackdrop.addEventListener('click', (e) => {
				if (e.target === this.batchBackdrop) {
					if (this.deleteConfirmFolderId) this._closeDeleteConfirmModal();
					else this._closeBatchModal();
				}
			});
			this.batchModal = document.createElement('div');
			this.batchModal.className = 'gc-folders__modal';
			this.batchModal.setAttribute('role', 'dialog');
			this.batchModal.setAttribute('aria-modal', 'true');
			this.batchModal.addEventListener('click', (e) => e.stopPropagation());
			this.batchBackdrop.appendChild(this.batchModal);
			document.body?.appendChild(this.batchBackdrop);

			document.addEventListener('click', () => this._closeMenu());
			document.addEventListener('keydown', (e) => {
				if (e.key === 'Escape') {
					if (this.openMenuFolderId) this._closeMenu();
					else if (this.deleteConfirmFolderId) this._closeDeleteConfirmModal();
					else if (this.batchFolderId) this._closeBatchModal();
					else if (this.creatingNew || this.renamingId) {
						this.creatingNew = false;
						this.renamingId = '';
						this._render();
					}
				}
			});

			// Capture native sidebar chat drags without altering Gemini's visual styling.
			document.addEventListener('dragstart', (e) => {
				if (!this.enabled) return;
				const target = e?.target;
				const el = target?.closest ? target : target?.parentElement;
				if (!el || el.closest?.('.gc-folders')) return;
				const anchor = el.closest?.('a[href*="/app/"], a[href*="/gem/"]');
				const chat = readChatFromAnchor(anchor);
				if (!chat) return;
				this._draggedChat = { id: chat.id, title: chat.title, href: chat.href };
				try {
					e.dataTransfer?.setData('text/plain', JSON.stringify(this._draggedChat));
					if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove';
				} catch {
					// Ignore restricted dataTransfer in headless tests.
				}
			}, true);

			document.addEventListener('dragend', () => {
				this._draggedChat = null;
				for (const row of this.sectionEl?.querySelectorAll?.('.gc-folders__row--drop') || []) {
					row.classList.remove('gc-folders__row--drop');
				}
			}, true);

			document.addEventListener('click', (e) => this._handleDocumentClickForDelete(e), true);

			this.reloadFromStorage();
		}

		_bucketKey() {
			const k = this._getAccountBucket?.();
			return typeof k === 'string' && k ? k : 'default';
		}

		syncAccountBucket() {
			const next = this._bucketKey();
			if (next === this._activeBucket) return;
			this._activeBucket = next;
			this.state = typeof GC.getFoldersForBucket === 'function'
				? GC.getFoldersForBucket(this._rawStore, next)
				: this.state;
			this._render();
			this._onChange?.();
		}

		async reloadFromStorage() {
			const key = GC.FOLDERS_KEY;
			if (!key || typeof GC.storageGet !== 'function') return;
			const stored = (await GC.storageGet(key))?.[key];
			this._rawStore = typeof GC.sanitizeFoldersStore === 'function'
				? GC.sanitizeFoldersStore(stored)
				: { collapsedSection: false, showAll: false, folders: [] };
			this._activeBucket = this._bucketKey();
			this.state = typeof GC.getFoldersForBucket === 'function'
				? GC.getFoldersForBucket(this._rawStore, this._activeBucket)
				: this._rawStore;
			this._render();
			this._onChange?.();
			this._checkPendingNavResult();
		}

		applySettings(settings) {
			this.enabled = settings?.localFolders !== false;
			if (!this.enabled) {
				this._stopNavLoader({ bumpSeq: true });
				this._stopDeleteWatch();
				this._closeMenu();
				this._closeDeleteConfirmModal();
				this._closeBatchModal();
				this.sectionEl?.classList.add('gc-hidden');
				return;
			}
			this.attach();
			this._render();
		}

		refreshLocale() {
			if (this.sectionEl) this.sectionEl.setAttribute('aria-label', tr('foldersSectionTitle', 'Folders'));
			if (this.headerTitle) this.headerTitle.textContent = tr('foldersSectionTitle', 'Folders');
			this._render();
			if (this.deleteConfirmFolderId) this._renderDeleteConfirmModal();
			else if (this.batchFolderId) this._renderBatchModal();
		}

		getFolders() {
			return this.state.folders.map((f) => ({ id: f.id, name: f.name, pinned: f.pinned }));
		}

		getFolderIdsForChat(chatId) {
			const out = new Set();
			if (!chatId) return out;
			for (const f of this.state.folders) {
				if (f.chats.some((c) => c.id === chatId)) out.add(f.id);
			}
			return out;
		}

		_persist() {
			const storage = GC.getStorage?.();
			const key = GC.FOLDERS_KEY;
			const bucket = this._bucketKey();
			this._activeBucket = bucket;
			this._rawStore = typeof GC.setFoldersForBucket === 'function'
				? GC.setFoldersForBucket(this._rawStore, bucket, this.state)
				: this.state;
			if (storage && key) {
				try {
					Promise.resolve(storage.set({ [key]: this._rawStore })).catch(() => {});
				} catch {
					// Ignore storage write errors.
				}
			}
			this._onChange?.();
		}

		_isSidebarExpanded() {
			const sideNav = document.querySelector?.('bard-sidenav');
			if (sideNav) {
				if (sideNav.classList?.contains('sidenav-open')) return true;
				if (sideNav.classList?.contains('sidenav-closed')) return false;
			}
			const hist = document.querySelector?.('.sidenav-with-history-container');
			if (hist) {
				if (hist.classList?.contains('expanded')) return true;
				if (hist.classList?.contains('collapsed')) return false;
			}
			const host = this.sectionEl?.parentElement;
			if (host && typeof host.getBoundingClientRect === 'function') {
				const rect = host.getBoundingClientRect();
				if (rect && rect.width > 0 && rect.width < 180) return false;
			}
			return true;
		}

		_isSidebarHydrated(chatsSection) {
			if (this._sidebarReady) return true;
			if (!chatsSection) return false;
			if (typeof chatsSection.querySelector === 'function' && chatsSection.querySelector('a[href*="/app/"], a[href*="/gem/"]')) {
				return true;
			}
			const elapsed = this._mountFirstSeenAt ? Date.now() - this._mountFirstSeenAt : 0;
			const parent = chatsSection.parentElement;
			if (parent) {
				const siblings = Array.from(parent.children || []);
				const chatsIdx = siblings.indexOf(chatsSection);
				const hasPriorSection = siblings.slice(0, Math.max(0, chatsIdx)).some((el) =>
					el !== this.sectionEl && String(el.tagName || '').toLowerCase() === 'expandable-section'
				);
				if (hasPriorSection && ((chatsSection.children?.length || 0) > 0 || elapsed >= 1200)) {
					return true;
				}
			}
			return elapsed >= this._mountFailsafeMs;
		}

		_bindScrollerGuard(scroller) {
			if (!scroller || scroller === this._boundScroller) return;
			this._boundScroller = scroller;
			const markUserScroll = (e) => {
				if (e?.isTrusted === false) return;
				this._userScrolledSidebar = true;
			};
			scroller.addEventListener?.('wheel', markUserScroll, { passive: true });
			scroller.addEventListener?.('touchmove', markUserScroll, { passive: true });
			scroller.addEventListener?.('pointerdown', markUserScroll, { passive: true });
			scroller.addEventListener?.('mousedown', markUserScroll, { passive: true });
		}

		_guardInitialScrollTop(scroller) {
			if (!scroller || this._userScrolledSidebar || this._batchLoading) return;
			if (!this._sidebarReadyAt || (Date.now() - this._sidebarReadyAt) > INITIAL_SCROLL_SETTLE_MS) return;
			if (typeof scroller.scrollTop === 'number' && scroller.scrollTop > 0) {
				scroller.scrollTop = 0;
			}
		}

		attach() {
			if (!this.sectionEl || !this.enabled) return false;
			if (this.menuEl && !this.menuEl.parentElement && document.body) document.body.appendChild(this.menuEl);
			if (this.batchBackdrop && !this.batchBackdrop.parentElement && document.body) document.body.appendChild(this.batchBackdrop);

			// Primary anchor: directly before Gemini's native `All` chats section,
			// placing Folders squarely between Notebooks and All.
			// Wait until Gemini's sidebar has hydrated so Folders appears in sync with
			// native Notebooks/All instead of pushing the initial scroll offset down.
			const chatsSection = GC.DOM?.CHATS_SECTION ? document.querySelector?.(GC.DOM.CHATS_SECTION) : null;
			if (!chatsSection?.parentElement) {
				this.sectionEl.classList.add('gc-hidden');
				return false;
			}

			if (!this._mountFirstSeenAt) this._mountFirstSeenAt = Date.now();
			const scroller = this._findSidebarScroller();
			this._bindScrollerGuard(scroller);

			if (!this._isSidebarHydrated(chatsSection)) {
				this.sectionEl.classList.add('gc-hidden');
				return false;
			}

			if (!this._sidebarReady) {
				this._sidebarReady = true;
				this._sidebarReadyAt = Date.now();
			}

			if (this.sectionEl.parentElement !== chatsSection.parentElement || this.sectionEl.nextSibling !== chatsSection) {
				chatsSection.parentElement.insertBefore(this.sectionEl, chatsSection);
			}
			this._markNativeChatsDraggable();
			this.sectionEl.classList.toggle('gc-hidden', !this._isSidebarExpanded());
			this._guardInitialScrollTop(scroller);
			return true;
		}

		tick() {
			if (!this.enabled) return;
			this.attach();
			if (this.sectionEl && !this.sectionEl.classList.contains('gc-hidden')) {
				this._syncActiveChatHighlight();
			}
		}

		_markNativeChatsDraggable() {
			const chatsSection = GC.DOM?.CHATS_SECTION ? document.querySelector?.(GC.DOM.CHATS_SECTION) : null;
			const scope = chatsSection || (GC.DOM?.SIDE_NAV_SCROLLER ? document.querySelector?.(GC.DOM.SIDE_NAV_SCROLLER) : null);
			if (!scope || typeof scope.querySelectorAll !== 'function') return;
			for (const a of scope.querySelectorAll('a[href*="/app/"], a[href*="/gem/"]')) {
				if (a.closest?.('.gc-folders')) continue;
				if (a.draggable !== true) a.draggable = true;
			}
		}

		_collectSidebarChats() {
			const chatsSection = GC.DOM?.CHATS_SECTION ? document.querySelector?.(GC.DOM.CHATS_SECTION) : null;
			const scope = chatsSection || (GC.DOM?.SIDE_NAV_SCROLLER ? document.querySelector?.(GC.DOM.SIDE_NAV_SCROLLER) : null) || document;
			if (!scope || typeof scope.querySelectorAll !== 'function') return [];
			const out = [];
			const seen = new Set();
			for (const a of scope.querySelectorAll('a[href*="/app/"], a[href*="/gem/"]')) {
				if (a.closest?.('.gc-folders')) continue;
				const parsed = readChatFromAnchor(a);
				if (!parsed || seen.has(parsed.id)) continue;
				seen.add(parsed.id);
				out.push({ id: parsed.id, title: parsed.title, href: parsed.href });
			}
			const current = this._getCurrentChat();
			if (current?.id && !seen.has(current.id)) {
				out.unshift({ id: current.id, title: cleanTitle(current.title), href: current.href || `/app/${current.id}` });
			}
			return out;
		}

		_sortedFolders() {
			const pinned = [];
			const rest = [];
			for (const f of this.state.folders) {
				if (f.pinned) pinned.push(f);
				else rest.push(f);
			}
			return [...pinned, ...rest];
		}

		createFolder(name) {
			const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
			if (!clean) return null;
			const folder = {
				id: generateFolderId(),
				name: clean,
				pinned: false,
				expanded: true,
				createdAt: Date.now(),
				chats: []
			};
			this.state.folders.unshift(folder);
			this.creatingNew = false;
			this._persist();
			this._render();
			return folder;
		}

		renameFolder(folderId, nextName) {
			const clean = String(nextName || '').replace(/\s+/g, ' ').trim().slice(0, 60);
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder || !clean) return false;
			folder.name = clean;
			this.renamingId = '';
			this._persist();
			this._render();
			return true;
		}

		deleteFolder(folderId) {
			const idx = this.state.folders.findIndex((f) => f.id === folderId);
			if (idx < 0) return false;
			this.state.folders.splice(idx, 1);
			if (this.openMenuFolderId === folderId) this._closeMenu();
			if (this.deleteConfirmFolderId === folderId) this._closeDeleteConfirmModal();
			if (this.batchFolderId === folderId) this._closeBatchModal();
			this._persist();
			this._render();
			return true;
		}

		togglePinFolder(folderId) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder) return false;
			folder.pinned = !folder.pinned;
			this._persist();
			this._render();
			return true;
		}

		addChatToFolder(folderId, chat) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder || !chat?.id) return false;
			const existing = folder.chats.find((c) => c.id === chat.id);
			if (existing) {
				if (chat.title) existing.title = cleanTitle(chat.title);
				if (chat.href) existing.href = chat.href;
			} else {
				folder.chats.unshift({
					id: chat.id,
					title: cleanTitle(chat.title),
					href: chat.href || `/app/${chat.id}`,
					addedAt: Date.now()
				});
			}
			folder.expanded = true;
			this._persist();
			this._render();
			this._showToast(tr('foldersAddedToast', 'Added to "{name}"', { name: folder.name }));
			return true;
		}

		removeChatFromFolder(folderId, chatId) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder) return false;
			const before = folder.chats.length;
			folder.chats = folder.chats.filter((c) => c.id !== chatId);
			if (folder.chats.length === before) return false;
			this._persist();
			this._render();
			return true;
		}

		removeChatFromAllFolders(chatId) {
			if (!chatId) return 0;
			let removed = 0;
			for (const folder of this.state.folders) {
				const before = folder.chats.length;
				folder.chats = folder.chats.filter((c) => c.id !== chatId);
				if (folder.chats.length < before) removed++;
			}
			if (removed > 0) {
				this._persist();
				this._render();
			}
			return removed;
		}

		_findNativeChatAnchor(chatId) {
			if (!chatId) return null;
			const chatsSection = GC.DOM?.CHATS_SECTION ? document.querySelector?.(GC.DOM.CHATS_SECTION) : null;
			const scope = chatsSection || this._findSidebarScroller();
			if (!scope || typeof scope.querySelectorAll !== 'function') return null;
			for (const a of scope.querySelectorAll('a[href*="/app/"], a[href*="/gem/"]')) {
				if (a.closest?.('.gc-folders')) continue;
				const parsed = extractChatFromHref(a.getAttribute?.('href') || a.href || '');
				if (parsed?.id === chatId) return a;
			}
			return null;
		}

		_scheduleNavTimer(fn, ms) {
			const id = setTimeout(() => {
				this._navTimers.delete(id);
				fn();
			}, ms);
			this._navTimers.add(id);
			return id;
		}

		_stopNavLoader({ bumpSeq = false } = {}) {
			if (bumpSeq) this._navSeq++;
			for (const id of this._navTimers) clearTimeout(id);
			this._navTimers.clear();
		}

		_showChatNotFoundToast(chat, folderId) {
			const msg = tr('foldersChatNotFound', 'Chat not found \u2014 it may have been deleted');
			const inFolders = chat?.id ? this.getFolderIdsForChat(chat.id).size > 0 : false;
			this._showToast(msg, {
				tone: 'warn',
				ttlMs: TOAST_ACTION_TTL_MS,
				actionLabel: inFolders ? tr('foldersRemoveFromFolderBtn', 'Remove') : '',
				onAction: inFolders ? () => {
					if (folderId) this.removeChatFromFolder(folderId, chat.id);
					else this.removeChatFromAllFolders(chat.id);
				} : null
			});
		}

		_hardNavigate(chat, folderId, targetUrl) {
			writePendingNav({
				chatId: chat.id,
				folderId: folderId || '',
				title: chat.title || '',
				ts: Date.now()
			});
			if (typeof window.location?.assign === 'function') {
				window.location.assign(targetUrl);
			} else if (window.location) {
				window.location.href = targetUrl;
			}
		}

		_trySpaOrHardNavigate(chat, folderId, seq) {
			const targetUrl = buildAccountHref(chat.href, chat.id);
			const canSpa = typeof window.history?.pushState === 'function' && typeof window.dispatchEvent === 'function';
			if (!canSpa) {
				this._hardNavigate(chat, folderId, targetUrl);
				return;
			}

			const prevPath = window.location?.pathname || '';
			const prevUrl = `${prevPath}${window.location?.search || ''}${window.location?.hash || ''}`;
			const prevState = window.history.state;
			const prevTitle = document.title || '';
			let mainMutated = false;

			const watchTarget = document.querySelector?.('chat-window, .main-content, main') || document.body;
			let spaObs = null;
			if (typeof MutationObserver === 'function' && watchTarget) {
				try {
					spaObs = new MutationObserver((records) => {
						const list = Array.isArray(records) ? records : [];
						if (list.length === 0) {
							mainMutated = true;
							return;
						}
						for (const rec of list) {
							const tgt = rec?.target;
							if (tgt?.closest?.('.gc-folders') || tgt?.closest?.('.gc-toast')) continue;
							mainMutated = true;
							break;
						}
					});
					spaObs.observe(watchTarget, { childList: true, subtree: true });
				} catch {
					spaObs = null;
				}
			}

			try {
				window.history.pushState(prevState, '', targetUrl);
				const PopEvt = globalThis.PopStateEvent || globalThis.Event;
				if (typeof PopEvt === 'function') {
					window.dispatchEvent(new PopEvt('popstate', { state: prevState }));
				}
			} catch {
				spaObs?.disconnect?.();
				this._hardNavigate(chat, folderId, targetUrl);
				return;
			}

			this._scheduleNavTimer(() => {
				spaObs?.disconnect?.();
				if (seq !== this._navSeq) return;
				const curPath = window.location?.pathname || '';
				const curChatId = extractChatFromHref(curPath)?.id || null;

				// Gemini handled the route and bounced straight back to /app -> deleted chat.
				if (curChatId !== chat.id && curPath !== prevPath && isAppHomePath(curPath)) {
					this._showChatNotFoundToast(chat, folderId);
					return;
				}

				const routerReacted = curChatId === chat.id && (
					mainMutated ||
					(document.title || '') !== prevTitle ||
					Boolean(GC.DOM?.BUSY && document.querySelector?.(GC.DOM.BUSY))
				);

				if (routerReacted) {
					// Follow up once in case Gemini finishes its async fetch and bounces to /app.
					this._scheduleNavTimer(() => {
						if (seq !== this._navSeq) return;
						const laterPath = window.location?.pathname || '';
						const laterId = extractChatFromHref(laterPath)?.id || null;
						if (laterId !== chat.id && isAppHomePath(laterPath)) {
							this._showChatNotFoundToast(chat, folderId);
						}
					}, this._navSpaVerifyMs);
					return;
				}

				// Router did not pick up popstate: restore history entry and fall back to hard navigation.
				try {
					window.history.replaceState?.(prevState, '', prevUrl);
				} catch {
					// Ignore history restore errors.
				}
				this._hardNavigate(chat, folderId, targetUrl);
			}, this._navSpaSettleMs);
		}

		_navigateToChat(chat, folderId = '') {
			if (!chat?.id) return;
			const curPathId = extractChatFromHref(window.location?.pathname || '')?.id || null;
			if (curPathId === chat.id) {
				this._stopNavLoader({ bumpSeq: true });
				return;
			}

			this._stopNavLoader({ bumpSeq: true });
			const seq = this._navSeq;

			// Tier 1: Native sidebar anchor is already in the DOM -> instant SPA click.
			const existing = this._findNativeChatAnchor(chat.id);
			if (existing && typeof existing.click === 'function') {
				existing.click();
				return;
			}

			// Tier 2 -> Tier 3: Instant zero-refresh SPA jump, falling back to hard navigation.
			this._trySpaOrHardNavigate(chat, folderId, seq);
		}

		_checkPendingNavResult() {
			if (this._pendingNavChecked) return;
			this._pendingNavChecked = true;
			const pending = readPendingNav();
			if (!pending) return;
			if ((Date.now() - pending.ts) > PENDING_NAV_TTL_MS) {
				clearPendingNav();
				return;
			}
			const verify = (allowSecondPass) => {
				const curPath = window.location?.pathname || '';
				const curId = extractChatFromHref(curPath)?.id || null;
				if (curId !== pending.chatId && isAppHomePath(curPath)) {
					clearPendingNav();
					this._showChatNotFoundToast({ id: pending.chatId, title: pending.title }, pending.folderId);
					return;
				}
				if (curId === pending.chatId && allowSecondPass) {
					setTimeout(() => verify(false), this._navSpaVerifyMs);
					return;
				}
				clearPendingNav();
			};
			setTimeout(() => verify(true), Math.min(600, this._navSpaSettleMs));
		}

		_isDeleteMenuTrigger(el) {
			if (!el) return false;
			const testId = String(el.getAttribute?.('data-test-id') || '');
			if (/cancel/i.test(testId)) return false;
			if (/delete/i.test(testId)) return true;
			const label = readVisibleButtonText(el);
			const aria = String(el.getAttribute?.('aria-label') || '').trim();
			if (CANCEL_WORD_RE.test(label) || CANCEL_WORD_RE.test(aria)) return false;
			return DELETE_WORD_RE.test(label) || DELETE_WORD_RE.test(aria);
		}

		_isConfirmDeleteButton(el) {
			if (!el) return false;
			const testId = String(el.getAttribute?.('data-test-id') || '');
			if (/cancel/i.test(testId)) return false;
			if (testId === 'confirm-button' || /delete/i.test(testId)) return true;
			const label = readVisibleButtonText(el);
			const aria = String(el.getAttribute?.('aria-label') || '').trim();
			if (CANCEL_WORD_RE.test(label) || CANCEL_WORD_RE.test(aria)) return false;
			return DELETE_WORD_RE.test(label) || DELETE_WORD_RE.test(aria);
		}

		_stopDeleteWatch() {
			clearTimeout(this._deleteWatchTimer);
			this._deleteWatchTimer = null;
			this._deleteWatchObserver?.disconnect?.();
			this._deleteWatchObserver = null;
		}

		_watchConfirmedDeletion(chatId) {
			if (!chatId || this.getFolderIdsForChat(chatId).size === 0) return;
			this._stopDeleteWatch();
			const wasInSidebar = Boolean(this._findNativeChatAnchor(chatId));
			const wasCurrentChat = this._getCurrentChat()?.id === chatId ||
				extractChatFromHref(window.location?.pathname || '')?.id === chatId;
			if (!wasInSidebar && !wasCurrentChat) return;

			const deadline = Date.now() + this._deleteVerifyMs;
			const checkGone = () => {
				const chatsSection = GC.DOM?.CHATS_SECTION ? document.querySelector?.(GC.DOM.CHATS_SECTION) : null;
				const sidebarIntact = Boolean(chatsSection && chatsSection.parentElement);
				const goneFromSidebar = wasInSidebar && sidebarIntact && !this._findNativeChatAnchor(chatId);
				const leftCurrentChat = wasCurrentChat && extractChatFromHref(window.location?.pathname || '')?.id !== chatId;
				if (goneFromSidebar || leftCurrentChat) {
					this._stopDeleteWatch();
					this._pendingDeleteCandidate = null;
					const removed = this.removeChatFromAllFolders(chatId);
					if (removed > 0) {
						this._showToast(tr('foldersSyncedDeleteToast', 'Removed deleted chat from folders'));
					}
					return true;
				}
				return false;
			};

			const watchRoot = (GC.DOM?.CHATS_SECTION && document.querySelector?.(GC.DOM.CHATS_SECTION)) ||
				this._findSidebarScroller() ||
				document.body;
			if (typeof MutationObserver === 'function' && watchRoot) {
				try {
					this._deleteWatchObserver = new MutationObserver(() => {
						checkGone();
					});
					this._deleteWatchObserver.observe(watchRoot, { childList: true, subtree: true });
				} catch {
					this._deleteWatchObserver = null;
				}
			}

			const poll = () => {
				if (checkGone()) return;
				if (Date.now() >= deadline) {
					this._stopDeleteWatch();
					return;
				}
				this._deleteWatchTimer = setTimeout(poll, 160);
			};
			this._deleteWatchTimer = setTimeout(poll, 120);
		}

		_handleDocumentClickForDelete(e) {
			if (!this.enabled) return;
			const target = e?.target;
			const el = target?.closest ? target : target?.parentElement;
			if (!el) return;
			if (
				el.closest?.('.gc-folders') ||
				el.closest?.('.gc-folders__menu') ||
				el.closest?.('.gc-folders__backdrop') ||
				el.closest?.('.gc-toast')
			) return;

			// Step 2: Native confirmation dialog "Delete" button click.
			const dialog = el.closest?.('[role="dialog"], [role="alertdialog"], mat-dialog-container, .mdc-dialog');
			if (dialog) {
				const btn = el.closest?.('button, [role="button"]') || el;
				if (this._isConfirmDeleteButton(btn)) {
					const cand = this._pendingDeleteCandidate;
					if (cand && (Date.now() - cand.ts) <= DELETE_CANDIDATE_TTL_MS && this.getFolderIdsForChat(cand.chatId).size > 0) {
						this._watchConfirmedDeletion(cand.chatId);
					}
				}
				return;
			}

			// Step 1a: "Delete" item inside Gemini's CDK dropdown menu.
			const menuItem = el.closest?.('[role="menuitem"], .mat-mdc-menu-item, button');
			if (menuItem && this._isDeleteMenuTrigger(menuItem)) {
				if (this._pendingDeleteCandidate && (Date.now() - this._pendingDeleteCandidate.ts) <= DELETE_CANDIDATE_TTL_MS) {
					this._pendingDeleteCandidate.ts = Date.now();
					return;
				}
				const curId = this._getCurrentChat()?.id || extractChatFromHref(window.location?.pathname || '')?.id;
				if (curId) {
					this._pendingDeleteCandidate = { chatId: curId, ts: Date.now(), source: 'menu' };
				}
				return;
			}

			// Step 1b: Conversation row ⋮ button in sidebar or top bar menu button.
			const btn = el.closest?.('button, [role="button"]');
			if (!btn) return;
			const sidebarChatId = findAnchorInChatItem(btn);
			if (sidebarChatId) {
				this._pendingDeleteCandidate = { chatId: sidebarChatId, ts: Date.now(), source: 'sidebar' };
				return;
			}
			if (btn.closest?.('top-bar-actions, header, [data-test-id="conversation-actions-menu-button"]')) {
				const curId = this._getCurrentChat()?.id || extractChatFromHref(window.location?.pathname || '')?.id;
				if (curId) {
					this._pendingDeleteCandidate = { chatId: curId, ts: Date.now(), source: 'header' };
				}
			}
		}

		_syncActiveChatHighlight() {
			const curId = this._getCurrentChat()?.id || '';
			for (const row of this.bodyEl?.querySelectorAll?.('.gc-folders__chatRow') || []) {
				row.classList.toggle('gc-folders__chatRow--active', Boolean(curId && row.dataset?.chatId === curId));
			}
		}

		_showToast(message, { actionLabel = '', onAction = null, ttlMs = TOAST_TTL_MS, tone = '' } = {}) {
			if (!document.body || typeof document.createElement !== 'function') return;
			clearTimeout(this._toastTimer);
			this._toastEl?.remove?.();
			const toast = document.createElement('div');
			toast.className = 'gc-toast';
			toast.setAttribute('role', 'status');
			const dot = document.createElement('span');
			dot.className = tone === 'warn' ? 'gc-toast__dot gc-toast__dot--warn' : 'gc-toast__dot';
			dot.setAttribute('aria-hidden', 'true');
			const txt = document.createElement('span');
			txt.className = 'gc-toast__text';
			txt.textContent = message;
			toast.append(dot, txt);
			if (actionLabel && typeof onAction === 'function') {
				const actionBtn = document.createElement('button');
				actionBtn.type = 'button';
				actionBtn.className = 'gc-toast__btn';
				actionBtn.textContent = actionLabel;
				actionBtn.addEventListener('click', (e) => {
					e.stopPropagation();
					clearTimeout(this._toastTimer);
					this._toastEl?.remove?.();
					this._toastEl = null;
					onAction();
				});
				toast.appendChild(actionBtn);
			}
			document.body.appendChild(toast);
			this._toastEl = toast;
			this._toastTimer = setTimeout(() => {
				this._toastEl?.remove?.();
				this._toastEl = null;
			}, ttlMs);
		}

		_renderInlineForm({ initialValue = '', onSubmit, onCancel }) {
			const form = document.createElement('form');
			form.className = 'gc-folders__inlineForm';
			const input = document.createElement('input');
			input.type = 'text';
			input.className = 'gc-folders__inlineInput';
			input.maxLength = 60;
			input.placeholder = tr('foldersNamePlaceholder', 'Folder name');
			input.value = initialValue;

			const saveBtn = document.createElement('button');
			saveBtn.type = 'submit';
			saveBtn.className = 'gc-folders__inlineSave';
			saveBtn.textContent = tr('foldersSaveBtn', 'Save');

			form.addEventListener('submit', (e) => {
				e.preventDefault();
				e.stopPropagation();
				if (input.value.trim()) onSubmit(input.value);
				else onCancel();
			});
			input.addEventListener('keydown', (e) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					onCancel();
				}
			});
			form.append(input, saveBtn);
			setTimeout(() => {
				input.focus?.();
				input.select?.();
			}, 0);
			return form;
		}

		_readDropPayload(e) {
			if (this._draggedChat?.id) return this._draggedChat;
			try {
				const raw = e?.dataTransfer?.getData?.('text/plain') || '';
				if (!raw) return null;
				if (raw.startsWith('{')) {
					const parsed = JSON.parse(raw);
					if (parsed?.id) return parsed;
				}
				const fromHref = extractChatFromHref(raw);
				if (fromHref) return { id: fromHref.id, title: 'Untitled chat', href: fromHref.href };
			} catch {
				// Ignore unreadable drop data.
			}
			return null;
		}

		_render() {
			if (!this.sectionEl || !this.bodyEl) return;
			const expanded = !this.state.collapsedSection;
			this.headerBtn?.setAttribute('aria-expanded', String(expanded));
			this.headerBtn?.classList.toggle('gc-folders__header--collapsed', !expanded);
			this.bodyEl.classList.toggle('gc-hidden', !expanded);
			if (!expanded) {
				this.bodyEl.replaceChildren();
				return;
			}

			const frag = [];

			// Row 1 (matches Gemini Notebooks): "+ New folder" stays in place;
			// clicking it reveals the inline naming input directly underneath.
			const newRow = document.createElement('button');
			newRow.type = 'button';
			newRow.className = 'gc-folders__row gc-folders__newRow';
			const newLabel = document.createElement('span');
			newLabel.className = 'gc-folders__rowLabel';
			newLabel.textContent = tr('foldersNewBtn', 'New folder');
			newRow.append(makePlusIcon(), newLabel);
			newRow.addEventListener('click', (e) => {
				e.stopPropagation();
				this._closeMenu();
				this.renamingId = '';
				this.creatingNew = !this.creatingNew;
				this._render();
			});
			frag.push(newRow);

			if (this.creatingNew) {
				frag.push(this._renderInlineForm({
					initialValue: '',
					onSubmit: (val) => this.createFolder(val),
					onCancel: () => {
						this.creatingNew = false;
						this._render();
					}
				}));
			}

			const sorted = this._sortedFolders();
			const hasOverflow = sorted.length > COLLAPSED_VISIBLE_LIMIT;
			const visibleFolders = hasOverflow && !this.state.showAll
				? sorted.slice(0, COLLAPSED_VISIBLE_LIMIT)
				: sorted;
			const currentChatId = this._getCurrentChat()?.id || '';

			for (const folder of visibleFolders) {
				if (this.renamingId === folder.id) {
					frag.push(this._renderInlineForm({
						initialValue: folder.name,
						onSubmit: (val) => this.renameFolder(folder.id, val),
						onCancel: () => {
							this.renamingId = '';
							this._render();
						}
					}));
					continue;
				}

				const itemWrap = document.createElement('div');
				itemWrap.className = 'gc-folders__item';
				itemWrap.dataset.folderId = folder.id;

				const row = document.createElement('div');
				row.className = `gc-folders__row${folder.expanded ? ' gc-folders__row--open' : ''}`;
				row.setAttribute('role', 'button');
				row.setAttribute('tabindex', '0');
				row.setAttribute('aria-expanded', String(folder.expanded));
				row.dataset.folderId = folder.id;

				const label = document.createElement('span');
				label.className = 'gc-folders__rowLabel';
				label.textContent = folder.name;
				label.title = folder.name;

				const trail = document.createElement('span');
				trail.className = 'gc-folders__trail';
				if (folder.pinned) {
					const pinEl = document.createElement('span');
					pinEl.className = 'gc-folders__pin';
					pinEl.appendChild(makePinIcon());
					trail.appendChild(pinEl);
				}

				const moreBtn = document.createElement('button');
				moreBtn.type = 'button';
				moreBtn.className = 'gc-folders__moreBtn';
				moreBtn.setAttribute('aria-label', tr('foldersMoreActionsAria', 'Folder actions'));
				moreBtn.setAttribute('aria-haspopup', 'menu');
				moreBtn.setAttribute('aria-expanded', String(this.openMenuFolderId === folder.id));
				moreBtn.appendChild(makeDotsVIcon());
				moreBtn.addEventListener('click', (e) => {
					e.stopPropagation();
					if (this.openMenuFolderId === folder.id) this._closeMenu();
					else this._openMenu(folder.id, moreBtn);
				});
				trail.appendChild(moreBtn);

				row.append(makeFolderIcon(), label, trail);

				const toggleExpand = () => {
					folder.expanded = !folder.expanded;
					this._persist();
					this._render();
				};
				row.addEventListener('click', (e) => {
					e.stopPropagation();
					toggleExpand();
				});
				row.addEventListener('keydown', (e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						toggleExpand();
					}
				});

				// Drag-and-drop target: drop any native sidebar chat directly onto a folder row.
				row.addEventListener('dragover', (e) => {
					e.preventDefault?.();
					if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
					row.classList.add('gc-folders__row--drop');
				});
				row.addEventListener('dragleave', () => {
					row.classList.remove('gc-folders__row--drop');
				});
				row.addEventListener('drop', (e) => {
					e.preventDefault?.();
					e.stopPropagation?.();
					row.classList.remove('gc-folders__row--drop');
					const payload = this._readDropPayload(e);
					if (payload?.id) this.addChatToFolder(folder.id, payload);
				});

				itemWrap.appendChild(row);

				if (folder.expanded) {
					const chatList = document.createElement('div');
					chatList.className = 'gc-folders__chatList';
					if (folder.chats.length === 0) {
						const empty = document.createElement('div');
						empty.className = 'gc-folders__empty';
						empty.textContent = tr('foldersEmptyChats', 'Drop a chat here or use \u22ee to archive');
						chatList.appendChild(empty);
					} else {
						for (const chat of folder.chats) {
							const chatRow = document.createElement('div');
							chatRow.className = `gc-folders__chatRow${currentChatId && currentChatId === chat.id ? ' gc-folders__chatRow--active' : ''}`;
							chatRow.dataset.chatId = chat.id;

							const linkBtn = document.createElement('button');
							linkBtn.type = 'button';
							linkBtn.className = 'gc-folders__chatLink';
							const titleSpan = document.createElement('span');
							titleSpan.className = 'gc-folders__chatTitle';
							titleSpan.textContent = chat.title;
							titleSpan.title = chat.title;
							linkBtn.append(makeChatIcon(), titleSpan);
							linkBtn.addEventListener('click', (e) => {
								e.stopPropagation();
								this._navigateToChat(chat, folder.id);
							});

							const rmBtn = document.createElement('button');
							rmBtn.type = 'button';
							rmBtn.className = 'gc-folders__removeBtn';
							rmBtn.setAttribute('aria-label', tr('foldersRemoveChatAria', 'Remove from folder'));
							rmBtn.appendChild(makeCloseIcon());
							rmBtn.addEventListener('click', (e) => {
								e.stopPropagation();
								this.removeChatFromFolder(folder.id, chat.id);
							});

							chatRow.append(linkBtn, rmBtn);
							chatList.appendChild(chatRow);
						}
					}
					itemWrap.appendChild(chatList);
				}

				frag.push(itemWrap);
			}

			// Footer overflow toggle (matches Gemini Notebooks' "... All notebooks" row).
			if (hasOverflow) {
				const allRow = document.createElement('button');
				allRow.type = 'button';
				allRow.className = 'gc-folders__row gc-folders__allRow';
				const label = document.createElement('span');
				label.className = 'gc-folders__rowLabel';
				label.textContent = this.state.showAll
					? tr('foldersCollapseBtn', 'Show less')
					: tr('foldersAllBtn', 'All folders');
				allRow.append(makeDotsHIcon(), label);
				allRow.addEventListener('click', (e) => {
					e.stopPropagation();
					this.state.showAll = !this.state.showAll;
					this._persist();
					this._render();
				});
				frag.push(allRow);
			}

			this.bodyEl.replaceChildren(...frag);
		}

		_openMenu(folderId, anchor) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder || !this.menuEl) return;
			this.openMenuFolderId = folderId;

			const items = [];
			const addItem = (label, onClick, danger = false) => {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = `gc-folders__menuItem${danger ? ' gc-folders__menuItem--danger' : ''}`;
				btn.setAttribute('role', 'menuitem');
				btn.textContent = label;
				btn.addEventListener('click', (e) => {
					e.stopPropagation();
					this._closeMenu();
					onClick();
				});
				items.push(btn);
			};

			addItem(tr('foldersMenuBatch', 'Batch archive chats'), () => this._openBatchModal(folder.id));

			const cur = this._getCurrentChat();
			if (cur?.id) {
				addItem(tr('foldersMenuAddCurrent', 'Add current chat'), () => {
					this.addChatToFolder(folder.id, cur);
				});
			}

			addItem(
				folder.pinned ? tr('foldersMenuUnpin', 'Unpin folder') : tr('foldersMenuPin', 'Pin folder'),
				() => this.togglePinFolder(folder.id)
			);
			addItem(tr('foldersMenuRename', 'Rename'), () => {
				this.creatingNew = false;
				this.renamingId = folder.id;
				this._render();
			});
			addItem(tr('foldersMenuDelete', 'Delete folder'), () => this._openDeleteConfirmModal(folder.id), true);

			this.menuEl.replaceChildren(...items);
			this.menuEl.classList.remove('gc-hidden');
			placePopupNear(this.menuEl, anchor);
		}

		_closeMenu() {
			if (!this.openMenuFolderId) return;
			this.openMenuFolderId = '';
			this.menuEl?.classList.add('gc-hidden');
		}

		_openDeleteConfirmModal(folderId) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder || !this.batchBackdrop || !this.batchModal) return;
			this._stopBatchLoader();
			this.batchFolderId = '';
			this.deleteConfirmFolderId = folderId;
			this._renderDeleteConfirmModal();
			this.batchBackdrop.classList.remove('gc-hidden');
		}

		_closeDeleteConfirmModal() {
			if (!this.deleteConfirmFolderId) return;
			this.deleteConfirmFolderId = '';
			this.batchModal?.classList.remove('gc-folders__modal--confirm');
			this.batchBackdrop?.classList.add('gc-hidden');
		}

		_renderDeleteConfirmModal() {
			const folder = this.state.folders.find((f) => f.id === this.deleteConfirmFolderId);
			if (!folder || !this.batchModal) return;
			this.batchModal.classList.add('gc-folders__modal--confirm');

			const head = document.createElement('div');
			head.className = 'gc-folders__modalHead';
			const titleEl = document.createElement('div');
			titleEl.className = 'gc-folders__modalTitle';
			titleEl.textContent = tr('foldersDeleteTitle', 'Delete "{name}"?', { name: folder.name });
			const closeBtn = document.createElement('button');
			closeBtn.type = 'button';
			closeBtn.className = 'gc-folders__modalClose';
			closeBtn.setAttribute('aria-label', tr('btnCancel', 'Cancel'));
			closeBtn.appendChild(makeCloseIcon());
			closeBtn.addEventListener('click', () => this._closeDeleteConfirmModal());
			head.append(titleEl, closeBtn);

			const desc = document.createElement('p');
			desc.className = 'gc-folders__modalDesc';
			desc.textContent = folder.chats.length > 0
				? tr('foldersDeleteDescWithChats', 'This removes the local folder and its {count} archived link(s). Your original chats are never deleted.', { count: folder.chats.length })
				: tr('foldersDeleteDescEmpty', 'This removes this empty local folder. Your original chats are never affected.');

			const footer = document.createElement('div');
			footer.className = 'gc-folders__modalFoot';
			const cancelBtn = document.createElement('button');
			cancelBtn.type = 'button';
			cancelBtn.className = 'gc-folders__modalBtn';
			cancelBtn.textContent = tr('btnCancel', 'Cancel');
			cancelBtn.addEventListener('click', () => this._closeDeleteConfirmModal());

			const confirmBtn = document.createElement('button');
			confirmBtn.type = 'button';
			confirmBtn.className = 'gc-folders__modalBtn gc-folders__modalBtn--danger';
			confirmBtn.textContent = tr('foldersDeleteConfirmBtn', 'Delete folder');
			confirmBtn.addEventListener('click', () => this.deleteFolder(folder.id));

			footer.append(cancelBtn, confirmBtn);
			this.batchModal.replaceChildren(head, desc, footer);
		}

		_openBatchModal(folderId) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder || !this.batchBackdrop || !this.batchModal) return;
			this._stopBatchLoader();
			this.deleteConfirmFolderId = '';
			this.batchModal.classList.remove('gc-folders__modal--confirm');
			this.batchFolderId = folderId;
			this.batchQuery = '';
			this._batchExhausted = false;
			this._batchStallCount = 0;
			this.batchSelected = new Set(folder.chats.map((c) => c.id));
			this._renderBatchModal();
			this.batchBackdrop.classList.remove('gc-hidden');
		}

		_stopBatchLoader() {
			this._batchLoading = false;
			clearTimeout(this._batchTimer);
			this._batchTimer = null;
			clearTimeout(this._batchNudgeTimer);
			this._batchNudgeTimer = null;
			this._batchObserver?.disconnect?.();
			this._batchObserver = null;
		}

		_closeBatchModal() {
			this._stopBatchLoader();
			this.batchFolderId = '';
			this.batchQuery = '';
			this._batchListEl = null;
			this._batchRefreshList = null;
			this.batchSelected.clear();
			this.batchBackdrop?.classList.add('gc-hidden');
		}

		_findSidebarScroller() {
			const direct = GC.DOM?.SIDE_NAV_SCROLLER ? document.querySelector?.(GC.DOM.SIDE_NAV_SCROLLER) : null;
			if (direct) return direct;
			const chats = GC.DOM?.CHATS_SECTION ? document.querySelector?.(GC.DOM.CHATS_SECTION) : null;
			return chats?.parentElement || null;
		}

		_triggerBatchLoadMore() {
			if (!this.batchFolderId || this._batchLoading || this._batchExhausted) return;
			const scroller = this._findSidebarScroller();
			if (!scroller) {
				this._batchExhausted = true;
				this._batchRefreshList?.();
				return;
			}
			const beforeCount = this._collectSidebarChats().length;
			this._batchLoading = true;
			this._batchRefreshList?.();

			const finishBatch = (grew) => {
				if (!this._batchLoading) return;
				this._stopBatchLoader();
				if (grew) {
					this._batchStallCount = 0;
				} else {
					this._batchStallCount++;
					if (this._batchStallCount >= 2) this._batchExhausted = true;
				}
				this._batchRefreshList?.();
			};

			// Watch Gemini's sidebar for newly lazy-loaded conversation links.
			const watchRoot = (GC.DOM?.CHATS_SECTION && document.querySelector?.(GC.DOM.CHATS_SECTION)) || scroller;
			if (typeof MutationObserver === 'function' && watchRoot) {
				try {
					this._batchObserver = new MutationObserver(() => {
						if (!this._batchLoading) return;
						if (this._collectSidebarChats().length > beforeCount) {
							finishBatch(true);
						}
					});
					this._batchObserver.observe(watchRoot, { childList: true, subtree: true });
				} catch {
					this._batchObserver = null;
				}
			}

			// Scroll the underlying Gemini sidebar scroller down to wake its native infinite loader.
			const pushDown = () => {
				const targetTop = typeof scroller.scrollHeight === 'number' ? scroller.scrollHeight : 0;
				if (typeof scroller.scrollTo === 'function') {
					scroller.scrollTo({ top: targetTop, behavior: 'auto' });
				} else if (typeof scroller.scrollTop === 'number') {
					scroller.scrollTop = targetTop;
				}
				try {
					if (typeof globalThis.Event === 'function' && typeof scroller.dispatchEvent === 'function') {
						scroller.dispatchEvent(new globalThis.Event('scroll'));
					}
				} catch {
					// Ignore synthetic scroll errors.
				}
			};

			const scrollH = typeof scroller.scrollHeight === 'number' ? scroller.scrollHeight : 0;
			const clientH = typeof scroller.clientHeight === 'number' ? scroller.clientHeight : 0;
			const curTop = typeof scroller.scrollTop === 'number' ? scroller.scrollTop : 0;
			if (scrollH > clientH + 16 && (scrollH - curTop - clientH) <= 10) {
				const stepUp = Math.max(0, curTop - 80);
				if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: stepUp, behavior: 'auto' });
				else if (typeof scroller.scrollTop === 'number') scroller.scrollTop = stepUp;
				this._batchNudgeTimer = setTimeout(() => {
					this._batchNudgeTimer = null;
					pushDown();
				}, 60);
			} else {
				pushDown();
			}

			this._batchTimer = setTimeout(() => {
				const nowCount = this._collectSidebarChats().length;
				finishBatch(nowCount > beforeCount);
			}, 1100);
		}

		_renderBatchModal() {
			const folder = this.state.folders.find((f) => f.id === this.batchFolderId);
			if (!folder || !this.batchModal) return;

			const byId = new Map();
			const syncCandidates = () => {
				byId.clear();
				for (const c of folder.chats) byId.set(c.id, { id: c.id, title: c.title, href: c.href });
				for (const c of this._collectSidebarChats()) byId.set(c.id, c);
				return [...byId.values()];
			};

			const head = document.createElement('div');
			head.className = 'gc-folders__modalHead';
			const titleEl = document.createElement('div');
			titleEl.className = 'gc-folders__modalTitle';
			titleEl.textContent = tr('foldersBatchTitle', 'Add chats to "{name}"', { name: folder.name });
			const closeBtn = document.createElement('button');
			closeBtn.type = 'button';
			closeBtn.className = 'gc-folders__modalClose';
			closeBtn.setAttribute('aria-label', tr('btnCancel', 'Cancel'));
			closeBtn.appendChild(makeCloseIcon());
			closeBtn.addEventListener('click', () => this._closeBatchModal());
			head.append(titleEl, closeBtn);

			const search = document.createElement('input');
			search.type = 'search';
			search.className = 'gc-folders__modalSearch';
			search.placeholder = tr('foldersBatchSearch', 'Filter sidebar chats\u2026');
			search.value = this.batchQuery;

			const listEl = document.createElement('div');
			listEl.className = 'gc-folders__modalList';
			this._batchListEl = listEl;

			const applyBtn = document.createElement('button');
			applyBtn.type = 'button';
			applyBtn.className = 'gc-folders__modalBtn gc-folders__modalBtn--primary';

			const syncApplyLabel = () => {
				applyBtn.textContent = tr('foldersBatchApply', 'Save ({count})', { count: this.batchSelected.size });
			};

			const paintList = () => {
				const prevScrollTop = typeof listEl.scrollTop === 'number' ? listEl.scrollTop : 0;
				const allCandidates = syncCandidates();
				const q = this.batchQuery.trim().toLowerCase();
				const filtered = q ? allCandidates.filter((c) => c.title.toLowerCase().includes(q)) : allCandidates;
				const nodes = [];
				if (filtered.length === 0) {
					const empty = document.createElement('div');
					empty.className = 'gc-folders__modalEmpty';
					empty.textContent = tr('foldersBatchEmpty', 'No sidebar chats found. Expand the All section to load chats.');
					nodes.push(empty);
				} else {
					for (const chat of filtered) {
						const label = document.createElement('label');
						label.className = 'gc-folders__checkRow';
						const cb = document.createElement('input');
						cb.type = 'checkbox';
						cb.className = 'gc-folders__checkBox';
						cb.checked = this.batchSelected.has(chat.id);
						cb.addEventListener('change', () => {
							if (cb.checked) this.batchSelected.add(chat.id);
							else this.batchSelected.delete(chat.id);
							syncApplyLabel();
						});
						const span = document.createElement('span');
						span.className = 'gc-folders__checkText';
						span.textContent = chat.title;
						label.append(cb, span);
						nodes.push(label);
					}
				}

				// Footer row inside the scroll list: auto-loads on scroll-to-bottom and allows manual click.
				const loadRow = document.createElement('div');
				loadRow.className = 'gc-folders__modalLoadMore';
				if (this._batchLoading) {
					loadRow.textContent = tr('foldersBatchLoading', 'Loading more chats\u2026');
				} else if (this._batchExhausted) {
					loadRow.textContent = tr('foldersBatchEnd', 'All loaded sidebar chats shown');
				} else {
					const moreBtn = document.createElement('button');
					moreBtn.type = 'button';
					moreBtn.className = 'gc-folders__modalMoreBtn';
					moreBtn.textContent = tr('foldersBatchLoadMore', 'Load more chats');
					moreBtn.addEventListener('click', (e) => {
						e.stopPropagation();
						this._triggerBatchLoadMore();
					});
					loadRow.appendChild(moreBtn);
				}
				nodes.push(loadRow);

				listEl.replaceChildren(...nodes);
				if (typeof listEl.scrollTop === 'number') listEl.scrollTop = prevScrollTop;
			};

			this._batchRefreshList = paintList;

			listEl.addEventListener('scroll', () => {
				if (this._batchLoading || this._batchExhausted) return;
				const scrollH = typeof listEl.scrollHeight === 'number' ? listEl.scrollHeight : 0;
				const clientH = typeof listEl.clientHeight === 'number' ? listEl.clientHeight : 0;
				const scrollTop = typeof listEl.scrollTop === 'number' ? listEl.scrollTop : 0;
				if (scrollH > clientH + 4 && (scrollH - scrollTop - clientH) <= 60) {
					this._triggerBatchLoadMore();
				}
			}, { passive: true });

			search.addEventListener('input', () => {
				this.batchQuery = search.value;
				paintList();
			});

			const footer = document.createElement('div');
			footer.className = 'gc-folders__modalFoot';
			const cancelBtn = document.createElement('button');
			cancelBtn.type = 'button';
			cancelBtn.className = 'gc-folders__modalBtn';
			cancelBtn.textContent = tr('btnCancel', 'Cancel');
			cancelBtn.addEventListener('click', () => this._closeBatchModal());

			applyBtn.addEventListener('click', () => {
				syncCandidates();
				const existingMap = new Map(folder.chats.map((c) => [c.id, c]));
				const nextChats = [];
				for (const id of this.batchSelected) {
					const meta = byId.get(id) || existingMap.get(id);
					if (!meta) continue;
					nextChats.push({
						id: meta.id,
						title: cleanTitle(meta.title),
						href: meta.href || `/app/${meta.id}`,
						addedAt: existingMap.get(id)?.addedAt || Date.now()
					});
				}
				folder.chats = nextChats;
				folder.expanded = true;
				this._persist();
				this._closeBatchModal();
				this._render();
			});

			syncApplyLabel();
			paintList();
			footer.append(cancelBtn, applyBtn);
			this.batchModal.replaceChildren(head, search, listEl, footer);
		}
	}

	GC.folders = { OrbitFolders, extractChatFromHref, buildAccountHref };
})();
