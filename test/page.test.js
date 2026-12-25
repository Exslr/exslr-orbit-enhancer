// The content scripts as shipped, on the page shape Gemini had on 2026-10-18,
// with a fake bridge in place of the page world.
const { El, loadWith, run, fakeChrome, geminiPage, fixture, flush, section, t, report } = require('./harness');

const CONTENT = [
	'src/content/constants.js',
	'src/content/i18n.js',
	'src/content/bridge-client.js',
	'src/vendor/o200k_base.js',
	'src/content/conversation.js',
	'src/content/export.js',
	'src/content/ui.js',
	'src/content/outline.js',
	'src/content/enhancements.js',
	'src/content/folders.js',
	'src/content/snippets.js'
];

// Where the parts end up: the export button's container in the top bar, the
// token count first in the usage row.
const headerOf = (dom) => dom.right.children.find((c) => c.classList.contains('gc-header'));
const rowOf = (dom) => dom.inner.lastElementChild;
const chipBoxOf = (dom) => dom.column.children.find((c) => c.classList.contains('gc-chipBox'));
const chipOf = (dom) => chipBoxOf(dom)?.children.find((c) => c.classList.contains('gc-chip'));
const shown = (el) => !!el && !el.classList.contains('gc-hidden');

const later = (ms) => new Date(Date.now() + ms).toISOString();

/** Wait until `cond()` holds, up to `ms`: real timers, without betting on how busy the machine is. */
async function waitFor(cond, ms = 4000) {
	const end = Date.now() + ms;
	while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
	return cond();
}

/** A promise with its resolve and reject handed out, to finish requests in a chosen order. */
function deferred() {
	let resolve, reject;
	const promise = new Promise((a, b) => { resolve = a; reject = b; });
	return { promise, resolve, reject };
}

/** The recorded Pro reading, its reset times moved to 4h and 4d 2h from now so it never goes stale. */
function liveUsage() {
	const u = fixture('usage-pro.json');
	const now = Math.floor(Date.now() / 1000);
	for (const w of u[1]) w[3][0][0] = now + (w[2] === 1 ? 4 * 3600 + 30 : (4 * 24 + 2) * 3600 + 30);
	return u;
}

/** Load everything up to main.js, swap the bridge, then start main.js. */
async function page({ pathname = '/u/1/app/80eeb4ca73c8a8fa', store = {}, usage = liveUsage(), turns = fixture('hello-conversation.json')[0], build } = {}) {
	const chrome = fakeChrome(store);
	let dom;
	const ctx = loadWith({ chrome, pathname, setup: (c) => { dom = geminiPage(c); build?.(c, dom); } }, ...CONTENT);
	const calls = { usage: 0, conversation: [], conversationOpts: [] };
	ctx.GeminiCounter.bridge = {
		requestUsage: async () => { calls.usage++; return { data: typeof usage === 'function' ? usage() : usage, build: 'boq_test' }; },
		requestConversation: async (id, opts) => {
			calls.conversation.push(id);
			calls.conversationOpts.push(opts);
			const res = typeof turns === 'function' ? turns(id, opts) : turns;
			return Array.isArray(res) ? { turns: res } : res;
		}
	};
	run(ctx, 'src/content/main.js');
	for (let i = 0; i < 10; i++) await flush();
	return { ctx, dom, chrome, calls, GC: ctx.GeminiCounter };
}

(async () => {
	section('placing the parts');
	{
		const { dom, GC } = await page();
		const header = headerOf(dom);
		t('export container goes in the top bar, right before the menu’s container', header && header.nextElementSibling === dom.menu);
		t('not before the empty upsell container (that left a gap)', dom.right.children[0] === dom.upsell);
		t('export button is off by default until enabled in settings', header.children.length === 0);
		const row = dom.inner.lastElementChild;
		t('usage row goes inside the input card, after the field', row?.classList.contains('gc-usageRow') && dom.fieldset.nextElementSibling === row);
		t('in the in-card look', row.classList.contains('gc-usageRow--inCard'));
		t('nothing left under the card', dom.container.nextElementSibling === dom.disclaimer);
		t('the open chat is the one in the path', GC.main.readState().conversationId === '80eeb4ca73c8a8fa');
	}
	{
		const { dom } = await page({ store: { 'gc:settings': { exportButton: true } } });
		const header = headerOf(dom);
		t('when enabled, the top bar holds only the export button', header.children.length === 1 && header.children[0].classList.contains('gc-exportBtn'));
	}
	{
		// No right section: the top bar itself is the second tier.
		const { dom } = await page({ build: (c, d) => { d.right.remove(); } });
		t('without the right section, first in the top bar', dom.topBar.firstElementChild?.classList.contains('gc-header'));
	}
	{
		// A card without its inner block: the row goes right under the card instead.
		const { dom, GC, chrome } = await page({ build: (c, d) => { d.inner.remove(); d.area.appendChild(d.fieldset); } });
		const row = dom.container.nextElementSibling;
		t('no inner block: right under the card\u2019s container', row?.classList.contains('gc-usageRow') && row.nextElementSibling === dom.disclaimer);
		t('in the outside look', !row.classList.contains('gc-usageRow--inCard'));
		GC.main.tick();
		for (let i = 0; i < 5; i++) await flush();
		t('reports name the fallback tier', chrome._store['gc:diag']?.composer === 'container', chrome._store['gc:diag']?.composer);
	}

	section('token count');
	{
		const { dom, calls, GC } = await page();
		const chip = chipOf(dom);
		t('the open chat is read by its id', calls.conversation[0] === '80eeb4ca73c8a8fa');
		t('the chip sits at the top left of the chat column', dom.column.firstElementChild === chipBoxOf(dom) && !!chip);
		t('chip shows the weighted count with ~ prefix by default', /^Token Counter: ~?[\d,.\s]+ tokens$/.test(chip?.textContent || ''), chip?.textContent);
		t('the usage row has no chip in it', !rowOf(dom).children.some((c) => c.classList.contains('gc-chip')));
		chip.click();
		const pop = GC.ui && dom.right.parentElement.parentElement.children.find((c) => c.classList.contains('gc-popover'));
		t('clicking the chip opens the popover', pop && !pop.classList.contains('gc-hidden'));
		const popText = pop.textContent;
		const head = pop.querySelector('.gc-popover__head');
		const plans = pop.querySelectorAll('.gc-popover__plan');
		t('popover header shows auto-extracted conversation model and neutral badge',
			head?.querySelector('.gc-popover__model')?.textContent === '3.1 Pro' &&
			head?.querySelector('.gc-popover__planBadge')?.textContent === 'Context window',
			head?.textContent);
		t('popover splits visible exact text and weighted hidden overhead sections',
			popText.includes('Visible text (exact)') &&
			popText.includes('Prompts') &&
			popText.includes('Replies') &&
			popText.includes('Attachments & hidden overhead (est.)') &&
			popText.includes('Hidden reasoning') &&
			popText.includes('3.1 Pro \u00b7 1 turn'),
			popText);
		t('popover has zero hardcoded Argon or Flash-Lite rows', !popText.includes('Argon') && !popText.includes('Flash-Lite'), popText);
		t('plan strip lists all 4 plans with none marked when plan is unknown',
			plans.length === 4 && !plans.some((c) => c.classList.contains('gc-popover__plan--current')));
	}
	{
		const { dom } = await page({ turns: [] });
		t('an empty chat shows no count, not "0 tokens"', !chipOf(dom));
		t('and nothing to export', headerOf(dom).children.length === 0);
		t('the usage still shows', shown(rowOf(dom)) && rowOf(dom).textContent.includes('Hourly') && rowOf(dom).textContent.includes('67%'));
	}
	{
		const { dom, calls } = await page({ pathname: '/u/1/app' });
		t('no chat open: nothing read, no count, no export', calls.conversation.length === 0 && !chipOf(dom) && headerOf(dom).children.length === 0);
	}
	{
		const { calls } = await page({ pathname: '/gem/abc123/0123456789abcdef' });
		t('a chat inside a Gem is read too', calls.conversation[0] === '0123456789abcdef');
	}

	section('a reply ending moves the count');
	{
		let n = 1;
		const base = fixture('hello-conversation.json')[0];
		const { dom, calls, GC } = await page({ turns: () => base.slice(0, 1).concat(n > 1 ? [JSON.parse(JSON.stringify(base[0]))] : []) });
		const before = chipOf(dom).textContent;
		n = 2;
		await GC.main.handleReplyEnd();
		for (let i = 0; i < 5; i++) await flush();
		const after = chipOf(dom).textContent;
		t('conversation read again', calls.conversation.length === 2);
		t('usage read again too', calls.usage >= 2);
		t('count went up', parseInt(after.replace(/\D/g, ''), 10) > parseInt(before.replace(/\D/g, ''), 10), `${before} -> ${after}`);
	}

	section('the page\'s own busy flag ends a reply');
	{
		const { ctx, calls } = await page();
		const busy = new El('div').answers('model-response [aria-busy="true"]');
		const observe = (records) => { for (const fn of ctx.__observers) fn(records); };
		const before = calls.conversation.length;
		ctx.document.body.appendChild(busy);
		observe([{ type: 'attributes', target: { getAttribute: () => 'true' }, oldValue: 'false' }]);
		await new Promise((r) => setTimeout(r, 300));
		busy.remove();
		observe([{ type: 'attributes', target: { getAttribute: () => 'false' }, oldValue: 'true' }]);
		await new Promise((r) => setTimeout(r, 600));
		t('not yet: the flag can drop for a moment as a reply starts', calls.conversation.length === before);
		t('read again once it has stayed down', await waitFor(() => calls.conversation.length >= before + 1), String(calls.conversation.length - before));
	}
	{
		// A one-word reply raised and dropped the flag between two looks.
		const { ctx, calls } = await page();
		const before = calls.conversation.length;
		for (const fn of ctx.__observers) fn([{ type: 'attributes', target: { getAttribute: () => 'false' }, oldValue: 'true' }]);
		t('a flag seen only in the records still ends the reply', await waitFor(() => calls.conversation.length >= before + 1));
	}

	section('navigation');
	{
		const { ctx, calls, dom } = await page();
		ctx.window.location.pathname = '/u/1/app/aaaaaaaaaaaaaaaa';
		ctx.GeminiCounter.bridge.requestConversation = async (id) => { calls.conversation.push(id); return { turns: [] }; };
		ctx.GeminiCounter.main.tick();
		for (let i = 0; i < 5; i++) await flush();
		t('a new path is noticed on the next tick', calls.conversation[1] === 'aaaaaaaaaaaaaaaa');
		t('the last chat’s count does not stay on the new one', !chipOf(dom));
	}

	section('usage row');
	{
		const { dom, GC } = await page();
		const row = dom.inner.lastElementChild;
		const groups = row.children.filter((c) => c.classList.contains('gc-usageGroup'));
		const kinds = (g) => g.children.map((c) => c.className.split(' ')[0]).join(',');
		t('row visible with data', !row.classList.contains('gc-hidden'));
		t('both hourly and weekly capsules render slim horizontal bars with label, bar, and meta',
			kinds(groups[0]) === 'gc-usageLabel,gc-usageBar,gc-usageMeta' &&
			kinds(groups[1]) === 'gc-usageLabel,gc-usageBar,gc-usageMeta',
			groups.map(kinds).join(' | '));
		t('prompt library pill sits to the left of the usage bars',
			row.children[0].classList.contains('gc-usageLeftSlot') &&
			Boolean(row.children[0].querySelector('.gc-snippetsPill')));
		t('below 70%, both bars keep reset countdown visible while hiding inline percentage',
			groups[0].classList.contains('gc-usageGroup--calm') &&
			groups[0].querySelector('.gc-usagePct').classList.contains('gc-hidden') &&
			!groups[0].querySelector('.gc-usageReset').classList.contains('gc-hidden') &&
			groups[1].classList.contains('gc-usageGroup--calm') &&
			groups[1].querySelector('.gc-usagePct').classList.contains('gc-hidden') &&
			!groups[1].querySelector('.gc-usageReset').classList.contains('gc-hidden') &&
			groups[0].querySelector('.gc-usagePct').textContent === '67%' &&
			groups[1].querySelector('.gc-usagePct').textContent === '23%',
			`${groups[0].children[2].textContent} | ${groups[1].children[2].textContent}`);
		t('usage source recorded', GC.main.readState().usageFrom === 'rpc');
	}
	{
		// Independent anti-anxiety expansion: 76% hourly turns amber & expands % while 23% weekly hides % and keeps countdown.
		const now = Math.floor(Date.now() / 1000);
		const mixed = [2, [[1, 0.76, 1, [[now + 7200, 0]]], [1, 0.23, 2, [[now + 86400 * 3, 0]]]], false];
		const { dom } = await page({ usage: mixed });
		const groups = rowOf(dom).children.filter((c) => c.classList.contains('gc-usageGroup'));
		t('70%–84% hourly expands percentage in amber while <70% weekly hides percentage and keeps countdown',
			groups[0].classList.contains('gc-usageGroup--caution') &&
			!groups[0].querySelector('.gc-usagePct').classList.contains('gc-hidden') &&
			groups[0].querySelector('.gc-usagePct').textContent === '76%' &&
			!groups[0].querySelector('.gc-usageReset').classList.contains('gc-hidden') &&
			groups[1].classList.contains('gc-usageGroup--calm') &&
			groups[1].querySelector('.gc-usagePct').classList.contains('gc-hidden') &&
			!groups[1].querySelector('.gc-usageReset').classList.contains('gc-hidden'),
			`${groups[0].className} (${groups[0].children[2].textContent}) | ${groups[1].className}`);
	}
	{
		// >= 85% switches to red warn state and remains expanded.
		const now = Math.floor(Date.now() / 1000);
		const high = [2, [[1, 0.88, 1, [[now + 3600, 0]]], [1, 0.91, 2, [[now + 86400, 0]]]], false];
		const { dom } = await page({ usage: high });
		const groups = rowOf(dom).children.filter((c) => c.classList.contains('gc-usageGroup'));
		t('>= 85% switches to red warn alert and keeps percentage & countdown expanded',
			groups[0].classList.contains('gc-usageGroup--warn') &&
			!groups[0].querySelector('.gc-usagePct').classList.contains('gc-hidden') &&
			groups[1].classList.contains('gc-usageGroup--warn') &&
			!groups[1].querySelector('.gc-usagePct').classList.contains('gc-hidden'));
	}
	{
		const { dom } = await page({ store: { 'gc:settings': { snippetLibrary: false } }, usage: [2, []] });
		t('no windows and snippetLibrary off: the row stays hidden', !shown(rowOf(dom)));
		t('the count still shows', !!chipOf(dom));
	}
	{
		// A window that has already ended is never "resets in 0s": Gemini's next one
		// began at once, empty, one window length later (seen 2026-10-19).
		const ended = [2, [[1, 0.9, 1, [[Math.floor(Date.now() / 1000) - 60, 0]]], [1, 0.4, 2, [[Math.floor(Date.now() / 1000) + 3600, 0]]]], false];
		const { dom } = await page({ usage: ended });
		const groups = rowOf(dom).children.filter((c) => c.classList.contains('gc-usageGroup'));
		t('an ended window is shown as the next one, empty',
			groups[0].querySelector('.gc-usagePct').textContent === '0%' &&
			groups[0].querySelector('.gc-usageReset').textContent.includes('4h 59m') &&
			groups[0].classList.contains('gc-usageGroup--calm') &&
			groups[1].querySelector('.gc-usagePct').textContent === '40%',
			`${groups[0].children[2].textContent} | ${groups[1].children[2].textContent}`);
	}

	section('popup snapshot');
	// The page's inline data, as Gemini serves it, with the signed-in email in it.
	const withEmail = (c) => { c.document.scripts = [{ textContent: 'window.WIZ_global_data = {"SNlM0e":"tok","oPEP7c":"someone@example.com"};' }]; };
	{
		const { chrome } = await page({ build: (c) => { c.document.body.appendChild(new (require('./harness').El)('span').answers('.mavatar-user-info')); withEmail(c); } });
		const snap = chrome._store['gc:usageSnapshot:1'];
		t('snapshot written for the popup, under its account', snap && snap.session.utilization === 67);
		t('carries the account it belongs to', snap.account === '1');
		t('and its email, for the popup\u2019s picker', snap.email === 'someone@example.com');
		t('nothing under a key shared by every account', !('gc:usageSnapshot' in chrome._store));
	}
	{
		const { chrome } = await page();
		t('a page with no email in its data stores none', chrome._store['gc:usageSnapshot:1']?.email === '');
	}
	{
		const { chrome } = await page({ build: (c) => { c.document.scripts = [{ textContent: '{"oPEP7c":"not an email"}' }]; } });
		t('something that is not an email is not stored as one', chrome._store['gc:usageSnapshot:1']?.email === '');
	}
	{
		const store = { 'gc:usageSnapshot:0': { account: '0', updatedAt: 1, session: { utilization: 99, resets_at: later(3600e3) }, weekly: null } };
		// What the row showed while the live read was out, read from the page the build hook saw.
		let pageDom = null;
		let seen = null;
		const { dom, chrome } = await page({ store, build: (_c, d) => { pageDom = d; }, usage: () => { seen = pageDom.inner.lastElementChild.textContent; return [2, []]; } });
		t('the row was read while the live read was out', typeof seen === 'string');
		t('another account\u2019s stored reading is not shown', !String(seen).includes('99%') && !dom.inner.lastElementChild.textContent.includes('99%'));
		t('and stays stored for its own account', chrome._store['gc:usageSnapshot:0']?.session.utilization === 99);
	}
	{
		const store = { 'gc:usageSnapshot:1': { account: '1', updatedAt: 1, session: { utilization: 42, resets_at: later(3600e3) }, weekly: null } };
		const { dom, GC } = await page({ store, usage: () => { throw new Error('offline'); } });
		const rowText = dom.inner.lastElementChild.textContent;
		t('this account\u2019s stored reading shows while the live one fails', rowText.includes('Hourly') && rowText.includes('42%'), rowText);
		t('and is marked a seed, not a reading', GC.main.readState().seeded === true);
	}

	section('icons');
	{
		const { dom } = await page({ store: { 'gc:settings': { exportButton: true } } });
		const icon = dom.right.children.find((c) => c.classList.contains('gc-header'))?.querySelector('.gc-exportIcon');
		t('no symbol font on the page: the SVG is drawn', icon && !icon.dataset.glyph && icon.children[0]?.tag === 'svg');
	}
	{
		const { dom } = await page({
			store: { 'gc:settings': { exportButton: true } },
			build: (c) => { c.document.fonts = [{ family: '"Luminous Symbols"', status: 'loaded' }]; }
		});
		const icon = dom.right.children.find((c) => c.classList.contains('gc-header'))?.querySelector('.gc-exportIcon');
		t('Gemini\u2019s symbol font loaded: the export icon is its download glyph', icon?.dataset.glyph === 'download');
		t('and no icon name lands in the page text', !/download/.test(dom.right.textContent));
	}
	{
		const { dom } = await page({
			store: { 'gc:settings': { exportButton: true } },
			build: (c) => { c.document.fonts = [{ family: 'Luminous Symbols', status: 'loading' }]; }
		});
		const icon = dom.right.children.find((c) => c.classList.contains('gc-header'))?.querySelector('.gc-exportIcon');
		t('a font still loading is not used yet', icon && !icon.dataset.glyph);
	}

	section('plan');
	{
		const { GC, dom } = await page({
			build: (c) => {
				const info = new El('div').answers('.mavatar-user-info');
				const label = new El('span').answers('.mavatar-tier-label');
				label.textContent = 'Pro';
				info.appendChild(label);
				c.document.body.appendChild(info);
			}
		});
		GC.main.tick();
		t('"Pro" from the sidebar reads as PRO', GC.main.readState().plan === 'PRO');
		t('chip upgrades to plan capacity format (/ 1M)', /\/ 1M \(/.test(chipOf(dom)?.textContent || ''), chipOf(dom)?.textContent);
		chipOf(dom).click();
		const pop = dom.right.parentElement.parentElement.children.find((c) => c.classList.contains('gc-popover'));
		const plans = pop.querySelectorAll('.gc-popover__plan');
		t('the popover header badge shows Pro · 1M', pop.querySelector('.gc-popover__planBadge')?.textContent === 'Pro \u00b7 1M', pop.querySelector('.gc-popover__planBadge')?.textContent);
		t('the popover marks the Pro plan cell', plans.map((c) => c.classList.contains('gc-popover__plan--current')).join() === 'false,false,true,false');
	}
	{
		const { GC } = await page({ build: (c) => c.document.body.appendChild(new El('div').answers('.mavatar-user-info')) });
		GC.main.tick();
		t('an account chip with no tier is FREE', GC.main.readState().plan === 'FREE');
	}
	{
		const { GC } = await page();
		GC.main.tick();
		t('no account chip yet: plan unknown, not guessed', GC.main.readState().plan === null);
	}

	section('settings');
	{
		const store = { 'gc:settings': { tokenCounter: false, exportButton: true, sessionBar: false, weeklyBar: true, usageRefresh: false } };
		const { dom } = await page({ store });
		const header = headerOf(dom);
		t('token counter off: count gone, export stays', !shown(chipOf(dom)) && header.children.length === 1 && header.children[0].classList.contains('gc-exportBtn'));
		const row = dom.inner.lastElementChild;
		const groups = row.children.filter((c) => c.classList.contains('gc-usageGroup'));
		t('current bar off', groups[0].classList.contains('gc-hidden') && !groups[1].classList.contains('gc-hidden'));
		t('refresh button off', row.children.find((c) => c.classList.contains('gc-refreshBtn')).classList.contains('gc-hidden'));
	}

	section('export');
	{
		const { dom, calls, ctx } = await page({ store: { 'gc:settings': { exportButton: true } } });
		const btn = headerOf(dom).children.find((c) => c.classList.contains('gc-exportBtn'));
		let downloaded = null;
		ctx.URL = { createObjectURL: (blob) => { downloaded = blob.text; return 'blob:x'; }, revokeObjectURL() {} };
		const menu = ctx.document.body.children.find((c) => c.classList.contains('gc-menu'));
		btn.click();
		t('menu opens', !menu.classList.contains('gc-hidden'));
		menu.children[0].click();
		for (let i = 0; i < 10; i++) await flush();
		t('export reads the chat fresh', calls.conversation.length === 2);
		t('Markdown has the title, prompt and reply', /^# A Simple Greeting/.test(downloaded || '') && downloaded.includes('Reply with just the word: hello') && downloaded.includes('## Gemini'), String(downloaded).slice(0, 200));
		t('the model is in the header line', downloaded.includes('3.1 Pro'));
	}

	section('diagnostics');
	{
		const { chrome, GC } = await page({ build: withEmail });
		GC.main.tick();
		for (let i = 0; i < 5; i++) await flush();
		const d = chrome._store['gc:diag'];
		t('published', !!d);
		t('anchors named', d.export === 'topbar' && d.chip === 'column' && d.composer === 'in-card', JSON.stringify(d));
		t('build from the bridge', d.build === 'boq_test');
		t('no conversation id or text in it', !JSON.stringify(d).includes('80eeb4ca') && !JSON.stringify(d).includes('hello'));
		t('no email in it, though the page has one', !JSON.stringify(d).includes('@'));
	}

	section('usage refresh');
	{
		const { dom, ctx } = await page();
		ctx.GeminiCounter.bridge.requestUsage = async () => { throw new Error('signed out'); };
		const row = rowOf(dom);
		const btn = row.children.find((c) => c.classList.contains('gc-refreshBtn'));
		btn.click();
		for (let i = 0; i < 10; i++) await flush();
		t('a failed refresh says so on the button', btn.classList.contains('gc-refreshBtn--error'));
		t('and marks the figures still shown as old', row.classList.contains('gc-usageRow--stale') && row.textContent.includes('Hourly') && row.textContent.includes('67%'));
		ctx.GeminiCounter.bridge.requestUsage = async () => ({ data: liveUsage() });
		await ctx.GeminiCounter.main.refreshUsage();
		t('a good reading clears the mark', !row.classList.contains('gc-usageRow--stale'));
	}
	{
		// A refresh asked for while a read is out (a reply ending during the poll) is not lost.
		const { ctx } = await page();
		const first = deferred();
		let n = 0;
		ctx.GeminiCounter.bridge.requestUsage = () => { n++; return n === 1 ? first.promise : Promise.resolve({ data: liveUsage() }); };
		const a = ctx.GeminiCounter.main.refreshUsage();
		const b = ctx.GeminiCounter.main.refreshUsage();
		t('a second call joins the read in flight', a === b && n === 1);
		first.resolve({ data: liveUsage() });
		await a;
		for (let i = 0; i < 10; i++) await flush();
		t('and one more read follows it', n === 2, String(n));
	}

	section('conversation reads');
	{
		// Two reads of one chat finishing out of order: the newer one's count stands.
		const { ctx, dom } = await page();
		const raw = fixture('hello-conversation.json')[0];
		const reads = [];
		ctx.GeminiCounter.bridge.requestConversation = () => { const d = deferred(); reads.push(d); return d.promise; };
		ctx.GeminiCounter.main.handleReplyEnd();
		ctx.GeminiCounter.main.handleReplyEnd();
		await flush();
		reads[1].resolve({ turns: [...raw, ...raw] });
		for (let i = 0; i < 5; i++) await flush();
		const newer = chipOf(dom).textContent;
		reads[0].resolve({ turns: raw });
		for (let i = 0; i < 5; i++) await flush();
		t('an older read landing last does not take the count back', chipOf(dom).textContent === newer, `${newer} -> ${chipOf(dom).textContent}`);
	}
	{
		// A read that fails after a reply is tried again, not left showing the old count.
		const { ctx } = await page();
		let n = 0;
		ctx.GeminiCounter.bridge.requestConversation = async () => { n++; if (n === 1) throw new Error('timeout'); return { turns: fixture('hello-conversation.json')[0] }; };
		ctx.GeminiCounter.main.handleReplyEnd();
		t('a failed read after a reply is retried', await waitFor(() => n >= 2, 3500), String(n));
	}
	{
		// More turns than one read takes: counted from the newest, and shown as a floor.
		const { ctx, dom } = await page();
		ctx.GeminiCounter.bridge.requestConversation = async () => ({ turns: fixture('hello-conversation.json')[0], truncated: true });
		ctx.GeminiCounter.main.handleReplyEnd();
		for (let i = 0; i < 10; i++) await flush();
		t('a truncated chat reads as at least the count', /^Token Counter: ≥ ~?\d/.test(chipOf(dom).textContent), chipOf(dom).textContent);
	}

	section('export');
	{
		const { ctx, dom } = await page({ store: { 'gc:settings': { exportButton: true } } });
		ctx.GeminiCounter.bridge.requestConversation = async () => ({ turns: [] });
		const menu = ctx.document.body.children.find((c) => c.classList.contains('gc-menu'));
		menu.children[0].click();
		for (let i = 0; i < 10; i++) await flush();
		t('nothing to export shows the error state, not a silent no-op', headerOf(dom).children[0].classList.contains('gc-exportBtn--error'));
	}

	section('plan, late tier label');
	{
		let info;
		const { GC } = await page({ build: (c) => { info = new El('div').answers('.mavatar-user-info'); c.document.body.appendChild(info); } });
		GC.main.tick();
		t('an account chip without a tier reads FREE', GC.main.readState().plan === 'FREE');
		const label = new El('span').answers('.mavatar-tier-label');
		label.textContent = 'Pro';
		info.appendChild(label);
		GC.main.tick();
		t('and is upgraded when the tier label renders after it', GC.main.readState().plan === 'PRO');
	}

	section('elapsed-time marker');
	{
		const { dom } = await page();
		const sessionGroup = rowOf(dom).children.find((c) => c.classList.contains('gc-usageGroup'));
		const marker = sessionGroup.querySelector('.gc-usageBar__marker');
		t('a 5-hour window 4 hours from reset shows the vertical pace marker', marker.classList.contains('gc-usageBar__marker') && !marker.classList.contains('gc-hidden'));
	}
	{
		// More time left than the window is long proves the nominal wrong: the marker hides, for good.
		const now = Math.floor(Date.now() / 1000);
		const long = [2, [[1, 0.5, 1, [[now + 6 * 3600, 0]]], [1, 0.2, 2, [[now + 3 * 86400, 0]]]], false];
		const { dom, ctx } = await page({ usage: long });
		const sessionGroup = rowOf(dom).children.find((c) => c.classList.contains('gc-usageGroup'));
		const marker = sessionGroup.querySelector('.gc-usageBar__marker');
		t('a reading longer than the window hides the marker', marker.classList.contains('gc-hidden'));
		ctx.GeminiCounter.bridge.requestUsage = async () => ({ data: liveUsage() });
		await ctx.GeminiCounter.main.refreshUsage();
		t('and an ordinary reading later does not bring it back', marker.classList.contains('gc-hidden'));
	}

	section('window ending while the page is open');
	{
		const now = Date.now();
		const soon = [2, [[1, 0.8, 1, [[Math.ceil((now + 1500) / 1000), 0]]], [1, 0.2, 2, [[Math.floor(now / 1000) + 86400, 0]]]], false];
		const { dom, ctx, calls } = await page({ usage: soon });
		const sessionGroup = rowOf(dom).children.find((c) => c.classList.contains('gc-usageGroup'));
		t('shown and expanded at 80% before it ends',
			!sessionGroup.querySelector('.gc-usagePct').classList.contains('gc-hidden') &&
			sessionGroup.querySelector('.gc-usagePct').textContent === '80%');
		// The confirming read is held open, to see what shows in the meantime.
		ctx.GeminiCounter.bridge.requestUsage = () => { calls.usage++; return new Promise(() => {}); };
		const before = calls.usage;
		// The reset is rounded up to a whole second, so it can be up to 2.5s away.
		await new Promise((r) => setTimeout(r, 2600));
		ctx.GeminiCounter.main.tick();
		for (let i = 0; i < 10; i++) await flush();
		t('it rolls straight into the next window, empty, never "—"',
			sessionGroup.querySelector('.gc-usagePct').textContent === '0%' &&
			/(4h 59m|5h 0m)/.test(sessionGroup.querySelector('.gc-usageReset').textContent) &&
			sessionGroup.classList.contains('gc-usageGroup--calm'),
			sessionGroup.children[2].textContent);
		t('and usage is read to confirm it', calls.usage > before);
	}

	section('60% optimal attention redline & exact vs weighted counting mode');
	{
		const { ctx, dom, GC } = await page({
			store: { 'gc:settings': { contextEstimateMode: 'exact' } },
			build: (c) => {
				const tier = new El('span').answers('.mavatar-tier-label');
				tier.textContent = 'Pro';
				c.document.body.appendChild(tier);
			}
		});
		GC.main.tick();
		const chip = chipOf(dom);
		t('exact mode omits ~ prefix on chip', !chip.textContent.includes('~'), chip.textContent);
		chip.click();
		const pop = ctx.document.body.children.find((c) => c.classList.contains('gc-popover'));
		t('240-deg arc meter renders 60% redline tick and explanation card',
			Boolean(pop.querySelector('.gc-arcMeter__redline')) &&
			pop.textContent.includes('60%') &&
			pop.textContent.includes('600K') &&
			pop.textContent.includes('not counted in Exact mode'),
			pop.textContent);
	}

	section('dynamic model extraction (conversation & DOM picker)');
	{
		let picker;
		const { ctx, dom, GC } = await page({
			build: (c) => {
				picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
				picker.textContent = '2.5 Pro';
				const opt1 = new El('button').answers('[data-test-id="bard-mode-option"]');
				opt1.textContent = '2.5 Flash';
				const opt2 = new El('button').answers('[data-test-id="bard-mode-option"]');
				opt2.textContent = '2.5 Pro';
				const generic = new El('button').answers('[data-test-id="bard-mode-option"]');
				generic.textContent = 'Model';
				c.document.body.append(picker, opt1, opt2, generic);
			}
		});
		ctx.document.fire('click', { target: picker });
		GC.main.tick();
		const st = GC.main.readState();
		t('DOM model picker extracts activeModel', st.activeModel === '2.5 Pro', st.activeModel);
		t('DOM model options collect unique model names and ignore generic labels',
			st.availableModels.includes('2.5 Flash') && st.availableModels.includes('2.5 Pro') && !st.availableModels.includes('Model'),
			JSON.stringify(st.availableModels));
		chipOf(dom).click();
		const pop = ctx.document.body.children.find((c) => c.classList.contains('gc-popover'));
		const popText = pop.textContent;
		t('popover renders read-only primary model summary without clickable model switcher pills',
			pop.querySelector('.gc-popover__model')?.textContent === '3.1 Pro' &&
			popText.includes('3.1 Pro \u00b7 1 turn') &&
			!popText.includes('Click to pin default') &&
			!popText.includes('2.5 Flash'),
			popText);
		t('no hardcoded Argon or Flash-Lite models appear', !popText.includes('Argon') && !popText.includes('Flash-Lite'));
	}
	{
		// Automatic one-time stealth model & thinking-level discovery when gc:knownModels is incomplete:
		// probes once cleanly without leaving menu stuck open, caches results, and never re-clicks on subsequent ticks.
		const { ctx, GC, chrome } = await page({ pathname: '/app' });
		const overlay = new El('div').answers('.cdk-overlay-container');
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = '4 Hydrogen Medium';
		let pickerClicks = 0;
		let sawStealthOnProbe = false;
		picker.addEventListener('click', () => {
			pickerClicks++;
			sawStealthOnProbe = sawStealthOnProbe || ctx.document.documentElement.classList.contains('gc-stealth-switch');
			if (overlay.children.length > 0) {
				overlay.replaceChildren();
				return;
			}
			const o1 = new El('button').answers('[data-test-id="bard-mode-option"]');
			o1.textContent = 'Auto\nEveryday help';
			const o2 = new El('button').answers('[data-test-id="bard-mode-option"]');
			o2.textContent = '4 Hydrogen\nDeeper analysis';
			const o3 = new El('button').answers('[data-test-id="bard-mode-option"]');
			o3.textContent = '4 Neon\nCode and complex work';
			const t1 = new El('button').answers('[role="menuitemradio"]');
			t1.textContent = 'Low Fast and efficient';
			const t2 = new El('button').answers('[role="menuitemradio"]');
			t2.textContent = 'High Extra thorough';
			overlay.append(o1, o2, o3, t1, t2);
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: overlay }]);
		});
		ctx.document.body.append(picker, overlay);
		GC.main.tick();
		for (let i = 0; i < 6; i++) await flush();
		const st = GC.main.readState();
		t('runs a single stealth probe on load when known models are incomplete and closes overlay cleanly',
			sawStealthOnProbe && overlay.children.length === 0 && !ctx.document.documentElement.classList.contains('gc-stealth-switch'),
			`stealth=${sawStealthOnProbe}, overlayLen=${overlay.children.length}, clicks=${pickerClicks}`);
		t('discovers all live models and thinking levels into storage without manual user click',
			st.availableModels.join(',') === 'Auto,4 Hydrogen,4 Neon' &&
			st.availableThinkingLevels.includes('Low') &&
			st.availableThinkingLevels.includes('High') &&
			Array.isArray(chrome._store['gc:knownModels']) &&
			chrome._store['gc:knownModels'].join(',') === 'Auto,4 Hydrogen,4 Neon',
			`${JSON.stringify(st.availableModels)} | ${JSON.stringify(st.availableThinkingLevels)}`);
		const clicksAfterFirstProbe = pickerClicks;
		GC.main.tick();
		GC.main.tick();
		t('never re-clicks the picker on subsequent ticks once models are discovered',
			pickerClicks === clicksAfterFirstProbe,
			`${pickerClicks} vs ${clicksAfterFirstProbe}`);
	}
	{
		// Async Angular-style overlay close animation during default-model switch: holds gc-stealth-switch until pane unmounts and closes via backdrop without double-toggling picker.
		const { ctx, GC } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: 'Nonexistent Tier' } }
		});
		const overlay = new El('div').answers('.cdk-overlay-container');
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = '4 Hydrogen';
		let pickerClicks = 0;
		let backdropClicks = 0;
		picker.addEventListener('click', () => {
			pickerClicks++;
			const backdrop = new El('div').answers('.cdk-overlay-backdrop');
			backdrop.addEventListener('click', () => {
				backdropClicks++;
				setTimeout(() => overlay.replaceChildren(), 120);
			});
			const pane = new El('div').answers('.cdk-overlay-pane');
			const o1 = new El('button').answers('[data-test-id="bard-mode-option"]');
			o1.textContent = '4 Hydrogen';
			const o2 = new El('button').answers('[data-test-id="bard-mode-option"]');
			o2.textContent = '4 Neon';
			pane.append(o1, o2);
			overlay.append(backdrop, pane);
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: overlay }]);
		});
		ctx.document.body.append(picker, overlay);
		GC.main.tick();
		await new Promise((r) => setTimeout(r, 60));
		const stillHiddenDuringExit = ctx.document.documentElement.classList.contains('gc-stealth-switch');
		const clearedAfterUnmount = await waitFor(() => !ctx.document.documentElement.classList.contains('gc-stealth-switch'), 600);
		t('closes overlay via backdrop without double-clicking picker', pickerClicks === 1 && backdropClicks === 1, `picker=${pickerClicks}, backdrop=${backdropClicks}`);
		t('keeps gc-stealth-switch active throughout async exit animation until pane detaches', stillHiddenDuringExit && clearedAfterUnmount, `during=${stillHiddenDuringExit}, after=${clearedAfterUnmount}`);
	}
	{
		// Exact real-DOM <gem-menu data-test-id="gem-mode-menu"> test:
		// - Anchors via aria-controls + gem-mode-menu (ignores unrelated [role="dialog"] "Not now" / "Upgrade" buttons)
		// - Reads Auto from .label and 4 Hydrogen / 4 Neon from .sublabel
		// - Excludes upsell/locked 4 Carbon (data-mode-id="upsell_*" + lock icon)
		// - Extracts Low/Medium/High and active aria-checked="true" thinking level from nested submenu
		// - Skips hidden 0x0 picker when switching defaultModel
		const { ctx, GC, chrome } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: '4 Neon' } }
		});
		const hiddenPicker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		hiddenPicker._rect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
		hiddenPicker.textContent = 'Hidden';
		const visiblePicker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		visiblePicker._rect = { top: 20, left: 20, right: 140, bottom: 52, width: 120, height: 32 };
		visiblePicker.setAttribute('aria-controls', 'ng-menu-a28514-10');
		visiblePicker.setAttribute('aria-expanded', 'false');
		visiblePicker.textContent = 'Hydrogen';

		// Unrelated promo dialog inside .cdk-overlay-pane must NEVER be scraped.
		const promoOverlay = new El('div').answers('.cdk-overlay-pane');
		const promoDialog = new El('div').answers('[role="dialog"]');
		const notNowBtn = new El('button').answers('button', '[role="menuitemradio"]');
		notNowBtn.textContent = 'Not now';
		const upgradeBtn = new El('button').answers('button');
		upgradeBtn.textContent = 'Upgrade';
		promoDialog.append(notNowBtn, upgradeBtn);
		promoOverlay.append(promoDialog);

		const makeGemItem = ({ modeId, labelText, sublabelText, checked = false, locked = false }) => {
			const item = new El('gem-menu-item').answers('gem-menu-item', '[role="menuitemradio"]');
			if (modeId) {
				item.setAttribute('data-mode-id', modeId);
				item.setAttribute('data-test-id', `bard-mode-option-${modeId}`);
			}
			item.setAttribute('aria-checked', String(checked));
			if (locked) {
				const lock = new El('mat-icon').answers('mat-icon[fonticon="lock"]', 'mat-icon[data-mat-icon-name="lock"]');
				lock.setAttribute('fonticon', 'lock');
				lock.setAttribute('data-mat-icon-name', 'lock');
				item.append(lock);
			}
			const lbl = new El('span').answers('.label');
			lbl.className = 'label';
			lbl.textContent = labelText;
			item.append(lbl);
			if (sublabelText) {
				const sub = new El('div').answers('.sublabel');
				sub.className = 'sublabel';
				sub.textContent = sublabelText;
				item.append(sub);
			}
			return item;
		};

		let clickedVisible = false;
		let mountedMenu = null;
		visiblePicker.addEventListener('click', () => {
			clickedVisible = true;
			if (mountedMenu && mountedMenu.getAttribute('data-visible') === 'true') {
				mountedMenu.setAttribute('data-visible', 'false');
				visiblePicker.setAttribute('aria-expanded', 'false');
				return;
			}
			visiblePicker.setAttribute('aria-expanded', 'true');
			mountedMenu = new El('gem-menu').answers('#ng-menu-a28514-10', 'gem-menu[data-test-id="gem-mode-menu"]');
			mountedMenu.setAttribute('data-test-id', 'gem-mode-menu');
			mountedMenu.setAttribute('data-visible', 'true');
			const iAuto = makeGemItem({ modeId: '8c46e95b1a07cecc', labelText: 'Auto', sublabelText: 'Adapts to your needs' });
			const iHyd = makeGemItem({ modeId: '56fdd199312815e2', labelText: 'Everyday help', sublabelText: '4 Hydrogen', checked: true });
			const iNeon = makeGemItem({ modeId: 'e6fa609c3fa255c0', labelText: 'Deeper analysis', sublabelText: '4 Neon' });
			const iCarbon = makeGemItem({ modeId: 'upsell_MODE_CATEGORY_ULTRA', labelText: 'Code and complex work', sublabelText: '4 Carbon', locked: true });
			const trig = new El('gem-menu-item').answers('gem-menu-item');
			trig.setAttribute('value', 'thinking_level');
			trig.setAttribute('aria-haspopup', 'true');
			trig.setAttribute('aria-controls', 'ng-menu-a28514-11');
			const trigLbl = new El('span').answers('.label');
			trigLbl.className = 'label';
			trigLbl.textContent = 'Thinking level';
			trig.append(trigLbl);
			const subMenu = new El('gem-menu').answers('#ng-menu-a28514-11');
			subMenu.setAttribute('data-visible', 'false');
			subMenu.append(
				makeGemItem({ labelText: 'Low', sublabelText: 'Fast and efficient', checked: true }),
				makeGemItem({ labelText: 'Medium', sublabelText: 'Balanced depth' }),
				makeGemItem({ labelText: 'High', sublabelText: 'Extra thorough' })
			);
			mountedMenu.append(iAuto, iHyd, iNeon, iCarbon, trig, subMenu);
			ctx.document.body.append(mountedMenu);
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: ctx.document.body }]);
		});
		ctx.document.body.append(hiddenPicker, visiblePicker, promoOverlay);
		GC.main.tick();
		for (let i = 0; i < 6; i++) await flush();
		const st = GC.main.readState();
		t('skips hidden 0x0 picker and opens the visible picker when switching defaultModel', clickedVisible);
		t('extracts exact available models from <gem-menu> while excluding locked upsell 4 Carbon and dialog Not now',
			st.availableModels.join(',') === 'Auto,4 Hydrogen,4 Neon' &&
			!st.availableModels.includes('4 Carbon') &&
			!st.availableModels.includes('Not now') &&
			chrome._store['gc:knownModels']?.join(',') === 'Auto,4 Hydrogen,4 Neon',
			JSON.stringify(st.availableModels));
		t('extracts all thinking levels and active aria-checked thinking level from nested submenu',
			st.availableThinkingLevels.join(',') === 'Low,Medium,High' &&
			st.activeModel === '4 Hydrogen' &&
			st.activeThinkingLevel === 'Low',
			`${st.activeModel} / ${st.activeThinkingLevel} | ${JSON.stringify(st.availableThinkingLevels)}`);
		t('unversioned picker label Hydrogen matches versioned default 4 Hydrogen without conflating 2.5 Pro and 3.1 Pro',
			ctx.GeminiCounter.matchModelName('Hydrogen', '4 Hydrogen') >= 2 &&
			ctx.GeminiCounter.matchModelName('2.5 Pro', '3.1 Pro') === 0);
	}

	section('capacity chip: plan windows, thresholds, and fallback');
	{
		const addPlan = (c, labelText) => {
			const info = new El('div').answers('.mavatar-user-info');
			if (labelText) {
				const lbl = new El('span').answers('.mavatar-tier-label');
				lbl.textContent = labelText;
				info.appendChild(lbl);
			}
			c.document.body.appendChild(info);
		};
		// Unknown plan falls back to classic "<N> tokens" without caution/warn.
		{
			const { dom, GC } = await page();
			GC.main.tick();
			const chip = chipOf(dom);
			t('unknown plan keeps classic tokens format', /^Token Counter: ~?[\d,.\s]+ tokens$/.test(chip.textContent), chip.textContent);
			t('unknown plan sets neither caution nor warn class', !chip.classList.contains('gc-chip--caution') && !chip.classList.contains('gc-chip--warn'));
		}
		// FREE (32K, < 512K): capacity threshold -> normal (<75%), caution (75%–89.9%), warn (90%+), no 60% redline.
		{
			const { ctx, dom, GC } = await page({
				store: { 'gc:settings': { contextEstimateMode: 'exact' } },
				build: (c) => addPlan(c, null)
			});
			GC.main.tick();
			const chip = chipOf(dom);
			t('FREE plan formats chip against 32K window', /\/ 32K \(/.test(chip.textContent), chip.textContent);
			t('low usage on FREE has no caution/warn class', !chip.classList.contains('gc-chip--caution') && !chip.classList.contains('gc-chip--warn'));

			// Simulate 63% of 32K (20,000 tokens -> 10,000 prompt + 10,000 reply): still calm on 32K (< 512K).
			const origCount = ctx.GPTTokenizer_o200k_base.countTokens;
			const base = fixture('hello-conversation.json')[0];
			const makeSizedTurn = (id) => {
				const copy = JSON.parse(JSON.stringify(base[0]));
				copy[0][1] = id;
				return copy;
			};
			try {
				ctx.GPTTokenizer_o200k_base.countTokens = (text) => (text ? 10000 : 0);
				ctx.GeminiCounter.bridge.requestConversation = async () => ({ turns: [makeSizedTurn('r_calm')] });
				await GC.main.handleReplyEnd();
				for (let i = 0; i < 5; i++) await flush();
				t('63% usage on 32K (< 512K) stays calm without attention redline',
					!chip.classList.contains('gc-chip--caution') && !chip.classList.contains('gc-chip--warn') &&
					chip.textContent.includes('20K / 32K (63%)'),
					chip.textContent);
				chip.click();
				const freePop = ctx.document.body.children.find((c) => c.classList.contains('gc-popover'));
				t('32K popover omits 60% redline tick and note card',
					!freePop.querySelector('.gc-arcMeter__redline') && !freePop.querySelector('.gc-popover__redlineNote'),
					freePop.textContent);

				// Simulate 75% of 32K (24,000 tokens -> 12,000 prompt + 12,000 reply): caution zone.
				ctx.GPTTokenizer_o200k_base.countTokens = (text) => (text ? 12000 : 0);
				ctx.GeminiCounter.bridge.requestConversation = async () => ({ turns: [makeSizedTurn('r_caution')] });
				await GC.main.handleReplyEnd();
				for (let i = 0; i < 5; i++) await flush();
				t('75%–89.9% usage on 32K applies gc-chip--caution',
					chip.classList.contains('gc-chip--caution') && !chip.classList.contains('gc-chip--warn') &&
					chip.textContent.includes('24K / 32K (75%)'),
					chip.textContent);

				// Simulate ~94% of 32K (30,000 tokens -> 15,000 prompt + 15,000 reply): warn zone.
				ctx.GPTTokenizer_o200k_base.countTokens = (text) => (text ? 15000 : 0);
				ctx.GeminiCounter.bridge.requestConversation = async () => ({ turns: [makeSizedTurn('r_warn')] });
				await GC.main.handleReplyEnd();
				for (let i = 0; i < 5; i++) await flush();
				t('90%+ usage on 32K applies gc-chip--warn',
					chip.classList.contains('gc-chip--warn') && !chip.classList.contains('gc-chip--caution') &&
					chip.textContent.includes('30K / 32K (94%)'),
					chip.textContent);
			} finally {
				ctx.GPTTokenizer_o200k_base.countTokens = origCount;
			}
		}
		// PLUS (128K) and PRO (1M).
		{
			const { dom, GC } = await page({ build: (c) => addPlan(c, 'Plus') });
			GC.main.tick();
			t('PLUS plan formats chip against 128K window', /\/ 128K \(/.test(chipOf(dom).textContent), chipOf(dom).textContent);
		}
		{
			const { dom, GC } = await page({ build: (c) => addPlan(c, 'Pro') });
			GC.main.tick();
			t('PRO plan formats chip against 1M window', /\/ 1M \(/.test(chipOf(dom).textContent), chipOf(dom).textContent);
		}
		// Legacy setConversationMetrics({ totalTokens, turns, truncated }) without breakdown/attachments/models degrades gracefully.
		{
			const ctx = loadWith({}, 'src/content/constants.js', 'src/content/ui.js');
			const dom = geminiPage(ctx);
			const ui = new ctx.GeminiCounter.ui.CounterUI();
			ui.initialize();
			ui.attachHeader();
			ui.setPlan('PRO');
			ui.setConversationMetrics({ totalTokens: 500, turns: 2, truncated: false });
			const chip = chipOf(dom);
			chip.click();
			const pop = ctx.document.body.children.find((c) => c.classList.contains('gc-popover'));
			t('legacy setConversationMetrics renders chip and popover safely without breakdown/models',
				chip.textContent.includes('500 / 1M (<0.1%)') &&
				pop && !pop.classList.contains('gc-hidden') &&
				pop.textContent.includes('Current chat') &&
				!pop.textContent.includes('Token breakdown'),
				`${chip.textContent} | ${pop?.textContent}`);
		}
	}

	section('live draft token counting');
	{
		// Existing chat: draft adds "+ N" to chip and appears in popover; cleared on navigation & reply.
		const { ctx, dom, GC } = await page();
		dom.textarea.textContent = 'Draft follow-up question for Gemini';
		ctx.document.fire('input', { target: dom.textarea });
		t('debounced input event updates draftTokens', await waitFor(() => GC.main.readState().draftTokens > 0, 1000), String(GC.main.readState().draftTokens));
		const chip = chipOf(dom);
		t('chip includes "+ <draft>" while typing', /\+ \d+ tokens$/.test(chip.textContent), chip.textContent);
		chip.click();
		const pop = ctx.document.body.children.find((c) => c.classList.contains('gc-popover'));
		t('popover shows Draft (unsent) row', pop.textContent.includes('Draft (unsent)'), pop.textContent);

		// Reply end clears draft tokens.
		dom.textarea.textContent = '';
		await GC.main.handleReplyEnd();
		for (let i = 0; i < 5; i++) await flush();
		t('handleReplyEnd clears draftTokens back to 0', GC.main.readState().draftTokens === 0 && !chipOf(dom).textContent.includes('+'));

		// Navigation clears draft tokens too.
		dom.textarea.textContent = 'Another unsent draft';
		ctx.document.fire('input', { target: dom.textarea });
		await waitFor(() => GC.main.readState().draftTokens > 0, 1000);
		ctx.window.location.pathname = '/u/1/app/bbbbbbbbbbbbbbbb';
		ctx.GeminiCounter.bridge.requestConversation = async () => ({ turns: [] });
		GC.main.tick();
		for (let i = 0; i < 5; i++) await flush();
		t('navigation resets draftTokens to 0', GC.main.readState().draftTokens === 0);
	}
	{
		// Brand-new chat (no conversation id, 0 turns): typing a draft reveals the chip without showing export.
		const { ctx, dom, GC } = await page({
			pathname: '/u/1/app',
			build: (c) => {
				const info = new El('div').answers('.mavatar-user-info');
				const lbl = new El('span').answers('.mavatar-tier-label');
				lbl.textContent = 'Pro';
				info.appendChild(lbl);
				c.document.body.appendChild(info);
			}
		});
		GC.main.tick();
		t('new chat starts with no chip and no export button', !chipOf(dom) && headerOf(dom).children.length === 0);
		dom.textarea.textContent = 'Brand new prompt draft';
		ctx.document.fire('input', { target: dom.textarea });
		t('draft appears in a new chat with 0 turns', await waitFor(() => !!chipOf(dom) && GC.main.readState().draftTokens > 0, 1000));
		t('new chat chip shows Draft <N> / 1M while export stays hidden',
			/^Token Counter: Draft \d+ \/ 1M$/.test(chipOf(dom).textContent) && headerOf(dom).children.length === 0,
			chipOf(dom).textContent);
	}

	section('incremental turnCache (knownTurnIds) and full export fetch');
	{
		const base = fixture('hello-conversation.json')[0][0];
		const second = JSON.parse(JSON.stringify(base));
		second[0][1] = 'r_second_turn';
		second[2][0][0] = 'Follow up question';
		second[3][0][0][1] = ['Follow up answer'];
		let callIdx = 0;
		const { ctx, dom, calls, GC } = await page({
			turns: (_id, opts) => {
				callIdx++;
				if (callIdx === 1) return { turns: [base], partial: false, truncated: false };
				if (opts?.knownTurnIds?.includes('r_e2439b082ec5611b')) {
					return { turns: [second], partial: true, truncated: false };
				}
				return { turns: [second, base], partial: false, truncated: false };
			}
		});
		const initialTokens = parseInt(chipOf(dom).textContent.replace(/\D/g, ''), 10);
		t('initial load sends no knownTurnIds', calls.conversationOpts[0] === undefined);

		await GC.main.handleReplyEnd();
		for (let i = 0; i < 5; i++) await flush();
		const mergedTokens = parseInt(chipOf(dom).textContent.replace(/\D/g, ''), 10);
		t('subsequent refresh sends knownTurnIds from turnCache',
			Array.isArray(calls.conversationOpts[1]?.knownTurnIds) &&
			calls.conversationOpts[1].knownTurnIds.includes('r_e2439b082ec5611b'),
			JSON.stringify(calls.conversationOpts[1]));
		t('partial incremental response merges with cached turn', mergedTokens > initialTokens, `${initialTokens} -> ${mergedTokens}`);

		let exported = null;
		ctx.URL = { createObjectURL: (blob) => { exported = blob.text; return 'blob:x'; }, revokeObjectURL() {} };
		const menu = ctx.document.body.children.find((c) => c.classList.contains('gc-menu'));
		menu.children[0].click();
		for (let i = 0; i < 10; i++) await flush();
		t('export performs a full fetch without knownTurnIds', calls.conversationOpts[2] === undefined, JSON.stringify(calls.conversationOpts[2]));
		t('export includes both turns', !!exported && exported.includes('Reply with just the word: hello') && exported.includes('Follow up question'));
	}

	section('thinking-aware STOP_BUTTON prevents premature reply end');
	{
		const { ctx, calls } = await page();
		const busy = new El('div').answers('model-response [aria-busy="true"]');
		const stopBtn = new El('button').answers('button[data-test-id="stop-button"]');
		const observe = (records) => { for (const fn of ctx.__observers) fn(records); };
		const before = calls.conversation.length;

		ctx.document.body.append(busy, stopBtn);
		observe([{ type: 'attributes', target: { getAttribute: () => 'true' }, oldValue: 'false' }]);
		await new Promise((r) => setTimeout(r, 250));

		// aria-busy dips to false during Thinking, while STOP_BUTTON remains visible.
		busy.remove();
		observe([{ type: 'attributes', target: { getAttribute: () => 'false' }, oldValue: 'true' }]);
		await new Promise((r) => setTimeout(r, 1500));
		t('handleReplyEnd does not fire while STOP_BUTTON is visible', calls.conversation.length === before, String(calls.conversation.length - before));

		// Once STOP_BUTTON disappears, reply settles and triggers handleReplyEnd.
		stopBtn.remove();
		observe([{ type: 'childList' }]);
		t('handleReplyEnd fires after STOP_BUTTON disappears', await waitFor(() => calls.conversation.length >= before + 1), String(calls.conversation.length - before));
	}

	section('stealth default-model switching (overlay hiding, MutationObserver, failsafe, refocus)');
	{
		// Fast MutationObserver path: Hydragon -> 3.1 Pro, stealth class toggled cleanly, composer refocused.
		const { ctx, dom, GC } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: '3.1 Pro' } }
		});
		const editable = new El('div').answers('[contenteditable="true"]');
		dom.textarea.appendChild(editable);
		const overlay = new El('div').answers('.cdk-overlay-container');
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = 'Hydragon';
		let picked = '';
		let sawStealthOnClick = false;
		let menuOpens = 0;
		picker.addEventListener('click', () => {
			menuOpens++;
			sawStealthOnClick = ctx.document.documentElement.classList.contains('gc-stealth-switch');
			ctx.document.activeElement = picker;
			if (overlay.children.length > 0) {
				overlay.replaceChildren();
				return;
			}
			const opt1 = new El('button').answers('[data-test-id="bard-mode-option"]');
			opt1.textContent = 'Hydragon\nFast default';
			const opt2 = new El('button').answers('[data-test-id="bard-mode-option"]');
			opt2.textContent = '3.1 Pro\nAdvanced math and code';
			opt2.addEventListener('click', () => {
				picked = '3.1 Pro';
				picker.textContent = '3.1 Pro';
				overlay.replaceChildren();
			});
			overlay.append(opt1, opt2);
			// Notify active MutationObservers immediately as Chrome does on overlay insertion.
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: overlay }]);
		});
		ctx.document.body.append(picker, overlay);
		const observersBefore = ctx.__observers.length;
		GC.main.tick();
		t('gc-stealth-switch is applied on document.documentElement when opening the picker', sawStealthOnClick);
		t('MutationObserver switches immediately from Hydragon to 3.1 Pro', picked === '3.1 Pro', picked);
		t('composer rich-textarea editable is refocused after selection', editable._focusCount === 1, String(editable._focusCount));
		t('short-lived MutationObserver disconnects after selection', ctx.__observers.length === observersBefore, `${ctx.__observers.length} vs ${observersBefore}`);
		t('gc-stealth-switch is cleanly removed after closing delay', await waitFor(() => !ctx.document.documentElement.classList.contains('gc-stealth-switch'), 500));
		const opensAfterSwitch = menuOpens;
		// Manual override in the same new chat is respected (does not fight user).
		picker.textContent = 'Hydragon';
		GC.main.tick();
		await new Promise((r) => setTimeout(r, 120));
		t('does not re-open picker if user manually switches in same visit', menuOpens === opensAfterSwitch, String(menuOpens));
		t('persists discovered models cleanly', GC.main.readState().availableModels.includes('3.1 Pro'));
	}
	{
		// Unmatched default model: closes menu cleanly and removes gc-stealth-switch.
		const { ctx, GC } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: 'Nonexistent Tier' } }
		});
		const overlay = new El('div').answers('.cdk-overlay-container');
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = 'Hydragon';
		let sawStealth = false;
		picker.addEventListener('click', () => {
			sawStealth = sawStealth || ctx.document.documentElement.classList.contains('gc-stealth-switch');
			if (overlay.children.length > 0) {
				overlay.replaceChildren();
				return;
			}
			const opt = new El('button').answers('[data-test-id="bard-mode-option"]');
			opt.textContent = 'Hydragon';
			overlay.appendChild(opt);
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: overlay }]);
		});
		ctx.document.body.append(picker, overlay);
		GC.main.tick();
		t('unmatched switch applies stealth class during probe and removes it cleanly',
			sawStealth && !ctx.document.documentElement.classList.contains('gc-stealth-switch') && overlay.children.length === 0);
	}
	{
		// Hard 600ms failsafe: if picker never opens options, gc-stealth-switch is still guaranteed removed.
		const { ctx, GC } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: '3.1 Pro' } }
		});
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = 'Hydragon';
		ctx.document.body.appendChild(picker);
		GC.main.tick();
		t('failsafe path starts with gc-stealth-switch active', ctx.document.documentElement.classList.contains('gc-stealth-switch'));
		t('failsafe removes gc-stealth-switch within 600ms even if menu never renders',
			await waitFor(() => !ctx.document.documentElement.classList.contains('gc-stealth-switch'), 1200));
	}
	{
		// Dirty subtitle & thinking-level separation + combined model & thinking-level stealth switch.
		const { ctx, GC } = await page({
			pathname: '/app',
			store: {
				'gc:knownModels': ['Auto', 'Everyday help', 'Thinking level', 'Low Fast and efficient', 'Hydrogen', '4 Hydrogen Medium'],
				'gc:settings': { defaultModel: '4 Neon', defaultThinkingLevel: 'High' }
			}
		});
		const overlay = new El('div').answers('.cdk-overlay-container');
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = '4 Hydrogen Medium';
		let pickedModel = '';
		let pickedThinking = '';
		picker.addEventListener('click', () => {
			if (overlay.children.length > 0) {
				overlay.replaceChildren();
				return;
			}
			const optAuto = new El('button').answers('[data-test-id="bard-mode-option"]');
			optAuto.textContent = 'Auto\nEveryday help';
			const optHyd = new El('button').answers('[data-test-id="bard-mode-option"]');
			optHyd.textContent = '4 Hydrogen\nDeeper analysis';
			const optNeon = new El('button').answers('[data-test-id="bard-mode-option"]');
			optNeon.textContent = '4 Neon\nCode and complex work';
			optNeon.addEventListener('click', () => {
				pickedModel = '4 Neon';
				picker.textContent = '4 Neon Medium';
			});
			const lvlLow = new El('button').answers('[role="menuitemradio"]');
			lvlLow.textContent = 'Low Fast and efficient';
			const lvlHigh = new El('button').answers('[role="menuitemradio"]');
			lvlHigh.textContent = 'High Extra thorough';
			lvlHigh.addEventListener('click', () => {
				pickedThinking = 'High';
				picker.textContent = '4 Neon High';
				overlay.replaceChildren();
			});
			overlay.append(optAuto, optHyd, optNeon, lvlLow, lvlHigh);
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: overlay }]);
		});
		ctx.document.body.append(picker, overlay);
		GC.main.tick();
		const st = GC.main.readState();
		t('switches both defaultModel and defaultThinkingLevel cleanly', pickedModel === '4 Neon' && pickedThinking === 'High', `${pickedModel} / ${pickedThinking}`);
		t('separates clean models from thinking levels and subtitles',
			st.availableModels.includes('4 Hydrogen') &&
			st.availableModels.includes('4 Neon') &&
			!st.availableModels.includes('Everyday help') &&
			!st.availableModels.includes('Low Fast and efficient') &&
			!st.availableModels.includes('Hydrogen') &&
			st.availableThinkingLevels.includes('Low') &&
			st.availableThinkingLevels.includes('High'),
			`${JSON.stringify(st.availableModels)} | ${JSON.stringify(st.availableThinkingLevels)}`);
	}
	{
		// Cached knownModels: opening Gemini never clicks the model picker when models are cached and no switch is needed.
		const { ctx, GC } = await page({
			pathname: '/app',
			store: {
				'gc:knownModels': ['Auto', '4 Hydrogen', '4 Neon'],
				'gc:settings': { defaultModel: '4 Neon', defaultThinkingLevel: '' }
			}
		});
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = 'Neon';
		let clicks = 0;
		picker.addEventListener('click', () => { clicks++; });
		ctx.document.body.appendChild(picker);
		GC.main.tick();
		GC.main.tick();
		await new Promise((r) => setTimeout(r, 80));
		t('never clicks the model picker on page load when known models are cached and current model matches defaultModel', clicks === 0, String(clicks));
	}
	{
		// Popover <gem-menu> closes cleanly via hidePopover() and expands collapsed Thinking level submenu.
		const { ctx, GC } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: '4 Neon', defaultThinkingLevel: 'High' } }
		});
		const modeMenu = new El('gem-menu').answers('gem-menu[data-test-id="gem-mode-menu"]', '#gem-mode-menu-test');
		modeMenu.setAttribute('id', 'gem-mode-menu-test');
		modeMenu._rect = { width: 0, height: 0 };
		let hidePopoverCalls = 0;
		modeMenu.hidePopover = () => {
			hidePopoverCalls++;
			modeMenu._rect = { width: 0, height: 0 };
		};
		const subMenu = new El('gem-menu').answers('#thinking-sub-test');
		subMenu.setAttribute('id', 'thinking-sub-test');
		let pickedThinking = '';
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.setAttribute('aria-controls', 'gem-mode-menu-test');
		picker.textContent = 'Neon';
		picker.addEventListener('click', () => {
			modeMenu._rect = { width: 220, height: 280 };
			const optNeon = new El('gem-menu-item').answers('gem-menu-item');
			optNeon.setAttribute('aria-checked', 'true');
			optNeon.textContent = 'Deeper analysis\n4 Neon';
			const trigger = new El('gem-menu-item').answers('gem-menu-item');
			trigger.setAttribute('value', 'thinking_level');
			trigger.setAttribute('aria-haspopup', 'true');
			trigger.setAttribute('aria-controls', 'thinking-sub-test');
			trigger.textContent = 'Thinking level';
			trigger.addEventListener('click', () => {
				const highItem = new El('gem-menu-item').answers('gem-menu-item');
				highItem.textContent = 'High';
				highItem.addEventListener('click', () => {
					pickedThinking = 'High';
					highItem.setAttribute('aria-checked', 'true');
				});
				subMenu.replaceChildren(highItem);
			});
			modeMenu.replaceChildren(optNeon, trigger);
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: modeMenu }]);
		});
		ctx.document.body.append(picker, modeMenu, subMenu);
		GC.main.tick();
		t('expands collapsed Thinking level submenu, selects target, and closes Popover menu via hidePopover',
			await waitFor(() => pickedThinking === 'High' && hidePopoverCalls >= 1 && !ctx.document.documentElement.classList.contains('gc-stealth-switch'), 1000),
			`picked=${pickedThinking}, hidePopover=${hidePopoverCalls}, stealth=${ctx.document.documentElement.classList.contains('gc-stealth-switch')}`);
	}
	{
		// Real-DOM regression #1 & #2:
		// - Pre-mounted closed <gem-menu data-visible="false"> is NEVER clicked before picker opens it
		// - Attribute-only flip (data-visible="false" -> "true") triggers switch without childList mutations
		// - Async Angular close (35ms after clicking 4 Neon) never triggers picker bounce-back or hidePopover() on popover="manual"
		const { ctx, GC } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: '4 Neon' } }
		});
		const popoverHost = new El('div').answers('.cdk-overlay-popover', '[popover="manual"]');
		popoverHost.className = 'cdk-overlay-popover';
		popoverHost.setAttribute('popover', 'manual');
		let manualHidePopoverCalls = 0;
		popoverHost.hidePopover = () => { manualHidePopoverCalls++; };
		const modeMenu = new El('gem-menu').answers('gem-menu[data-test-id="gem-mode-menu"]', '#ng-menu-premounted');
		modeMenu.setAttribute('id', 'ng-menu-premounted');
		modeMenu.setAttribute('data-test-id', 'gem-mode-menu');
		modeMenu.setAttribute('data-visible', 'false');
		const mkOpt = (labelText, subText, checked = false) => {
			const item = new El('gem-menu-item').answers('gem-menu-item', '[role="menuitemradio"]');
			item.setAttribute('aria-checked', String(checked));
			const l = new El('span').answers('.label');
			l.className = 'label';
			l.textContent = labelText;
			const s = new El('div').answers('.sublabel');
			s.className = 'sublabel';
			s.textContent = subText;
			item.append(l, s);
			return item;
		};
		const optHyd = mkOpt('Everyday help', '4 Hydrogen', true);
		const optNeon = mkOpt('Deeper analysis', '4 Neon', false);
		let neonClicks = 0;
		let clickedWhileClosed = false;
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.setAttribute('aria-controls', 'ng-menu-premounted');
		picker.setAttribute('aria-expanded', 'false');
		picker.textContent = 'Hydrogen';
		optNeon.addEventListener('click', () => {
			neonClicks++;
			if (modeMenu.getAttribute('data-visible') !== 'true') clickedWhileClosed = true;
			optHyd.setAttribute('aria-checked', 'false');
			optNeon.setAttribute('aria-checked', 'true');
			picker.textContent = 'Neon';
			// Simulate Angular closing the menu asynchronously ~35ms after click.
			setTimeout(() => {
				modeMenu.setAttribute('data-visible', 'false');
				picker.setAttribute('aria-expanded', 'false');
			}, 35);
		});
		let pickerClicks = 0;
		picker.addEventListener('click', () => {
			pickerClicks++;
			// Fire an unrelated DOM mutation BEFORE menu opens to verify closed data-visible="false" is ignored.
			for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: ctx.document.body }]);
			if (modeMenu.getAttribute('data-visible') === 'true') {
				modeMenu.setAttribute('data-visible', 'false');
				picker.setAttribute('aria-expanded', 'false');
				return;
			}
			// Open asynchronously via attribute-only flip (no childList mutation).
			setTimeout(() => {
				modeMenu.setAttribute('data-visible', 'true');
				picker.setAttribute('aria-expanded', 'true');
				for (const fn of [...ctx.__observers]) fn([{ type: 'attributes', attributeName: 'data-visible', target: modeMenu }]);
			}, 15);
		});
		modeMenu.append(optHyd, optNeon);
		popoverHost.append(modeMenu);
		ctx.document.body.append(picker, popoverHost);
		GC.main.tick();
		const done = await waitFor(() =>
			neonClicks === 1 &&
			modeMenu.getAttribute('data-visible') === 'false' &&
			!ctx.document.documentElement.classList.contains('gc-stealth-switch'), 1000);
		await new Promise((r) => setTimeout(r, 120));
		t('ignores pre-mounted data-visible="false" menu until attribute flip opens it',
			done && !clickedWhileClosed && neonClicks === 1,
			`done=${done}, closedClick=${clickedWhileClosed}, neonClicks=${neonClicks}`);
		t('waits for async Angular close without bouncing picker back open or calling hidePopover on popover="manual"',
			pickerClicks === 1 && manualHidePopoverCalls === 0 && modeMenu.getAttribute('data-visible') === 'false',
			`pickerClicks=${pickerClicks}, manualHide=${manualHidePopoverCalls}, visible=${modeMenu.getAttribute('data-visible')}`);
	}
	{
		// Real-DOM regression #3:
		// Pre-mounted thinking submenu wrapped in style="display: none;" + data-visible="false"
		// must NEVER be clicked while hidden; Orbit expands "Thinking level >" first, then clicks High.
		const { ctx, GC } = await page({
			pathname: '/app',
			store: { 'gc:settings': { defaultModel: '4 Neon', defaultThinkingLevel: 'High' } }
		});
		const modeMenu = new El('gem-menu').answers('gem-menu[data-test-id="gem-mode-menu"]', '#ng-menu-main-sub');
		modeMenu.setAttribute('id', 'ng-menu-main-sub');
		modeMenu.setAttribute('data-test-id', 'gem-mode-menu');
		modeMenu.setAttribute('data-visible', 'false');
		const subWrap = new El('div');
		subWrap.className = 'submenu-container';
		subWrap.style.display = 'none';
		const subMenu = new El('gem-menu').answers('#ng-menu-sub-hidden');
		subMenu.setAttribute('id', 'ng-menu-sub-hidden');
		subMenu.setAttribute('data-visible', 'false');
		const mkLvl = (labelText, checked = false) => {
			const item = new El('gem-menu-item').answers('gem-menu-item', '[role="menuitemradio"]');
			item.setAttribute('aria-checked', String(checked));
			const l = new El('span').answers('.label');
			l.className = 'label';
			l.textContent = labelText;
			item.append(l);
			return item;
		};
		const lvlLow = mkLvl('Low', true);
		const lvlHigh = mkLvl('High', false);
		subMenu.append(lvlLow, lvlHigh);
		subWrap.append(subMenu);

		const optNeon = new El('gem-menu-item').answers('gem-menu-item', '[role="menuitemradio"]');
		optNeon.setAttribute('aria-checked', 'true');
		const neonLbl = new El('span').answers('.label');
		neonLbl.className = 'label';
		neonLbl.textContent = 'Deeper analysis';
		const neonSub = new El('div').answers('.sublabel');
		neonSub.className = 'sublabel';
		neonSub.textContent = '4 Neon';
		optNeon.append(neonLbl, neonSub);

		const trigger = new El('gem-menu-item').answers('gem-menu-item');
		trigger.setAttribute('value', 'thinking_level');
		trigger.setAttribute('aria-haspopup', 'true');
		trigger.setAttribute('aria-controls', 'ng-menu-sub-hidden');
		const trigLbl = new El('span').answers('.label');
		trigLbl.className = 'label';
		trigLbl.textContent = 'Thinking level';
		trigger.append(trigLbl);
		modeMenu.append(optNeon, trigger);

		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.setAttribute('aria-controls', 'ng-menu-main-sub');
		picker.setAttribute('aria-expanded', 'false');
		picker.textContent = 'Neon';

		let pickerClicks = 0;
		let triggerClicks = 0;
		let hiddenHighClicks = 0;
		let visibleHighClicks = 0;
		picker.addEventListener('click', () => {
			pickerClicks++;
			const open = modeMenu.getAttribute('data-visible') !== 'true';
			modeMenu.setAttribute('data-visible', String(open));
			picker.setAttribute('aria-expanded', String(open));
			for (const fn of [...ctx.__observers]) fn([{ type: 'attributes', attributeName: 'data-visible', target: modeMenu }]);
		});
		trigger.addEventListener('click', () => {
			triggerClicks++;
			setTimeout(() => {
				subWrap.style.display = '';
				subMenu.setAttribute('data-visible', 'true');
			}, 20);
		});
		lvlHigh.addEventListener('click', () => {
			if (subWrap.style.display === 'none' || subMenu.getAttribute('data-visible') !== 'true') {
				hiddenHighClicks++;
			} else {
				visibleHighClicks++;
				lvlLow.setAttribute('aria-checked', 'false');
				lvlHigh.setAttribute('aria-checked', 'true');
				setTimeout(() => {
					subWrap.style.display = 'none';
					subMenu.setAttribute('data-visible', 'false');
					modeMenu.setAttribute('data-visible', 'false');
					picker.setAttribute('aria-expanded', 'false');
				}, 25);
			}
		});
		ctx.document.body.append(picker, modeMenu, subWrap);
		GC.main.tick();
		const settled = await waitFor(() =>
			visibleHighClicks === 1 &&
			modeMenu.getAttribute('data-visible') === 'false' &&
			!ctx.document.documentElement.classList.contains('gc-stealth-switch'), 1200);
		t('expands display:none thinking submenu before clicking High and never clicks hidden option',
			settled && hiddenHighClicks === 0 && triggerClicks === 1 && visibleHighClicks === 1 && pickerClicks === 1,
			`settled=${settled}, hidden=${hiddenHighClicks}, trig=${triggerClicks}, vis=${visibleHighClicks}, picker=${pickerClicks}`);
	}
	{
		// Real-DOM regression #4:
		// Passive MutationObserver captures full model & thinking-level lists the instant <gem-menu>
		// mounts or opens (even via keyboard without click listener or tick), with zero unsolicited clicks.
		const { ctx, GC, chrome } = await page({ pathname: '/app' });
		const overlay = new El('div').answers('.cdk-overlay-container');
		overlay.className = 'cdk-overlay-container';
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.textContent = 'Neon';
		let pickerClicks = 0;
		picker.addEventListener('click', () => { pickerClicks++; });
		ctx.document.body.append(picker, overlay);

		const modeMenu = new El('gem-menu').answers('gem-menu[data-test-id="gem-mode-menu"]', '#ng-menu-passive');
		modeMenu.setAttribute('id', 'ng-menu-passive');
		modeMenu.setAttribute('data-test-id', 'gem-mode-menu');
		modeMenu.setAttribute('data-visible', 'true');
		const mk = (lText, sText) => {
			const it = new El('gem-menu-item').answers('gem-menu-item', '[role="menuitemradio"]');
			const l = new El('span').answers('.label');
			l.className = 'label';
			l.textContent = lText;
			it.append(l);
			if (sText) {
				const s = new El('div').answers('.sublabel');
				s.className = 'sublabel';
				s.textContent = sText;
				it.append(s);
			}
			return it;
		};
		const sub = new El('gem-menu').answers('#ng-menu-passive-sub');
		sub.setAttribute('id', 'ng-menu-passive-sub');
		sub.setAttribute('data-visible', 'false');
		sub.append(mk('Low'), mk('Medium'), mk('High'));
		const trig = new El('gem-menu-item').answers('gem-menu-item');
		trig.setAttribute('value', 'thinking_level');
		trig.setAttribute('aria-haspopup', 'true');
		trig.setAttribute('aria-controls', 'ng-menu-passive-sub');
		modeMenu.append(mk('Auto', 'Adapts to your needs'), mk('Everyday help', '4 Hydrogen'), mk('Deeper analysis', '4 Neon'), trig);
		overlay.append(modeMenu, sub);
		// Notify passive observer directly (simulating keyboard-opened menu with no click event and no tick()).
		for (const fn of [...ctx.__observers]) fn([{ type: 'childList', target: overlay, addedNodes: [modeMenu] }]);
		await flush();
		await flush();
		const st = GC.main.readState();
		t('passive MutationObserver captures models and thinking levels immediately without click or tick',
			pickerClicks === 0 &&
			st.availableModels.join(',') === 'Auto,4 Hydrogen,4 Neon' &&
			st.availableThinkingLevels.join(',') === 'Low,Medium,High' &&
			chrome._store['gc:knownModels']?.join(',') === 'Auto,4 Hydrogen,4 Neon',
			`clicks=${pickerClicks} | models=${JSON.stringify(st.availableModels)} | thinking=${JSON.stringify(st.availableThinkingLevels)}`);
	}
	{
		// Real-DOM regression #5:
		// Forced stealth re-scan (triggered by popup Scan button) opens popover="manual" <gem-menu>,
		// discovers newly added models, closes cleanly via outside click without calling hidePopover(),
		// and releases gc-stealth-switch.
		const { ctx, GC, chrome } = await page({
			pathname: '/app',
			store: { 'gc:knownModels': ['Auto', '4 Hydrogen'] }
		});
		const popoverHost = new El('div').answers('.cdk-overlay-popover', '[popover="manual"]');
		popoverHost.className = 'cdk-overlay-popover';
		popoverHost.setAttribute('popover', 'manual');
		let manualHideCalls = 0;
		popoverHost.hidePopover = () => { manualHideCalls++; };
		const modeMenu = new El('gem-menu').answers('gem-menu[data-test-id="gem-mode-menu"]', '#ng-menu-rescan');
		modeMenu.setAttribute('id', 'ng-menu-rescan');
		modeMenu.setAttribute('data-test-id', 'gem-mode-menu');
		modeMenu.setAttribute('data-visible', 'false');
		const mkItem = (lText, sText) => {
			const it = new El('gem-menu-item').answers('gem-menu-item', '[role="menuitemradio"]');
			const l = new El('span').answers('.label');
			l.className = 'label';
			l.textContent = lText;
			const s = new El('div').answers('.sublabel');
			s.className = 'sublabel';
			s.textContent = sText;
			it.append(l, s);
			return it;
		};
		const picker = new El('button').answers('[data-test-id="bard-mode-menu-button"]');
		picker.setAttribute('aria-controls', 'ng-menu-rescan');
		picker.setAttribute('aria-expanded', 'false');
		picker.textContent = 'Hydrogen';
		let pickerClicks = 0;
		picker.addEventListener('click', () => {
			pickerClicks++;
			if (modeMenu.getAttribute('data-visible') === 'true') {
				modeMenu.setAttribute('data-visible', 'false');
				picker.setAttribute('aria-expanded', 'false');
				return;
			}
			modeMenu.replaceChildren(
				mkItem('Auto', 'Adapts to your needs'),
				mkItem('Everyday help', '4 Hydrogen'),
				mkItem('Deeper analysis', '4 Neon')
			);
			modeMenu.setAttribute('data-visible', 'true');
			picker.setAttribute('aria-expanded', 'true');
			for (const fn of [...ctx.__observers]) fn([{ type: 'attributes', attributeName: 'data-visible', target: modeMenu }]);
		});
		// Angular CDK closes popover="manual" menus on outside document.body click.
		ctx.document.body.addEventListener('click', () => {
			if (modeMenu.getAttribute('data-visible') === 'true') {
				modeMenu.setAttribute('data-visible', 'false');
				picker.setAttribute('aria-expanded', 'false');
			}
		});
		popoverHost.append(modeMenu);
		ctx.document.body.append(picker, popoverHost);
		let doneCount = 0;
		GC.main.probeModels({ force: true, onDone: (n) => { doneCount = n; } });
		const finished = await waitFor(() =>
			doneCount === 3 &&
			modeMenu.getAttribute('data-visible') === 'false' &&
			!ctx.document.documentElement.classList.contains('gc-stealth-switch'), 1000);
		t('forced stealth re-scan discovers newly added model, closes popover="manual" cleanly without hidePopover, and finishes stealth',
			finished &&
			pickerClicks === 1 &&
			manualHideCalls === 0 &&
			chrome._store['gc:knownModels']?.join(',') === 'Auto,4 Hydrogen,4 Neon',
			`fin=${finished}, clicks=${pickerClicks}, hide=${manualHideCalls}, models=${JSON.stringify(chrome._store['gc:knownModels'])}`);
	}

	section('floating dot-rail outline (GC.outline.ChatOutline)');
	{
		// < 2 turns (1 turn from hello-conversation.json): rail stays hidden.
		const { ctx } = await page();
		const rail = ctx.document.querySelector('.gc-outline');
		t('rail stays hidden when chat has fewer than 2 turns', !!rail && rail.classList.contains('gc-hidden'));
	}
	{
		// >= 2 turns: renders N dots, hover opens preview card, click scrolls turn container into view.
		const base = fixture('hello-conversation.json')[0][0];
		const makeTurn = (id, prompt, reply, epochSec) => {
			const copy = JSON.parse(JSON.stringify(base));
			copy[0][1] = id;
			copy[2][0][0] = prompt;
			copy[3][0][0][1] = [reply];
			copy[4] = [epochSec, 0];
			return copy;
		};
		const t1 = makeTurn('r_outline_1', 'First prompt about architecture', 'Here is **bold** summary with [link](https://gemini.google.com)', 1760784900);
		const t2 = makeTurn('r_outline_2', 'Second prompt with markdown', '## Heading\nCheck `code()` and https://googleusercontent.com/immersive_entry_chip/42 details.', 1760785200);
		const t3 = makeTurn('r_outline_3', 'Third prompt wrap-up', 'Final answer text.', 1760785500);
		const turnEls = [];
		const { ctx } = await page({
			// Bridge returns newest-first; parseConversation reverses to oldest-first.
			turns: [t3, t2, t1],
			build: (c) => {
				for (let i = 0; i < 3; i++) {
					const el = new El('div').answers('.conversation-container');
					el.className = 'conversation-container';
					el._rect = { top: i * 400, left: 0, right: 800, bottom: (i + 1) * 400, width: 800, height: 400 };
					turnEls.push(el);
					c.document.body.appendChild(el);
				}
			}
		});
		const rail = ctx.document.querySelector('.gc-outline');
		const card = ctx.document.querySelector('.gc-outline__card');
		const dots = rail.querySelectorAll('.gc-outline__dot');
		t('rail is visible and renders N dot buttons for >= 2 turns', !rail.classList.contains('gc-hidden') && dots.length === 3, String(dots.length));

		// Hover second dot (index 1 -> "2 of 3").
		dots[1].fire('mouseenter');
		const promptText = card.querySelector('.gc-outline__prompt')?.textContent || '';
		const replyText = card.querySelector('.gc-outline__reply')?.textContent || '';
		const countText = card.querySelector('.gc-outline__count')?.textContent || '';
		const timeText = card.querySelector('.gc-outline__time')?.textContent || '';
		t('hovering a dot opens .gc-outline__card', !card.classList.contains('gc-hidden'));
		t('preview card shows prompt title', promptText === 'Second prompt with markdown', promptText);
		t('preview card cleans markdown and immersive chip URL from reply',
			replyText.includes('Heading') && replyText.includes('code()') && !replyText.includes('##') && !replyText.includes('`') && !replyText.includes('googleusercontent.com'),
			replyText);
		t('preview card shows "X of N" turn counter', countText === '2 of 3', countText);
		t('preview card shows HH:mm timestamp', /^\d{2}:\d{2}$/.test(timeText), timeText);

		// Click first dot -> scrolls turnEls[0] into view and highlights it.
		dots[0].click();
		t('clicking a dot triggers scrollIntoView on the corresponding turn container',
			turnEls[0]._scrollIntoViewCount === 1 && turnEls[0]._scrolledIntoView?.behavior === 'smooth',
			JSON.stringify(turnEls[0]._scrolledIntoView));
		t('clicking a dot marks it active with aria-current and flashes the target turn',
			dots[0].classList.contains('gc-outline__dot--active') &&
			dots[0].getAttribute('aria-current') === 'true' &&
			turnEls[0].classList.contains('gc-outline__flash'));
	}
	{
		// Long 100-turn chat where Gemini only mounts the newest 10 turns in the DOM:
		// - Renders 10 dots (1:1 with mounted DOM nodes) displaying true global positions 91..100 of 100
		// - Viewport at newest turn highlights dot 9 (100 of 100) rather than dot 9 of 100
		// - Clicking topmost loaded dot (91 of 100) scrolls container to top=0 to wake up upward lazy loading
		// - When Gemini prepends 10 older turns (81..90), rail expands automatically to 20 dots (81..100 of 100)
		const base = fixture('hello-conversation.json')[0][0];
		const makeTurn = (num) => {
			const copy = JSON.parse(JSON.stringify(base));
			copy[0][1] = `r_long_${num}`;
			copy[2][0][0] = `Long conversation question number ${num}`;
			copy[3][0][0][1] = [`Answer for turn ${num}`];
			copy[4] = [1760784000 + num * 60, 0];
			return copy;
		};
		// Bridge returns newest-first (100 down to 1).
		const all100NewestFirst = [];
		for (let n = 100; n >= 1; n--) all100NewestFirst.push(makeTurn(n));

		const scroller = new El('div');
		scroller.scrollHeight = 4000;
		scroller.clientHeight = 800;
		scroller.scrollTop = 3200;
		let scrollerScrolledTo = null;
		scroller.scrollTo = (opts) => { scrollerScrolledTo = opts; scroller.scrollTop = opts?.top ?? 0; };

		const makeDomTurn = (num, topPx) => {
			const el = new El('div').answers('.conversation-container');
			el.className = 'conversation-container';
			el.setAttribute('id', `r_long_${num}`);
			el._rect = { top: topPx, left: 0, right: 800, bottom: topPx + 380, width: 800, height: 380 };
			const q = new El('user-query').answers('user-query');
			q.textContent = `Long conversation question number ${num}`;
			el.appendChild(q);
			return el;
		};

		const initialDomEls = [];
		const { ctx, GC } = await page({
			turns: all100NewestFirst,
			build: (c) => {
				for (let i = 0; i < 10; i++) {
					const num = 91 + i;
					// Scroll position near the bottom: turns 91..99 above viewport, turn 100 at top=80.
					const el = makeDomTurn(num, (i - 9) * 400 + 80);
					initialDomEls.push(el);
					scroller.appendChild(el);
				}
				c.document.body.appendChild(scroller);
			}
		});
		const rail = ctx.document.querySelector('.gc-outline');
		const card = ctx.document.querySelector('.gc-outline__card');
		const loader = ctx.document.querySelector('.gc-outline__loader');
		let dots = rail.querySelectorAll('.gc-outline__dot');
		t('long chat renders full 1..100 history nodes (90 unmounted + 10 mounted)',
			dots.length === 100 &&
			dots[0].classList.contains('gc-outline__dot--unmounted') &&
			!dots[90].classList.contains('gc-outline__dot--unmounted') &&
			!dots[99].classList.contains('gc-outline__dot--unmounted'),
			`len=${dots.length}`);
		t('viewport at newest turn highlights the last dot (100 of 100)', dots[99].classList.contains('gc-outline__dot--active'));

		dots[0].fire('mouseenter');
		const earliestCount = card.querySelector('.gc-outline__count')?.textContent || '';
		const earliestPrompt = card.querySelector('.gc-outline__prompt')?.textContent || '';
		const earliestHint = card.querySelector('.gc-outline__hint')?.textContent || '';
		dots[90].fire('mouseenter');
		const firstMountedCount = card.querySelector('.gc-outline__count')?.textContent || '';
		dots[99].fire('mouseenter');
		const lastCount = card.querySelector('.gc-outline__count')?.textContent || '';
		const lastPrompt = card.querySelector('.gc-outline__prompt')?.textContent || '';
		t('hover previews work across unmounted earliest turn and mounted latest turns',
			earliestCount === '1 of 100' && earliestPrompt === 'Long conversation question number 1' &&
			earliestHint.includes('click to load') &&
			firstMountedCount === '91 of 100' &&
			lastCount === '100 of 100' && lastPrompt === 'Long conversation question number 100',
			`${earliestCount} (${earliestHint}) | ${firstMountedCount} | ${lastCount}`);

		// Clicking topmost loaded dot (91 of 100, index=90) scrolls turn 91 AND nudges scroller to top=0.
		dots[90].click();
		t('clicking topmost loaded dot scrolls turn 91 into view and nudges scroll container to top=0',
			initialDomEls[0]._scrollIntoViewCount === 1 && scrollerScrolledTo?.top === 0,
			JSON.stringify(scrollerScrolledTo));

		// Clicking an unmounted turn (e.g. turn 1 via top button) starts cancellable upward lazy-load state machine.
		const topBtn = rail.querySelector('.gc-outline__topBtn');
		topBtn.click();
		// Already pinned at top=0 from previous click, so nudge steps down briefly then returns to 0 after 60ms.
		await new Promise((r) => setTimeout(r, 90));
		t('clicking jump-to-top button on unmounted first turn opens progress capsule loader and nudges scroller back to top=0',
			!loader.classList.contains('gc-hidden') && scrollerScrolledTo?.top === 0 && loader.textContent.includes('(10/100)'),
			`${loader.textContent} | ${JSON.stringify(scrollerScrolledTo)}`);

		// Simulate Gemini scroll-anchoring raising scrollTop from 0 to 2400 when prepending a batch:
		// must NOT falsely cancel the upward loader!
		scroller.scrollTop = 2400;
		scroller.fire('scroll');
		t('browser scroll-anchoring (scrollTop jump during prepend) does NOT cancel upward lazy-load',
			!loader.classList.contains('gc-hidden'));

		// Genuine user downward wheel cancels immediately.
		ctx.document.fire('wheel', { deltaY: 120 });
		t('user downward wheel cancels upward lazy-load immediately', loader.classList.contains('gc-hidden'));

		// Clicking Cancel button also stops upward lazy-load cleanly.
		dots[0].click();
		t('clicking unmounted turn dot opens progress capsule loader', !loader.classList.contains('gc-hidden'));
		loader.querySelector('.gc-outline__loaderCancel').click();
		t('clicking Cancel stops upward lazy-load and hides loader capsule',
			loader.classList.contains('gc-hidden'));

		// Simulate Gemini lazy-loading 10 older turns (81..90) above turns 91..100.
		for (let num = 90; num >= 81; num--) {
			scroller.prepend(makeDomTurn(num, -2000 + (num - 81) * 400));
		}
		GC.main.tick();
		dots = rail.querySelectorAll('.gc-outline__dot');
		t('when Gemini prepends 10 older turns, nodes 81..90 upgrade from unmounted to mounted',
			dots.length === 100 &&
			dots[79].classList.contains('gc-outline__dot--unmounted') &&
			!dots[80].classList.contains('gc-outline__dot--unmounted') &&
			!dots[99].classList.contains('gc-outline__dot--unmounted'));
	}
	{
		// Widescreen bottom-highlight fix + empty trailing placeholder filtering + scroll-to-bottom button & Answer now avoidance.
		const base = fixture('hello-conversation.json')[0][0];
		const makeTurn = (num) => {
			const copy = JSON.parse(JSON.stringify(base));
			copy[0][1] = `r_btm_${num}`;
			copy[2][0][0] = `Turn ${num}`;
			copy[3][0][0][1] = [`Short answer ${num}`];
			return copy;
		};
		const scroller = new El('div');
		scroller.scrollHeight = 2000;
		scroller.clientHeight = 900;
		// Scrolled all the way to the bottom (distBottom = 0 <= 24), while turn 2's top sits at 520px (> 38% of 900 = 342px).
		scroller.scrollTop = 1100;
		let jumpedBottom = null;
		scroller.scrollTo = (opts) => { jumpedBottom = opts; scroller.scrollTop = opts?.top ?? 0; };

		const t1 = new El('div').answers('.conversation-container');
		t1.className = 'conversation-container';
		t1.setAttribute('id', 'r_btm_1');
		t1._rect = { top: -200, left: 0, right: 1000, bottom: 500, width: 1000, height: 700 };
		t1.textContent = 'Turn 1';

		const t2 = new El('div').answers('.conversation-container');
		t2.className = 'conversation-container';
		t2.setAttribute('id', 'r_btm_2');
		t2._rect = { top: 520, left: 0, right: 1000, bottom: 720, width: 1000, height: 200 };
		t2.textContent = 'Turn 2';

		// Trailing empty placeholder container Gemini occasionally appends.
		const emptyPlaceholder = new El('div').answers('.conversation-container');
		emptyPlaceholder.className = 'conversation-container';
		emptyPlaceholder._rect = { top: 740, left: 0, right: 1000, bottom: 740, width: 1000, height: 0 };

		const { ctx, dom, GC } = await page({
			turns: [makeTurn(2), makeTurn(1)],
			build: (c, d) => {
				d.area._rect = { top: 810, left: 200, right: 1000, bottom: 890, width: 800, height: 80 };
				scroller.append(t1, t2, emptyPlaceholder);
				c.document.body.appendChild(scroller);
			}
		});
		const rail = ctx.document.querySelector('.gc-outline');
		const dots = rail.querySelectorAll('.gc-outline__dot');
		const bottomBtn = ctx.document.querySelector('.gc-scrollBottom');
		t('widescreen scrolled to bottom locks active highlight on final turn and ignores empty placeholder',
			dots.length === 2 && dots[1].classList.contains('gc-outline__dot--active'),
			`dots=${dots.length}, active0=${dots[0]?.classList.contains('gc-outline__dot--active')}, active1=${dots[1]?.classList.contains('gc-outline__dot--active')}`);
		t('scroll-to-bottom button stays hidden when already at the bottom', bottomBtn.classList.contains('gc-hidden'));

		// Scroll up so distBottom = 700 > 180 -> button appears centered above composer.
		scroller.scrollTop = 400;
		GC.main.tick();
		t('scroll-to-bottom button fades in when scrolled > 180px above bottom',
			!bottomBtn.classList.contains('gc-hidden') &&
			bottomBtn.classList.contains('gc-scrollBottom--visible') &&
			bottomBtn.style.left === '600px',
			`hidden=${bottomBtn.classList.contains('gc-hidden')}, left=${bottomBtn.style.left}`);

		// Native "Answer now" capsule appears above composer -> Orbit's button auto-hides to yield.
		const answerNow = new El('button').answers('button');
		answerNow.textContent = 'Answer now';
		answerNow._rect = { top: 760, left: 540, right: 660, bottom: 794, width: 120, height: 34 };
		ctx.document.body.appendChild(answerNow);
		GC.main.tick();
		t('scroll-to-bottom button yields automatically when native "Answer now" capsule is visible',
			bottomBtn.classList.contains('gc-hidden'));

		// Native capsule disappears -> button reappears and clicking smoothly scrolls to bottom.
		answerNow.remove();
		GC.main.tick();
		t('scroll-to-bottom button returns once native capsule disappears', !bottomBtn.classList.contains('gc-hidden'));
		bottomBtn.click();
		t('clicking scroll-to-bottom button smoothly scrolls container to bottom',
			jumpedBottom?.top === 2000 && jumpedBottom?.behavior === 'smooth',
			JSON.stringify(jumpedBottom));
		void dom;
	}
	{
		// Disabling chatOutline: false hides the rail even with >= 2 turns.
		const base = fixture('hello-conversation.json')[0][0];
		const second = JSON.parse(JSON.stringify(base));
		second[0][1] = 'r_outline_disabled_2';
		const { ctx } = await page({
			store: { 'gc:settings': { chatOutline: false } },
			turns: [second, base]
		});
		const rail = ctx.document.querySelector('.gc-outline');
		t('disabling chatOutline: false hides the rail', !!rail && rail.classList.contains('gc-hidden'));
	}

	section('bilingual i18n (Gemini page lang auto-detect & manual override)');
	{
		const base = fixture('hello-conversation.json')[0][0];
		const second = JSON.parse(JSON.stringify(base));
		second[0][1] = 'r_i18n_2';
		const { ctx, dom, GC } = await page({
			turns: [second, base],
			build: (c) => {
				c.document.documentElement.lang = 'zh-CN';
				for (let i = 0; i < 2; i++) {
					const el = new El('div').answers('.conversation-container');
					el.className = 'conversation-container';
					el._rect = { top: i * 400, left: 0, right: 800, bottom: (i + 1) * 400, width: 800, height: 400 };
					c.document.body.appendChild(el);
				}
			}
		});
		GC.main.tick();
		const rowText = rowOf(dom).textContent;
		chipOf(dom).click();
		const pop = ctx.document.body.children.find((c) => c.classList.contains('gc-popover'));
		const rail = ctx.document.querySelector('.gc-outline');
		const card = ctx.document.querySelector('.gc-outline__card');
		rail.querySelectorAll('.gc-outline__dot')[0].fire('mouseenter');
		t('auto-detects Chinese from Gemini <html lang="zh-CN"> for usage dock, popover, and outline',
			rowText.includes('提示词') &&
			rowText.includes('5小时') &&
			rowText.includes('本周') &&
			pop.textContent.includes('可见文本（精确）') &&
			card.querySelector('.gc-outline__count')?.textContent === '第 1 / 2 轮',
			`${rowText} | ${card.querySelector('.gc-outline__count')?.textContent}`);
	}
	{
		// Manual language='en' overrides Chinese page lang cleanly.
		const { dom, GC } = await page({
			store: { 'gc:settings': { language: 'en' } },
			build: (c) => { c.document.documentElement.lang = 'zh-CN'; }
		});
		GC.main.tick();
		t('manual language="en" overrides Gemini zh-CN page language',
			rowOf(dom).textContent.includes('Hourly') && rowOf(dom).textContent.includes('Weekly'),
			rowOf(dom).textContent);
	}

	section('task mode theme detection (chat vs task)');
	{
		// Blank Chat page: segmented buttons ["true", "false"] and no is-remy-mode -> stays blue (no data-gc-mode).
		let cw, chatWrap, taskWrap, chatBtn, taskBtn;
		const { ctx, GC } = await page({
			pathname: '/app',
			build: (c) => {
				cw = new El('chat-window').answers('chat-window');
				cw.className = 'lm-canvas-styling center-input-layout show-lm-background';
				chatWrap = new El('div');
				chatWrap.className = 'gem-segmented-button gem-segmented-button-selected';
				chatBtn = new El('button');
				chatBtn.className = 'gem-segmented-button-action';
				chatBtn.setAttribute('aria-pressed', 'true');
				chatBtn.textContent = 'Chat';
				chatWrap.appendChild(chatBtn);

				taskWrap = new El('div');
				taskWrap.className = 'gem-segmented-button';
				taskBtn = new El('button');
				taskBtn.className = 'gem-segmented-button-action';
				taskBtn.setAttribute('aria-pressed', 'false');
				taskBtn.textContent = 'Task';
				taskWrap.appendChild(taskBtn);

				cw.append(chatWrap, taskWrap);
				c.document.body.appendChild(cw);
			}
		});
		t('blank Chat page keeps default blue theme (no data-gc-mode)',
			!ctx.document.documentElement.dataset.gcMode && GC.main.readState().taskMode === false);

		// Switching blank page to Task (even with Chinese labels) turns on data-gc-mode="task".
		chatBtn.textContent = '对话';
		taskBtn.textContent = '任务';
		chatBtn.setAttribute('aria-pressed', 'false');
		chatWrap.className = 'gem-segmented-button';
		taskBtn.setAttribute('aria-pressed', 'true');
		taskWrap.className = 'gem-segmented-button gem-segmented-button-selected';
		GC.main.syncTaskMode();
		t('switching blank page to Task sets data-gc-mode="task" regardless of UI language',
			ctx.document.documentElement.dataset.gcMode === 'task' && GC.main.readState().taskMode === true);

		// Entering an active Chat conversation (toggles removed, no is-remy-mode) restores blue theme.
		chatWrap.remove();
		taskWrap.remove();
		cw.className = 'lm-canvas-styling';
		GC.main.syncTaskMode();
		t('active Chat conversation clears data-gc-mode back to blue',
			!ctx.document.documentElement.dataset.gcMode && GC.main.readState().taskMode === false);

		// Entering an active Task conversation (chat-window.is-remy-mode, no toggles) activates purple theme.
		cw.className = 'lm-canvas-styling is-remy-mode';
		GC.main.syncTaskMode();
		t('active Task conversation (chat-window.is-remy-mode) sets data-gc-mode="task"',
			ctx.document.documentElement.dataset.gcMode === 'task' && GC.main.readState().taskMode === true);

		// Fallback: agent status header inside chat-window also triggers task mode if class is absent.
		cw.className = 'lm-canvas-styling';
		const agentHeader = new El('div');
		agentHeader.className = 'state-header processing-state-agent-working-header status-container';
		cw.appendChild(agentHeader);
		GC.main.syncTaskMode();
		t('agent status header inside chat-window acts as fallback signal for Task mode',
			ctx.document.documentElement.dataset.gcMode === 'task' && GC.main.readState().taskMode === true);

		// Removing agent header restores blue theme.
		agentHeader.remove();
		GC.main.syncTaskMode();
		t('removing Task markers restores default Chat theme',
			!ctx.document.documentElement.dataset.gcMode && GC.main.readState().taskMode === false);
	}

	section('multi-model pills with merged thinking level & Task mode context caveat');
	{
		const makeTurn = (id, model) => {
			const base = JSON.parse(JSON.stringify(fixture('hello-conversation.json')[0][0]));
			base[0][1] = id;
			base[3][21] = model;
			return base;
		};
		const turns = [
			makeTurn('r_mm_1', '4 Neon High'),
			makeTurn('r_mm_2', '4 Neon Medium'),
			makeTurn('r_mm_3', '4 Neon Medium'),
			makeTurn('r_mm_4', '4 Neon Medium'),
			makeTurn('r_mm_5', '4 Hydrogen'),
			makeTurn('r_mm_6', '4 Hydrogen'),
			makeTurn('r_mm_7', '4 Hydrogen'),
			makeTurn('r_mm_8', '4 Hydrogen'),
			makeTurn('r_mm_9', '4 Hydrogen')
		];
		let cw;
		const { ctx, dom, GC } = await page({
			turns,
			build: (c) => {
				cw = new El('chat-window').answers('chat-window');
				cw.className = 'lm-canvas-styling';
				c.document.body.appendChild(cw);
			}
		});
		chipOf(dom).click();
		const pop = ctx.document.body.children.find((c) => c.classList.contains('gc-popover'));
		const badges = pop.querySelectorAll('.gc-popover__badge--model').map((b) => b.textContent);
		const thinkingBadges = pop.querySelectorAll('.gc-popover__badge--thinking');
		t('renders all models used sorted by turns descending with thinking level merged inline',
			badges.length === 3 &&
			badges[0] === '4 Hydrogen \u00b7 5 turns' &&
			badges[1] === '4 Neon \u00b7 Medium \u00b7 3 turns' &&
			badges[2] === '4 Neon \u00b7 High \u00b7 1 turn',
			JSON.stringify(badges));
		t('does not render a standalone Thinking badge', thinkingBadges.length === 0);
		t('header shows merged model + thinking level for latest turn',
			pop.querySelector('.gc-popover__model')?.textContent === '4 Neon \u00b7 High',
			pop.querySelector('.gc-popover__model')?.textContent);
		t('Chat mode popover omits Task mode context caveat',
			!pop.querySelector('.gc-popover__taskNote'));

		// Switch into Task mode -> Task mode caveat renders inside popover.
		cw.className = 'lm-canvas-styling is-remy-mode';
		GC.main.syncTaskMode();
		chipOf(dom).click(); // close
		chipOf(dom).click(); // reopen
		const taskNote = pop.querySelector('.gc-popover__taskNote');
		t('Task mode popover displays Task context caveat in English',
			Boolean(taskNote && taskNote.textContent.includes('rough reference')),
			taskNote?.textContent);

		// Chinese locale renders localized Task caveat and thinking labels.
		ctx.document.documentElement.lang = 'zh-CN';
		GC.main.tick();
		chipOf(dom).click();
		chipOf(dom).click();
		const zhNote = pop.querySelector('.gc-popover__taskNote');
		const zhBadges = pop.querySelectorAll('.gc-popover__badge--model').map((b) => b.textContent);
		t('Task mode popover renders Chinese caveat and localized thinking levels',
			Boolean(zhNote && zhNote.textContent.includes('\u4ec5\u4f9b\u53c2\u8003')) &&
			zhBadges.some((b) => b.includes('4 Neon \u00b7 \u4e2d \u00b7 3 \u8f6e')) &&
			zhBadges.some((b) => b.includes('4 Neon \u00b7 \u9ad8 \u00b7 1 \u8f6e')),
			`${zhNote?.textContent} | ${JSON.stringify(zhBadges)}`);
	}

	section('Gemini /agent mode hides context window while keeping export, timeline, usage dock & default blue');
	{
		let agentForm;
		let agentEditor;
		const { ctx, GC } = await page({
			pathname: '/agent',
			store: { 'gc:settings': { exportButton: true } },
			build: (c) => {
				c.document.body.children = [];
				const mainCol = new El('div').answers('.main-content');
				mainCol._rect = { top: 0, left: 0, width: 1195, height: 974, bottom: 974, right: 1195 };
				const shell = new El('div').answers('[data-testid="vega-shell"]');
				shell.setAttribute('data-testid', 'vega-shell');
				const turnList = new El('div').answers('[data-testid="vega-turn-list"]');
				turnList.setAttribute('data-testid', 'vega-turn-list');

				const makeAssistant = (msg) => {
					const stack = new El('div').answers(
						'[data-testid="vega-assistant-turn-stack"]',
						'[data-testid="user-query"], [data-testid="vega-assistant-turn-stack"]',
						'model-response, [data-test-id="model-response"], [data-testid="vega-assistant-turn-stack"]'
					);
					stack.setAttribute('data-testid', 'vega-assistant-turn-stack');
					const bubble = new El('div').answers('[data-testid="vega-response-bubble"]');
					bubble.setAttribute('data-testid', 'vega-response-bubble');
					bubble.textContent = msg;
					stack.append(bubble);
					return stack;
				};
				const makeUser = (msg) => {
					const uq = new El('div').answers(
						'[data-testid="user-query"]',
						'[data-testid="user-query"], [data-testid="vega-assistant-turn-stack"]',
						'user-query, [data-test-id="user-query"], [data-testid="user-query"]'
					);
					uq.setAttribute('data-testid', 'user-query');
					const bubble = new El('div').answers('[data-testid="user-prompt-bubble"]');
					bubble.setAttribute('data-testid', 'user-prompt-bubble');
					bubble.textContent = msg;
					uq.append(bubble);
					return uq;
				};
				turnList.append(
					makeAssistant('Hi ChunYu, how can I help today?'),
					makeUser('Can you handle Gmail?'),
					makeAssistant('Yes, I can triage and summarize Gmail.'),
					makeUser('Can you link Outlook too?'),
					makeAssistant('Currently Google Workspace is supported directly.')
				);

				const composer = new El('div').answers('[data-testid="vega-composer"]');
				composer.setAttribute('data-testid', 'vega-composer');
				agentForm = new El('form').answers('form');
				agentForm._rect = { top: 200, left: 300, width: 660, height: 64, bottom: 264, right: 960 };
				const pill = new El('div');
				agentEditor = new El('div').answers(
					'[data-test-id="prompt-input"][data-lexical-editor="true"]',
					'[data-test-id="prompt-input"]',
					'rich-textarea, [data-test-id="prompt-input"][data-lexical-editor="true"], [data-test-id="prompt-input"]'
				);
				agentEditor.setAttribute('data-test-id', 'prompt-input');
				agentEditor.setAttribute('data-lexical-editor', 'true');
				agentEditor.setAttribute('contenteditable', 'true');
				pill.append(agentEditor);
				agentForm.append(pill);
				composer.append(agentForm);
				shell.append(turnList, composer);
				mainCol.append(shell);
				c.document.body.append(mainCol);
			}
		});
		// Typing draft text on /agent must not surface the context chip or count draft tokens.
		agentEditor.textContent = 'Draft message inside agent mode';
		ctx.document.fire('input', { target: agentEditor });
		GC.main.tick();
		for (let i = 0; i < 5; i++) await flush();
		const usageRow = agentForm.parentElement.children.find((el) => el.classList?.contains?.('gc-usageRow'));
		const chipEl = ctx.document.body.querySelector('.gc-chip');
		const exportBtn = ctx.document.body.querySelector('.gc-exportBtn');
		const railDots = ctx.document.body.querySelectorAll('.gc-outline__dot');
		t('/agent marks data-gc-route="agent" and stays in default blue (not Task violet)',
			ctx.document.documentElement.dataset.gcRoute === 'agent' &&
			!ctx.document.documentElement.dataset.gcMode &&
			GC.main.readState().taskMode === false);
		t('/agent mounts usage dock + Prompts pill directly after <form> and aligns width',
			Boolean(usageRow) && usageRow.style.maxWidth === '660px',
			`usageRow=${Boolean(usageRow)}, maxWidth=${usageRow?.style?.maxWidth}`);
		t('/agent hides context chip, skips draft counting, and does not cache agent:0',
			!chipEl &&
			GC.main.readState().draftTokens === 0 &&
			!GC.conversation.getCachedConversation('agent:0'),
			`chip=${Boolean(chipEl)}, draft=${GC.main.readState().draftTokens}, cached=${JSON.stringify(GC.conversation.getCachedConversation('agent:0'))}`);
		t('/agent enables right-side Chat Timeline with dots for user turns',
			railDots.length === 2,
			`dots=${railDots.length}`);

		let downloaded = null;
		ctx.URL = { createObjectURL: (blob) => { downloaded = blob.text; return 'blob:agent'; }, revokeObjectURL() {} };
		const menu = ctx.document.body.children.find((c) => c.classList.contains('gc-menu'));
		t('/agent keeps Export button visible when enabled', Boolean(exportBtn));
		exportBtn.click();
		menu.children[0].click();
		for (let i = 0; i < 10; i++) await flush();
		t('/agent Markdown export includes Vega prompts and replies',
			Boolean(downloaded && downloaded.includes('Can you handle Gmail?') && downloaded.includes('triage and summarize Gmail')),
			String(downloaded).slice(0, 200));

		// Navigating back from /agent to a normal chat restores context chip rendering.
		ctx.window.location.pathname = '/app/80eeb4ca73c8a8fa';
		GC.main.tick();
		await waitFor(() => Boolean(ctx.document.body.querySelector('.gc-chip')), 1000);
		t('navigating from /agent back to /app/<id> restores context chip',
			!ctx.document.documentElement.dataset.gcRoute &&
			Boolean(ctx.document.body.querySelector('.gc-chip')));
	}

	process.exit(report('page'));
})();
