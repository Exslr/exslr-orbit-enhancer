// What the two RPC answers turn into. Usage from real Pro and free responses; the
// conversation from a real one-turn chat plus turns built to the recorded shapes.
const { load, fixture, section, t, report } = require('./harness');

const ctx = load('src/content/constants.js', 'src/vendor/o200k_base.js', 'src/content/conversation.js');
const GC = ctx.GeminiCounter;

section('usage: real responses');
const pro = GC.parseUsage(fixture('usage-pro.json'));
t('Pro: kind 1 is the 5-hour window, as a percentage', pro.session.utilization === 67, JSON.stringify(pro.session));
t('Pro: kind 2 is the weekly window', Math.abs(pro.weekly.utilization - 23.2) < 0.01, JSON.stringify(pro.weekly));
t('Pro: reset is epoch seconds turned ISO', pro.session.resets_at === new Date(1792284410 * 1000).toISOString());
const free = GC.parseUsage(fixture('usage-free.json'));
t('free: windows are reported, at 0%', free.session.utilization === 0 && free.weekly.utilization === 0);

section('usage: shapes that must not render');
t('no list is no usage', GC.parseUsage([2, null]) === null);
t('a ratio out of range is skipped', GC.parseUsage([2, [[1, 1.5, 1, [[1, 0]]]]]) === null);
t('a ratio that is not a number is skipped', GC.parseUsage([2, [[1, 'x', 1, [[1, 0]]]]]) === null);
t('an unknown kind is ignored', GC.parseUsage([2, [[1, 0.5, 4, [[1, 0]]]]]) === null);
const noReset = GC.parseUsage([2, [[1, 0.5, 1, null]]]);
t('a window without a reset time keeps its figure', noReset.session.utilization === 50 && noReset.session.resets_at === null);
t('windowEnded: past reset', GC.windowEnded({ resets_at: new Date(Date.now() - 1000).toISOString() }));
t('windowEnded: no reset time has not ended', !GC.windowEnded({ resets_at: null }));
{
	// Gemini's windows are a fixed grid: the one after an ended window started at its end.
	const H5 = 5 * 3600e3;
	const endedAt = Date.now() - 2 * H5 - 60e3;
	const next = GC.currentWindow({ utilization: 80, resets_at: new Date(endedAt).toISOString() }, 'session');
	t('currentWindow: an ended window gives the one running now, empty', next.utilization === 0 && Date.parse(next.resets_at) === endedAt + 3 * H5);
	const live = { utilization: 30, resets_at: new Date(Date.now() + 60e3).toISOString() };
	t('currentWindow: a running window is left as it is', GC.currentWindow(live, 'session') === live);
	const week = GC.currentWindow({ utilization: 50, resets_at: new Date(Date.now() - 1000).toISOString() }, 'weekly');
	t('currentWindow: the weekly one rolls by a week', Math.abs(Date.parse(week.resets_at) - (Date.now() - 1000 + 7 * 24 * 3600e3)) < 50);
}

section('account from the path');
t('/u/1/app is account 1', GC.accountFromPath('/u/1/app/abc') === '1');
t('/app is account 0', GC.accountFromPath('/app') === '0');
t('/u/12 is account 12', GC.accountFromPath('/u/12') === '12');

section('conversation: real one-turn chat');
const real = GC.conversation.parseConversation({ turns: fixture('hello-conversation.json')[0] });
t('one turn', real.length === 1);
t('prompt text', real[0].prompt === 'Reply with just the word: hello', real[0].prompt);
t('reply text', real[0].reply === 'hello', real[0].reply);
t('model name as Gemini shows it', real[0].model === '3.1 Pro');
t('created at, in ms', real[0].createdAt === 1792267777000);
const realMetrics = GC.conversation.computeMetrics(real);
// "Reply with just the word: hello" + "hello", not the thinking.
const expected = ctx.GPTTokenizer_o200k_base.countTokens('Reply with just the word: hello') + ctx.GPTTokenizer_o200k_base.countTokens('hello');
t('count is prompt + reply, thinking left out', realMetrics.totalTokens === expected, `${realMetrics.totalTokens} vs ${expected}`);

section('conversation: drafts, documents, files, order');
function draft(id, text, extra = {}) {
	const d = new Array(38).fill(null);
	d[0] = id;
	d[1] = [text];
	for (const [k, v] of Object.entries(extra)) d[k] = v;
	return d;
}
function turn({ id, prompt, drafts, chosen, model = '', seconds, files }) {
	const response = new Array(32).fill(null);
	response[0] = drafts;
	response[3] = chosen;
	response[21] = model;
	const p = [prompt, null, null, null, files ? [[null, null, null, files]] : [[]]];
	return [['c_x', id], null, [p, 2], response, [seconds, 0]];
}
const docText = '# Report\n\nLong findings here.';
const turns = GC.conversation.parseConversation({
	turns: [
		// newest first, as the RPC sends them
		turn({ id: 'r_2', prompt: 'second', drafts: [draft('rc_a', 'draft A'), draft('rc_b', 'draft B')], chosen: 'rc_b', model: '3.1 Flash', seconds: 20 }),
		turn({
			id: 'r_1', prompt: 'first',
			drafts: [draft('rc_x', "I've completed your research.\n\nhttp://googleusercontent.com/immersive_entry_chip/0", { 30: [['im_1', null, 'Job Research', 'task', docText]] })],
			chosen: 'rc_x', model: '3.1 Pro', seconds: 10,
			files: [[null, 11, 'report.pdf', null, null, 'tok', null, [], 1, [1, 0], null, 'application/pdf']]
		})
	]
});
t('oldest first', turns[0].prompt === 'first' && turns[1].prompt === 'second');
t('the draft on screen, not the first one', turns[1].reply === 'draft B');
t('Deep Research document read', turns[0].docs.length === 1 && turns[0].docs[0].title === 'Job Research' && turns[0].docs[0].text === docText);
t('uploaded file: name and type', turns[0].files[0]?.name === 'report.pdf' && turns[0].files[0]?.mime === 'application/pdf');
t('document chip placeholder is not counted or exported', GC.conversation.cleanReply(turns[0].reply) === "I've completed your research.");
const m = GC.conversation.computeMetrics(turns);
{
	// Text that only mentions a special token counted 0 before: the tokenizer threw on it.
	const special = GC.conversation.computeMetrics([{ prompt: 'what does <|endoftext|> mean?', reply: 'It ends a document.', docs: [], files: [] }]);
	t('a message mentioning <|endoftext|> is still counted', special.totalTokens > 5, String(special.totalTokens));
}
const count = (s) => ctx.GPTTokenizer_o200k_base.countTokens(s);
t('documents count toward the total', m.totalTokens === count('first') + count("I've completed your research.") + count(docText) + count('second') + count('draft B'), String(m.totalTokens));

section('conversation: a moved field reads as missing, never throws');
let threw = false;
let odd;
try {
	odd = GC.conversation.parseConversation({ turns: [null, 'x', [1, 2, 3], [[], null, 'nope', { a: 1 }]] });
} catch {
	threw = true;
}
t('no throw on garbage', !threw);
t('garbage turns are empty, not invented', odd.every((x) => x.prompt === '' && x.reply === ''));
t('nothing at all is no turns', GC.conversation.parseConversation(null).length === 0);

section('plan window & compact token formatting');
{
	t('PLAN_WINDOWS defines FREE/PLUS/PRO/ULTRA',
		GC.PLAN_WINDOWS.FREE === 32000 && GC.PLAN_WINDOWS.PLUS === 128000 &&
		GC.PLAN_WINDOWS.PRO === 1000000 && GC.PLAN_WINDOWS.ULTRA === 1000000);
	t('planWindow resolves case-insensitively', GC.planWindow('pro') === 1000000 && GC.planWindow('FREE') === 32000 && GC.planWindow('Plus') === 128000);
	t('planWindow returns null for unknown or inherited names',
		GC.planWindow(null) === null && GC.planWindow('') === null && GC.planWindow('UNKNOWN') === null && GC.planWindow('toString') === null);
	t('formatCompactTokens formats M, K, and small numbers cleanly',
		GC.formatCompactTokens(1000000) === '1M' &&
		GC.formatCompactTokens(1500000) === '1.5M' &&
		GC.formatCompactTokens(128000) === '128K' &&
		GC.formatCompactTokens(32000) === '32K' &&
		GC.formatCompactTokens(12500) === '12.5K' &&
		GC.formatCompactTokens(999950) === '1M' &&
		GC.formatCompactTokens(999) === '999' &&
		GC.formatCompactTokens(0) === '0' &&
		GC.formatCompactTokens(-10) === '0' &&
		GC.formatCompactTokens(NaN) === '0');
}

section('conversation: thinking, breakdown, attachments, and models');
{
	t('real fixture extracts thinking summary from draft[37][0][0]',
		real[0].thinking.includes('Defining the task') && real[0].thinking.includes('sole response'), real[0].thinking);
	t('real fixture reports thinkingTokens separately from totalTokens',
		realMetrics.breakdown.thinkingTokens === count(real[0].thinking) &&
		realMetrics.breakdown.thinkingTokens > 0 &&
		realMetrics.totalTokens === realMetrics.breakdown.promptTokens + realMetrics.breakdown.replyTokens + realMetrics.breakdown.docsTokens);
	t('real fixture exposes latestModel and models list',
		realMetrics.latestModel === '3.1 Pro' &&
		realMetrics.models.length === 1 &&
		realMetrics.models[0].name === '3.1 Pro' &&
		realMetrics.models[0].turns === 1);

	const richRaw = [
		// newest first
		turn({
			id: 'rt_3',
			prompt: 'summarize it',
			drafts: [draft('rc_3', 'Done.', { 37: [['Final check of summary']] })],
			chosen: 'rc_3',
			model: '3.1 Pro',
			seconds: 30
		}),
		turn({
			id: 'rt_2',
			prompt: 'describe these files',
			drafts: [draft('rc_2', 'Two images and a pdf.', { 30: [['im_2', null, 'Canvas', 'task', 'Extra canvas body']], 37: [['Inspecting attachments']] })],
			chosen: 'rc_2',
			model: '3.1 Flash',
			seconds: 20,
			files: [
				[null, 11, 'photo', null, null, 'tok1', null, [], 1, [1, 0], null, 'image/png'],
				[null, 11, 'diagram.WEBP', null, null, 'tok2', null, [], 1, [1, 0], null, ''],
				[null, 11, 'spec.pdf', null, null, 'tok3', null, [], 1, [1, 0], null, 'application/pdf']
			]
		}),
		turn({
			id: 'rt_1',
			prompt: 'hello',
			drafts: [draft('rc_1', 'hi there')],
			chosen: 'rc_1',
			model: '3.1 Pro',
			seconds: 10
		})
	];
	const parsed = GC.conversation.parseConversation({ turns: richRaw });
	const metrics = GC.conversation.computeMetrics(parsed);
	const expPrompt = count('hello') + count('describe these files') + count('summarize it');
	const expReply = count('hi there') + count('Two images and a pdf.') + count('Done.');
	const expDocs = count('Extra canvas body');
	const expThinking = count('Inspecting attachments') + count('Final check of summary');
	t('breakdown separates prompt, reply, docs, and thinking tokens',
		metrics.breakdown.promptTokens === expPrompt &&
		metrics.breakdown.replyTokens === expReply &&
		metrics.breakdown.docsTokens === expDocs &&
		metrics.breakdown.thinkingTokens === expThinking,
		JSON.stringify(metrics.breakdown));
	t('totalTokens equals prompt + reply + docs (thinking excluded)', metrics.totalTokens === expPrompt + expReply + expDocs);
	t('attachments classify image MIME and image extension vs other files',
		metrics.attachments.imageCount === 2 &&
		metrics.attachments.otherFileCount === 1 &&
		metrics.attachments.totalFiles === 3,
		JSON.stringify(metrics.attachments));
	t('imageEstimatedTokens uses imageCount * IMAGE_TOKEN_ESTIMATE',
		metrics.breakdown.imageEstimatedTokens === 2 * (GC.IMAGE_TOKEN_ESTIMATE || 258),
		String(metrics.breakdown.imageEstimatedTokens));
	t('models ordered by most recent usage with turn counts',
		metrics.latestModel === '3.1 Pro' &&
		metrics.models.length === 2 &&
		metrics.models[0].name === '3.1 Pro' && metrics.models[0].turns === 2 &&
		metrics.models[1].name === '3.1 Flash' && metrics.models[1].turns === 1,
		JSON.stringify(metrics.models));
}

section('conversation: per-turn token cache hit and invalidation');
{
	const origCount = ctx.GPTTokenizer_o200k_base.countTokens;
	let calls = 0;
	ctx.GPTTokenizer_o200k_base.countTokens = (text, opts) => {
		calls++;
		return origCount(text, opts);
	};
	try {
		const sample = [{ id: 'cache_turn_1', prompt: 'Hello cache', reply: 'Cached reply', thinking: 'Thought', docs: [], files: [], model: '3.1 Pro' }];
		const first = GC.conversation.computeMetrics(sample);
		const afterFirst = calls;
		const second = GC.conversation.computeMetrics([{ ...sample[0] }]);
		const afterSecond = calls;
		t('first computeMetrics invokes tokenizer', afterFirst > 0);
		t('second computeMetrics on unchanged turn hits cache (0 new calls)', afterSecond === afterFirst && second.totalTokens === first.totalTokens, `${afterFirst} -> ${afterSecond}`);

		const edited = [{ ...sample[0], reply: 'Edited reply with more words now' }];
		const third = GC.conversation.computeMetrics(edited);
		t('editing a turn invalidates cache and recomputes tokens', calls > afterSecond && third.totalTokens !== first.totalTokens, `${first.totalTokens} -> ${third.totalTokens}`);
	} finally {
		ctx.GPTTokenizer_o200k_base.countTokens = origCount;
	}
}

section('conversation: countDraftTokens');
{
	t('empty and non-string drafts count as 0',
		GC.conversation.countDraftTokens('') === 0 &&
		GC.conversation.countDraftTokens(null) === 0 &&
		GC.conversation.countDraftTokens(undefined) === 0 &&
		GC.conversation.countDraftTokens(123) === 0);
	t('normal draft matches o200k_base count', GC.conversation.countDraftTokens('Hello Gemini world') === count('Hello Gemini world'));
	t('draft mentioning special tokens is counted safely', GC.conversation.countDraftTokens('explain <|endoftext|> please') > 3);
}

section('conversation: mergeTurns');
{
	const t1 = { id: 'r_1', prompt: 'p1', reply: 'a1' };
	const t2 = { id: 'r_2', prompt: 'p2', reply: 'a2' };
	const t2Edited = { id: 'r_2', prompt: 'p2', reply: 'a2-updated' };
	const t3 = { id: 'r_3', prompt: 'p3', reply: 'a3' };
	const merged = GC.conversation.mergeTurns([t1, t2], [t2Edited, t3]);
	t('preserves chronological order, updates matching id in place, appends newer turns',
		merged.length === 3 &&
		merged[0].id === 'r_1' &&
		merged[1].id === 'r_2' && merged[1].reply === 'a2-updated' &&
		merged[2].id === 'r_3',
		JSON.stringify(merged));
	t('empty cache returns incoming copy', GC.conversation.mergeTurns([], [t1, t2]).map((x) => x.id).join(',') === 'r_1,r_2');
	t('empty incoming returns cached copy', GC.conversation.mergeTurns([t1, t2], []).map((x) => x.id).join(',') === 'r_1,r_2');
	const anon1 = { id: '', prompt: 'anon1', reply: '' };
	const anon2 = { id: '', prompt: 'anon2', reply: '' };
	const withAnon = GC.conversation.mergeTurns([anon1, t1], [t1, anon2]);
	t('turns without id are preserved without colliding', withAnon.length === 3 && withAnon[0] === anon1 && withAnon[2] === anon2);
}

section('weighted context estimation, 60% attention redline & dock thresholds');
{
	t('IMAGE_TOKEN_ESTIMATE updated to 300 and rich/text file weights calibrated',
		GC.IMAGE_TOKEN_ESTIMATE === 300 &&
		GC.RICH_DOC_TOKEN_ESTIMATE === 3000 &&
		GC.TEXT_FILE_TOKEN_ESTIMATE === 1500);
	t('hasAttentionRedline enables 60% redline strictly for >= 512K windows',
		GC.hasAttentionRedline(32000) === false &&
		GC.hasAttentionRedline(128000) === false &&
		GC.hasAttentionRedline(256000) === false &&
		GC.hasAttentionRedline(512000) === true &&
		GC.hasAttentionRedline(1000000) === true &&
		GC.hasAttentionRedline(2000000) === true);
	t('contextLevel applies 60% redline for >= 512K windows (<45 cyan, 45-59.9 caution, >=60 warn)',
		GC.contextLevel(0) === '' &&
		GC.contextLevel(44.9) === '' &&
		GC.contextLevel(45) === 'caution' &&
		GC.contextLevel(59.9) === 'caution' &&
		GC.contextLevel(60) === 'warn' &&
		GC.contextLevel(95) === 'warn' &&
		GC.contextLevel(60, { windowLimit: 1000000 }) === 'warn');
	t('contextLevel applies 75%/90% capacity thresholds for < 512K windows (32K/128K/256K)',
		GC.contextLevel(63, { windowLimit: 32000 }) === '' &&
		GC.contextLevel(74.9, { windowLimit: 128000 }) === '' &&
		GC.contextLevel(75, { windowLimit: 128000 }) === 'caution' &&
		GC.contextLevel(89.9, { windowLimit: 256000 }) === 'caution' &&
		GC.contextLevel(90, { windowLimit: 32000 }) === 'warn');
	t('dockUsageLevel applies anti-anxiety thresholds (<70 calm, 70-84 caution, >=85 warn)',
		GC.dockUsageLevel(0) === '' &&
		GC.dockUsageLevel(69.9) === '' &&
		GC.dockUsageLevel(70) === 'caution' &&
		GC.dockUsageLevel(84.9) === 'caution' &&
		GC.dockUsageLevel(85) === 'warn');

	GC.conversation.recordPastedFileTokens('pasted-text-120000.txt', 2345);
	const weightedSample = [{
		id: 'wt_1',
		prompt: 'analyze these',
		reply: 'sure thing',
		thinking: 'carefully inspecting all files',
		docs: [],
		files: [
			{ name: 'shot.png', mime: 'image/png' },
			{ name: 'deck.pdf', mime: 'application/pdf' },
			{ name: 'notes.md', mime: 'text/markdown' },
			{ name: 'pasted-text-120000.txt', mime: 'text/plain' }
		],
		model: '3.1 Pro'
	}];
	const wm = GC.conversation.computeMetrics(weightedSample);
	t('classifies images, rich docs, text files, and smart-pasted exact .txt separately',
		wm.attachments.imageCount === 1 &&
		wm.attachments.richDocCount === 1 &&
		wm.attachments.textFileCount === 1 &&
		wm.attachments.pastedExactCount === 1 &&
		wm.breakdown.imageEstimatedTokens === 300 &&
		wm.breakdown.richDocEstimatedTokens === 3000 &&
		wm.breakdown.textFileEstimatedTokens === 1500 &&
		wm.breakdown.pastedFileExactTokens === 2345,
		JSON.stringify(wm.breakdown));
	t('weightedTotalTokens includes visible text + attachments + system/turn framing + hidden reasoning',
		wm.breakdown.systemOverheadTokens === GC.SYSTEM_BASE_TOKEN_ESTIMATE + GC.TURN_OVERHEAD_TOKEN_ESTIMATE &&
		wm.breakdown.reasoningEstimatedTokens > 0 &&
		wm.weightedTotalTokens === wm.totalTokens + wm.breakdown.hiddenOverheadTokens,
		`${wm.weightedTotalTokens} vs ${wm.totalTokens} + ${wm.breakdown.hiddenOverheadTokens}`);
	GC.conversation.removePastedFileTokens('pasted-text-120000.txt');

	// Size-based attachment token calibration.
	t('estimateAttachmentTokensFromSize scales small vs large PDFs realistically and caps extreme sizes',
		GC.estimateAttachmentTokensFromSize('image', 80 * 1024) === 258 &&
		GC.estimateAttachmentTokensFromSize('image', 900 * 1024) === 450 &&
		GC.estimateAttachmentTokensFromSize('richDoc', 30 * 1024) === 1280 &&
		GC.estimateAttachmentTokensFromSize('richDoc', 500 * 1024) === 4530 &&
		GC.estimateAttachmentTokensFromSize('richDoc', 20 * 1024 * 1024) === 12000);

	// Per-conversation context memory: locks per-file estimates, does not bump changedAt on unchanged recompute, prunes after 15 days.
	const t0 = 1_770_000_000_000;
	const dayMs = 24 * 60 * 60 * 1000;
	const convTurns = [{
		id: 'mem_1',
		prompt: 'review this contract',
		reply: 'looks good',
		thinking: '',
		docs: [],
		files: [{ name: 'contract.pdf', mime: 'application/pdf' }],
		model: '3.1 Pro'
	}];
	const firstRun = GC.conversation.computeMetrics(convTurns, {
		conversationId: 'conv_mem_1',
		persist: true,
		now: t0,
		rng: () => 0.25
	});
	const lockedDocTokens = firstRun.breakdown.richDocEstimatedTokens;
	t('per-conversation unmeasured PDF rolls within [1800, 4200] and caches snapshot',
		lockedDocTokens >= 1800 && lockedDocTokens <= 4200 &&
		GC.conversation.getCachedConversation('conv_mem_1', t0)?.weightedTotalTokens === firstRun.weightedTotalTokens);

	// Recomputing 5 days later with a different rng must reuse the locked value and NOT bump changedAt.
	const secondRun = GC.conversation.computeMetrics(convTurns, {
		conversationId: 'conv_mem_1',
		persist: true,
		now: t0 + 5 * dayMs,
		rng: () => 0.95
	});
	const rawEntryAfterUnchanged = GC.conversation._contextStore._readRawState().convs['conv_mem_1'];
	t('unchanged recompute reuses locked attachment tokens and preserves original changedAt',
		secondRun.breakdown.richDocEstimatedTokens === lockedDocTokens &&
		rawEntryAfterUnchanged?.changedAt === t0);

	// After 15 days without data change, the conversation record auto-expires.
	t('record older than 15 days without data change is automatically deleted',
		GC.conversation.getCachedConversation('conv_mem_1', t0 + 15 * dayMs) === null &&
		!GC.conversation._contextStore._readRawState().convs['conv_mem_1']);

	// Uploaded local file measurement is claimed by the conversation and locked.
	GC.conversation.recordUploadedFile('spec.pdf', { tokens: 2150, exact: false, kind: 'richDoc', now: t0 });
	const uploadedRun = GC.conversation.computeMetrics([{
		id: 'up_1',
		prompt: 'read spec',
		reply: 'done',
		thinking: '',
		docs: [],
		files: [{ name: 'spec.pdf', mime: 'application/pdf' }],
		model: '3.1 Pro'
	}], { conversationId: 'conv_up_1', persist: true, now: t0 });
	t('uploaded local file size estimate is claimed and locked for the conversation',
		uploadedRun.breakdown.richDocEstimatedTokens === 2150);
}

process.exit(report('parsing'));
