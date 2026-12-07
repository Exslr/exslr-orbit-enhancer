const { El, loadWith, fakeChrome, section, t, report } = require('./harness');

const GROK_SCRIPTS = [
	'src/platforms/grok/platform.js',
	'src/content/constants.js',
	'src/content/i18n.js',
	'src/platforms/grok/bridge-client.js',
	'src/vendor/o200k_base.js',
	'src/platforms/grok/conversation.js',
	'src/content/export.js',
	'src/content/ui.js',
	'src/content/outline.js',
	'src/content/enhancements.js',
	'src/platforms/grok/folders.js',
	'src/content/snippets.js',
	'src/platforms/grok/main.js'
];

section('grok platform usage parser & drive isolation');
{
	const ctx = loadWith(
		{ chrome: fakeChrome() },
		'src/platforms/grok/platform.js',
		'src/content/constants.js',
		'src/sync/drive-sync.js'
	);
	const GC = ctx.GeminiCounter;
	const parsed = GC.PLATFORM.parseUsage({
		billingCycleStart: '1796372498926',
		billingCycleEnd: '1796977298926',
		planUsage: { autoPercentUsed: 12.5, totalPercentUsed: 34 }
	});
	t('parses 7-day Grok dashboard usage into weekly and session(Auto) pools',
		parsed?.weekly?.utilization === 34 &&
		parsed?.session?.utilization === 12.5 &&
		parsed?.cycleMs === 604800000,
		JSON.stringify(parsed));
	t('Grok DriveSync isolates visible backup folder to Exslr Orbit/Grok',
		GC.DriveSync.VISIBLE_FOLDER_PATH === 'Exslr Orbit/Grok',
		GC.DriveSync.VISIBLE_FOLDER_PATH);
	t('Grok plan windows map Free 128K, SuperGrok 256K, Heavy 2M and redline strictly on Heavy',
		GC.planWindow('FREE') === 128000 &&
		GC.planWindow('SUPERGROK') === 256000 &&
		GC.planWindow('HEAVY') === 2000000 &&
		!GC.hasAttentionRedline(GC.planWindow('FREE')) &&
		!GC.hasAttentionRedline(GC.planWindow('SUPERGROK')) &&
		GC.hasAttentionRedline(GC.planWindow('HEAVY')));
}

section('grok DOM mounting, model menu parsing, virtual scroller & folders');
{
	const chatUuid = '11111111-2222-3333-4444-555555555555';
	let sidebar, chatsBtn, chatsWrap, scroller, trigger, menu, optFast, optAuto, promoItem;
	const ctx = loadWith({
		pathname: `/c/${chatUuid}`,
		chrome: fakeChrome({ 'gc:settings': { contextEstimateMode: 'exact' } }),
		setup: (c) => {
			c.window.location.origin = 'https://grok.com';
			c.window.location.href = `https://grok.com/c/${chatUuid}`;
			c.document.documentElement.setAttribute('data-desktop-ui', 'light');

			sidebar = new El('aside').answers('aside#app-sidebar');
			const innerSide = new El('div');
			chatsBtn = new El('button').answers('button[data-panel-open]');
			chatsBtn.setAttribute('data-panel-open', '');
			chatsBtn.textContent = 'Chats';
			chatsWrap = new El('div');
			chatsWrap.appendChild(chatsBtn);
			const footer = new El('footer');
			const acct = new El('button').answers('button[data-account-trigger]');
			acct.setAttribute('aria-label', 'Account menu for grokuser@example.com');
			acct.textContent = 'grokuser@example.com';
			footer.appendChild(acct);
			innerSide.append(chatsWrap, footer);
			sidebar.appendChild(innerSide);

			scroller = new El('div').answers('[data-testid="chat-transcript-scroller"]');
			const row1 = new El('div').answers('[data-plane-row]');
			row1.setAttribute('data-plane-row', 'gateway:row-1');
			const u1 = new El('div').answers('[data-user-message-row]');
			u1.textContent = 'Explain quantum tunneling simply.';
			row1.appendChild(u1);

			const row2 = new El('div').answers('[data-plane-row]');
			row2.setAttribute('data-plane-row', 'gateway:row-2');
			const a1 = new El('div').answers('[data-testid="assistant-message"]');
			a1.textContent = 'Quantum tunneling lets particles cross energy barriers.';
			row2.appendChild(a1);
			scroller.append(row1, row2);

			const form = new El('form').answers('form[data-composer]');
			const editor = new El('div').answers('[data-query-bar-editor]');
			trigger = new El('button').answers('#model-select-trigger');
			trigger.setAttribute('aria-label', 'Model: Fast');
			trigger.textContent = 'Fast';
			form.append(editor, trigger);

			menu = new El('div').answers('[role="menu"][aria-label="Model"]');
			optFast = new El('div').answers('[role="menuitemcheckbox"]');
			optFast.setAttribute('role', 'menuitemcheckbox');
			optFast.setAttribute('aria-checked', 'true');
			optFast.textContent = 'Fast';

			optAuto = new El('div').answers('[role="menuitemcheckbox"]');
			optAuto.setAttribute('role', 'menuitemcheckbox');
			optAuto.setAttribute('aria-checked', 'false');
			const autoSpan = new El('span');
			autoSpan.textContent = 'Auto';
			const hiddenSpan = new El('span').answers('[data-visually-hidden]');
			hiddenSpan.setAttribute('data-visually-hidden', '');
			hiddenSpan.textContent = 'Requires SuperGrok';
			optAuto.append(autoSpan, hiddenSpan);

			promoItem = new El('div').answers('[role="menuitem"]');
			promoItem.setAttribute('role', 'menuitem');
			promoItem.textContent = 'Claim offer';

			menu.append(optFast, optAuto, promoItem);
			c.document.body.append(sidebar, scroller, form, menu);
		}
	}, ...GROK_SCRIPTS);

	const GC = ctx.GeminiCounter;
	GC.main.tick();

	const fastParsed = GC.main.parseModelMenuOption(optFast);
	const autoParsed = GC.main.parseModelMenuOption(optAuto);
	const promoParsed = GC.main.parseModelMenuOption(promoItem);
	t('parses menuitemcheckbox cleanly while stripping visually-hidden upsell label and ignoring promo menuitem',
		fastParsed?.name === 'Fast' && fastParsed.locked === false &&
		autoParsed?.name === 'Auto' && autoParsed.locked === true &&
		promoParsed === null,
		`${fastParsed?.name}/${fastParsed?.locked} | ${autoParsed?.name}/${autoParsed?.locked} | ${promoParsed}`);

	const st = GC.main.readState();
	t('collects activeModel, knownModels, and infers FREE plan when Auto is locked',
		st.activeModel === 'Fast' &&
		st.knownModels.includes('Fast') &&
		st.knownModels.includes('Auto') &&
		st.plan === 'FREE',
		JSON.stringify(st));

	const folderEl = sidebar.querySelector('.gc-folders');
	t('mounts sidebar local folders inside aside#app-sidebar right above Chats',
		Boolean(folderEl) && folderEl.nextElementSibling === chatsWrap);

	const chip = ctx.document.querySelector('.gc-chip');
	t('counts virtualized plane scroller rows with o200k_base against Free 128K window',
		Boolean(chip) && /\/ 128K \(/.test(chip.textContent),
		chip?.textContent);
}

process.exit(report('grok'));
