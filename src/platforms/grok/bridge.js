// Runs in the page's own world (manifest: world MAIN, document_start) on grok.com.
// Provides strictly read-only same-origin fetches for usage and conversation history,
// plus opt-in local .txt attachment synthesis for Smart Paste to .txt.
(() => {
	'use strict';

	const TAG = 'ExslrOrbitGrok';
	const TARGET_ORIGIN = window.location.origin;
	const nativeFetch = window.fetch.bind(window);

	const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	const SAFE_TXT_FILENAME = /^[a-z0-9._-]{1,64}\.txt$/i;
	const MAX_PASTE_FILE_CHARS = 5000000;
	const ATTACHMENT_PREVIEW_SELECTOR = '[data-testid*="attachment"], [data-testid*="file-preview"], .attachment-preview';

	async function fetchJson(path, init = {}) {
		const res = await nativeFetch(`${TARGET_ORIGIN}${path}`, {
			credentials: 'include',
			...init
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const ct = String(res.headers?.get?.('content-type') || '');
		if (ct && !ct.includes('json')) throw new Error('non-json');
		return res.json();
	}

	async function readUsage() {
		const [usage, me] = await Promise.all([
			fetchJson('/dashboard/api/dashboard/get-current-period-usage', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			}),
			fetchJson('/dashboard/api/auth/me').catch(() => null)
		]);
		return {
			usage,
			email: typeof me?.email === 'string' ? me.email : ''
		};
	}

	async function readConversation(id) {
		const meta = await fetchJson(`/rest/app-chat/conversations_v2/${id}?includeWorkspaces=true&includeTaskResult=true`).catch(() => null);
		const title = typeof meta?.conversation?.title === 'string' ? meta.conversation.title : '';

		// Best-effort read of Grok's conversation response nodes / responses; if Grok changes
		// this endpoint, `main.js` merges cleanly with its virtualized DOM turn cache.
		let responses = [];
		try {
			const nodeRes = await fetchJson(`/rest/app-chat/conversations/${id}/response-node?includeBranches=true`);
			const nodes = Array.isArray(nodeRes?.responseNodes) ? nodeRes.responseNodes : [];
			const ids = nodes.map((n) => n?.responseId).filter((r) => typeof r === 'string' && UUID_RE.test(r));
			if (ids.length > 0) {
				const loaded = await fetchJson(`/rest/app-chat/conversations/${id}/load-responses`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ responseIds: ids })
				});
				if (Array.isArray(loaded?.responses)) responses = loaded.responses;
			}
		} catch {
			// Fall back silently to DOM-cached turns when response-node API is unavailable.
		}
		return { title, responses };
	}

	async function readConversationList() {
		const data = await fetchJson('/rest/app-chat/conversations?pageSize=60').catch(() => null);
		const list = Array.isArray(data?.conversations) ? data.conversations : [];
		return list
			.filter((c) => typeof c?.conversationId === 'string' && UUID_RE.test(c.conversationId))
			.map((c) => ({
				id: c.conversationId,
				title: typeof c.title === 'string' ? c.title : ''
			}));
	}

	function sleep(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function findComposerRoot() {
		return document.querySelector('form[data-composer]') || document.querySelector('[data-query-bar-editor]')?.parentElement || document.body;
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
		try {
			for (const chip of root.querySelectorAll(ATTACHMENT_PREVIEW_SELECTOR)) {
				if (typeof chip.textContent === 'string' && chip.textContent.includes(filename)) return true;
			}
		} catch {
			// Ignore invalid selector in minimal harnesses.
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
				// Best effort.
			}
		}
		target.dispatchEvent(evt);
		return true;
	}

	function findCompatibleFileInput(root) {
		const scopes = [root, document].filter(Boolean);
		for (const scope of scopes) {
			if (typeof scope.querySelectorAll !== 'function') continue;
			for (const input of scope.querySelectorAll('input[type="file"]')) {
				if (input.disabled) continue;
				const accept = String(input.getAttribute?.('accept') || '').trim();
				if (!accept || /text\/plain|\.txt|\*\//i.test(accept)) return input;
			}
		}
		return null;
	}

	async function attachTextFile({ text, filename } = {}) {
		if (typeof text !== 'string' || !text.length || text.length > MAX_PASTE_FILE_CHARS) {
			throw new Error('invalid text payload');
		}
		const safeName = SAFE_TXT_FILENAME.test(String(filename || '')) ? String(filename) : 'pasted-text.txt';
		const composerRoot = findComposerRoot();
		const beforeCount = countAttachments(composerRoot);
		const editor = document.querySelector('[data-query-bar-editor]');

		const dtPaste = createFileTransfer(text, safeName);
		if (!dtPaste) return { attached: false, method: 'unsupported' };
		if (editor && dispatchFilePaste(editor, dtPaste)) {
			if (await waitForAttachment(composerRoot, safeName, beforeCount, 650)) return { attached: true, method: 'paste' };
		}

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
					// Fall through.
				}
			}
		}

		return { attached: false, method: 'none' };
	}

	const HANDLERS = {
		usage: () => readUsage(),
		conversation: ({ conversationId } = {}) => {
			if (!UUID_RE.test(String(conversationId || ''))) throw new Error('bad id');
			return readConversation(conversationId);
		},
		conversationList: () => readConversationList(),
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
