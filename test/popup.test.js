// The toolbar popup, run as shipped (constants.js then popup.js) against a page
// built from popup.html's own ids, a fake extension storage and a fake fetch
// speaking Gemini's envelope. Covers the account picker, the popup's refresh and
// what a bug report sends.
const fs = require('fs');
const path = require('path');
const { El, loadWith, run, envelope, fixture, flush, section, t, report } = require('./harness');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'src', 'popup', 'popup.html'), 'utf8');
const DAY = 24 * 60 * 60 * 1000;
const later = (ms) => new Date(Date.now() + ms).toISOString();
const reading = (account, email, plan, used, updatedAt = Date.now()) => ({
	account, email, plan, updatedAt,
	session: { utilization: used, resets_at: later(3600e3) },
	weekly: { utilization: used, resets_at: later(3 * DAY) }
});
const twoAccounts = () => ({
	'gc:usageSnapshot:0': reading('0', 'free@example.com', 'FREE', 10, Date.now() - 3600e3),
	'gc:usageSnapshot:1': reading('1', 'pro@example.com', 'PRO', 40)
});
const settle = async (n = 20) => { for (let i = 0; i < n; i++) await flush(); };

/** Gemini's app page and usage answer, as the popup's refresh fetches them. */
const gemini = ({ email = '', url } = {}) => async (target) => ({
	ok: true, status: 200,
	url: url || target,
	text: async () => (target.endsWith('/app')
		? `<script>window.WIZ_global_data = {"SNlM0e":"tok","cfb2h":"boq","FdrFJe":"1"${email ? `,"oPEP7c":"${email}"` : ''}};</script>`
		: envelope('jSf9Qc', usage()))
});

/** Pro's real usage answer (fixtures/usage-pro.json) with its resets moved into the future. */
function usage() {
	const answer = fixture('usage-pro.json');
	for (const w of answer[1]) w[3] = [[Math.floor((Date.now() + 3 * DAY) / 1000), 0]];
	return answer;
}

/** `chrome.storage.local` with `get(null)` and `remove([...])`, which the popup uses. */
function storageWith(items, { failGet = false } = {}) {
	const store = { ...items };
	const local = {
		get: async (key) => {
			if (failGet && key === null) throw new Error('storage unavailable');
			return key === null ? { ...store } : key in store ? { [key]: store[key] } : {};
		},
		set: async (obj) => { Object.assign(store, JSON.parse(JSON.stringify(obj))); },
		remove: async (keys) => { for (const k of [].concat(keys)) delete store[k]; }
	};
	return { store, chrome: { storage: { local, onChanged: { addListener() {} } }, permissions: { request: async () => true } } };
}

async function popup({ store = {}, fetch, failGet, driveSync, version = '', platform = 'gemini' } = {}) {
	const { store: saved, chrome } = storageWith(store, { failGet });
	if (version) {
		chrome.runtime = { getManifest: () => ({ version }) };
	}
	const byId = {};
	const opened = [];
	const scripts = platform === 'grok'
		? ['src/platforms/grok/platform.js', 'src/content/constants.js', 'src/content/i18n.js']
		: ['src/content/constants.js', 'src/content/i18n.js'];
	const ctx = loadWith({
		chrome,
		fetch: fetch || (() => Promise.reject(new Error('no network in tests'))),
		setup(c) {
			const doc = c.document;
			for (const [, id] of HTML.matchAll(/\bid="([^"]+)"/g)) byId[id] = new El('div').answers(`#${id}`);
			// Hidden as popup.html starts them.
			for (const id of ['accountRow', 'accountMenu', 'viewHead', 'back', 'content', 'supportNudge', 'enhance', 'settings', 'feedback', 'defaultModelCustom', 'modelHint', 'whatsNewModal']) {
				if (byId[id]) byId[id].hidden = true;
			}
			// Primary 3-page nav tabs matching popup.html.
			if (byId.navTabs) {
				byId.navTabs.hidden = false;
				for (const [tabId, tabKey] of [['tabUsage', 'usage'], ['tabEnhance', 'enhance'], ['tabSettings', 'settings']]) {
					const btn = byId[tabId] || new El('button').answers(`#${tabId}`);
					btn.answers('.nav-tab');
					btn.dataset.tab = tabKey;
					byId.navTabs.append(btn);
				}
			}
			// Smart paste threshold segmented buttons matching popup.html.
			if (byId.pasteThresholdGroup) {
				for (const val of ['0', '3000', '5000', '10000']) {
					const seg = new El('button').answers('.seg-btn');
					seg.dataset.threshold = val;
					seg.textContent = val === '0' ? 'Off' : `${Number(val) / 1000}K`;
					byId.pasteThresholdGroup.append(seg);
				}
			}
			// Widescreen reading mode segmented buttons matching popup.html.
			if (byId.wideModeGroup) {
				for (const mode of ['off', 'wide', 'full']) {
					const seg = new El('button').answers('.seg-btn');
					seg.dataset.wide = mode;
					seg.textContent = mode;
					byId.wideModeGroup.append(seg);
				}
			}
			// Context counting mode segmented buttons matching popup.html.
			if (byId.contextModeGroup) {
				for (const mode of ['weighted', 'exact']) {
					const seg = new El('button').answers('.seg-btn');
					seg.dataset.contextMode = mode;
					seg.textContent = mode;
					byId.contextModeGroup.append(seg);
				}
			}
			// The parts the popup reaches by more than an id.
			const head = byId.viewHead || new El('div').answers('.head');
			head.answers('.head');
			byId.accountRow.append(byId.accountBtn, byId.accountMenu, byId.accountName);
			byId.feedbackText.value = '';
			// Thinking level segmented buttons matching popup.html.
			if (byId.thinkingGroup) {
				for (const lvl of ['', 'Low', 'Medium', 'High']) {
					const seg = new El('button').answers('.seg-btn');
					seg.dataset.level = lvl;
					seg.textContent = lvl || 'Auto';
					byId.thinkingGroup.append(seg);
				}
			}
			// Popup theme segmented buttons matching popup.html.
			if (byId.themeGroup) {
				for (const mode of ['device', 'light', 'dark']) {
					const seg = new El('button').answers('.seg-btn');
					seg.dataset.theme = mode;
					seg.textContent = mode;
					byId.themeGroup.append(seg);
				}
			}
			// Interface language segmented buttons matching popup.html.
			if (byId.langGroup) {
				for (const [mode, label] of [['auto', 'Auto'], ['en', 'English'], ['zh', '中文']]) {
					const seg = new El('button').answers('.seg-btn');
					seg.dataset.lang = mode;
					seg.textContent = label;
					byId.langGroup.append(seg);
				}
			}
			// The settings switches, one per data-key the page really has.
			const boxes = [...HTML.matchAll(/data-key="(\w+)"/g)].map(([, key]) => {
				const box = new El('input').answers('#settings input', '.opt input[data-key]');
				box.dataset.key = key;
				return box;
			});
			byId.settings.append(...boxes);
			doc.body.append(head, ...Object.values(byId).filter((el) => !el.parentElement));
			doc.getElementById = (id) => byId[id] || null;
			const all = (el) => el.children.flatMap((kid) => [kid, ...all(kid)]);
			doc.querySelectorAll = (sel) => all(doc.body).filter((el) => el.matchesSel(sel));
			El.prototype.focus = function focus() { doc.activeElement = this; };
			c.window.open = (url) => opened.push(url);
		}
	}, ...scripts);
	if (driveSync) ctx.GeminiCounter.DriveSync = driveSync;
	run(ctx, 'src/popup/popup.js');
	await settle(10);
	const items = () => byId.accountMenu.children;
	const pick = (account) => byId.accountMenu.fire('click', { target: items().find((i) => i.dataset.account === account) });
	const key = (name) => { for (const fn of ctx.document._handlers.keydown) fn({ key: name, preventDefault() {} }); };
	return { ctx, byId, saved, items, pick, key, opened };
}

(async () => {
	section('which account is shown');
	{
		const { byId, items } = await popup({ store: twoAccounts() });
		t('before any pick, the newest reading', byId.accountName.textContent === 'pro@example.com');
		t('with its plan in the chip', byId.plan.textContent === 'PRO' && !byId.plan.hidden);
		t('and its figures', byId.sessionValue.textContent === '40% used');
		t('the menu lists both accounts, by number', items().map((i) => i.dataset.account).join() === '0,1');
		t('the one shown is checked', items().find((i) => i.dataset.account === '1').getAttribute('aria-checked') === 'true');
		t('the name is a menu button', byId.accountBtn.getAttribute('aria-haspopup') === 'menu');
	}
	{
		const { byId } = await popup({ store: { ...twoAccounts(), 'gc:popupAccount': '0' } });
		t('the last pick wins over the newest reading', byId.accountName.textContent === 'free@example.com' && byId.sessionValue.textContent === '10% used');
	}
	{
		const { byId } = await popup({ store: { 'gc:usageSnapshot:1': reading('1', '', 'PRO', 40) } });
		t('one account: named, nothing to pick', byId.accountRow.classList.contains('account--single') && !byId.accountRow.hidden);
		t('and not announced as a menu button', byId.accountBtn.getAttribute('aria-haspopup') === null && byId.accountBtn.getAttribute('aria-expanded') === null);
		t('with no email, by its number counted from one', byId.accountName.textContent === 'Account 2');
		byId.accountBtn.click();
		t('and the button opens no menu', byId.accountMenu.hidden === true);
	}
	{
		const { byId } = await popup();
		t('no reading at all: no account row', byId.accountRow.hidden === true);
		t('and the empty view', byId.empty.hidden === false && byId.content.hidden === true);
	}
	{
		const { byId } = await popup({ store: twoAccounts(), failGet: true });
		t('stored readings that cannot be read say so, not "no usage yet"', byId.stamp.textContent === "Couldn't read saved usage");
	}

	section('picking');
	{
		const { byId, saved, pick, ctx } = await popup({ store: twoAccounts() });
		byId.accountBtn.click();
		t('the button opens the menu', byId.accountMenu.hidden === false && byId.accountBtn.getAttribute('aria-expanded') === 'true');
		pick('0');
		await flush();
		t('picking shows that account', byId.accountName.textContent === 'free@example.com' && byId.sessionValue.textContent === '10% used' && byId.plan.textContent === 'FREE');
		t('and remembers the pick', saved['gc:popupAccount'] === '0');
		t('the menu closes, focus back on its button', byId.accountMenu.hidden === true && ctx.document.activeElement === byId.accountBtn);
	}
	{
		const { byId, items, ctx, key } = await popup({ store: twoAccounts() });
		byId.accountBtn.click();
		byId.accountMenu.fire('keydown', { key: 'ArrowUp' });
		t('arrow up from the first item wraps to the last', ctx.document.activeElement === items()[1]);
		byId.accountMenu.fire('keydown', { key: 'ArrowDown' });
		t('arrow down from the last wraps to the first', ctx.document.activeElement === items()[0]);
		byId.accountMenu.fire('keydown', { key: 'Tab' });
		t('Tab leaves the menu closed, focus on its button', byId.accountMenu.hidden === true && ctx.document.activeElement === byId.accountBtn);
		byId.accountBtn.click();
		for (const fn of ctx.document._handlers.click) fn({ target: ctx.document.body });
		t('a click outside closes the menu', byId.accountMenu.hidden === true);
		byId.navTabs.fire('click', { target: byId.tabSettings });
		byId.accountBtn.click();
		key('Escape');
		t('Escape over settings closes only the menu', byId.accountMenu.hidden === true && byId.settings.hidden === false);
		key('Escape');
		t('and the next Escape goes back to usage', byId.settings.hidden === true && byId.content.hidden === false);
	}
	{
		const { byId, pick } = await popup({ store: twoAccounts() });
		byId.navTabs.fire('click', { target: byId.tabSettings });
		byId.accountBtn.click();
		pick('0');
		await flush();
		t('picking on settings keeps settings open', byId.settings.hidden === false && byId.content.hidden === true);
		t('and names the picked account', byId.accountName.textContent === 'free@example.com');
	}

	section('stored readings');
	{
		const { byId, saved } = await popup({ store: {
			'gc:usageSnapshot:0': reading('0', 'gone@example.com', 'FREE', 10, Date.now() - 31 * DAY),
			'gc:usageSnapshot:1': reading('1', 'pro@example.com', 'PRO', 40, Date.now() - 3600e3),
			'gc:usageSnapshot:2': reading('2', 'new@example.com', 'PRO', 20),
			'gc:popupAccount': '0',
			'gc:settings': { tokenCounter: false },
			'gc:feedbackDraft': 'half a report',
			'gc:diag': { build: 'boq' }
		} });
		t('an account with no reading for 30 days is forgotten', !('gc:usageSnapshot:0' in saved));
		t('and is not offered', byId.accountMenu.children.every((i) => i.dataset.account !== '0'));
		t('a pick of it falls back to the newest reading', byId.accountName.textContent === 'new@example.com');
		t('nothing else in storage is touched', !!saved['gc:settings'] && saved['gc:feedbackDraft'] === 'half a report' && !!saved['gc:diag'] && !!saved['gc:usageSnapshot:1']);
	}

	section('refresh');
	{
		const { byId, saved } = await popup({ store: twoAccounts(), fetch: gemini({ email: 'pro@example.com' }) });
		byId.refresh.click();
		await settle();
		t('a refresh shows its figures', byId.sessionValue.textContent === '67% used' && byId.stamp.textContent === 'Updated just now');
		t('and saves what it shows', saved['gc:usageSnapshot:1'].session.utilization === 67 && saved['gc:usageSnapshot:1'].email === 'pro@example.com');
		t('the busy state ends', byId.refresh.getAttribute('aria-disabled') === null);
	}
	{
		// The page fetch waits, so another account can be picked while it is out.
		let releasePage;
		const pageReady = new Promise((r) => { releasePage = r; });
		const urls = [];
		const answer = gemini({ email: 'pro@example.com' });
		const fetch = async (url) => {
			urls.push(url);
			if (url.endsWith('/app')) await pageReady;
			return answer(url);
		};
		const { byId, saved, pick } = await popup({ fetch, store: twoAccounts() });
		byId.refresh.click();
		await settle(5);
		t('refresh reads the account shown', urls[0] === 'https://gemini.google.com/u/1/app');
		pick('0');
		releasePage();
		await settle();
		const one = saved['gc:usageSnapshot:1'];
		t('the reading lands on the account it was asked for', one.session.utilization === 67 && one.weekly.utilization === 23.2);
		t('which keeps its own plan', one.plan === 'PRO' && one.email === 'pro@example.com');
		t('the other account is untouched', saved['gc:usageSnapshot:0'].session.utilization === 10 && saved['gc:usageSnapshot:0'].email === 'free@example.com');
		t('and stays the one shown', byId.accountName.textContent === 'free@example.com' && byId.sessionValue.textContent === '10% used');
	}
	{
		const { byId, saved } = await popup({ store: twoAccounts(), fetch: gemini() });
		byId.refresh.click();
		await settle();
		t('a page with no email leaves none, not an older account’s', saved['gc:usageSnapshot:1'].email === '' && byId.accountName.textContent === 'Account 2');
	}
	{
		// Google sends a /u/N that is no longer signed in to another account's page.
		const { byId, saved } = await popup({ store: twoAccounts(), fetch: gemini({ url: 'https://gemini.google.com/app' }) });
		byId.refresh.click();
		await settle();
		t('another account’s page is not stored as this one', saved['gc:usageSnapshot:1'].session.utilization === 40);
		t('and says so', byId.stamp.textContent.startsWith('Sign in to Gemini to refresh'));
	}
	{
		const { byId, saved } = await popup({ store: twoAccounts(), fetch: () => Promise.reject(new Error('offline')) });
		byId.refresh.click();
		await settle();
		t('a failed refresh says so', byId.stamp.textContent.startsWith("Couldn't refresh"));
		t('keeps the figures it had', byId.sessionValue.textContent === '40% used' && saved['gc:usageSnapshot:1'].session.utilization === 40);
		t('and can be tried again', byId.refresh.getAttribute('aria-disabled') === null);
	}
	{
		const { byId, saved } = await popup({ fetch: gemini({ email: 'first@example.com' }) });
		byId.refresh.click();
		await settle();
		t('with nothing stored, refresh reads the first account', saved['gc:usageSnapshot:0']?.session.utilization === 67);
		t('and names it from the page', byId.accountName.textContent === 'first@example.com');
	}

	section('a bug report');
	{
		// What leaves the machine: the URL of the GitHub issue, nothing else.
		const store = { ...twoAccounts(), 'gc:diag': { account: '1', build: 'boq_test', plan: 'PRO', usageFrom: 'rpc', theme: 'dark' } };
		const { byId, opened } = await popup({ store });
		byId.feedbackBtn.click();
		byId.feedbackText.value = 'The weekly bar went missing';
		byId.feedbackText.fire('input');
		byId.feedbackSend.click();
		await settle();
		const sent = decodeURIComponent(opened[0] || '');
		t('the report opens as a GitHub issue with template routing',
			sent.startsWith('https://github.com/Exslr/exslr-orbit-enhancer/issues/new') &&
			sent.includes('template=gemini-bug.md') &&
			sent.split('?').length === 2 &&
			sent.includes('The weekly bar went missing'));
		t('it carries the page details', sent.includes('boq_test'));
		t('never the account’s email', !sent.includes('pro@example.com') && !sent.includes('free@example.com') && !sent.includes('@'));
		t('nor the account number', !sent.includes('/u/1') && !/account\W+1\b/i.test(sent));
	}

	section('main-screen default model & thinking level deck');
	{
		const { byId, saved } = await popup({
			store: {
				...twoAccounts(),
				'gc:knownModels': [
					'Auto',
					'Everyday help',
					'Deeper analysis',
					'Thinking level',
					'Low Fast and efficient',
					'Medium Balanced depth',
					'High Extra thorough',
					'Code and complex work',
					'Hydrogen',
					'4 Hydrogen Medium',
					'4 Neon'
				],
				'gc:settings': { tokenCounter: true, defaultModel: '4 Hydrogen', defaultThinkingLevel: 'Medium' }
			}
		});
		const pills = () => byId.modelList.children;
		const modelsShown = pills().map((b) => b.dataset.model);
		t('sanitizes dirty subtitles, thinking levels, and duplicate bare suffixes from known models',
			modelsShown.includes('Auto') &&
			modelsShown.includes('4 Hydrogen') &&
			modelsShown.includes('4 Neon') &&
			!modelsShown.includes('Everyday help') &&
			!modelsShown.includes('Deeper analysis') &&
			!modelsShown.includes('Thinking level') &&
			!modelsShown.includes('Low Fast and efficient') &&
			!modelsShown.includes('Hydrogen') &&
			!modelsShown.includes('4 Hydrogen Medium'),
			JSON.stringify(modelsShown));
		t('self-heals polluted gc:knownModels back into storage',
			Array.isArray(saved['gc:knownModels']) &&
			saved['gc:knownModels'].join(',') === 'Auto,4 Hydrogen,4 Neon',
			JSON.stringify(saved['gc:knownModels']));
		t('highlights the saved default model pill on the main screen',
			pills().find((b) => b.dataset.model === '4 Hydrogen')?.getAttribute('aria-checked') === 'true' &&
			byId.defaultModelCustom.hidden === true);
		const neonBtn = pills().find((b) => b.dataset.model === '4 Neon');
		byId.modelList.fire('click', { target: neonBtn });
		await settle(5);
		t('clicking a model pill auto-saves defaultModel into gc:settings',
			saved['gc:settings']?.defaultModel === '4 Neon');
		const customBtn = pills().find((b) => b.dataset.model === '__custom__');
		byId.modelList.fire('click', { target: customBtn });
		t('clicking Custom reveals custom model input', byId.defaultModelCustom.hidden === false);
		byId.defaultModelCustom.value = 'Thinking';
		byId.defaultModelCustom.fire('change');
		await settle(5);
		t('custom input saves defaultModel into gc:settings', saved['gc:settings']?.defaultModel === 'Thinking');

		const segs = byId.thinkingGroup.children;
		t('highlights saved thinking level on the main screen',
			segs.find((b) => b.dataset.level === 'Medium')?.getAttribute('aria-checked') === 'true');
		const highBtn = segs.find((b) => b.dataset.level === 'High');
		byId.thinkingGroup.fire('click', { target: highBtn });
		await settle(5);
		t('clicking a thinking level auto-saves defaultThinkingLevel into gc:settings',
			saved['gc:settings']?.defaultThinkingLevel === 'High' &&
			highBtn.getAttribute('aria-checked') === 'true');
	}

	section('popup theme selector (Device / Light / Dark)');
	{
		const { ctx, byId, saved } = await popup({ store: twoAccounts() });
		const btns = byId.themeGroup.children;
		t('defaults to Device theme with no forced data-theme override',
			btns.find((b) => b.dataset.theme === 'device')?.getAttribute('aria-checked') === 'true' &&
			!ctx.document.documentElement.dataset.theme);

		const darkBtn = btns.find((b) => b.dataset.theme === 'dark');
		byId.themeGroup.fire('click', { target: darkBtn });
		await settle(5);
		t('clicking Dark applies data-theme="dark" and persists popupTheme',
			ctx.document.documentElement.dataset.theme === 'dark' &&
			darkBtn.getAttribute('aria-checked') === 'true' &&
			saved['gc:settings']?.popupTheme === 'dark');

		const lightBtn = btns.find((b) => b.dataset.theme === 'light');
		byId.themeGroup.fire('click', { target: lightBtn });
		await settle(5);
		t('clicking Light applies data-theme="light" and persists popupTheme',
			ctx.document.documentElement.dataset.theme === 'light' &&
			lightBtn.getAttribute('aria-checked') === 'true' &&
			saved['gc:settings']?.popupTheme === 'light');

		const deviceBtn = btns.find((b) => b.dataset.theme === 'device');
		byId.themeGroup.fire('click', { target: deviceBtn });
		await settle(5);
		t('clicking Device clears forced data-theme and persists popupTheme="device"',
			!ctx.document.documentElement.dataset.theme &&
			deviceBtn.getAttribute('aria-checked') === 'true' &&
			saved['gc:settings']?.popupTheme === 'device');
	}
	{
		const { ctx, byId } = await popup({ store: { ...twoAccounts(), 'gc:settings': { popupTheme: 'dark' } } });
		t('restores saved Dark popupTheme from storage on open',
			ctx.document.documentElement.dataset.theme === 'dark' &&
			byId.themeGroup.children.find((b) => b.dataset.theme === 'dark')?.getAttribute('aria-checked') === 'true');
	}
	{
		// Model hint stays visible when fewer than 2 models are known; Scan button dispatches gc:modelScan signal.
		const { byId, saved } = await popup({ store: { ...twoAccounts(), 'gc:knownModels': ['Neon'] } });
		t('shows modelHint when only 1 model is cached so users know they can scan', byId.modelHint.hidden === false);
		byId.scanModelsBtn.click();
		await settle(5);
		t('clicking Scan writes gc:modelScan request to storage and shows scanning state',
			typeof saved['gc:modelScan']?.req === 'number' &&
			saved['gc:modelScan']?.done === 0 &&
			byId.scanModelsBtn.classList.contains('is-scanning'),
			JSON.stringify(saved['gc:modelScan']));
	}

	section('popup language selector (Auto / English / 中文)');
	{
		const { ctx, byId, saved } = await popup({ store: twoAccounts() });
		const btns = byId.langGroup.children;
		t('defaults to Auto language and resolves to English in en environment',
			btns.find((b) => b.dataset.lang === 'auto')?.getAttribute('aria-checked') === 'true' &&
			ctx.document.documentElement.lang === 'en' &&
			byId.modelList.children[0]?.textContent === 'Off');

		const zhBtn = btns.find((b) => b.dataset.lang === 'zh');
		byId.langGroup.fire('click', { target: zhBtn });
		await settle(5);
		t('clicking 中文 switches popup to zh-CN and persists language="zh"',
			ctx.document.documentElement.lang === 'zh-CN' &&
			zhBtn.getAttribute('aria-checked') === 'true' &&
			byId.modelList.children[0]?.textContent === '关闭' &&
			byId.sessionValue.textContent === '已用 40%' &&
			saved['gc:settings']?.language === 'zh',
			`${ctx.document.documentElement.lang} | ${byId.modelList.children[0]?.textContent} | ${byId.sessionValue.textContent}`);

		const enBtn = btns.find((b) => b.dataset.lang === 'en');
		byId.langGroup.fire('click', { target: enBtn });
		await settle(5);
		t('clicking English switches back to en and persists language="en"',
			ctx.document.documentElement.lang === 'en' &&
			byId.modelList.children[0]?.textContent === 'Off' &&
			saved['gc:settings']?.language === 'en');
	}

	section('3-page navigation & enhancements panel');
	{
		const { byId, saved, key } = await popup({ store: twoAccounts() });
		t('enhance panel starts hidden with navTabs visible', byId.enhance.hidden === true && byId.navTabs.hidden === false);
		byId.navTabs.fire('click', { target: byId.tabEnhance });
		t('clicking Enhance tab opens enhance panel and hides cockpit/settings',
			byId.enhance.hidden === false && byId.cockpit.hidden === true && byId.settings.hidden === true &&
			byId.tabEnhance.getAttribute('aria-selected') === 'true');

		const thBtns = byId.pasteThresholdGroup.children;
		t('paste threshold defaults to 0 (Off) with muted badge',
			thBtns.find((b) => b.dataset.threshold === '0')?.getAttribute('aria-checked') === 'true' &&
			byId.pasteThresholdBadge.textContent === 'Off' &&
			byId.pasteThresholdBadge.classList.contains('is-off'));
		const tenKBtn = thBtns.find((b) => b.dataset.threshold === '10000');
		byId.pasteThresholdGroup.fire('click', { target: tenKBtn });
		await settle(5);
		t('clicking 10K persists pasteAsFileThreshold=10000 and updates badge',
			saved['gc:settings']?.pasteAsFileThreshold === 10000 &&
			tenKBtn.getAttribute('aria-checked') === 'true' &&
			!byId.pasteThresholdBadge.classList.contains('is-off') &&
			byId.pasteThresholdBadge.textContent === '10K chars');
		const offBtn = thBtns.find((b) => b.dataset.threshold === '0');
		byId.pasteThresholdGroup.fire('click', { target: offBtn });
		await settle(5);
		t('clicking Off persists pasteAsFileThreshold=0 and marks badge off',
			saved['gc:settings']?.pasteAsFileThreshold === 0 &&
			byId.pasteThresholdBadge.classList.contains('is-off'));

		const wideBtns = byId.wideModeGroup.children;
		const wideBtn = wideBtns.find((b) => b.dataset.wide === 'wide');
		byId.wideModeGroup.fire('click', { target: wideBtn });
		await settle(5);
		t('clicking Wide persists wideMode="wide"',
			saved['gc:settings']?.wideMode === 'wide' && wideBtn.getAttribute('aria-checked') === 'true');

		t('shortcut guide renders tactile keycaps for Shift+Ctrl+V',
			byId.pasteBypassKbd.children.map((k) => k.textContent).join('+') === 'Shift+Ctrl+V',
			byId.pasteBypassKbd.children.map((k) => k.textContent).join('+'));

		byId.feedbackBtn.click();
		t('opening Feedback hides navTabs and shows back header', byId.feedback.hidden === false && byId.navTabs.hidden === true && byId.viewHead.hidden === false);
		key('Escape');
		t('Escape returns from Feedback to Cockpit and restores navTabs', byId.feedback.hidden === true && byId.navTabs.hidden === false && byId.cockpit.hidden === false);
	}

	section('store review, GitHub sponsor & gentle 7-day nudge');
	{
		// Day 1: records firstSeenAt quietly and never shows the nudge.
		const { byId, saved } = await popup({ store: twoAccounts() });
		t('day-1 install hides support nudge and initializes firstSeenAt',
			byId.supportNudge.hidden === true &&
			typeof saved['gc:supportNudge']?.firstSeenAt === 'number' &&
			saved['gc:supportNudge']?.dismissed === false);
	}
	{
		// Under 7 days: still hidden.
		const { byId } = await popup({
			store: {
				...twoAccounts(),
				'gc:supportNudge': { firstSeenAt: Date.now() - 4 * DAY, dismissed: false }
			}
		});
		t('support nudge stays hidden before 7 days of usage', byId.supportNudge.hidden === true);
	}
	{
		// >= 7 days with real usage: shows once, and dismiss / sponsor / review persist dismissed=true.
		const { byId, saved, opened } = await popup({
			store: {
				...twoAccounts(),
				'gc:supportNudge': { firstSeenAt: Date.now() - 8 * DAY, dismissed: false }
			}
		});
		t('support nudge appears on Cockpit after 7+ days with active usage readings', byId.supportNudge.hidden === false);
		byId.nudgeDismissBtn.click();
		await settle(5);
		t('dismissing support nudge hides it permanently',
			byId.supportNudge.hidden === true && saved['gc:supportNudge']?.dismissed === true);

		byId.rateStoreBtn.click();
		t('Review button opens official browser store review page',
			opened[0] === 'https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb/reviews',
			opened[0]);
		byId.sponsorBtn.click();
		t('Sponsor button opens GitHub Sponsors profile',
			opened[1] === 'https://github.com/sponsors/Exslr',
			opened[1]);
		byId.starGithubBtn.click();
		t('Star on GitHub button on Cockpit opens official GitHub repo',
			opened[2] === 'https://github.com/Exslr/exslr-orbit-enhancer',
			opened[2]);
	}

	section('context estimate mode setting (weighted vs exact)');
	{
		const { byId, saved } = await popup({ store: twoAccounts() });
		const group = byId.contextModeGroup;
		const weightedBtn = group.children.find((b) => b.dataset.contextMode === 'weighted');
		const exactBtn = group.children.find((b) => b.dataset.contextMode === 'exact');
		t('defaults to weighted context counting mode',
			weightedBtn.getAttribute('aria-checked') === 'true' && exactBtn.getAttribute('aria-checked') === 'false');
		group.fire('click', { target: exactBtn });
		await settle(5);
		t('clicking Exact text updates aria-checked and persists contextEstimateMode="exact"',
			exactBtn.getAttribute('aria-checked') === 'true' &&
			weightedBtn.getAttribute('aria-checked') === 'false' &&
			saved['gc:settings']?.contextEstimateMode === 'exact',
			JSON.stringify(saved['gc:settings']));
		t('collapseLongMessages switch is removed from popup HTML',
			!byId.enhance.querySelector('input[data-key="collapseLongMessages"]'));
	}

	section('local JSON backup export & validated restore');
	{
		const { byId, saved } = await popup({
			store: {
				...twoAccounts(),
				'gc:folders': { collapsedSection: false, showAll: false, folders: [{ id: 'fld_1', name: 'Work', pinned: true, expanded: false, createdAt: 1, chats: [] }] },
				'gc:snippets': { items: [{ id: 'snp_1', title: 'Review', body: 'Check {{code}}', tags: ['dev'], pinned: true, folderId: 'fld_1', updatedAt: 1 }] }
			}
		});
		const validBackup = JSON.stringify({
			schema: 'exslr-orbit-backup',
			version: 1,
			exportedAt: new Date().toISOString(),
			settings: { tokenCounter: true, localFolders: false, snippetLibrary: true, contextEstimateMode: 'exact' },
			folders: { collapsedSection: false, showAll: false, folders: [{ id: 'fld_2', name: 'Research', pinned: false, expanded: true, createdAt: 2, chats: [{ id: '0123456789abcdef', title: 'Paper', href: '/app/0123456789abcdef', addedAt: 2 }] }] },
			snippets: { items: [{ id: 'snp_2', title: 'Summary', body: 'Summarize {{}}', tags: ['notes'], pinned: false, folderId: 'fld_2', updatedAt: 2 }] }
		});
		byId.backupFileInput.files = [{ size: validBackup.length, text: async () => validBackup }];
		byId.backupFileInput.fire('change');
		await settle(10);
		t('importing valid JSON backup restores settings, folders, and snippets cleanly',
			saved['gc:settings']?.localFolders === false &&
			saved['gc:settings']?.contextEstimateMode === 'exact' &&
			saved['gc:folders']?.folders?.[0]?.name === 'Research' &&
			saved['gc:snippets']?.items?.[0]?.title === 'Summary' &&
			byId.backupStatus.hidden === false &&
			!byId.backupStatus.classList.contains('backup-status--error'),
			`${byId.backupStatus.textContent} | ${JSON.stringify(saved['gc:folders'])}`);

		// Oversized file (> 2 MiB) is rejected without touching storage.
		byId.backupFileInput.files = [{ size: 3 * 1024 * 1024, text: async () => validBackup }];
		byId.backupFileInput.fire('change');
		await settle(5);
		t('rejects backup files exceeding 2 MiB limit',
			byId.backupStatus.classList.contains('backup-status--error') &&
			byId.backupStatus.textContent.includes('2 MiB'));

		// Malformed schema is rejected without overwriting restored data.
		byId.backupFileInput.files = [{ size: 40, text: async () => '{"schema":"wrong","version":99}' }];
		byId.backupFileInput.fire('change');
		await settle(5);
		t('rejects invalid backup schema without clobbering existing folders',
			byId.backupStatus.classList.contains('backup-status--error') &&
			saved['gc:folders']?.folders?.[0]?.name === 'Research');
	}

	section('Google Drive backup list & restore buttons stay clickable');
	{
		let downloadedId = '';
		const { byId, saved } = await popup({
			store: twoAccounts(),
			driveSync: {
				getLocalStatus: async () => ({ state: 'connected', lastBackupAt: Date.now() }),
				listBackups: async () => ({
					ok: true,
					items: [{ id: 'drive_bak_001', name: 'exslr-orbit-backup-20261206.json', createdTime: '2026-12-06T03:00:00Z', folderCount: 1, snippetCount: 1 }]
				}),
				downloadBackup: async (id) => {
					downloadedId = id;
					return {
						ok: true,
						data: {
							settings: { tokenCounter: true, localFolders: true, snippetLibrary: true, contextEstimateMode: 'exact' },
							folders: { collapsedSection: false, showAll: false, folders: [{ id: 'fld_cloud', name: 'CloudFolder', pinned: false, expanded: false, createdAt: 1, chats: [] }] },
							snippets: { items: [{ id: 'snp_cloud', title: 'CloudTpl', body: 'Hello {{}}', tags: [], pinned: false, folderId: '', updatedAt: 1 }] }
						}
					};
				},
				markExpired: async () => {}
			}
		});
		byId.driveRestoreBtn.fire('click');
		await settle(15);
		const row = byId.driveBackupList.children[0];
		const restoreItemBtn = row?.children?.[1]?.children?.[0];
		t('per-version Restore button is enabled after backup list finishes loading',
			byId.driveBackupList.hidden === false && Boolean(restoreItemBtn) && restoreItemBtn.disabled === false);

		restoreItemBtn.fire('click');
		await settle(5);
		const confirmRow = byId.driveBackupList.children[0];
		const okBtn = confirmRow?.children?.[1]?.children?.[1];
		t('clicking row Restore reveals enabled inline Confirm button',
			Boolean(okBtn) && okBtn.disabled === false);

		okBtn.fire('click');
		await settle(15);
		t('clicking inline Confirm downloads and restores selected Drive backup',
			downloadedId === 'drive_bak_001' &&
			saved['gc:folders']?.folders?.[0]?.name === 'CloudFolder' &&
			saved['gc:snippets']?.items?.[0]?.title === 'CloudTpl' &&
			byId.driveBackupList.hidden === true);
	}

	section('Settings version display & centered What\'s New modal');
	{
		// Brand-new install silently records version without popping the modal.
		const { byId, saved, opened, key } = await popup({ store: {}, version: '1.4.5' });
		t('version button displays current manifest version', byId.versionText.textContent === 'v1.4.5');
		t('fresh install does not auto-open What\'s New modal', byId.whatsNewModal.hidden === true);
		t('fresh install silently persists gc:lastSeenVersion', saved['gc:lastSeenVersion'] === '1.4.5');

		// Clicking Settings version button opens centered modal with release history.
		byId.navTabs.fire('click', { target: byId.tabSettings });
		byId.versionBtn.fire('click');
		t('clicking version button opens centered modal', byId.whatsNewModal.hidden === false);
		t('modal renders Gemini release history entries', byId.whatsNewList.children.length >= 6);
		t('top entry highlights v1.4.5', byId.whatsNewList.children[0].classList.contains('release-item--current'));

		// Clicking Full changelog opens Gemini docs changelog.
		byId.whatsNewFullLink.fire('click');
		t('full changelog link opens Gemini docs', opened.at(-1) === 'https://orbit.exslr.com/docs#changelog');

		// Escape closes modal without leaving the active Settings tab.
		key('Escape');
		t('Escape closes What\'s New modal while staying on Settings',
			byId.whatsNewModal.hidden === true && byId.settings.hidden === false);
	}
	{
		// Existing user upgrading from an earlier version gets one-time auto-open on first popup open.
		const { byId, saved } = await popup({
			store: { 'gc:lastSeenVersion': '1.4.4', ...twoAccounts() },
			version: '1.4.5'
		});
		t('upgrading user auto-opens What\'s New modal on first popup open', byId.whatsNewModal.hidden === false);
		t('upgrade eyebrow shows updated version', byId.whatsNewEyebrow.textContent.includes('1.4.5'));

		byId.whatsNewClose.fire('click');
		await settle(5);
		t('closing modal hides it and persists seen version',
			byId.whatsNewModal.hidden === true && saved['gc:lastSeenVersion'] === '1.4.5');

		// Subsequent popup open with same version stays closed.
		const second = await popup({ store: saved, version: '1.4.5' });
		t('second popup open on same version does not auto-open modal', second.byId.whatsNewModal.hidden === true);
	}
	{
		// Existing pre-changelog user (has gc:settings, no gc:lastSeenVersion) auto-opens once.
		const { byId } = await popup({
			store: { 'gc:settings': { tokenCounter: true } },
			version: '1.4.5'
		});
		t('pre-changelog existing user auto-opens What\'s New modal once', byId.whatsNewModal.hidden === false);
	}
	{
		// Silent hotfix version not listed in release notes skips modal and records version.
		const { byId, saved } = await popup({
			store: { 'gc:lastSeenVersion': '1.4.5', ...twoAccounts() },
			version: '1.4.99'
		});
		t('unlisted silent version does not pop modal', byId.whatsNewModal.hidden === true);
		t('unlisted silent version persists gc:lastSeenVersion', saved['gc:lastSeenVersion'] === '1.4.99');
	}
	{
		// Grok platform uses Grok release notes and Grok docs changelog URL.
		const { byId, opened } = await popup({
			store: { 'gc:lastSeenVersion': '1.0.3', 'gc:settings': { tokenCounter: true } },
			version: '1.0.4',
			platform: 'grok'
		});
		t('Grok version pill shows v1.0.4', byId.versionText.textContent === 'v1.0.4');
		t('Grok upgrade to v1.0.4 auto-opens modal', byId.whatsNewModal.hidden === false);
		t('Grok modal renders Grok release entries (1.0.4, 1.0.3, 1.0.2, 1.0.1, 1.0.0)', byId.whatsNewList.children.length === 5);
		byId.whatsNewFullLink.fire('click');
		t('Grok full changelog opens Grok docs', opened.at(-1) === 'https://orbit.exslr.com/docs?product=grok#changelog');
	}

	process.exit(report('popup'));
})();
