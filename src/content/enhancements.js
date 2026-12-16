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

	const SHIFT_PASTE_BYPASS_MS = 800;
	const IME_GRACE_MS = 40;
	const TOAST_TTL_MS = 6500;
	const PROMPT_TOAST_TTL_MS = 9500;
	const PASTE_PROMPT_THRESHOLD = 5000;

	const ATTACHMENT_CHIP_SELECTOR = 'uploader-file-preview, file-preview, [data-test-id*="file-preview"], [data-test-id*="attachment"], .file-preview-container, .attachment-preview, .xap-file-preview';
	const IMAGE_MIME_RE = /^image\//i;
	const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif|svg)$/i;
	const RICH_DOC_MIME_RE = /(?:^application\/pdf$|officedocument|msword|ms-excel|ms-powerpoint|opendocument|application\/rtf|application\/epub)/i;
	const RICH_DOC_EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|epub)$/i;
	const TEXT_CODE_MIME_RE = /(?:^text\/|json|xml|yaml|yml|javascript|typescript|ecmascript|csv|sql|x-sh|x-python)/i;
	const TEXT_CODE_EXT_RE = /\.(txt|md|markdown|csv|tsv|json|ya?ml|toml|ini|cfg|conf|env|log|xml|html?|css|scss|less|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cs|php|sh|bash|zsh|ps1|sql|graphql|vue|svelte)$/i;
	const MAX_EXACT_TEXT_FILE_BYTES = 5 * 1024 * 1024;
	// Never fall back to a bare `button` selector — attachment chips often place a preview button before remove.
	const REMOVE_ATTACHMENT_SELECTOR = 'button[aria-label*="Remove" i], button[aria-label*="Delete" i], button[aria-label*="Close" i], button[aria-label*="Cancel" i], button[data-test-id*="remove" i], button[data-test-id*="delete" i], button[aria-label*="\u79fb\u9664"], button[aria-label*="\u5220\u9664"], button[aria-label*="\u5173\u95ed"], button[aria-label*="\u53d6\u6d88"]';
	const OVERLAY_MENU_SELECTOR = 'gem-menu[data-visible="true"], .cdk-overlay-pane [role="menu"], .cdk-overlay-pane [role="listbox"], [role="menu"][data-open], [role="listbox"]:not([hidden]), .gc-snippets__panel:not(.gc-hidden)';

	const formatCompactChars = (n) => {
		const num = Number(n) || 0;
		if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}K`;
		return String(num);
	};

	const buildPastedFilename = () => {
		const now = new Date();
		const pad = (v) => String(v).padStart(2, '0');
		return `pasted-text-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.txt`;
	};

	const findComposerEditor = (startEl) => {
		const host = startEl?.closest?.(GC.DOM.CHAT_INPUT) || document.querySelector(GC.DOM.CHAT_INPUT);
		if (!host) return null;
		return (typeof host.querySelector === 'function' && host.querySelector('[contenteditable="true"], textarea')) || host;
	};

	const makeSimpleEvent = (type) => (typeof globalThis.Event === 'function'
		? new globalThis.Event(type, { bubbles: true })
		: { type, bubbles: true });

	const isOverlayMenuOpen = () => {
		if (typeof document.querySelectorAll !== 'function') return false;
		try {
			const nodes = document.querySelectorAll(OVERLAY_MENU_SELECTOR);
			for (const el of nodes) {
				if (!el || el.hidden || el.getAttribute?.('aria-hidden') === 'true') continue;
				if (typeof el.getBoundingClientRect === 'function') {
					const rect = el.getBoundingClientRect();
					if (rect.width <= 0 || rect.height <= 0) continue;
				}
				return true;
			}
		} catch {
			// Ignore selector errors in minimal harnesses.
		}
		return false;
	};

	const insertTextIntoComposer = (editor, text) => {
		if (!editor || typeof text !== 'string' || !text.length) return false;
		try {
			editor.focus?.();
		} catch {
			// Ignore focus errors in minimal environments.
		}
		const tag = String(editor.tagName || '').toUpperCase();
		if (tag === 'TEXTAREA' || tag === 'INPUT') {
			const start = typeof editor.selectionStart === 'number' ? editor.selectionStart : (editor.value || '').length;
			const end = typeof editor.selectionEnd === 'number' ? editor.selectionEnd : start;
			const val = String(editor.value || '');
			editor.value = val.slice(0, start) + text + val.slice(end);
			if (typeof editor.setSelectionRange === 'function') {
				editor.setSelectionRange(start + text.length, start + text.length);
			}
			editor.dispatchEvent?.(makeSimpleEvent('input'));
			return true;
		}
		if (typeof document.execCommand === 'function') {
			try {
				if (document.execCommand('insertText', false, text)) return true;
			} catch {
				// Fall through to Range insertion.
			}
		}
		try {
			const sel = typeof window.getSelection === 'function' ? window.getSelection() : null;
			if (sel && sel.rangeCount > 0 && typeof document.createTextNode === 'function') {
				const range = sel.getRangeAt(0);
				range.deleteContents();
				const node = document.createTextNode(text);
				range.insertNode(node);
				range.setStartAfter(node);
				range.collapse(true);
				sel.removeAllRanges();
				sel.addRange(range);
				editor.dispatchEvent?.(makeSimpleEvent('input'));
				return true;
			}
		} catch {
			// Fall through to textContent append for headless harnesses.
		}
		editor.textContent = `${editor.textContent || ''}${text}`;
		editor.dispatchEvent?.(makeSimpleEvent('input'));
		return true;
	};

	const removeAttachedChipByName = (filename) => {
		if (!filename) return false;
		const root = document.querySelector(`${GC.DOM.INPUT_AREA}, ${GC.DOM.INPUT_CONTAINER}`)
			|| document.querySelector(GC.DOM.CHAT_INPUT)?.closest?.('form')
			|| document.body;
		if (!root || typeof root.querySelectorAll !== 'function') return false;
		const chips = Array.from(root.querySelectorAll(ATTACHMENT_CHIP_SELECTOR));
		for (let i = chips.length - 1; i >= 0; i--) {
			const chip = chips[i];
			if (String(chip.textContent || '').includes(filename)) {
				const btn = chip.querySelector?.(REMOVE_ATTACHMENT_SELECTOR);
				if (btn && typeof btn.click === 'function') {
					btn.click();
					return true;
				}
			}
		}
		return false;
	};

	class OrbitEnhancements {
		constructor({ onDraftChange, onEnablePasteAsFile } = {}) {
			this._onDraftChange = typeof onDraftChange === 'function' ? onDraftChange : null;
			this._onEnablePasteAsFile = typeof onEnablePasteAsFile === 'function' ? onEnablePasteAsFile : null;
			this._settings = {
				pasteAsFileThreshold: GC.normalizePasteThreshold ? GC.normalizePasteThreshold(GC.SETTINGS_DEFAULTS?.pasteAsFileThreshold) : 0,
				swapEnterToSend: false,
				wideMode: 'off'
			};
			this._pastePrompted = false;
			this._shiftPasteBypassUntil = 0;
			this._imeComposing = false;
			this._lastCompositionEnd = 0;
			this._syntheticEnterGuard = false;
			this._toastEl = null;
			this._toastTimer = null;
			this._started = false;
		}

		start() {
			if (this._started) return;
			this._started = true;
			this._onCompositionStart = () => { this._imeComposing = true; };
			this._onCompositionEnd = () => {
				this._imeComposing = false;
				this._lastCompositionEnd = Date.now();
			};
			this._onKeydown = (e) => this._handleKeydown(e);
			this._onPaste = (e) => this._handlePaste(e);
			this._onFileInputChange = (e) => {
				const tgt = e?.target;
				if (!tgt || String(tgt.tagName || '').toUpperCase() !== 'INPUT' || tgt.type !== 'file') return;
				if (tgt.files && tgt.files.length > 0) this._inspectUploadedFiles(tgt.files);
			};
			this._onDrop = (e) => {
				const files = e?.dataTransfer?.files;
				if (files && files.length > 0) this._inspectUploadedFiles(files);
			};

			document.addEventListener('compositionstart', this._onCompositionStart, true);
			document.addEventListener('compositionend', this._onCompositionEnd, true);
			document.addEventListener('keydown', this._onKeydown, true);
			document.addEventListener('paste', this._onPaste, true);
			document.addEventListener('change', this._onFileInputChange, true);
			document.addEventListener('drop', this._onDrop, true);

			if (GC.PASTE_PROMPTED_KEY && typeof GC.storageGet === 'function') {
				GC.storageGet(GC.PASTE_PROMPTED_KEY).then((items) => {
					if (items?.[GC.PASTE_PROMPTED_KEY] === true) this._pastePrompted = true;
				}).catch(() => {});
			}
		}

		applySettings(raw) {
			const merged = { ...GC.SETTINGS_DEFAULTS, ...(raw || {}) };
			this._settings = {
				pasteAsFileThreshold: GC.normalizePasteThreshold ? GC.normalizePasteThreshold(merged.pasteAsFileThreshold) : 0,
				swapEnterToSend: merged.swapEnterToSend === true,
				wideMode: GC.normalizeWideMode ? GC.normalizeWideMode(merged.wideMode) : 'off'
			};
			this._applyWideMode();
		}

		refreshLocale() {}

		tick() {}

		_applyWideMode() {
			const root = document.documentElement;
			if (!root?.dataset) return;
			if (this._settings.wideMode === 'off') delete root.dataset.gcWide;
			else root.dataset.gcWide = this._settings.wideMode;
		}

		_markPastePrompted() {
			this._pastePrompted = true;
			if (!GC.PASTE_PROMPTED_KEY) return;
			try {
				Promise.resolve(GC.getStorage?.()?.set({ [GC.PASTE_PROMPTED_KEY]: true })).catch(() => {});
			} catch {
				// Ignore storage errors.
			}
		}

		_handleKeydown(e) {
			if (!e || this._syntheticEnterGuard) return;
			const keyLower = String(e.key || '').toLowerCase();
			// Check both e.key and e.code because macOS Option+Shift+Cmd+V emits '√' instead of 'v'.
			const isVKey = keyLower === 'v' || e.code === 'KeyV';
			if (e.shiftKey && (e.ctrlKey || e.metaKey) && isVKey) {
				this._shiftPasteBypassUntil = Date.now() + SHIFT_PASTE_BYPASS_MS;
				return;
			}
			if (!this._settings.swapEnterToSend || e.key !== 'Enter') return;
			if (e.defaultPrevented) return;
			if (e.isComposing || e.keyCode === 229 || this._imeComposing || (Date.now() - this._lastCompositionEnd) < IME_GRACE_MS) {
				return;
			}
			const target = e.target;
			const el = target?.closest ? target : target?.parentElement;
			if (!GC.DOM.CHAT_INPUT || !el?.closest?.(GC.DOM.CHAT_INPUT)) return;
			if (isOverlayMenuOpen()) return;

			const editor = findComposerEditor(el);
			if (!editor) return;

			if ((e.ctrlKey || e.metaKey) && !e.altKey) {
				e.preventDefault?.();
				e.stopImmediatePropagation?.();
				this._triggerSend(editor);
				return;
			}

			if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
				e.preventDefault?.();
				e.stopImmediatePropagation?.();
				this._insertNewline(editor);
				this._onDraftChange?.();
			}
		}

		_insertNewline(editor) {
			const tag = String(editor?.tagName || '').toUpperCase();
			const KeyCtor = globalThis.KeyboardEvent;
			if (tag !== 'TEXTAREA' && tag !== 'INPUT' && typeof KeyCtor === 'function' && typeof editor.dispatchEvent === 'function') {
				// Delegate to Gemini's Quill editor via native Shift+Enter so block breaks and caret scroll stay consistent.
				this._syntheticEnterGuard = true;
				try {
					const shiftEnter = new KeyCtor('keydown', {
						key: 'Enter',
						code: 'Enter',
						shiftKey: true,
						keyCode: 13,
						which: 13,
						bubbles: true,
						cancelable: true
					});
					editor.dispatchEvent(shiftEnter);
					if (shiftEnter.defaultPrevented) return true;
				} finally {
					this._syntheticEnterGuard = false;
				}
			}
			return insertTextIntoComposer(editor, '\n');
		}

		_triggerSend(editor) {
			const scope = editor?.closest?.(`${GC.DOM.INPUT_AREA}, ${GC.DOM.INPUT_CONTAINER}, form`) || document;
			const candidates = typeof scope.querySelectorAll === 'function'
				? Array.from(scope.querySelectorAll(GC.DOM.SEND_BUTTON))
				: [];
			for (const btn of candidates) {
				if (!btn || btn.disabled || btn.getAttribute?.('aria-disabled') === 'true') continue;
				if (typeof btn.click === 'function') {
					btn.click();
					return true;
				}
			}
			// Fallback: re-dispatch plain Enter to Gemini's native handler under a re-entry guard.
			const KeyCtor = globalThis.KeyboardEvent;
			if (editor && typeof editor.dispatchEvent === 'function') {
				this._syntheticEnterGuard = true;
				try {
					const evt = typeof KeyCtor === 'function'
						? new KeyCtor('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })
						: makeSimpleEvent('keydown');
					editor.dispatchEvent(evt);
				} finally {
					this._syntheticEnterGuard = false;
				}
				return true;
			}
			return false;
		}

		_inspectUploadedFiles(fileList) {
			if (!fileList || !GC.conversation?.recordUploadedFile) return;
			const list = Array.from(fileList);
			for (const file of list) {
				if (!file || typeof file !== 'object') continue;
				const name = typeof file.name === 'string' ? file.name.trim() : '';
				if (!name) continue;
				const mime = typeof file.type === 'string' ? file.type.trim() : '';
				const size = typeof file.size === 'number' && Number.isFinite(file.size) && file.size > 0 ? file.size : 0;

				let kind = 'textFile';
				if (IMAGE_MIME_RE.test(mime) || IMAGE_EXT_RE.test(name)) kind = 'image';
				else if (RICH_DOC_MIME_RE.test(mime) || RICH_DOC_EXT_RE.test(name)) kind = 'richDoc';

				const fallbackTokens = typeof GC.estimateAttachmentTokensFromSize === 'function'
					? GC.estimateAttachmentTokensFromSize(kind, size)
					: (kind === 'image' ? (GC.IMAGE_TOKEN_ESTIMATE || 300) : kind === 'richDoc' ? (GC.RICH_DOC_TOKEN_ESTIMATE || 3000) : (GC.TEXT_FILE_TOKEN_ESTIMATE || 1500));

				const isReadableText = kind === 'textFile'
					&& size > 0
					&& size <= MAX_EXACT_TEXT_FILE_BYTES
					&& typeof file.text === 'function'
					&& (TEXT_CODE_MIME_RE.test(mime) || TEXT_CODE_EXT_RE.test(name));

				if (isReadableText) {
					// Record immediate size estimate first, then upgrade to exact local token count.
					GC.conversation.recordUploadedFile(name, { tokens: fallbackTokens, exact: false, kind });
					Promise.resolve(file.text()).then((content) => {
						if (typeof content !== 'string' || !content.length) return;
						const exactTokens = GC.conversation?.countDraftTokens?.(content) || 0;
						if (exactTokens > 0) {
							GC.conversation.recordUploadedFile(name, { tokens: exactTokens, exact: true, kind });
						}
					}).catch(() => {
						// Keep size-based estimate on read error.
					});
				} else {
					GC.conversation.recordUploadedFile(name, { tokens: fallbackTokens, exact: false, kind });
				}
			}
		}

		_handlePaste(e) {
			if (!e || e.isTrusted === false) return;
			const target = e.target;
			const el = target?.closest ? target : target?.parentElement;
			if (!GC.DOM.CHAT_INPUT || !el?.closest?.(GC.DOM.CHAT_INPUT)) return;

			if (Date.now() <= this._shiftPasteBypassUntil) {
				this._shiftPasteBypassUntil = 0;
				return;
			}

			const cd = e.clipboardData;
			if (!cd) return;
			// Never hijack image or file pastes — only inspect their metadata for accurate context estimation.
			if (cd.files && cd.files.length > 0) {
				this._inspectUploadedFiles(cd.files);
				return;
			}
			const text = typeof cd.getData === 'function' ? String(cd.getData('text/plain') || '') : '';
			if (!text.length) return;

			const threshold = this._settings.pasteAsFileThreshold;
			if (!(threshold > 0)) {
				// Feature is off by default: let the paste proceed untouched and show a one-time contextual offer.
				if (!this._pastePrompted && text.length >= PASTE_PROMPT_THRESHOLD) {
					this._markPastePrompted();
					this._showPasteToast({
						message: tr('pastePromptMsg', 'Pasted {chars} chars \u2014 auto-attach as .txt next time?', {
							chars: formatCompactChars(text.length)
						}),
						primaryLabel: tr('pastePromptEnable', 'Enable (5K)'),
						onPrimary: () => {
							this._settings.pasteAsFileThreshold = PASTE_PROMPT_THRESHOLD;
							this._onEnablePasteAsFile?.(PASTE_PROMPT_THRESHOLD);
						},
						secondaryLabel: tr('pastePromptDismiss', 'Not now'),
						ttlMs: PROMPT_TOAST_TTL_MS
					});
				}
				return;
			}

			if (text.length < threshold) return;

			const editor = findComposerEditor(el);
			if (!editor) return;

			e.preventDefault?.();
			e.stopImmediatePropagation?.();

			const filename = buildPastedFilename();
			const bridge = GC.bridge;
			const attachPromise = bridge && typeof bridge.attachTextFile === 'function'
				? bridge.attachTextFile(text, filename)
				: Promise.resolve({ attached: false, method: 'none' });

			attachPromise
				.then((res) => {
					if (res?.attached) {
						const exactTokens = GC.conversation?.countDraftTokens?.(text) || 0;
						if (exactTokens > 0) GC.conversation?.recordPastedFileTokens?.(filename, exactTokens);
						this._showPasteToast({
							message: tr('pasteToastConverted', 'Converted {chars} chars to {file}', {
								chars: formatCompactChars(text.length),
								file: filename
							}),
							primaryLabel: tr('pasteToastUndo', 'Paste as text'),
							onPrimary: () => {
								GC.conversation?.removePastedFileTokens?.(filename);
								removeAttachedChipByName(filename);
								insertTextIntoComposer(editor, text);
								this._onDraftChange?.();
							}
						});
					} else {
						insertTextIntoComposer(editor, text);
						this._onDraftChange?.();
						this._showPasteToast({
							message: tr('pasteToastFallback', 'Upload unavailable \u2014 pasted as plain text')
						});
					}
				})
				.catch(() => {
					insertTextIntoComposer(editor, text);
					this._onDraftChange?.();
					this._showPasteToast({
						message: tr('pasteToastFallback', 'Upload unavailable \u2014 pasted as plain text')
					});
				});
		}

		_hidePasteToast() {
			clearTimeout(this._toastTimer);
			this._toastTimer = null;
			this._toastEl?.remove?.();
			this._toastEl = null;
		}

		_showPasteToast({ message, primaryLabel, onPrimary, secondaryLabel, onSecondary, ttlMs = TOAST_TTL_MS }) {
			if (!document.body || typeof document.createElement !== 'function') return;
			this._hidePasteToast();
			const toast = document.createElement('div');
			toast.className = 'gc-toast';
			toast.setAttribute('role', 'status');
			toast.setAttribute('aria-live', 'polite');

			const dot = document.createElement('span');
			dot.className = 'gc-toast__dot';
			dot.setAttribute('aria-hidden', 'true');

			const textEl = document.createElement('span');
			textEl.className = 'gc-toast__text';
			textEl.textContent = message;
			toast.append(dot, textEl);

			if (primaryLabel && typeof onPrimary === 'function') {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = 'gc-toast__btn';
				btn.textContent = primaryLabel;
				btn.addEventListener('click', () => {
					this._hidePasteToast();
					onPrimary();
				});
				toast.append(btn);
			}

			if (secondaryLabel) {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = 'gc-toast__btn gc-toast__btn--ghost';
				btn.textContent = secondaryLabel;
				btn.addEventListener('click', () => {
					this._hidePasteToast();
					if (typeof onSecondary === 'function') onSecondary();
				});
				toast.append(btn);
			}

			document.body.append(toast);
			this._toastEl = toast;
			this._toastTimer = setTimeout(() => this._hidePasteToast(), ttlMs);
		}
	}

	GC.OrbitEnhancements = OrbitEnhancements;
})();
