(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const SVG_NS = 'http://www.w3.org/2000/svg';
	const CHAT_PATH_RE = /\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i;
	const COLLAPSED_VISIBLE_LIMIT = 5;
	const TOAST_TTL_MS = 2600;
	const MOUNT_FAILSAFE_MS = 3500;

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

	const makeMoreIcon = () => svgIcon('gc-folders__moreIco', 18, [
		['circle', { cx: '6', cy: '12', r: '1.45', fill: 'currentColor', stroke: 'none' }],
		['circle', { cx: '12', cy: '12', r: '1.45', fill: 'currentColor', stroke: 'none' }],
		['circle', { cx: '18', cy: '12', r: '1.45', fill: 'currentColor', stroke: 'none' }]
	]);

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
			pathname = new URL(rawHref, 'https://grok.com').pathname;
		} catch {
			// Keep relative fallback.
		}
		const m = pathname.match(CHAT_PATH_RE);
		if (!m) return null;
		return { id: m[1].toLowerCase(), href: `/c/${m[1].toLowerCase()}` };
	}

	function cleanTitle(raw) {
		return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Untitled chat';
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

	/** Locate the collapsible `Projects` header button inside Grok's `aside#app-sidebar`. */
	function findProjectsSectionButton(sidebar) {
		if (!sidebar || typeof sidebar.querySelectorAll !== 'function') return null;
		for (const btn of sidebar.querySelectorAll('button[data-panel-open]')) {
			const txt = String(btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
			if (/^(?:projects|\u9879\u76ee)$/.test(txt)) return btn;
		}
		return null;
	}

	/** Locate the collapsible `Chats` header button inside Grok's `aside#app-sidebar`. */
	function findChatsSectionButton(sidebar) {
		if (!sidebar || typeof sidebar.querySelectorAll !== 'function') return null;
		for (const btn of sidebar.querySelectorAll('button[data-panel-open]')) {
			const txt = String(btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
			if (/^(?:chats|\u804a\u5929|\u5bf9\u8bdd)$/.test(txt)) return btn;
		}
		return null;
	}

	/** Walk up from a section toggle button to its individual reorderable section container. */
	function findSectionContainer(btn, sidebar) {
		let node = btn?.parentElement || null;
		while (node && node !== sidebar && node.parentElement && node.parentElement !== sidebar) {
			const parentPanelBtns = node.parentElement.querySelectorAll?.('button[data-panel-open]') || [];
			if (parentPanelBtns.length > 1) return node;
			node = node.parentElement;
		}
		return node;
	}

	/**
	 * Read native chat rows from Grok's `aside#app-sidebar`.
	 * Each chat item renders a primary `<button>` paired with an adjacent `button[aria-label^="Actions for "]`.
	 */
	function readSidebarChatButtons(sidebar) {
		if (!sidebar || typeof sidebar.querySelectorAll !== 'function') return [];
		const out = [];
		const seen = new Set();
		for (const actionBtn of sidebar.querySelectorAll('button[aria-label^="Actions for "]')) {
			const label = String(actionBtn.getAttribute('aria-label') || '');
			const titleFromAria = cleanTitle(label.replace(/^Actions for\s+/i, ''));
			const row = actionBtn.parentElement;
			const chatBtn = row?.querySelector?.('button:not([aria-label^="Actions for "])')
				|| actionBtn.previousElementSibling;
			const title = cleanTitle(chatBtn?.textContent || titleFromAria);
			if (!chatBtn || seen.has(title)) continue;
			seen.add(title);
			out.push({ title, btn: chatBtn });
		}
		return out;
	}

	class OrbitFolders {
		constructor({
			getCurrentChat,
			getAccountBucket,
			getKnownChats,
			onChange,
			mountFailsafeMs = MOUNT_FAILSAFE_MS
		} = {}) {
			this._getCurrentChat = typeof getCurrentChat === 'function' ? getCurrentChat : () => null;
			this._getAccountBucket = typeof getAccountBucket === 'function' ? getAccountBucket : () => 'default';
			this._getKnownChats = typeof getKnownChats === 'function' ? getKnownChats : () => [];
			this._onChange = typeof onChange === 'function' ? onChange : null;
			this._mountFailsafeMs = mountFailsafeMs;

			this.enabled = true;
			this._rawStore = { collapsedSection: false, showAll: false, folders: [] };
			this._activeBucket = 'default';
			this.state = { collapsedSection: false, showAll: false, folders: [] };
			this.creatingNew = false;
			this.renamingId = '';
			this.openMenuFolderId = '';
			this.batchFolderId = '';
			this.batchSelected = new Set();
			this.batchQuery = '';
			this._mountFirstSeenAt = 0;

			this.sectionEl = null;
			this.headerBtn = null;
			this.headerTitle = null;
			this.bodyEl = null;
			this.menuEl = null;
			this.batchBackdrop = null;
			this.batchModal = null;
			this.deleteConfirmFolderId = '';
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
			const chevron = makeChevronIcon();
			this.headerBtn.append(this.headerTitle, chevron);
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

			this.menuEl = document.createElement('div');
			this.menuEl.className = 'gc-folders__menu gc-hidden';
			this.menuEl.setAttribute('role', 'menu');
			this.menuEl.addEventListener('click', (e) => e.stopPropagation());
			document.body?.appendChild(this.menuEl);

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
		}

		applySettings(settings) {
			this.enabled = settings?.localFolders !== false;
			if (!this.enabled) {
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
			if (this.openMenuFolderId) {
				const folder = this.state.folders.find((f) => f.id === this.openMenuFolderId);
				if (folder) this._renderMenu(folder);
			}
			if (this.deleteConfirmFolderId) {
				this._renderDeleteConfirmModal();
			} else if (this.batchFolderId) {
				const folder = this.state.folders.find((f) => f.id === this.batchFolderId);
				if (folder) this._renderBatchModal(folder);
			}
		}

		getFolders() {
			return Array.isArray(this.state.folders) ? this.state.folders : [];
		}

		getActiveFolderIds(chatId) {
			const ids = new Set();
			if (!chatId) return ids;
			for (const f of this.getFolders()) {
				if (f.chats.some((c) => c.id === chatId)) ids.add(f.id);
			}
			return ids;
		}

		attach() {
			if (!this.enabled || !this.sectionEl) return false;
			const sidebar = document.querySelector?.(GC.DOM?.SIDE_NAV || 'aside#app-sidebar');
			if (!sidebar) return false;
			if (!this._mountFirstSeenAt) this._mountFirstSeenAt = Date.now();

			const projectsBtn = findProjectsSectionButton(sidebar);
			const projectsBlock = projectsBtn ? findSectionContainer(projectsBtn, sidebar) : null;
			if (projectsBlock) {
				if (this.sectionEl.parentElement !== projectsBlock || projectsBlock.lastElementChild !== this.sectionEl) {
					projectsBlock.appendChild(this.sectionEl);
				}
				this.sectionEl.classList.remove('gc-hidden');
				return true;
			}

			const chatsBtn = findChatsSectionButton(sidebar);
			const chatsBlock = chatsBtn ? findSectionContainer(chatsBtn, sidebar) : null;
			if (chatsBlock?.parentElement) {
				if (this.sectionEl.parentElement !== chatsBlock.parentElement || this.sectionEl.nextElementSibling !== chatsBlock) {
					chatsBlock.parentElement.insertBefore(this.sectionEl, chatsBlock);
				}
				this.sectionEl.classList.remove('gc-hidden');
				return true;
			}

			if (Date.now() - this._mountFirstSeenAt < this._mountFailsafeMs) return false;
			const footer = sidebar.querySelector?.('footer');
			const host = footer?.parentElement || sidebar;
			if (footer && footer.parentElement === host) {
				if (this.sectionEl.parentElement !== host || this.sectionEl.nextElementSibling !== footer) {
					host.insertBefore(this.sectionEl, footer);
				}
			} else if (this.sectionEl.parentElement !== host) {
				host.appendChild(this.sectionEl);
			}
			this.sectionEl.classList.remove('gc-hidden');
			return true;
		}

		tick() {
			if (!this.enabled) return;
			this.syncAccountBucket();
			this.attach();
			const active = this._getCurrentChat();
			if (active?.id && active?.title) {
				this._syncCurrentChatTitle(active.id, active.title);
			}
		}

		_persist() {
			const storage = GC.getStorage?.();
			const key = GC.FOLDERS_KEY;
			if (!storage || !key) return;
			this._rawStore = typeof GC.setFoldersForBucket === 'function'
				? GC.setFoldersForBucket(this._rawStore, this._activeBucket, this.state)
				: (typeof GC.sanitizeFoldersStore === 'function' ? GC.sanitizeFoldersStore(this.state) : this.state);
			this.state = typeof GC.getFoldersForBucket === 'function'
				? GC.getFoldersForBucket(this._rawStore, this._activeBucket)
				: this.state;
			try {
				Promise.resolve(storage.set({ [key]: this._rawStore })).catch(() => {});
			} catch {
				// Ignore storage write errors.
			}
			this._onChange?.();
		}

		_syncCurrentChatTitle(chatId, title) {
			const cleaned = cleanTitle(title);
			let changed = false;
			for (const f of this.state.folders) {
				for (const c of f.chats) {
					if (c.id === chatId && cleaned !== 'Untitled chat' && c.title !== cleaned) {
						c.title = cleaned;
						changed = true;
					}
				}
			}
			if (changed) {
				this._persist();
				this._render();
			}
		}

		_showToast(msg) {
			if (!document.body) return;
			if (!this._toastEl) {
				this._toastEl = document.createElement('div');
				this._toastEl.className = 'gc-folders__toast gc-hidden';
				this._toastEl.setAttribute('role', 'status');
				document.body.appendChild(this._toastEl);
			}
			clearTimeout(this._toastTimer);
			this._toastEl.textContent = msg;
			this._toastEl.classList.remove('gc-hidden');
			this._toastTimer = setTimeout(() => this._toastEl?.classList.add('gc-hidden'), TOAST_TTL_MS);
		}

		_sortedFolders() {
			return [...this.state.folders].sort((a, b) => {
				if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
				return (a.createdAt || 0) - (b.createdAt || 0);
			});
		}

		_render() {
			if (!this.sectionEl || !this.bodyEl || !this.headerBtn) return;
			this.headerBtn.setAttribute('aria-expanded', String(!this.state.collapsedSection));
			this.headerBtn.classList.toggle('gc-folders__header--collapsed', Boolean(this.state.collapsedSection));
			this.bodyEl.classList.toggle('gc-hidden', this.state.collapsedSection);
			if (this.state.collapsedSection) return;

			const nodes = [];
			// Row 1: "+ New folder" stays visible; clicking it reveals the inline naming form directly below.
			const newBtn = document.createElement('button');
			newBtn.type = 'button';
			newBtn.className = 'gc-folders__row gc-folders__newRow';
			const newLabel = document.createElement('span');
			newLabel.className = 'gc-folders__rowLabel';
			newLabel.textContent = tr('foldersNewBtn', 'New folder');
			newBtn.append(makePlusIcon(), newLabel);
			newBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				this.renamingId = '';
				this.creatingNew = !this.creatingNew;
				this._render();
			});
			nodes.push(newBtn);

			if (this.creatingNew) {
				nodes.push(this._makeInlineInputRow('', (name) => {
					this.creatingNew = false;
					if (name) {
						this.state.folders.push({
							id: generateFolderId(),
							name,
							pinned: false,
							expanded: true,
							createdAt: Date.now(),
							chats: []
						});
						this._persist();
					}
					this._render();
				}));
			}

			const sorted = this._sortedFolders();
			const visible = this.state.showAll ? sorted : sorted.slice(0, COLLAPSED_VISIBLE_LIMIT);
			for (const folder of visible) nodes.push(this._makeFolderNode(folder));

			if (sorted.length > COLLAPSED_VISIBLE_LIMIT) {
				const moreBtn = document.createElement('button');
				moreBtn.type = 'button';
				moreBtn.className = 'gc-folders__row gc-folders__allRow';
				const moreText = document.createElement('span');
				moreText.className = 'gc-folders__rowLabel';
				moreText.textContent = this.state.showAll
					? tr('foldersCollapseBtn', 'Show less')
					: tr('foldersAllBtn', 'All folders');
				moreBtn.append(makeDotsHIcon(), moreText);
				moreBtn.addEventListener('click', (e) => {
					e.stopPropagation();
					this.state.showAll = !this.state.showAll;
					this._persist();
					this._render();
				});
				nodes.push(moreBtn);
			}

			this.bodyEl.replaceChildren(...nodes);
		}

		_makeInlineInputRow(initial, onDone) {
			const form = document.createElement('form');
			form.className = 'gc-folders__inlineForm';
			const input = document.createElement('input');
			input.type = 'text';
			input.className = 'gc-folders__inlineInput';
			input.maxLength = 60;
			input.value = initial;
			input.placeholder = tr('foldersNamePlaceholder', 'Folder name');
			const save = document.createElement('button');
			save.type = 'submit';
			save.className = 'gc-folders__inlineSave';
			save.textContent = tr('foldersSaveBtn', 'Save');

			let finished = false;
			const commit = (ok) => {
				if (finished) return;
				finished = true;
				const val = ok ? input.value.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
				onDone(val);
			};

			form.addEventListener('submit', (e) => {
				e.preventDefault();
				e.stopPropagation();
				commit(true);
			});
			input.addEventListener('keydown', (e) => {
				e.stopPropagation();
				if (e.key === 'Escape') {
					e.preventDefault();
					commit(false);
				}
			});
			form.append(input, save);
			setTimeout(() => {
				input.focus?.();
				input.select?.();
			}, 0);
			return form;
		}

		_makeFolderNode(folder) {
			const wrap = document.createElement('div');
			wrap.className = 'gc-folders__item';
			wrap.dataset.folderId = folder.id;

			if (this.renamingId === folder.id) {
				wrap.appendChild(this._makeInlineInputRow(folder.name, (nextName) => {
					this.renamingId = '';
					if (nextName) {
						folder.name = nextName;
						this._persist();
					}
					this._render();
				}));
				return wrap;
			}

			const row = document.createElement('div');
			row.className = 'gc-folders__row';
			row.setAttribute('role', 'button');
			row.setAttribute('tabindex', '0');
			row.setAttribute('aria-expanded', String(Boolean(folder.expanded)));
			if (folder.pinned) row.classList.add('gc-folders__row--pinned');
			if (folder.expanded) row.classList.add('gc-folders__row--open');

			const nameEl = document.createElement('span');
			nameEl.className = 'gc-folders__rowLabel';
			nameEl.textContent = folder.name;
			nameEl.title = folder.name;

			const trail = document.createElement('span');
			trail.className = 'gc-folders__trail';
			if (folder.pinned) {
				const pinWrap = document.createElement('span');
				pinWrap.className = 'gc-folders__pin';
				pinWrap.setAttribute('aria-hidden', 'true');
				pinWrap.appendChild(makePinIcon());
				trail.appendChild(pinWrap);
			}

			const moreBtn = document.createElement('button');
			moreBtn.type = 'button';
			moreBtn.className = 'gc-folders__moreBtn';
			moreBtn.setAttribute('aria-label', tr('foldersMoreActionsAria', 'Folder actions'));
			moreBtn.setAttribute('aria-haspopup', 'menu');
			moreBtn.setAttribute('aria-expanded', String(this.openMenuFolderId === folder.id));
			moreBtn.appendChild(makeMoreIcon());
			moreBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				if (this.openMenuFolderId === folder.id) this._closeMenu();
				else this._openMenu(folder, moreBtn);
			});

			trail.appendChild(moreBtn);
			row.append(makeFolderIcon(), nameEl, trail);

			const toggleExpand = () => {
				folder.expanded = !folder.expanded;
				this._persist();
				this._render();
			};
			row.addEventListener('click', (e) => {
				if (e.target?.closest?.('.gc-folders__trail, .gc-folders__moreBtn')) return;
				e.stopPropagation();
				toggleExpand();
			});
			row.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					e.stopPropagation();
					toggleExpand();
				}
			});
			wrap.appendChild(row);

			if (folder.expanded) {
				const chatList = document.createElement('div');
				chatList.className = 'gc-folders__chatList';
				if (folder.chats.length === 0) {
					const empty = document.createElement('div');
					empty.className = 'gc-folders__empty';
					empty.textContent = tr('foldersEmptyChats', 'Use \u22ef to add or batch archive chats');
					chatList.appendChild(empty);
				} else {
					const currentId = this._getCurrentChat()?.id || '';
					for (const chat of folder.chats) {
						const item = document.createElement('div');
						item.className = 'gc-folders__chatRow';
						if (chat.id === currentId) item.classList.add('gc-folders__chatRow--active');

						const link = document.createElement('a');
						link.className = 'gc-folders__chatLink';
						link.href = `/c/${chat.id}`;
						link.setAttribute('href', `/c/${chat.id}`);
						const label = document.createElement('span');
						label.className = 'gc-folders__chatTitle';
						label.textContent = chat.title;
						label.title = chat.title;
						link.append(makeChatIcon(), label);
						link.addEventListener('click', (e) => {
							e.preventDefault();
							e.stopPropagation();
							this._navigateToChat(chat);
						});

						const rm = document.createElement('button');
						rm.type = 'button';
						rm.className = 'gc-folders__removeBtn';
						rm.setAttribute('aria-label', tr('foldersRemoveChatAria', 'Remove from folder'));
						rm.appendChild(makeCloseIcon());
						rm.addEventListener('click', (e) => {
							e.stopPropagation();
							folder.chats = folder.chats.filter((c) => c.id !== chat.id);
							this._persist();
							this._render();
						});

						item.append(link, rm);
						chatList.appendChild(item);
					}
				}
				wrap.appendChild(chatList);
			}

			return wrap;
		}

		_navigateToChat(chat) {
			const sidebar = document.querySelector?.(GC.DOM?.SIDE_NAV || 'aside#app-sidebar');
			const btns = readSidebarChatButtons(sidebar);
			const hit = btns.find((b) => b.title === chat.title);
			if (hit?.btn && typeof hit.btn.click === 'function') {
				hit.btn.click();
				return;
			}
			const href = chat.href || `/c/${chat.id}`;
			try {
				if (window.location?.pathname !== href) window.location.assign(href);
			} catch {
				// Ignore in headless test harnesses.
			}
		}

		_addChatToFolder(folderId, chat) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder || !chat?.id) return false;
			if (folder.chats.some((c) => c.id === chat.id)) {
				const existing = folder.chats.find((c) => c.id === chat.id);
				if (existing && chat.title && existing.title !== cleanTitle(chat.title)) {
					existing.title = cleanTitle(chat.title);
					this._persist();
					this._render();
				}
				return false;
			}
			folder.chats.push({
				id: chat.id,
				title: cleanTitle(chat.title),
				href: `/c/${chat.id}`,
				addedAt: Date.now()
			});
			folder.expanded = true;
			this._persist();
			this._render();
			this._showToast(tr('foldersAddedToast', 'Archived to "{name}"', { name: folder.name }));
			return true;
		}

		_openMenu(folder, anchor) {
			if (!this.menuEl) return;
			this.openMenuFolderId = folder.id;
			this._renderMenu(folder);
			this.menuEl.classList.remove('gc-hidden');
			placePopupNear(this.menuEl, anchor);
			this._render();
		}

		_closeMenu() {
			if (!this.openMenuFolderId) return;
			this.openMenuFolderId = '';
			this.menuEl?.classList.add('gc-hidden');
			this._render();
		}

		_renderMenu(folder) {
			if (!this.menuEl) return;
			const curChat = this._getCurrentChat();
			const entries = [
				{ label: tr('foldersMenuBatch', 'Batch archive chats'), act: () => { this._closeMenu(); this._openBatchModal(folder); } },
				...(curChat?.id ? [{ label: tr('foldersMenuAddCurrent', 'Add current chat'), act: () => { this._closeMenu(); this._addChatToFolder(folder.id, curChat); } }] : []),
				{ label: folder.pinned ? tr('foldersMenuUnpin', 'Unpin folder') : tr('foldersMenuPin', 'Pin folder'), act: () => { folder.pinned = !folder.pinned; this._closeMenu(); this._persist(); this._render(); } },
				{ label: tr('foldersMenuRename', 'Rename'), act: () => { this.renamingId = folder.id; this._closeMenu(); this._render(); } },
				{ label: tr('foldersMenuDelete', 'Delete folder'), danger: true, act: () => { this._closeMenu(); this._openDeleteConfirmModal(folder.id); } }
			];
			this.menuEl.replaceChildren(...entries.map((item) => {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = `gc-folders__menuItem${item.danger ? ' gc-folders__menuItem--danger' : ''}`;
				btn.setAttribute('role', 'menuitem');
				btn.textContent = item.label;
				btn.addEventListener('click', (e) => {
					e.stopPropagation();
					item.act();
				});
				return btn;
			}));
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

		_openDeleteConfirmModal(folderId) {
			const folder = this.state.folders.find((f) => f.id === folderId);
			if (!folder || !this.batchBackdrop || !this.batchModal) return;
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
			const title = document.createElement('h2');
			title.className = 'gc-folders__modalTitle';
			title.textContent = tr('foldersDeleteTitle', 'Delete "{name}"?', { name: folder.name });
			const xBtn = document.createElement('button');
			xBtn.type = 'button';
			xBtn.className = 'gc-folders__modalClose';
			xBtn.setAttribute('aria-label', tr('btnCancel', 'Cancel'));
			xBtn.appendChild(makeCloseIcon());
			xBtn.addEventListener('click', () => this._closeDeleteConfirmModal());
			head.append(title, xBtn);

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

		_openBatchModal(folder) {
			if (!this.batchBackdrop || !this.batchModal) return;
			this.deleteConfirmFolderId = '';
			this.batchModal.classList.remove('gc-folders__modal--confirm');
			this.batchFolderId = folder.id;
			this.batchSelected = new Set(folder.chats.map((c) => c.id));
			this.batchQuery = '';
			this._renderBatchModal(folder);
			this.batchBackdrop.classList.remove('gc-hidden');
		}

		_closeBatchModal() {
			this.batchFolderId = '';
			this.batchBackdrop?.classList.add('gc-hidden');
		}

		_renderBatchModal(folder) {
			if (!this.batchModal) return;
			const sidebar = document.querySelector?.(GC.DOM?.SIDE_NAV || 'aside#app-sidebar');
			const knownList = Array.isArray(this._getKnownChats()) ? this._getKnownChats() : [];
			const byId = new Map();
			for (const c of knownList) {
				if (c?.id) byId.set(c.id, { id: c.id, title: cleanTitle(c.title), href: `/c/${c.id}` });
			}
			const cur = this._getCurrentChat();
			if (cur?.id) byId.set(cur.id, { id: cur.id, title: cleanTitle(cur.title), href: `/c/${cur.id}` });
			for (const c of folder.chats) {
				if (!byId.has(c.id)) byId.set(c.id, c);
			}

			// Pair sidebar buttons with API conversation IDs when titles match.
			const sidebarTitles = new Set(readSidebarChatButtons(sidebar).map((b) => b.title));
			const candidates = [...byId.values()].sort((a, b) => {
				const aInSide = sidebarTitles.has(a.title) ? 1 : 0;
				const bInSide = sidebarTitles.has(b.title) ? 1 : 0;
				return bInSide - aInSide;
			});

			const head = document.createElement('div');
			head.className = 'gc-folders__modalHead';
			const title = document.createElement('h2');
			title.className = 'gc-folders__modalTitle';
			title.textContent = tr('foldersBatchTitle', 'Archive chats to "{name}"', { name: folder.name });
			const xBtn = document.createElement('button');
			xBtn.type = 'button';
			xBtn.className = 'gc-folders__modalClose';
			xBtn.setAttribute('aria-label', tr('btnCancel', 'Cancel'));
			xBtn.appendChild(makeCloseIcon());
			xBtn.addEventListener('click', () => this._closeBatchModal());
			head.append(title, xBtn);

			const search = document.createElement('input');
			search.type = 'search';
			search.className = 'gc-folders__modalSearch';
			search.placeholder = tr('foldersBatchSearch', 'Search sidebar chats\u2026');
			search.value = this.batchQuery;

			const listEl = document.createElement('div');
			listEl.className = 'gc-folders__modalList';

			const applyBtn = document.createElement('button');
			applyBtn.type = 'button';
			applyBtn.className = 'gc-folders__modalBtn gc-folders__modalBtn--primary';
			const syncApply = () => {
				applyBtn.textContent = tr('foldersBatchApply', 'Save ({count})', { count: this.batchSelected.size });
			};

			const paintList = () => {
				const q = this.batchQuery.trim().toLowerCase();
				const filtered = q ? candidates.filter((c) => c.title.toLowerCase().includes(q)) : candidates;
				if (filtered.length === 0) {
					const empty = document.createElement('div');
					empty.className = 'gc-folders__modalEmpty';
					empty.textContent = tr('foldersBatchEmpty', 'No sidebar chats found yet. Expand "Chats" in the left sidebar first.');
					listEl.replaceChildren(empty);
					return;
				}
				listEl.replaceChildren(...filtered.map((c) => {
					const row = document.createElement('label');
					row.className = 'gc-folders__checkRow';
					const cb = document.createElement('input');
					cb.type = 'checkbox';
					cb.className = 'gc-folders__checkBox';
					cb.checked = this.batchSelected.has(c.id);
					cb.addEventListener('change', () => {
						if (cb.checked) this.batchSelected.add(c.id);
						else this.batchSelected.delete(c.id);
						syncApply();
					});
					const txt = document.createElement('span');
					txt.className = 'gc-folders__checkText';
					txt.textContent = c.title;
					row.append(cb, txt);
					return row;
				}));
			};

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
				const nextChats = [];
				const existingMap = new Map(folder.chats.map((c) => [c.id, c]));
				for (const id of this.batchSelected) {
					const meta = byId.get(id) || existingMap.get(id);
					if (!meta) continue;
					nextChats.push({
						id: meta.id,
						title: cleanTitle(meta.title),
						href: `/c/${meta.id}`,
						addedAt: existingMap.get(id)?.addedAt || Date.now()
					});
				}
				folder.chats = nextChats;
				folder.expanded = true;
				this._persist();
				this._closeBatchModal();
				this._render();
			});

			syncApply();
			paintList();
			footer.append(cancelBtn, applyBtn);
			this.batchModal.replaceChildren(head, search, listEl, footer);
		}
	}

	GC.folders = { OrbitFolders, extractChatFromHref, findProjectsSectionButton, findChatsSectionButton, readSidebarChatButtons };
})();
