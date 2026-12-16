(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const SVG_NS = 'http://www.w3.org/2000/svg';
	const PLACEHOLDER_RE = /\{\{([^}\r\n]{0,40})\}\}/;

	const tr = (key, fallback, vars) => {
		if (typeof GC.t === 'function') return GC.t(key, vars);
		let out = fallback;
		if (vars && typeof vars === 'object') {
			for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v ?? ''));
		}
		return out;
	};

	function svgIcon(className, size, shapes, strokeWidth = 1.7) {
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('class', className);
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

	const makeSparkleIcon = () => svgIcon('gc-snippets__sparkle', 13, [
		['path', { d: 'M12 3l2 5.2L19.2 10 14 12l-2 5.2L10 12 4.8 10 10 8.2z' }]
	], 1.75);

	const makePinIcon = () => svgIcon('gc-snippets__actIco', 13, [
		['path', { d: 'M9 4h6l-1 5 3 3H7l3-3z' }],
		['path', { d: 'M12 12v8' }]
	], 1.65);

	const makeEditIcon = () => svgIcon('gc-snippets__actIco', 13, [
		['path', { d: 'M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z' }]
	], 1.65);

	const makeTrashIcon = () => svgIcon('gc-snippets__actIco', 13, [
		['path', { d: 'M4 7h16' }],
		['path', { d: 'M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }],
		['path', { d: 'M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12' }]
	], 1.65);

	function generateSnippetId() {
		return `snp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	}

	function findComposerEditor() {
		const host = GC.DOM?.CHAT_INPUT ? document.querySelector?.(GC.DOM.CHAT_INPUT) : null;
		if (!host) return null;
		return (typeof host.querySelector === 'function' && host.querySelector('[contenteditable="true"], textarea')) || host;
	}

	function readEditorText(editor) {
		if (!editor) return '';
		const tag = String(editor.tagName || '').toUpperCase();
		if (tag === 'TEXTAREA' || tag === 'INPUT') return String(editor.value || '');
		return String(editor.textContent || '');
	}

	/**
	 * Resolve `{{}}` or `{{hint}}` placeholder inside a template:
	 * - `{{}}` -> removed, cursor placed at that exact offset (selStart === selEnd)
	 * - `{{hint}}` -> braces removed leaving `hint`, automatically selected so typing replaces it
	 */
	function resolveTemplateCursor(rawBody) {
		const body = String(rawBody || '');
		const match = PLACEHOLDER_RE.exec(body);
		if (!match) {
			return { text: body, selStart: body.length, selEnd: body.length };
		}
		const hint = match[1] || '';
		const start = match.index;
		const text = body.slice(0, start) + hint + body.slice(start + match[0].length);
		return { text, selStart: start, selEnd: start + hint.length };
	}

	function setContentEditableSelection(root, startOffset, endOffset) {
		if (!root || typeof window.getSelection !== 'function' || typeof document.createRange !== 'function') return false;
		try {
			const walker = typeof document.createTreeWalker === 'function'
				? document.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */)
				: null;
			const textNodes = [];
			if (walker) {
				let cur = walker.nextNode();
				while (cur) {
					textNodes.push(cur);
					cur = walker.nextNode();
				}
			} else if (root.firstChild) {
				textNodes.push(root.firstChild);
			}
			if (textNodes.length === 0) return false;

			const locate = (offset) => {
				let remain = offset;
				for (const node of textNodes) {
					const len = (node.nodeValue || '').length;
					if (remain <= len) return { node, offset: remain };
					remain -= len;
				}
				const last = textNodes[textNodes.length - 1];
				return { node: last, offset: (last.nodeValue || '').length };
			};

			const a = locate(startOffset);
			const b = locate(endOffset);
			const range = document.createRange();
			range.setStart(a.node, a.offset);
			range.setEnd(b.node, b.offset);
			const sel = window.getSelection();
			sel.removeAllRanges();
			sel.addRange(range);
			return true;
		} catch {
			return false;
		}
	}

	function makeInputEvent() {
		return typeof globalThis.Event === 'function'
			? new globalThis.Event('input', { bubbles: true })
			: { type: 'input', bubbles: true };
	}

	function insertSnippetIntoComposer(editor, rawBody, { stripLeadingSlash = false } = {}) {
		if (!editor) return null;
		const resolved = resolveTemplateCursor(rawBody);
		try {
			editor.focus?.();
		} catch {
			// Ignore focus errors in minimal environments.
		}

		const tag = String(editor.tagName || '').toUpperCase();
		if (tag === 'TEXTAREA' || tag === 'INPUT') {
			let curVal = String(editor.value || '');
			if (stripLeadingSlash && curVal.trim() === '/') curVal = '';
			const start = typeof editor.selectionStart === 'number' ? Math.min(editor.selectionStart, curVal.length) : curVal.length;
			const end = typeof editor.selectionEnd === 'number' ? Math.min(editor.selectionEnd, curVal.length) : start;
			editor.value = curVal.slice(0, start) + resolved.text + curVal.slice(end);
			const nextStart = start + resolved.selStart;
			const nextEnd = start + resolved.selEnd;
			if (typeof editor.setSelectionRange === 'function') {
				editor.setSelectionRange(nextStart, nextEnd);
			}
			editor.dispatchEvent?.(makeInputEvent());
			return { ...resolved, start: nextStart, end: nextEnd };
		}

		const existing = String(editor.textContent || '');
		if (stripLeadingSlash && existing.trim().startsWith('/')) {
			let replacedViaExec = false;
			if (typeof document.execCommand === 'function') {
				try {
					if (typeof document.createRange === 'function' && typeof window.getSelection === 'function') {
						const range = document.createRange();
						range.selectNodeContents(editor);
						const sel = window.getSelection();
						sel.removeAllRanges();
						sel.addRange(range);
					}
					replacedViaExec = Boolean(document.execCommand('insertText', false, resolved.text));
				} catch {
					replacedViaExec = false;
				}
			}
			if (!replacedViaExec) {
				editor.textContent = resolved.text;
				setContentEditableSelection(editor, resolved.selStart, resolved.selEnd);
				editor.dispatchEvent?.(makeInputEvent());
			} else if (resolved.selStart < resolved.text.length || resolved.selEnd < resolved.text.length) {
				setContentEditableSelection(editor, resolved.selStart, resolved.selEnd);
			}
			return { ...resolved, start: resolved.selStart, end: resolved.selEnd };
		}

		let insertedViaExec = false;
		if (typeof document.execCommand === 'function') {
			try {
				insertedViaExec = Boolean(document.execCommand('insertText', false, resolved.text));
			} catch {
				insertedViaExec = false;
			}
		}

		if (!insertedViaExec) {
			const baseLen = existing.length;
			editor.textContent = existing + resolved.text;
			setContentEditableSelection(editor, baseLen + resolved.selStart, baseLen + resolved.selEnd);
			editor.dispatchEvent?.(makeInputEvent());
			return { ...resolved, start: baseLen + resolved.selStart, end: baseLen + resolved.selEnd };
		}

		// Position cursor/selection inside the newly inserted text when a placeholder existed.
		if (resolved.selStart < resolved.text.length || resolved.selEnd < resolved.text.length) {
			const full = String(editor.textContent || '');
			const idx = full.lastIndexOf(resolved.text);
			if (idx >= 0) {
				setContentEditableSelection(editor, idx + resolved.selStart, idx + resolved.selEnd);
			}
		}
		return resolved;
	}

	function parseTagsInput(raw) {
		const out = [];
		const seen = new Set();
		for (const part of String(raw || '').split(/[,，\n]/)) {
			const clean = part.replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 24);
			const low = clean.toLowerCase();
			if (!clean || seen.has(low)) continue;
			seen.add(low);
			out.push(clean);
			if (out.length >= 8) break;
		}
		return out;
	}

	class OrbitSnippets {
		constructor({ onDraftChange, getFolders, getActiveFolderIds, getAccountBucket, mountTrigger } = {}) {
			this._onDraftChange = typeof onDraftChange === 'function' ? onDraftChange : null;
			this._getFolders = typeof getFolders === 'function' ? getFolders : () => [];
			this._getActiveFolderIds = typeof getActiveFolderIds === 'function' ? getActiveFolderIds : () => new Set();
			this._getAccountBucket = typeof getAccountBucket === 'function' ? getAccountBucket : () => 'default';
			this._mountTrigger = typeof mountTrigger === 'function' ? mountTrigger : null;

			this.enabled = true;
			this.items = [];
			this.isOpen = false;
			this.openedViaSlash = false;
			this.view = 'list'; // 'list' | 'form'
			this.editingId = '';
			this.searchQuery = '';
			this.activeTag = '';
			this.selectedIndex = 0;

			this.pillBtn = null;
			this._pillLabel = null;
			this.panel = null;
			this._initialized = false;
		}

		initialize() {
			if (this._initialized) return;
			this._initialized = true;

			this.pillBtn = document.createElement('button');
			this.pillBtn.type = 'button';
			this.pillBtn.className = 'gc-snippetsPill';
			this.pillBtn.setAttribute('aria-haspopup', 'dialog');
			this.pillBtn.setAttribute('aria-expanded', 'false');
			this.pillBtn.title = tr('snippetsPillTip', 'Open prompt library (or type / in an empty box)');
			this._pillLabel = document.createElement('span');
			this._pillLabel.className = 'gc-snippetsPill__label';
			this._pillLabel.textContent = tr('snippetsPillLabel', 'Prompts');
			this.pillBtn.append(makeSparkleIcon(), this._pillLabel);
			this.pillBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				if (this.isOpen) this.close();
				else this.open({ viaSlash: false });
			});

			this.panel = document.createElement('div');
			this.panel.className = 'gc-snippets__panel gc-hidden';
			this.panel.setAttribute('role', 'dialog');
			this.panel.setAttribute('aria-label', tr('snippetsPillLabel', 'Prompts'));
			this.panel.addEventListener('click', (e) => e.stopPropagation());
			document.body?.appendChild(this.panel);

			document.addEventListener('click', () => {
				if (this.isOpen) this.close();
			});

			document.addEventListener('keydown', (e) => this._handleKeydown(e), true);
			document.addEventListener('input', (e) => this._handleComposerInput(e), true);
			window.addEventListener('resize', () => {
				if (this.isOpen) this._positionPanel();
			}, { passive: true });

			this.reloadFromStorage();
			this._syncTrigger();
		}

		async reloadFromStorage() {
			const key = GC.SNIPPETS_KEY;
			if (!key || typeof GC.storageGet !== 'function') return;
			const stored = (await GC.storageGet(key))?.[key];
			const clean = typeof GC.sanitizeSnippetsStore === 'function'
				? GC.sanitizeSnippetsStore(stored)
				: { items: [] };
			this.items = clean.items;
			if (this.isOpen) this._renderPanel();
		}

		applySettings(settings) {
			this.enabled = settings?.snippetLibrary !== false;
			if (!this.enabled) {
				this.close();
			}
			this._syncTrigger();
		}

		refreshLocale() {
			if (this._pillLabel) this._pillLabel.textContent = tr('snippetsPillLabel', 'Prompts');
			if (this.pillBtn) this.pillBtn.title = tr('snippetsPillTip', 'Open prompt library (or type / in an empty box)');
			this.panel?.setAttribute('aria-label', tr('snippetsPillLabel', 'Prompts'));
			if (this.isOpen) this._renderPanel();
		}

		notifyFoldersChanged() {
			if (this.isOpen) this._renderPanel();
		}

		_syncTrigger() {
			if (!this._mountTrigger) return;
			this._mountTrigger(this.enabled ? this.pillBtn : null);
		}

		_persist() {
			const storage = GC.getStorage?.();
			const key = GC.SNIPPETS_KEY;
			if (!storage || !key) return;
			try {
				Promise.resolve(storage.set({ [key]: { items: this.items } })).catch(() => {});
			} catch {
				// Ignore storage errors.
			}
		}

		_allTags() {
			const map = new Map();
			for (const item of this.items) {
				for (const tag of item.tags || []) {
					const low = tag.toLowerCase();
					if (!map.has(low)) map.set(low, tag);
				}
			}
			return [...map.values()];
		}

		_bucketKey() {
			const k = this._getAccountBucket?.();
			return typeof k === 'string' && k ? k : 'default';
		}

		_folderIdOf(item) {
			return typeof GC.getSnippetFolderId === 'function'
				? GC.getSnippetFolderId(item, this._bucketKey())
				: (item?.folderId || '');
		}

		_filteredItems() {
			const activeFolders = this._getActiveFolderIds();
			const q = this.searchQuery.trim().toLowerCase();
			const tagFilter = this.activeTag.toLowerCase();

			const list = this.items.filter((item) => {
				if (tagFilter && !(item.tags || []).some((t) => t.toLowerCase() === tagFilter)) return false;
				if (!q) return true;
				const hay = `${item.title} ${item.body} ${(item.tags || []).join(' ')}`.toLowerCase();
				return hay.includes(q);
			});

			return list.sort((a, b) => {
				const aPin = a.pinned ? 1 : 0;
				const bPin = b.pinned ? 1 : 0;
				if (aPin !== bPin) return bPin - aPin;
				const aFid = this._folderIdOf(a);
				const bFid = this._folderIdOf(b);
				const aFolder = aFid && activeFolders.has(aFid) ? 1 : 0;
				const bFolder = bFid && activeFolders.has(bFid) ? 1 : 0;
				if (aFolder !== bFolder) return bFolder - aFolder;
				return (b.updatedAt || 0) - (a.updatedAt || 0);
			});
		}

		saveSnippet({ id = '', title, body, tags = [], folderId = '', pinned = false }) {
			const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
			const cleanBody = String(body || '').slice(0, 16000);
			if (!cleanTitle || !cleanBody.trim()) return null;
			const cleanTags = Array.isArray(tags) ? tags : parseTagsInput(tags);
			const now = Date.now();
			const bucket = this._bucketKey();

			if (id) {
				const existing = this.items.find((it) => it.id === id);
				if (existing) {
					existing.title = cleanTitle;
					existing.body = cleanBody;
					existing.tags = cleanTags;
					if (typeof GC.setSnippetFolderId === 'function') GC.setSnippetFolderId(existing, bucket, folderId);
					else existing.folderId = String(folderId || '');
					existing.pinned = Boolean(pinned);
					existing.updatedAt = now;
					this._persist();
					return existing;
				}
			}

			const created = {
				id: generateSnippetId(),
				title: cleanTitle,
				body: cleanBody,
				tags: cleanTags,
				folderId: '',
				pinned: Boolean(pinned),
				updatedAt: now
			};
			if (typeof GC.setSnippetFolderId === 'function') GC.setSnippetFolderId(created, bucket, folderId);
			else created.folderId = String(folderId || '');
			this.items.unshift(created);
			this._persist();
			return created;
		}

		deleteSnippet(id) {
			const idx = this.items.findIndex((it) => it.id === id);
			if (idx < 0) return false;
			this.items.splice(idx, 1);
			this._persist();
			return true;
		}

		togglePinSnippet(id) {
			const item = this.items.find((it) => it.id === id);
			if (!item) return false;
			item.pinned = !item.pinned;
			item.updatedAt = Date.now();
			this._persist();
			return true;
		}

		open({ viaSlash = false } = {}) {
			if (!this.enabled || !this.panel) return;
			if (!this.panel.parentElement && document.body) document.body.appendChild(this.panel);
			this.isOpen = true;
			this.openedViaSlash = viaSlash;
			this.view = 'list';
			this.editingId = '';
			this.searchQuery = '';
			this.selectedIndex = 0;
			this.pillBtn?.setAttribute('aria-expanded', 'true');
			this._renderPanel();
			this.panel.classList.remove('gc-hidden');
			this._positionPanel();
			if (!viaSlash) {
				const searchEl = this.panel.querySelector?.('.gc-snippets__search');
				searchEl?.focus?.();
			}
		}

		close({ refocusEditor = false } = {}) {
			if (!this.isOpen) return;
			this.isOpen = false;
			this.openedViaSlash = false;
			this.view = 'list';
			this.editingId = '';
			this.pillBtn?.setAttribute('aria-expanded', 'false');
			this.panel?.classList.add('gc-hidden');
			if (refocusEditor) findComposerEditor()?.focus?.();
		}

		_applyItem(item) {
			if (!item) return;
			const editor = findComposerEditor();
			const viaSlash = this.openedViaSlash;
			this.close();
			if (editor) {
				insertSnippetIntoComposer(editor, item.body, { stripLeadingSlash: viaSlash });
				this._onDraftChange?.();
			}
		}

		_handleComposerInput(e) {
			if (!this.enabled) return;
			const target = e?.target;
			const el = target?.closest ? target : target?.parentElement;
			if (!GC.DOM?.CHAT_INPUT || !el?.closest?.(GC.DOM.CHAT_INPUT)) return;
			const editor = findComposerEditor();
			if (!editor) return;
			const text = readEditorText(editor);
			if (text === '/') {
				if (!this.isOpen) this.open({ viaSlash: true });
			} else if (this.isOpen && this.openedViaSlash) {
				if (!text.startsWith('/')) {
					this.close();
				} else {
					this.searchQuery = text.slice(1);
					this.selectedIndex = 0;
					this._renderListBody();
				}
			}
		}

		_handleKeydown(e) {
			if (!this.enabled || !e) return;
			if (e.isComposing || e.keyCode === 229) return;

			if (!this.isOpen) {
				// Fast trigger on empty composer when typing `/`.
				if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
					const target = e.target;
					const el = target?.closest ? target : target?.parentElement;
					if (GC.DOM?.CHAT_INPUT && el?.closest?.(GC.DOM.CHAT_INPUT)) {
						const editor = findComposerEditor();
						if (editor && readEditorText(editor).trim() === '') {
							setTimeout(() => {
								if (this.enabled && !this.isOpen && readEditorText(editor).trim() === '/') {
									this.open({ viaSlash: true });
								}
							}, 0);
						}
					}
				}
				return;
			}

			if (e.key === 'Escape') {
				e.preventDefault?.();
				e.stopImmediatePropagation?.();
				if (this.view === 'form') {
					this.view = 'list';
					this.editingId = '';
					this._renderPanel();
				} else {
					this.close({ refocusEditor: true });
				}
				return;
			}

			if (this.view !== 'list') return;

			const visible = this._filteredItems();
			if (visible.length === 0) return;

			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault?.();
				e.stopImmediatePropagation?.();
				this.selectedIndex = (this.selectedIndex + (e.key === 'ArrowDown' ? 1 : visible.length - 1)) % visible.length;
				this._highlightSelected();
			} else if (e.key === 'Enter' && !e.shiftKey) {
				e.preventDefault?.();
				e.stopImmediatePropagation?.();
				const chosen = visible[Math.max(0, Math.min(this.selectedIndex, visible.length - 1))];
				if (chosen) this._applyItem(chosen);
			}
		}

		_positionPanel() {
			if (!this.panel) return;
			const anchor = (GC.DOM?.INPUT_AREA && document.querySelector?.(GC.DOM.INPUT_AREA))
				|| (GC.DOM?.INPUT_CONTAINER && document.querySelector?.(GC.DOM.INPUT_CONTAINER))
				|| findComposerEditor()?.closest?.('form')
				|| this.pillBtn;
			if (!anchor || typeof anchor.getBoundingClientRect !== 'function') return;
			const a = anchor.getBoundingClientRect();
			const p = typeof this.panel.getBoundingClientRect === 'function'
				? this.panel.getBoundingClientRect()
				: { width: 380, height: 320 };
			const vw = window.innerWidth || 1280;
			const w = p.width > 0 ? p.width : 380;
			const h = p.height > 0 ? p.height : 320;
			const left = Math.max(12, Math.min(a.left, vw - w - 12));
			const top = Math.max(12, a.top - h - 10);
			this.panel.style.left = `${Math.round(left)}px`;
			this.panel.style.top = `${Math.round(top)}px`;
		}

		_highlightSelected() {
			const rows = this.panel?.querySelectorAll?.('.gc-snippets__item') || [];
			for (let i = 0; i < rows.length; i++) {
				rows[i].classList.toggle('gc-snippets__item--selected', i === this.selectedIndex);
			}
		}

		_renderPanel() {
			if (!this.panel) return;
			if (this.view === 'form') {
				this._renderFormView();
				this._positionPanel();
				return;
			}

			const head = document.createElement('div');
			head.className = 'gc-snippets__head';
			const search = document.createElement('input');
			search.type = 'search';
			search.className = 'gc-snippets__search';
			search.placeholder = tr('snippetsSearchPlaceholder', 'Search prompts or #tags\u2026');
			search.value = this.searchQuery;
			search.addEventListener('input', () => {
				this.searchQuery = search.value;
				this.selectedIndex = 0;
				this._renderListBody();
			});

			const newBtn = document.createElement('button');
			newBtn.type = 'button';
			newBtn.className = 'gc-snippets__newBtn';
			newBtn.textContent = `+ ${tr('snippetsNewBtn', 'New')}`;
			newBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				this.view = 'form';
				this.editingId = '';
				this._renderPanel();
			});
			head.append(search, newBtn);

			const tagsBar = document.createElement('div');
			tagsBar.className = 'gc-snippets__tags';
			const allTags = this._allTags();
			if (allTags.length > 0) {
				const addChip = (label, value) => {
					const chip = document.createElement('button');
					chip.type = 'button';
					chip.className = `gc-snippets__tagChip${this.activeTag.toLowerCase() === value.toLowerCase() ? ' gc-snippets__tagChip--active' : ''}`;
					chip.textContent = label;
					chip.addEventListener('click', (e) => {
						e.stopPropagation();
						this.activeTag = value;
						this.selectedIndex = 0;
						this._renderPanel();
					});
					tagsBar.appendChild(chip);
				};
				addChip(tr('snippetsAllTag', 'All'), '');
				for (const tag of allTags) addChip(`#${tag}`, tag);
			} else {
				tagsBar.classList.add('gc-hidden');
			}

			const listEl = document.createElement('div');
			listEl.className = 'gc-snippets__list';
			this._listEl = listEl;

			this.panel.replaceChildren(head, tagsBar, listEl);
			this._renderListBody();
			this._positionPanel();
		}

		_renderListBody() {
			if (!this._listEl) return;
			const visible = this._filteredItems();
			if (visible.length === 0) {
				const empty = document.createElement('div');
				empty.className = 'gc-snippets__empty';
				empty.textContent = this.items.length === 0
					? tr('snippetsEmpty', 'No saved prompts yet. Click New to create one.')
					: tr('snippetsNoMatch', 'No matching prompts.');
				this._listEl.replaceChildren(empty);
				return;
			}

			this.selectedIndex = Math.max(0, Math.min(this.selectedIndex, visible.length - 1));
			const activeFolders = this._getActiveFolderIds();
			const foldersById = new Map(this._getFolders().map((f) => [f.id, f.name]));

			const rows = visible.map((item, idx) => {
				const row = document.createElement('div');
				row.className = `gc-snippets__item${idx === this.selectedIndex ? ' gc-snippets__item--selected' : ''}`;
				row.dataset.snippetId = item.id;

				const main = document.createElement('button');
				main.type = 'button';
				main.className = 'gc-snippets__itemMain';
				const topLine = document.createElement('div');
				topLine.className = 'gc-snippets__itemTop';

				const titleSpan = document.createElement('span');
				titleSpan.className = 'gc-snippets__itemTitle';
				titleSpan.textContent = item.title;
				topLine.appendChild(titleSpan);

				const itemFolderId = this._folderIdOf(item);
				if (itemFolderId && activeFolders.has(itemFolderId)) {
					const badge = document.createElement('span');
					badge.className = 'gc-snippets__badge gc-snippets__badge--folder';
					badge.textContent = foldersById.get(itemFolderId) || tr('snippetsFolderBadge', 'Folder');
					topLine.appendChild(badge);
				}

				const preview = document.createElement('div');
				preview.className = 'gc-snippets__itemPreview';
				preview.textContent = item.body.replace(/\s+/g, ' ').trim().slice(0, 100);

				main.append(topLine, preview);
				main.addEventListener('click', (e) => {
					e.stopPropagation();
					this._applyItem(item);
				});
				main.addEventListener('mouseenter', () => {
					this.selectedIndex = idx;
					this._highlightSelected();
				});

				const actions = document.createElement('div');
				actions.className = 'gc-snippets__itemActions';

				const pinBtn = document.createElement('button');
				pinBtn.type = 'button';
				pinBtn.className = `gc-snippets__actBtn${item.pinned ? ' gc-snippets__actBtn--on' : ''}`;
				pinBtn.setAttribute('aria-label', tr('snippetsPinAria', 'Pin'));
				pinBtn.appendChild(makePinIcon());
				pinBtn.addEventListener('click', (e) => {
					e.stopPropagation();
					this.togglePinSnippet(item.id);
					this._renderPanel();
				});

				const editBtn = document.createElement('button');
				editBtn.type = 'button';
				editBtn.className = 'gc-snippets__actBtn';
				editBtn.setAttribute('aria-label', tr('snippetsEditAria', 'Edit'));
				editBtn.appendChild(makeEditIcon());
				editBtn.addEventListener('click', (e) => {
					e.stopPropagation();
					this.view = 'form';
					this.editingId = item.id;
					this._renderPanel();
				});

				const delBtn = document.createElement('button');
				delBtn.type = 'button';
				delBtn.className = 'gc-snippets__actBtn gc-snippets__actBtn--danger';
				delBtn.setAttribute('aria-label', tr('snippetsDeleteAria', 'Delete'));
				delBtn.appendChild(makeTrashIcon());
				delBtn.addEventListener('click', (e) => {
					e.stopPropagation();
					this.deleteSnippet(item.id);
					this._renderPanel();
				});

				actions.append(pinBtn, editBtn, delBtn);
				row.append(main, actions);
				return row;
			});

			this._listEl.replaceChildren(...rows);
		}

		_renderFormView() {
			const existing = this.editingId ? this.items.find((it) => it.id === this.editingId) : null;
			const form = document.createElement('form');
			form.className = 'gc-snippets__form';

			const head = document.createElement('div');
			head.className = 'gc-snippets__formHead';
			const heading = document.createElement('span');
			heading.className = 'gc-snippets__formTitle';
			heading.textContent = existing
				? tr('snippetsFormTitleEdit', 'Edit prompt')
				: tr('snippetsFormTitleNew', 'New prompt');
			const backBtn = document.createElement('button');
			backBtn.type = 'button';
			backBtn.className = 'gc-snippets__backBtn';
			backBtn.textContent = tr('snippetsBackBtn', 'Back');
			backBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				this.view = 'list';
				this.editingId = '';
				this._renderPanel();
			});
			head.append(heading, backBtn);

			const titleInput = document.createElement('input');
			titleInput.type = 'text';
			titleInput.className = 'gc-snippets__input';
			titleInput.maxLength = 80;
			titleInput.placeholder = tr('snippetsFieldTitle', 'Title');
			titleInput.value = existing?.title || '';

			const tagsInput = document.createElement('input');
			tagsInput.type = 'text';
			tagsInput.className = 'gc-snippets__input';
			tagsInput.placeholder = tr('snippetsFieldTags', 'Tags (comma-separated)');
			tagsInput.value = (existing?.tags || []).join(', ');

			const metaRow = document.createElement('div');
			metaRow.className = 'gc-snippets__metaRow';

			const folderSelect = document.createElement('select');
			folderSelect.className = 'gc-snippets__select';
			folderSelect.setAttribute('aria-label', tr('snippetsFieldFolder', 'Link to folder (optional)'));
			const noneOpt = document.createElement('option');
			noneOpt.value = '';
			noneOpt.textContent = `${tr('snippetsFieldFolder', 'Link to folder (optional)')}: ${tr('snippetsFieldFolderNone', 'None')}`;
			folderSelect.appendChild(noneOpt);
			for (const f of this._getFolders()) {
				const opt = document.createElement('option');
				opt.value = f.id;
				opt.textContent = f.name;
				if (existing && this._folderIdOf(existing) === f.id) opt.selected = true;
				folderSelect.appendChild(opt);
			}

			const pinLabel = document.createElement('label');
			pinLabel.className = 'gc-snippets__pinCheck';
			const pinCb = document.createElement('input');
			pinCb.type = 'checkbox';
			pinCb.checked = existing?.pinned === true;
			const pinText = document.createElement('span');
			pinText.textContent = tr('snippetsFieldPinned', 'Pin to top');
			pinLabel.append(pinCb, pinText);

			metaRow.append(folderSelect, pinLabel);

			const bodyArea = document.createElement('textarea');
			bodyArea.className = 'gc-snippets__textarea';
			bodyArea.rows = 4;
			bodyArea.maxLength = 16000;
			bodyArea.placeholder = tr('snippetsFieldBody', 'Content (use {{}} or {{hint}} for cursor position)');
			bodyArea.value = existing?.body || '';

			const foot = document.createElement('div');
			foot.className = 'gc-snippets__formFoot';
			const saveBtn = document.createElement('button');
			saveBtn.type = 'submit';
			saveBtn.className = 'gc-snippets__saveBtn';
			saveBtn.textContent = tr('snippetsSaveBtn', 'Save');
			foot.appendChild(saveBtn);

			form.addEventListener('submit', (e) => {
				e.preventDefault();
				e.stopPropagation();
				const saved = this.saveSnippet({
					id: existing?.id || '',
					title: titleInput.value,
					body: bodyArea.value,
					tags: parseTagsInput(tagsInput.value),
					folderId: folderSelect.value,
					pinned: pinCb.checked
				});
				if (!saved) return;
				this.view = 'list';
				this.editingId = '';
				this._renderPanel();
			});

			form.append(head, titleInput, tagsInput, metaRow, bodyArea, foot);
			this.panel.replaceChildren(form);
			setTimeout(() => titleInput.focus?.(), 0);
		}
	}

	GC.snippets = { OrbitSnippets, resolveTemplateCursor, parseTagsInput };
})();
