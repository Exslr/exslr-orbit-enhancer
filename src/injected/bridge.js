// Runs in the page's own world (manifest: world MAIN, document_start). Gemini's
// RPCs need the page's CSRF token (`WIZ_global_data.SNlM0e`) and build label, which
// only this world can read, and the token rotates during a long session, so it is
// read fresh on every call rather than handed over once.
//
// Two read-only RPCs, the same ones Gemini's own pages call:
//   jSf9Qc  usage limits (Gemini's /usage page)
//   hNvQHb  a conversation's turns, newest first, paged by a token
// Plus one opt-in local helper (`attachTextFile`) triggered only on explicit
// long-text paste when the user enables Smart Paste to .txt.
// Wrapped in an IIFE: top-level names in a page-world script are globals shared
// with the page and every other extension's page-world script.
(() => {
	'use strict';

	const TAG = 'GeminiCounter';
	const TARGET_ORIGIN = window.location.origin;
	// Captured before Gemini's own scripts run, so a wrapper they add is not ours to go through.
	const nativeFetch = window.fetch.bind(window);

	const ID_PATTERN = /^[0-9a-f]{8,64}$/;
	const SAFE_TXT_FILENAME = /^[a-z0-9._-]{1,64}\.txt$/i;
	const MAX_PASTE_FILE_CHARS = 5000000;
	const ATTACHMENT_PREVIEW_SELECTOR = 'uploader-file-preview, file-preview, [data-test-id*="file-preview"], [data-test-id*="attachment"], .file-preview-container, .attachment-preview, .xap-file-preview';
	// Page size per request, and a ceiling: 40 pages of 50 is 2,000 turns. A long chat
	// on a slow line also stops at READ_DEADLINE_MS, inside the content script's 60s
	// wait, and says what it has is partial rather than being dropped as a timeout.
	const PAGE_SIZE = 50;
	const MAX_PAGES = 40;
	const MAX_KNOWN_IDS = 5000;
	// Brief pause before fetching subsequent pages so multi-page reads stay gentle
	// (0ms for ordinary 1-page chats; ~4.7s worst-case across MAX_PAGES, well under READ_DEADLINE_MS).
	const PAGE_DELAY_MS = 120;
	const READ_DEADLINE_MS = 45000;

	let reqid = Math.floor(Math.random() * 900000) + 100000;

	/**
	 * Every top-level JSON array in a batchexecute response. The body is
	 * `)]}'` then length-prefixed chunks, and the lengths cannot be trusted to
	 * slice by (they count bytes, the text is UTF-16), so the arrays are found by
	 * bracket matching instead, which holds however the chunks are cut.
	 */
	function frames(text) {
		const out = [];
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
					out.push(JSON.parse(text.slice(start, i + 1)));
				} catch {
					// one malformed chunk is skipped, not the whole answer
				}
			}
		}
		return out;
	}

	async function call(rpc, payload) {
		const wiz = window.WIZ_global_data || {};
		if (!wiz.SNlM0e) throw new Error('signed out');
		const prefix = (window.location.pathname.match(/^\/u\/\d{1,2}(?=\/|$)/) || [''])[0];
		reqid += 100000;
		const query = new URLSearchParams({
			rpcids: rpc,
			'source-path': window.location.pathname,
			bl: wiz.cfb2h || '',
			'f.sid': wiz.FdrFJe || '',
			hl: document.documentElement.lang || 'en',
			_reqid: String(reqid),
			rt: 'c'
		});
		const body = new URLSearchParams({
			'f.req': JSON.stringify([[[rpc, JSON.stringify(payload), null, 'generic']]]),
			at: wiz.SNlM0e
		});
		const res = await nativeFetch(`${prefix}/_/BardChatUi/data/batchexecute?${query}`, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
			body: body.toString()
		});
		// An error status still carries a body; read as data it would be "no usage".
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const hit = frames(await res.text()).flat().find((e) => Array.isArray(e) && e[0] === 'wrb.fr' && e[1] === rpc);
		if (!hit || typeof hit[2] !== 'string') throw new Error('no answer');
		return JSON.parse(hit[2]);
	}

	/**
	 * A conversation's turns, newest first, following the page token. `truncated`
	 * says older turns are missing: the page or time ceiling was reached first.
	 * When `knownTurnIds` is given and a page hits a known turn id, paging stops
	 * after that page and `partial` is true so the caller can merge with cache.
	 */
	async function conversation(id, knownTurnIds) {
		const known = new Set();
		if (Array.isArray(knownTurnIds)) {
			const limit = Math.min(knownTurnIds.length, MAX_KNOWN_IDS);
			for (let i = 0; i < limit; i++) {
				if (typeof knownTurnIds[i] === 'string' && knownTurnIds[i]) known.add(knownTurnIds[i]);
			}
		}
		const turns = [];
		const seenTokens = new Set();
		const started = Date.now();
		let token = null;
		for (let page = 0; page < MAX_PAGES; page++) {
			if (page > 0) {
				await new Promise((resolve) => setTimeout(resolve, PAGE_DELAY_MS));
				if (Date.now() - started > READ_DEADLINE_MS) break;
			}
			const data = await call('hNvQHb', [`c_${id}`, PAGE_SIZE, token, 1, [1], [4], null, 1]);
			const batch = Array.isArray(data?.[0]) ? data[0] : [];
			if (batch.length) turns.push(...batch);
			if (known.size > 0 && batch.some((t) => typeof t?.[0]?.[1] === 'string' && known.has(t[0][1]))) {
				return { turns, truncated: false, partial: true };
			}
			const next = typeof data?.[1] === 'string' && data[1] ? data[1] : null;
			// A repeated page token would read an earlier page again and count it twice.
			if (!next || seenTokens.has(next)) return { turns, truncated: false, partial: false };
			seenTokens.add(next);
			token = next;
			if (Date.now() - started > READ_DEADLINE_MS) break;
		}
		return { turns, truncated: true, partial: false };
	}

	function sleep(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function findComposerRoot() {
		return document.querySelector('input-area-v2, .input-area-container')
			|| document.querySelector('[data-test-id="prompt-input"][data-lexical-editor="true"], [data-test-id="prompt-input"]')?.closest?.('form')
			|| document.querySelector('rich-textarea')?.parentElement
			|| document.body;
	}

	function countAttachments(root) {
		if (!root || typeof root.querySelectorAll !== 'function') return 0;
		try {
			return root.querySelectorAll(ATTACHMENT_PREVIEW_SELECTOR).length;
		} catch {
			return 0;
		}
	}

	function hasAttachedFile(root, filename, beforeCount) {
		if (!root) return false;
		if (countAttachments(root) > beforeCount) return true;
		if (typeof root.querySelectorAll === 'function') {
			try {
				const chips = root.querySelectorAll(ATTACHMENT_PREVIEW_SELECTOR);
				for (const chip of chips) {
					if (typeof chip.textContent === 'string' && chip.textContent.includes(filename)) return true;
				}
			} catch {
				// Ignore invalid selector in minimal harnesses.
			}
		}
		return false;
	}

	async function waitForAttachment(root, filename, beforeCount, timeoutMs = 650) {
		const deadline = Date.now() + timeoutMs;
		while (Date.now() <= deadline) {
			if (hasAttachedFile(root, filename, beforeCount)) return true;
			await sleep(45);
		}
		return hasAttachedFile(root, filename, beforeCount);
	}

	function createFileTransfer(text, filename) {
		const FileCtor = globalThis.File;
		const DTCtor = globalThis.DataTransfer;
		if (typeof FileCtor !== 'function' || typeof DTCtor !== 'function') return null;
		const file = new FileCtor([text], filename, { type: 'text/plain', lastModified: Date.now() });
		const dt = new DTCtor();
		dt.items.add(file);
		return dt;
	}

	function dispatchFilePaste(target, dt) {
		if (!target || typeof target.dispatchEvent !== 'function') return false;
		const ClipboardCtor = globalThis.ClipboardEvent;
		let evt = null;
		if (typeof ClipboardCtor === 'function') {
			try {
				evt = new ClipboardCtor('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true });
			} catch {
				evt = null;
			}
		}
		if (!evt) {
			evt = typeof globalThis.Event === 'function'
				? new globalThis.Event('paste', { bubbles: true, cancelable: true, composed: true })
				: { type: 'paste', bubbles: true, cancelable: true };
		}
		if (!evt.clipboardData || !evt.clipboardData.files || evt.clipboardData.files.length === 0) {
			try {
				Object.defineProperty(evt, 'clipboardData', { value: dt, configurable: true });
			} catch {
				// Best effort for browsers with non-configurable clipboardData.
			}
		}
		target.dispatchEvent(evt);
		return true;
	}

	function dispatchFileDrop(target, dt) {
		if (!target || typeof target.dispatchEvent !== 'function') return false;
		const DragCtor = globalThis.DragEvent;
		for (const type of ['dragenter', 'dragover', 'drop']) {
			let evt = null;
			if (typeof DragCtor === 'function') {
				try {
					evt = new DragCtor(type, { dataTransfer: dt, bubbles: true, cancelable: true, composed: true });
				} catch {
					evt = null;
				}
			}
			if (!evt) {
				evt = typeof globalThis.Event === 'function'
					? new globalThis.Event(type, { bubbles: true, cancelable: true, composed: true })
					: { type, bubbles: true, cancelable: true };
			}
			if (!evt.dataTransfer || !evt.dataTransfer.files || evt.dataTransfer.files.length === 0) {
				try {
					Object.defineProperty(evt, 'dataTransfer', { value: dt, configurable: true });
				} catch {
					// Best effort.
				}
			}
			target.dispatchEvent(evt);
		}
		return true;
	}

	function findCompatibleFileInput(root) {
		const scopes = [root, document].filter(Boolean);
		for (const scope of scopes) {
			if (typeof scope.querySelectorAll !== 'function') continue;
			const inputs = scope.querySelectorAll('input[type="file"]');
			for (const input of inputs) {
				if (input.disabled) continue;
				const accept = String(input.getAttribute?.('accept') || '').trim();
				if (!accept || /text\/plain|\.txt|\*\//i.test(accept)) return input;
			}
		}
		return null;
	}

	/**
	 * Inject a locally synthesized .txt File into Gemini's native upload flow from
	 * the page world (avoids Firefox content-script Xray DataTransfer stripping).
	 */
	async function attachTextFile({ text, filename } = {}) {
		if (typeof text !== 'string' || !text.length || text.length > MAX_PASTE_FILE_CHARS) {
			throw new Error('invalid text payload');
		}
		const safeName = SAFE_TXT_FILENAME.test(String(filename || '')) ? String(filename) : 'pasted-text.txt';
		const composerRoot = findComposerRoot();
		const beforeCount = countAttachments(composerRoot);

		// 1. Native file paste on the rich-textarea or Agent Lexical editor.
		const rich = document.querySelector('rich-textarea');
		const editor = (rich && rich.querySelector?.('[contenteditable="true"]'))
			|| rich
			|| document.querySelector('[data-test-id="prompt-input"][data-lexical-editor="true"], [data-test-id="prompt-input"]');
		const dtPaste = createFileTransfer(text, safeName);
		if (!dtPaste) return { attached: false, method: 'unsupported' };
		if (editor && dispatchFilePaste(editor, dtPaste)) {
			if (await waitForAttachment(composerRoot, safeName, beforeCount, 650)) return { attached: true, method: 'paste' };
		}

		// 2. Direct file input assignment when Gemini already mounted a compatible input.
		const fileInput = findCompatibleFileInput(composerRoot);
		if (fileInput) {
			const dtInput = createFileTransfer(text, safeName);
			if (dtInput) {
				try {
					fileInput.files = dtInput.files;
					if (typeof globalThis.Event === 'function') {
						fileInput.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
						fileInput.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
					}
					if (await waitForAttachment(composerRoot, safeName, beforeCount, 650)) return { attached: true, method: 'input' };
				} catch {
					// Fall through to drop zone.
				}
			}
		}

		// 3. Synthetic drop on Gemini's attachment drop zone / composer container.
		const dropTarget = document.querySelector('[xapdropzone], xap-attachments-drop-zone, .drop-zone, input-area-v2, .input-area-container') || composerRoot || editor;
		const dtDrop = createFileTransfer(text, safeName);
		if (dropTarget && dtDrop && dispatchFileDrop(dropTarget, dtDrop)) {
			if (await waitForAttachment(composerRoot, safeName, beforeCount, 650)) return { attached: true, method: 'drop' };
		}

		return { attached: false, method: 'none' };
	}

	const HANDLERS = {
		// The build label rides along for bug reports: it is the only version name
		// Gemini's web app has, and only this world can read it.
		usage: async () => ({ data: await call('jSf9Qc', []), build: String(window.WIZ_global_data?.cfb2h || '').slice(0, 80) }),
		conversation: ({ conversationId, knownTurnIds } = {}) => {
			// It ends up in the request: nothing but the hex id Gemini itself uses.
			if (!ID_PATTERN.test(String(conversationId))) throw new Error('bad id');
			return conversation(conversationId, knownTurnIds);
		},
		attachTextFile: (payload) => attachTextFile(payload)
	};

	window.addEventListener('message', async (event) => {
		if (event.source !== window || event.origin !== TARGET_ORIGIN) return;
		const data = event.data;
		if (!data || data.gc !== TAG || data.type !== 'gc:request') return;
		const handler = Object.prototype.hasOwnProperty.call(HANDLERS, data.kind) ? HANDLERS[data.kind] : null;
		const reply = (fields) => window.postMessage({ gc: TAG, type: 'gc:response', requestId: data.requestId, ...fields }, TARGET_ORIGIN);
		if (!handler) return reply({ ok: false, error: 'unknown request' });
		try {
			reply({ ok: true, payload: await handler(data.payload) });
		} catch (e) {
			reply({ ok: false, error: String(e?.message || e).slice(0, 80) });
		}
	});
})();
