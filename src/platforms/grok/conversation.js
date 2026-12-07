(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const IMAGE_MIME = /^image\//i;
	const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif|svg)$/i;
	const isImageFile = (f) => IMAGE_MIME.test(f?.mime || '') || IMAGE_EXT.test(f?.name || '');

	const RICH_DOC_MIME = /(?:^application\/pdf$|officedocument|msword|ms-excel|ms-powerpoint|opendocument|application\/rtf|application\/epub)/i;
	const RICH_DOC_EXT = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|epub)$/i;
	const isRichDocFile = (f) => RICH_DOC_MIME.test(f?.mime || '') || RICH_DOC_EXT.test(f?.name || '');

	const MAX_PASTED_TOKEN_RECORDS = 100;
	const pastedFileTokens = new Map();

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

	const MAX_TURN_CACHE = 2000;
	const turnTokenCache = new Map();

	function textFingerprint(s) {
		if (!s) return '0';
		const len = s.length;
		if (len <= 64) return `${len}:${s}`;
		return `${len}:${s.slice(0, 32)}|${s.slice(-32)}`;
	}

	function countCached(turn, index) {
		const id = turn.id || `idx:${index}`;
		const docsKey = Array.isArray(turn.docs) && turn.docs.length > 0
			? turn.docs.map((d) => textFingerprint(d.text || '')).join(',')
			: '';
		const filesKey = Array.isArray(turn.files) && turn.files.length > 0
			? turn.files.map((f) => `${f.name || ''}:${f.mime || ''}:${getPastedFileTokens(f.name)}`).join(',')
			: '';
		const fp = [
			textFingerprint(turn.prompt || ''),
			textFingerprint(turn.reply || ''),
			textFingerprint(turn.thinking || ''),
			docsKey,
			filesKey
		].join('\x00');

		const cached = turnTokenCache.get(id);
		if (cached && cached.fp === fp) return cached;

		const prompt = countTokens(turn.prompt || '');
		const reply = countTokens(turn.reply || '');
		let docs = 0;
		if (Array.isArray(turn.docs)) {
			for (const d of turn.docs) docs += countTokens(d.text || '');
		}
		const thinking = countTokens(turn.thinking || '');

		let imageCount = 0;
		let richDocCount = 0;
		let textFileCount = 0;
		let pastedExactCount = 0;
		let pastedFileExactTokens = 0;
		let otherFileCount = 0;
		if (Array.isArray(turn.files)) {
			for (const f of turn.files) {
				if (isImageFile(f)) {
					imageCount += 1;
				} else {
					const exact = getPastedFileTokens(f?.name);
					if (exact > 0) {
						pastedExactCount += 1;
						pastedFileExactTokens += exact;
					} else if (isRichDocFile(f)) {
						richDocCount += 1;
						otherFileCount += 1;
					} else {
						textFileCount += 1;
						otherFileCount += 1;
					}
				}
			}
		}

		const entry = {
			fp,
			prompt,
			reply,
			docs,
			thinking,
			imageCount,
			richDocCount,
			textFileCount,
			pastedExactCount,
			pastedFileExactTokens,
			otherFileCount
		};
		if (turnTokenCache.size >= MAX_TURN_CACHE) {
			const firstKey = turnTokenCache.keys().next().value;
			if (firstKey !== undefined) turnTokenCache.delete(firstKey);
		}
		turnTokenCache.set(id, entry);
		return entry;
	}

	/**
	 * Convert Grok API `responses` array (`sender: 'human' | 'assistant'`) into
	 * Orbit's canonical turn pairs `[{ id, prompt, reply, thinking, files, docs, model, createdAt }]`.
	 */
	function parseConversation(data) {
		const list = Array.isArray(data?.responses) ? data.responses : [];
		if (list.length === 0) return [];
		const sorted = [...list].sort((a, b) => {
			const ta = Date.parse(a?.createTime || '') || 0;
			const tb = Date.parse(b?.createTime || '') || 0;
			return ta - tb;
		});
		const turns = [];
		let pendingPrompt = null;
		for (const item of sorted) {
			if (!item || typeof item !== 'object') continue;
			const sender = String(item.sender || '').toLowerCase();
			const msg = typeof item.message === 'string' ? item.message.trim() : '';
			const files = Array.isArray(item.fileAttachmentsMetadata)
				? item.fileAttachmentsMetadata.map((f) => ({
					name: typeof f?.fileName === 'string' ? f.fileName : (typeof f?.name === 'string' ? f.name : 'file'),
					mime: typeof f?.mimeType === 'string' ? f.mimeType : ''
				}))
				: [];
			const ts = Date.parse(item.createTime || '');
			const createdAt = Number.isFinite(ts) ? ts : null;

			if (sender === 'human' || sender === 'user') {
				if (pendingPrompt) turns.push(pendingPrompt);
				pendingPrompt = {
					id: String(item.responseId || `u_${turns.length}`),
					prompt: msg,
					files,
					reply: '',
					docs: [],
					thinking: '',
					model: '',
					createdAt
				};
			} else {
				const thinking = typeof item.thinkingTrace === 'string' ? item.thinkingTrace.trim() : '';
				const model = typeof item.model === 'string' ? item.model.trim() : '';
				if (pendingPrompt) {
					pendingPrompt.reply = msg;
					pendingPrompt.thinking = thinking;
					pendingPrompt.model = model;
					if (!pendingPrompt.createdAt && createdAt) pendingPrompt.createdAt = createdAt;
					turns.push(pendingPrompt);
					pendingPrompt = null;
				} else {
					turns.push({
						id: String(item.responseId || `a_${turns.length}`),
						prompt: '',
						files,
						reply: msg,
						docs: [],
						thinking,
						model,
						createdAt
					});
				}
			}
		}
		if (pendingPrompt) turns.push(pendingPrompt);
		return turns;
	}

	/**
	 * Merge ordered virtual-scroller DOM snapshots (`{ id, role, text, attachments }`)
	 * into canonical turns so off-screen rows scrolled out of `data-transcript-renderer="plane"`
	 * remain counted in context metrics.
	 */
	function parseDomSnapshots(rows) {
		const list = Array.isArray(rows) ? rows : [];
		const turns = [];
		let pending = null;
		for (const row of list) {
			if (!row || typeof row !== 'object') continue;
			const role = row.role === 'user' ? 'user' : 'assistant';
			const text = typeof row.text === 'string' ? row.text.trim() : '';
			const files = Array.isArray(row.attachments) ? row.attachments : [];
			if (role === 'user') {
				if (pending) turns.push(pending);
				pending = {
					id: String(row.id || `dom_${turns.length}`),
					prompt: text,
					files,
					reply: '',
					docs: [],
					thinking: '',
					model: '',
					createdAt: null,
					planeY: typeof row.y === 'number' && Number.isFinite(row.y) ? row.y : null
				};
			} else if (pending) {
				pending.reply = text;
				if (row.model) pending.model = row.model;
				turns.push(pending);
				pending = null;
			} else {
				turns.push({
					id: String(row.id || `dom_${turns.length}`),
					prompt: '',
					files,
					reply: text,
					docs: [],
					thinking: '',
					model: row.model || '',
					createdAt: null,
					planeY: typeof row.y === 'number' && Number.isFinite(row.y) ? row.y : null
				});
			}
		}
		if (pending) turns.push(pending);
		return turns;
	}

	function computeMetrics(turns, plan) {
		const list = Array.isArray(turns) ? turns : [];
		let promptTokens = 0;
		let replyTokens = 0;
		let docsTokens = 0;
		let thinkingTokens = 0;
		let imageCount = 0;
		let richDocCount = 0;
		let textFileCount = 0;
		let pastedExactCount = 0;
		let pastedFileExactTokens = 0;
		let otherFileCount = 0;
		const modelCounts = new Map();
		let latestModel = null;

		for (let i = 0; i < list.length; i++) {
			const turn = list[i];
			const c = countCached(turn, i);
			promptTokens += c.prompt;
			replyTokens += c.reply;
			docsTokens += c.docs;
			thinkingTokens += c.thinking;
			imageCount += c.imageCount;
			richDocCount += c.richDocCount;
			textFileCount += c.textFileCount;
			pastedExactCount += c.pastedExactCount;
			pastedFileExactTokens += c.pastedFileExactTokens;
			otherFileCount += c.otherFileCount;
			if (turn.model) {
				modelCounts.set(turn.model, (modelCounts.get(turn.model) || 0) + 1);
				latestModel = turn.model;
			}
		}

		const totalTokens = promptTokens + replyTokens + docsTokens;
		const imageEst = GC.IMAGE_TOKEN_ESTIMATE ?? 1000;
		const richDocEst = GC.RICH_DOC_TOKEN_ESTIMATE ?? 12000;
		const textFileEst = GC.TEXT_FILE_TOKEN_ESTIMATE ?? 4000;
		const sysBase = GC.SYSTEM_BASE_TOKEN_ESTIMATE ?? 2000;
		const perTurn = GC.TURN_OVERHEAD_TOKEN_ESTIMATE ?? 120;
		const thinkMult = GC.THINKING_OVERHEAD_MULTIPLIER ?? 2.5;
		const thinkCap = GC.THINKING_OVERHEAD_TURN_CAP ?? 16000;

		const imageEstimatedTokens = imageCount * imageEst;
		const richDocEstimatedTokens = richDocCount * richDocEst;
		const textFileEstimatedTokens = textFileCount * textFileEst;
		const attachmentsEstimatedTokens = imageEstimatedTokens + richDocEstimatedTokens + textFileEstimatedTokens + pastedFileExactTokens;
		const systemOverheadTokens = list.length > 0 ? sysBase + list.length * perTurn : 0;

		let reasoningEstimatedTokens = 0;
		for (let i = 0; i < list.length; i++) {
			const c = countCached(list[i], i);
			if (c.thinking > 0) {
				reasoningEstimatedTokens += Math.min(thinkCap, Math.round(c.thinking * thinkMult));
			}
		}

		const hiddenOverheadTokens = attachmentsEstimatedTokens + systemOverheadTokens + reasoningEstimatedTokens;
		const weightedTotalTokens = totalTokens + hiddenOverheadTokens;

		const window = typeof GC.planWindow === 'function' ? GC.planWindow(plan) : null;
		const pct = window ? (totalTokens / window) * 100 : null;
		const weightedPct = window ? (weightedTotalTokens / window) * 100 : null;
		const totalFiles = imageCount + otherFileCount + pastedExactCount;

		const models = [...modelCounts.entries()]
			.sort((a, b) => b[1] - a[1])
			.map(([name, turnCount]) => ({ name, turns: turnCount }));

		return {
			turns: list.length,
			totalTokens,
			weightedTotalTokens,
			window,
			pct,
			weightedPct,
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
				totalFiles
			},
			models,
			latestModel
		};
	}

	GC.conversation = {
		countTokens,
		countDraftTokens,
		parseConversation,
		parseDomSnapshots,
		computeMetrics,
		recordPastedFileTokens,
		removePastedFileTokens,
		getPastedFileTokens,
		loadPastedFileTokens
	};
})();
