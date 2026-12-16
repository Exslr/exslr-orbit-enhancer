(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	/*
	 * A Gemini turn, as `hNvQHb` returns it: positional arrays, no field names.
	 * Read off real responses on 2026-10-18 (a one-line chat, a Deep Research
	 * chat, a chat with two PDFs):
	 *
	 *   turn[0]        [conversationId, responseId]
	 *   turn[2][0][0]  the prompt text
	 *   turn[2][0][4][0][3]  uploaded files: [_, kind, name, ..., mime at 11]
	 *   turn[3][0]     reply drafts; turn[3][3] is the id of the one on screen
	 *     draft[0]     its id, draft[1][0] its text
	 *     draft[30]    documents it made (Deep Research, Canvas): [id, _, title, _, text]
	 *     draft[37][0][0]  its thinking summary
	 *   turn[3][21]    model name as Gemini shows it ("3.1 Pro")
	 *   turn[4][0]     epoch seconds
	 *
	 * Every read goes through `at`, so a moved field reads as missing, never throws.
	 */
	function at(value, ...path) {
		let v = value;
		for (const key of path) {
			if (!Array.isArray(v)) return undefined;
			v = v[key];
		}
		return v;
	}

	const str = (v) => (typeof v === 'string' ? v : '');

	function parseTurn(turn) {
		if (!Array.isArray(turn)) return null;
		const prompt = at(turn, 2, 0);
		const response = at(turn, 3);
		const drafts = Array.isArray(at(response, 0)) ? response[0] : [];
		const chosenId = at(response, 3);
		const draft = drafts.find((d) => at(d, 0) === chosenId) || drafts[0];

		const files = (at(prompt, 4, 0, 3) || []).filter(Array.isArray).map((f) => ({
			name: str(f[2]) || 'file',
			mime: str(f[11])
		}));
		const docs = (at(draft, 30) || []).filter(Array.isArray).map((d) => ({
			title: str(d[2]) || 'Document',
			text: str(d[4])
		})).filter((d) => d.text);
		const seconds = at(turn, 4, 0);

		return {
			id: str(at(turn, 0, 1)),
			prompt: str(at(prompt, 0)),
			files,
			reply: str(at(draft, 1, 0)),
			docs,
			thinking: str(at(draft, 37, 0, 0)),
			model: str(at(response, 21)),
			createdAt: typeof seconds === 'number' && Number.isFinite(seconds) ? seconds * 1000 : null
		};
	}

	/** The bridge's `{ turns }` (newest first) as parsed turns, oldest first. */
	function parseConversation(data) {
		const raw = Array.isArray(data?.turns) ? data.turns : [];
		return raw.map(parseTurn).filter(Boolean).reverse();
	}

	// Inline placeholders where a document chip sits in the reply text; the document
	// itself is in draft[30].
	const CHIP = /https?:\/\/googleusercontent\.com\/immersive_entry_chip\/\d+/g;
	const cleanReply = (text) => text.replace(CHIP, '').trim();

	const IMAGE_MIME = /^image\//i;
	const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif|svg)$/i;
	const isImageFile = (f) => IMAGE_MIME.test(f?.mime || '') || IMAGE_EXT.test(f?.name || '');

	const RICH_DOC_MIME = /(?:^application\/pdf$|officedocument|msword|ms-excel|ms-powerpoint|opendocument|application\/rtf|application\/epub)/i;
	const RICH_DOC_EXT = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|epub)$/i;
	const isRichDocFile = (f) => RICH_DOC_MIME.test(f?.mime || '') || RICH_DOC_EXT.test(f?.name || '');

	const MAX_PASTED_TOKEN_RECORDS = 100;
	const pastedFileTokens = new Map();
	const contextStore = typeof GC.createConvContextStore === 'function' ? GC.createConvContextStore() : null;

	function classifyFileKind(f) {
		if (isImageFile(f)) return 'image';
		if (isRichDocFile(f)) return 'richDoc';
		return 'textFile';
	}

	function baselineEstimateForKind(kind) {
		if (kind === 'image') return GC.IMAGE_TOKEN_ESTIMATE || 300;
		if (kind === 'richDoc') return GC.RICH_DOC_TOKEN_ESTIMATE || 3000;
		return GC.TEXT_FILE_TOKEN_ESTIMATE || 1500;
	}

	function recordUploadedFile(filename, info) {
		contextStore?.recordPendingUpload?.(filename, info);
		turnTokenCache.clear();
	}

	function removeUploadedFile(filename) {
		contextStore?.removePendingUpload?.(filename);
		turnTokenCache.clear();
	}

	async function loadContextStore(now) {
		await contextStore?.load?.(now);
		turnTokenCache.clear();
	}

	function getCachedConversation(convId, now) {
		return contextStore?.getSnapshot?.(convId, now) || null;
	}

	function persistPastedFileTokens() {
		const storage = GC.getStorage?.();
		const key = GC.PASTED_TOKENS_KEY;
		if (!storage || !key) return;
		const obj = {};
		for (const [name, tokens] of pastedFileTokens.entries()) obj[name] = tokens;
		try {
			Promise.resolve(storage.set({ [key]: obj })).catch(() => {});
		} catch {
			// Ignore storage write errors.
		}
	}

	function recordPastedFileTokens(filename, tokens) {
		const name = typeof filename === 'string' ? filename.trim() : '';
		const count = typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? Math.round(tokens) : 0;
		if (!name || !count) return;
		if (pastedFileTokens.has(name)) pastedFileTokens.delete(name);
		pastedFileTokens.set(name, count);
		while (pastedFileTokens.size > MAX_PASTED_TOKEN_RECORDS) {
			const oldest = pastedFileTokens.keys().next().value;
			if (oldest === undefined) break;
			pastedFileTokens.delete(oldest);
		}
		turnTokenCache.clear();
		persistPastedFileTokens();
	}

	function removePastedFileTokens(filename) {
		const name = typeof filename === 'string' ? filename.trim() : '';
		if (!name || !pastedFileTokens.has(name)) return;
		pastedFileTokens.delete(name);
		turnTokenCache.clear();
		persistPastedFileTokens();
	}

	function getPastedFileTokens(filename) {
		const name = typeof filename === 'string' ? filename.trim() : '';
		return name && pastedFileTokens.has(name) ? pastedFileTokens.get(name) : 0;
	}

	async function loadPastedFileTokens() {
		const key = GC.PASTED_TOKENS_KEY;
		if (!key || typeof GC.storageGet !== 'function') return;
		const stored = (await GC.storageGet(key))?.[key];
		if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return;
		let changed = false;
		for (const [name, val] of Object.entries(stored)) {
			const clean = typeof name === 'string' ? name.trim() : '';
			const count = typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
			if (clean && count && !pastedFileTokens.has(clean)) {
				pastedFileTokens.set(clean, count);
				changed = true;
			}
		}
		while (pastedFileTokens.size > MAX_PASTED_TOKEN_RECORDS) {
			const oldest = pastedFileTokens.keys().next().value;
			if (oldest === undefined) break;
			pastedFileTokens.delete(oldest);
		}
		if (changed) turnTokenCache.clear();
	}

	// Text that merely mentions a special token ("<|endoftext|>", common in chats
	// about models) is counted as text; by default the tokenizer throws on it, and
	// the whole message counted 0.
	const AS_TEXT = { disallowedSpecial: new Set() };

	function countTokens(text) {
		const tokenizer = globalThis.GPTTokenizer_o200k_base;
		if (typeof text !== 'string' || !text) return 0;
		if (!tokenizer?.countTokens) {
			GC.noteError?.('tokenizer', 'missing');
			return 0;
		}
		try {
			return tokenizer.countTokens(text, AS_TEXT);
		} catch (e) {
			GC.noteError?.('tokenizer', e);
			return 0;
		}
	}

	function countDraftTokens(text) {
		if (typeof text !== 'string' || !text) return 0;
		return countTokens(text);
	}

	// Per-turn token cache so repeated computeMetrics calls skip unchanged turns.
	const MAX_TURN_CACHE = 2000;
	const turnTokenCache = new Map();

	function textFingerprint(s) {
		if (!s) return '0';
		const len = s.length;
		if (len <= 96) return `${len}:${s}`;
		const mid = len >> 1;
		return `${len}:${s.slice(0, 32)}|${s.slice(mid - 16, mid + 16)}|${s.slice(-32)}`;
	}

	function turnCacheKey(id, prompt, reply, thinking, docs) {
		const docsFp = docs.length ? `${docs.length}:${docs.map((d) => textFingerprint(typeof d?.text === 'string' ? d.text : '')).join(',')}` : '0';
		return `${id}\0${textFingerprint(prompt)}\0${textFingerprint(reply)}\0${textFingerprint(thinking)}\0${docsFp}`;
	}

	function measureTurnText(t) {
		const id = typeof t.id === 'string' && t.id ? t.id : '';
		const prompt = typeof t.prompt === 'string' ? t.prompt : '';
		const reply = typeof t.reply === 'string' ? t.reply : '';
		const thinking = typeof t.thinking === 'string' ? t.thinking : '';
		const docs = Array.isArray(t.docs) ? t.docs : [];

		let key = '';
		if (id) {
			key = turnCacheKey(id, prompt, reply, thinking, docs);
			const cached = turnTokenCache.get(key);
			if (cached) {
				turnTokenCache.delete(key);
				turnTokenCache.set(key, cached);
				return cached;
			}
		}

		const promptTokens = countTokens(prompt);
		const replyTokens = countTokens(cleanReply(reply));
		let docsTokens = 0;
		for (const d of docs) docsTokens += countTokens(typeof d?.text === 'string' ? d.text : '');
		const thinkingTokens = countTokens(thinking);

		const measured = {
			promptTokens,
			replyTokens,
			docsTokens,
			thinkingTokens
		};
		if (key && globalThis.GPTTokenizer_o200k_base?.countTokens) {
			if (turnTokenCache.size >= MAX_TURN_CACHE) {
				turnTokenCache.delete(turnTokenCache.keys().next().value);
			}
			turnTokenCache.set(key, measured);
		}
		return measured;
	}

	/**
	 * What the model reads back on the next turn:
	 * - `totalTokens` is the exact local o200k_base count of visible text (prompts,
	 *   replies, and Canvas/Deep Research documents).
	 * - `weightedTotalTokens` adds estimated overhead for images, PDFs/rich docs,
	 *   plain-text files (using exact/size-derived local records or per-chat locked
	 *   estimates), system/turn framing, and hidden reasoning.
	 */
	function computeMetrics(turns, options = {}) {
		const list = Array.isArray(turns) ? turns : [];
		const opts = options && typeof options === 'object' ? options : {};
		const convId = typeof opts.conversationId === 'string' ? opts.conversationId.trim() : '';
		const now = typeof opts.now === 'number' && Number.isFinite(opts.now) ? opts.now : Date.now();
		const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
		const prevLocked = convId && contextStore ? (contextStore.getLockedFiles(convId, now) || {}) : null;
		const nextLocked = convId ? {} : null;

		let promptTokens = 0;
		let replyTokens = 0;
		let docsTokens = 0;
		let thinkingTokens = 0;
		let imageCount = 0;
		let richDocCount = 0;
		let textFileCount = 0;
		let pastedExactCount = 0;
		let imageEstimatedTokens = 0;
		let richDocEstimatedTokens = 0;
		let textFileEstimatedTokens = 0;
		let pastedFileExactTokens = 0;
		let otherFileCount = 0;
		let reasoningEstimatedTokens = 0;
		let latestModel = '';
		const modelCounts = new Map();

		const thinkingMul = typeof GC.THINKING_OVERHEAD_MULTIPLIER === 'number' ? GC.THINKING_OVERHEAD_MULTIPLIER : 2.5;
		const thinkingCap = typeof GC.THINKING_OVERHEAD_TURN_CAP === 'number' ? GC.THINKING_OVERHEAD_TURN_CAP : 16000;

		for (let ti = 0; ti < list.length; ti++) {
			const t = list[ti];
			if (!t || typeof t !== 'object') continue;
			const m = measureTurnText(t);
			promptTokens += m.promptTokens;
			replyTokens += m.replyTokens;
			docsTokens += m.docsTokens;
			thinkingTokens += m.thinkingTokens;

			const files = Array.isArray(t.files) ? t.files : [];
			const turnSlotPrefix = (typeof t.id === 'string' && t.id) ? t.id : `i${ti}`;
			for (let fi = 0; fi < files.length; fi++) {
				const f = files[fi];
				const kind = classifyFileKind(f);
				const fname = typeof f?.name === 'string' && f.name.trim() ? f.name.trim() : 'file';
				const slotKey = `${turnSlotPrefix}::${fi}::${fname}`;

				let resolved = prevLocked && Object.prototype.hasOwnProperty.call(prevLocked, slotKey) ? prevLocked[slotKey] : null;
				if (!resolved) {
					const pastedExact = kind !== 'image' ? getPastedFileTokens(fname) : 0;
					if (pastedExact > 0) {
						resolved = { tokens: pastedExact, exact: true };
					} else {
						const pending = contextStore?.getPendingUpload?.(fname, now) || null;
						if (pending && pending.tokens > 0) {
							resolved = { tokens: pending.tokens, exact: pending.exact === true };
						} else if (convId && typeof GC.rollAttachmentEstimate === 'function') {
							resolved = { tokens: GC.rollAttachmentEstimate(kind, rng), exact: false };
						} else {
							resolved = { tokens: baselineEstimateForKind(kind), exact: false };
						}
					}
				}
				if (nextLocked) {
					nextLocked[slotKey] = { tokens: resolved.tokens, exact: resolved.exact === true };
				}

				if (kind === 'image') {
					imageCount++;
					imageEstimatedTokens += resolved.tokens;
				} else if (resolved.exact) {
					pastedExactCount++;
					pastedFileExactTokens += resolved.tokens;
					otherFileCount++;
				} else if (kind === 'richDoc') {
					richDocCount++;
					richDocEstimatedTokens += resolved.tokens;
					otherFileCount++;
				} else {
					textFileCount++;
					textFileEstimatedTokens += resolved.tokens;
					otherFileCount++;
				}
			}

			if (m.thinkingTokens > 0) {
				reasoningEstimatedTokens += Math.min(Math.round(m.thinkingTokens * thinkingMul), thinkingCap);
			}

			const model = typeof t.model === 'string' ? t.model.trim() : '';
			if (model) {
				latestModel = model;
				const prev = modelCounts.get(model) || 0;
				modelCounts.delete(model);
				modelCounts.set(model, prev + 1);
			}
		}

		const totalTokens = promptTokens + replyTokens + docsTokens;
		const systemOverheadTokens = list.length > 0
			? (GC.SYSTEM_BASE_TOKEN_ESTIMATE || 2000) + list.length * (GC.TURN_OVERHEAD_TOKEN_ESTIMATE || 120)
			: 0;
		const attachmentsEstimatedTokens = imageEstimatedTokens + richDocEstimatedTokens + textFileEstimatedTokens + pastedFileExactTokens;
		const hiddenOverheadTokens = list.length > 0
			? attachmentsEstimatedTokens + systemOverheadTokens + reasoningEstimatedTokens
			: 0;
		const weightedTotalTokens = list.length > 0 ? totalTokens + hiddenOverheadTokens : 0;
		const models = Array.from(modelCounts, ([name, count]) => ({ name, turns: count })).reverse();

		const result = {
			totalTokens,
			weightedTotalTokens,
			turns: list.length,
			breakdown: {
				promptTokens,
				replyTokens,
				docsTokens,
				thinkingTokens,
				imageEstimatedTokens,
				richDocEstimatedTokens,
				textFileEstimatedTokens,
				pastedFileExactTokens,
				attachmentsEstimatedTokens,
				systemOverheadTokens,
				reasoningEstimatedTokens,
				hiddenOverheadTokens
			},
			attachments: {
				imageCount,
				richDocCount,
				textFileCount,
				pastedExactCount,
				otherFileCount,
				totalFiles: imageCount + otherFileCount
			},
			models,
			latestModel
		};

		if (opts.persist === true && convId && list.length > 0 && contextStore) {
			contextStore.saveConversation(convId, { ...result, truncated: opts.truncated === true }, nextLocked, now);
		}

		return result;
	}

	/**
	 * Merge two oldest-first turn arrays by `turn.id`. Incoming turns overwrite
	 * matching cached turns in place, existing order is preserved for older turns,
	 * and genuinely newer turns are appended at the end. Turns without an id are
	 * preserved without colliding.
	 */
	function mergeTurns(cachedTurns, incomingTurns) {
		const cached = Array.isArray(cachedTurns) ? cachedTurns.filter(Boolean) : [];
		const incoming = Array.isArray(incomingTurns) ? incomingTurns.filter(Boolean) : [];
		if (!cached.length) return incoming.slice();
		if (!incoming.length) return cached.slice();

		const incomingById = new Map();
		for (const t of incoming) {
			if (typeof t.id === 'string' && t.id) incomingById.set(t.id, t);
		}

		const out = [];
		const seenIds = new Set();
		const cachedRefs = new Set();

		for (const t of cached) {
			const id = typeof t.id === 'string' && t.id ? t.id : '';
			if (id) {
				if (seenIds.has(id)) continue;
				seenIds.add(id);
				out.push(incomingById.has(id) ? incomingById.get(id) : t);
			} else {
				cachedRefs.add(t);
				out.push(t);
			}
		}

		for (const t of incoming) {
			const id = typeof t.id === 'string' && t.id ? t.id : '';
			if (id) {
				if (seenIds.has(id)) continue;
				seenIds.add(id);
				out.push(incomingById.get(id));
			} else if (!cachedRefs.has(t)) {
				out.push(t);
			}
		}

		return out;
	}

	/**
	 * Read visible turns directly from Gemini `/agent` (Vega) DOM transcript
	 * (`[data-testid="vega-turn-list"]`). Pairs `[data-testid="user-query"]` with
	 * following `[data-testid="vega-assistant-turn-stack"]` reply bubbles.
	 */
	function parseAgentDomTurns(root = document) {
		const list = root?.querySelector?.('[data-testid="vega-turn-list"]');
		if (!list || typeof list.querySelectorAll !== 'function') return [];
		const nodes = Array.from(list.querySelectorAll('[data-testid="user-query"], [data-testid="vega-assistant-turn-stack"]'));
		if (nodes.length === 0) return [];

		const readUserText = (el) => {
			const bubbles = typeof el.querySelectorAll === 'function'
				? Array.from(el.querySelectorAll('[data-testid="user-prompt-bubble"]'))
				: [];
			if (bubbles.length > 0) {
				return bubbles.map((b) => String(b.textContent || '').trim()).filter(Boolean).join('\n');
			}
			return String(el.textContent || '').replace(/(?:reply|more_horiz)+$/gi, '').trim();
		};

		const readAssistantText = (el) => {
			const bubbles = typeof el.querySelectorAll === 'function'
				? Array.from(el.querySelectorAll('[data-testid="vega-response-bubble"]'))
				: [];
			if (bubbles.length > 0) {
				return bubbles.map((b) => String(b.textContent || '').trim()).filter(Boolean).join('\n\n');
			}
			return String(el.textContent || '').replace(/(?:reply|more_horiz)+/gi, ' ').replace(/\s+/g, ' ').trim();
		};

		const turns = [];
		let pending = null;
		for (const node of nodes) {
			const tid = node.getAttribute?.('data-testid') || '';
			if (tid === 'user-query') {
				if (pending) turns.push(pending);
				const prompt = readUserText(node);
				if (!prompt) {
					pending = null;
					continue;
				}
				pending = {
					id: `agent_${turns.length}`,
					prompt,
					files: [],
					reply: '',
					docs: [],
					thinking: '',
					model: 'Agent',
					createdAt: null
				};
			} else if (tid === 'vega-assistant-turn-stack') {
				const reply = readAssistantText(node);
				if (!reply) continue;
				if (pending) {
					pending.reply = pending.reply ? `${pending.reply}\n\n${reply}` : reply;
					turns.push(pending);
					pending = null;
				} else {
					turns.push({
						id: `agent_${turns.length}`,
						prompt: '',
						files: [],
						reply,
						docs: [],
						thinking: '',
						model: 'Agent',
						createdAt: null
					});
				}
			}
		}
		if (pending) turns.push(pending);
		return turns;
	}

	GC.conversation = {
		parseConversation,
		parseAgentDomTurns,
		computeMetrics,
		cleanReply,
		countDraftTokens,
		mergeTurns,
		recordPastedFileTokens,
		removePastedFileTokens,
		getPastedFileTokens,
		loadPastedFileTokens,
		recordUploadedFile,
		removeUploadedFile,
		loadContextStore,
		getCachedConversation,
		_contextStore: contextStore
	};
})();
