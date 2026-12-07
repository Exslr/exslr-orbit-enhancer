// Isolated-world bridge client for grok.com; strictly origin-locked and read-only.
(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});
	const TAG = 'ExslrOrbitGrok';
	const ORIGIN = 'https://grok.com';
	const REQUEST_TIMEOUT_MS = 30000;

	let nextId = 0;
	const pending = new Map();

	window.addEventListener('message', (event) => {
		if (event.source !== window || event.origin !== ORIGIN) return;
		const data = event.data;
		if (!data || data.gc !== TAG || data.type !== 'gc:response') return;
		const entry = pending.get(data.requestId);
		if (!entry) return;
		pending.delete(data.requestId);
		clearTimeout(entry.timer);
		if (data.ok) entry.resolve(data.payload);
		else entry.reject(new Error(data.error || 'bridge error'));
	});

	function request(kind, payload, timeoutMs = REQUEST_TIMEOUT_MS) {
		return new Promise((resolve, reject) => {
			const requestId = ++nextId;
			const timer = setTimeout(() => {
				pending.delete(requestId);
				reject(new Error('bridge timeout'));
			}, timeoutMs);
			pending.set(requestId, { resolve, reject, timer });
			window.postMessage({ gc: TAG, type: 'gc:request', requestId, kind, payload }, ORIGIN);
		});
	}

	GC.bridge = {
		requestUsage: () => request('usage'),
		requestConversation: (conversationId) => request('conversation', { conversationId }),
		requestConversationList: () => request('conversationList'),
		attachTextFile: (text, filename) => request('attachTextFile', { text, filename }, 5000)
	};
})();
