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
	t('parses 7-day Grok dashboard usage into single shared weekly pool (session null)',
		parsed?.weekly?.utilization === 34 &&
		parsed?.session === null &&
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
	let sidebar, projectsBtn, projectsWrap, chatsBtn, chatsWrap, nativeChatBtn, scroller, trigger, menu, optFast, optAuto, promoItem;
	const ctx = loadWith({
		pathname: `/c/${chatUuid}`,
		chrome: fakeChrome({ 'gc:settings': { contextEstimateMode: 'exact' } }),
		setup: (c) => {
			c.window.location.origin = 'https://grok.com';
			c.window.location.href = `https://grok.com/c/${chatUuid}`;
			c.document.title = 'Explain quantum tunneling';
			c.document.documentElement.setAttribute('data-desktop-ui', 'light');

			sidebar = new El('aside').answers('aside#app-sidebar');
			const innerSide = new El('div');
			projectsBtn = new El('button').answers('button[data-panel-open]');
			projectsBtn.setAttribute('data-panel-open', '');
			projectsBtn.textContent = 'Projects';
			const newProjBtn = new El('button');
			newProjBtn.textContent = 'New Project';
			projectsWrap = new El('div');
			projectsWrap.append(projectsBtn, newProjBtn);

			chatsBtn = new El('button').answers('button[data-panel-open]');
			chatsBtn.setAttribute('data-panel-open', '');
			chatsBtn.textContent = 'Chats';
			const chatRowWrap = new El('div');
			nativeChatBtn = new El('button').answers('button', 'button:not([aria-label^="Actions for "])');
			nativeChatBtn.textContent = 'Explain quantum tunneling';
			const nativeChatAct = new El('button').answers('button[aria-label^="Actions for "]');
			nativeChatAct.setAttribute('aria-label', 'Actions for Explain quantum tunneling');
			chatRowWrap.append(nativeChatBtn, nativeChatAct);
			chatsWrap = new El('div');
			chatsWrap.append(chatsBtn, chatRowWrap);
			const footer = new El('footer');
			const acct = new El('button').answers('button[data-account-trigger]');
			acct.setAttribute('aria-label', 'Account menu for grokuser@example.com');
			acct.textContent = 'grokuser@example.com';
			footer.appendChild(acct);
			innerSide.append(projectsWrap, chatsWrap, footer);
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
	t('collects activeModel, filters locked models out of knownModels, and infers FREE plan when Auto is locked',
		st.activeModel === 'Fast' &&
		st.knownModels.includes('Fast') &&
		!st.knownModels.includes('Auto') &&
		st.plan === 'FREE',
		JSON.stringify(st));

	const folderEl = sidebar.querySelector('.gc-folders');
	t('mounts sidebar local folders inside Projects section block (detached from Chats)',
		Boolean(folderEl) && folderEl.parentElement === projectsWrap && projectsWrap.lastElementChild === folderEl && !chatsWrap.contains(folderEl));

	const chip = ctx.document.querySelector('.gc-chip');
	t('counts virtualized plane scroller rows with o200k_base against Free 128K window',
		Boolean(chip) && /\/ 128K \(/.test(chip.textContent),
		chip?.textContent);

	const chipBox = ctx.document.querySelector('.gc-chipBox');
	t('chipBox mounts outside transcript scroller with fixed-header positioning',
		Boolean(chipBox) &&
		chipBox.classList.contains('gc-chipBox--fixed') &&
		chipBox.parentElement === ctx.document.body &&
		!scroller.contains(chipBox));

	const formEl = ctx.document.querySelector('form[data-composer]');
	const usageRow = ctx.document.querySelector('.gc-usageRow');
	t('usageRow mounts cleanly right AFTER form[data-composer] without entering composer pill',
		Boolean(usageRow) &&
		!usageRow.classList.contains('gc-usageRow--inCard') &&
		formEl.nextElementSibling === usageRow);

	const newFolderBtn = sidebar.querySelector('.gc-folders__newRow');
	t('sidebar + New folder button uses gc-folders__row + gc-folders__newRow with gc-folders__rowLabel',
		Boolean(newFolderBtn) &&
		newFolderBtn.classList.contains('gc-folders__row') &&
		Boolean(newFolderBtn.querySelector('.gc-folders__rowLabel')));

	// Clicking + New folder keeps the button visible and mounts gc-folders__inlineForm right underneath.
	newFolderBtn.click();
	const inlineForm = sidebar.querySelector('.gc-folders__inlineForm');
	const inlineInput = inlineForm?.querySelector('.gc-folders__inlineInput');
	const inlineSave = inlineForm?.querySelector('.gc-folders__inlineSave');
	t('clicking + New folder keeps newRow visible and opens gc-folders__inlineForm below it',
		Boolean(sidebar.querySelector('.gc-folders__newRow')) &&
		Boolean(inlineForm) &&
		Boolean(inlineInput) &&
		Boolean(inlineSave));

	// Submit new folder and verify row DOM matches src/styles.css classes cleanly.
	if (inlineInput && inlineForm) {
		inlineInput.value = 'Research';
		inlineForm.fire('submit', { preventDefault() {}, stopPropagation() {} });
	}
	const folderItem = sidebar.querySelector('.gc-folders__item');
	const folderRow = folderItem?.querySelector('.gc-folders__row');
	const chatList = folderItem?.querySelector('.gc-folders__chatList');
	const moreIco = folderRow?.querySelector('.gc-folders__moreIco');
	const moreDots = moreIco?.children || [];
	t('created folder row uses gc-folders__rowLabel, gc-folders__trail, horizontal ⋯ moreBtn and gc-folders__chatList',
		Boolean(folderRow?.querySelector('.gc-folders__rowLabel')) &&
		Boolean(folderRow?.querySelector('.gc-folders__trail')) &&
		Boolean(folderRow?.querySelector('.gc-folders__moreBtn')) &&
		moreDots.length === 3 &&
		moreDots.every((d) => d.getAttribute('cy') === '12') &&
		Boolean(chatList) &&
		!sidebar.querySelector('.gc-folders__rowBtn') &&
		!sidebar.querySelector('.gc-folders__rowName') &&
		!sidebar.querySelector('.gc-folders__rowTrailing') &&
		!sidebar.querySelector('.gc-folders__chats'));

	// Native Grok sidebar chat buttons stay untouched (no drag mutation); chats are added via ⋯ menu.
	t('leaves native Grok sidebar chat button untouched without draggable mutation', nativeChatBtn.draggable !== true);
	folderRow.querySelector('.gc-folders__moreBtn').click();
	const menuItems = [...ctx.document.querySelectorAll('.gc-folders__menuItem')];
	const addCurrentBtn = menuItems.find((b) => /Add current chat/i.test(b.textContent || ''));
	if (addCurrentBtn) addCurrentBtn.click();
	const archivedLink = sidebar.querySelector('.gc-folders__chatLink');
	t('adding current chat via ⋯ folder menu archives it cleanly',
		Boolean(archivedLink) && archivedLink.getAttribute('href') === `/c/${chatUuid}`,
		archivedLink?.getAttribute('href'));

	const foldersHeader = sidebar.querySelector('.gc-folders__header');
	t('sidebar Folders header includes native-style chevron that toggles collapsed state',
		Boolean(foldersHeader?.querySelector('.gc-folders__chevron')) &&
		!foldersHeader.classList.contains('gc-folders__header--collapsed'));
	foldersHeader.click();
	t('clicking Folders header collapses section and marks chevron collapsed',
		foldersHeader.classList.contains('gc-folders__header--collapsed'));
	foldersHeader.click();

	// Fixed-header chip must never be hijacked into centered .gc-floating after multiple ticks.
	for (let i = 0; i < 5; i++) GC.main.tick();
	t('fixed-header chipBox never gets hijacked into .gc-floating across ticks',
		!chipBox.classList.contains('gc-floating') && chipBox.classList.contains('gc-chipBox--fixed'));

	// Simulate scrolling UP in Grok virtual plane scroller: older row mounts later in DOM with smaller Y.
	scroller.scrollTop = 100;
	scroller.scrollHeight = 4000;
	scroller.clientHeight = 900;
	scroller.getBoundingClientRect = () => ({ top: 0, left: 254, right: 1400, bottom: 900, width: 1146, height: 900 });
	for (const r of scroller.children) {
		r.getBoundingClientRect = () => ({ top: 480, left: 254, right: 1200, bottom: 580, width: 946, height: 100 });
	}
	GC.main.tick();
	const olderRow = new El('div').answers('[data-plane-row]');
	olderRow.setAttribute('data-plane-row', 'gateway:row-0');
	olderRow.getBoundingClientRect = () => ({ top: 80, left: 254, right: 1200, bottom: 180, width: 946, height: 100 });
	const u0 = new El('div').answers('[data-user-message-row]');
	u0.textContent = 'Earlier historical prompt from top of chat';
	olderRow.appendChild(u0);
	scroller.appendChild(olderRow);
	GC.main.tick();
	const sortedTurns = GC.main.getActiveTurns();
	t('scrolling up places older virtual plane row with smaller Y before newer turns',
		sortedTurns.length >= 2 && sortedTurns[0].prompt.includes('Earlier historical prompt'),
		JSON.stringify(sortedTurns.map((x) => x.prompt)));

	// Bidirectional timeline jump: unmount bottom row so only Turn 1 (top) is mounted, then click Turn 2.
	let jumpedTop = -1;
	scroller.scrollTop = 0;
	scroller.scrollTo = (opts) => {
		jumpedTop = typeof opts?.top === 'number' ? opts.top : -1;
		scroller.scrollTop = jumpedTop;
	};
	for (const child of [...scroller.children]) {
		if (child !== olderRow) child.remove();
	}
	GC.main.tick();
	const railDots = ctx.document.querySelectorAll('.gc-outline__dot');
	if (railDots.length >= 2) railDots[railDots.length - 1].click();
	t('clicking an unmounted lower turn jumps scroller downward instead of staying at top=0',
		railDots.length >= 2 && jumpedTop > 0,
		`dots=${railDots.length}, jumpedTop=${jumpedTop}`);
}

section('grok dashboard usage fetch uses POST JSON');
(async () => {
	const fetchCalls = [];
	const ctx = loadWith({
		chrome: fakeChrome(),
		setup: (c) => {
			c.fetch = async (url, opts) => {
				fetchCalls.push({ url, opts });
				if (String(url).includes('get-current-period-usage')) {
					return {
						ok: true,
						status: 200,
						headers: { get: () => 'application/json' },
						json: async () => ({
							billingCycleStart: '1796372498926',
							billingCycleEnd: '1796977298926',
							planUsage: { autoPercentUsed: 2, totalPercentUsed: 11 }
						})
					};
				}
				return {
					ok: true,
					status: 200,
					headers: { get: () => 'application/json' },
					json: async () => ({ email: 'grokuser@example.com' })
				};
			};
		}
	}, 'src/platforms/grok/platform.js');
	const res = await ctx.GeminiCounter.PLATFORM.fetchUsage();
	const usageCall = fetchCalls.find((c) => String(c.url).includes('get-current-period-usage'));
	t('GC.PLATFORM.fetchUsage posts JSON {} to /dashboard/api/dashboard/get-current-period-usage',
		Boolean(usageCall) &&
		usageCall.opts?.method === 'POST' &&
		usageCall.opts?.body === '{}' &&
		res?.parsed?.weekly?.utilization === 11 &&
		res?.email === 'grokuser@example.com');

	// Grok folder delete confirmation modal.
	{
		const gChrome = fakeChrome();
		const gCtx = loadWith({ chrome: gChrome },
			'src/platforms/grok/platform.js',
			'src/content/constants.js',
			'src/content/i18n.js',
			'src/platforms/grok/folders.js'
		);
		const gFolders = new gCtx.GeminiCounter.folders.OrbitFolders({
			getCurrentChat: () => null,
			getKnownChats: () => []
		});
		gFolders.initialize();
		gFolders.state.folders.push({ id: 'fld_grok_1', name: 'Grok Work', pinned: false, expanded: false, chats: [] });
		gFolders._render();
		gFolders._openMenu(gFolders.state.folders[0], new El('button'));
		gFolders.menuEl.querySelector('.gc-folders__menuItem--danger').click();
		t('Grok folder Delete opens confirmation modal without deleting yet',
			!gFolders.batchBackdrop.classList.contains('gc-hidden') &&
			gFolders.batchModal.classList.contains('gc-folders__modal--confirm') &&
			gFolders.state.folders.length === 1);
		gFolders.batchModal.querySelectorAll('.gc-folders__modalBtn')[0].click();
		t('Grok cancel delete preserves folder',
			gFolders.batchBackdrop.classList.contains('gc-hidden') &&
			gFolders.state.folders.length === 1);
		gFolders._openMenu(gFolders.state.folders[0], new El('button'));
		gFolders.menuEl.querySelector('.gc-folders__menuItem--danger').click();
		gFolders.batchModal.querySelector('.gc-folders__modalBtn--danger').click();
		t('Grok confirm delete removes folder',
			gFolders.batchBackdrop.classList.contains('gc-hidden') &&
			gFolders.state.folders.length === 0);
	}

	process.exit(report('grok'));
})();
