// Unit tests for v1.2.0 local workflow features:
// - 10K+ compact chip token formatting
// - Sidebar local folders (mounted between Notebooks & All, drag-drop, ⋮ batch archive, pin/rename/delete)
// - Switchable snippets library (left dock pill, / palette, {{}} & {{hint}} cursor, folder-context boost)
// - Strict local JSON backup schema validation
const { El, loadWith, fakeChrome, flush, section, t, report } = require('./harness');

function makeSidebarDom(c) {
	const sideNav = new El('bard-sidenav').answers('bard-sidenav');
	sideNav.classList.add('sidenav-open');
	const scroller = new El('infinite-scroller').answers(
		'div[data-test-id="overflow-container"] infinite-scroller',
		'.sidenav-with-history-container infinite-scroller'
	);
	const notebooks = new El('expandable-section').answers('expandable-section');
	const chats = new El('expandable-section').answers('expandable-section[data-test-id="chats-expandable-section"]');

	const makeChatLink = (id, title) => {
		const a = new El('a').answers('a[href*="/app/"]', 'a[href*="/gem/"]', 'a[href*="/app/"], a[href*="/gem/"]');
		a.setAttribute('href', `/u/1/app/${id}`);
		a.textContent = title;
		return a;
	};
	const chatA = makeChatLink('aaaaaaaaaaaaaaaa', 'Architecture Plan');
	const chatB = makeChatLink('bbbbbbbbbbbbbbbb', 'Release Checklist');
	chats.append(chatA, chatB);
	scroller.append(notebooks, chats);
	sideNav.append(scroller);

	const inputArea = new El('input-area-v2').answers('input-area-v2', '.input-area-container');
	const rich = new El('rich-textarea').answers('rich-textarea');
	const editor = new El('textarea').answers('[contenteditable="true"]', 'textarea', '[contenteditable="true"], textarea');
	editor.value = '';
	editor.selectionStart = 0;
	editor.selectionEnd = 0;
	editor.setSelectionRange = (s, e) => { editor.selectionStart = s; editor.selectionEnd = e; };
	rich.append(editor);
	inputArea.append(rich);
	c.document.body.append(sideNav, inputArea);
	return { sideNav, scroller, notebooks, chats, chatA, chatB, inputArea, editor };
}

(async () => {
	section('10K+ chip token formatting & backup schema validation');
	{
		const ctx = loadWith({ chrome: fakeChrome() }, 'src/content/constants.js');
		const GC = ctx.GeminiCounter;
		t('formatChipTokens keeps exact comma format below 10,000 and compacts from 10,000 up',
			GC.formatChipTokens(950) === '950' &&
			GC.formatChipTokens(9999) === (9999).toLocaleString() &&
			GC.formatChipTokens(10000) === '10K' &&
			GC.formatChipTokens(12540) === '12.5K' &&
			GC.formatChipTokens(600000) === '600K' &&
			GC.formatChipTokens(1000000) === '1M');

		const ok = GC.validateBackupPayload(JSON.stringify({
			schema: GC.BACKUP_SCHEMA,
			version: GC.BACKUP_VERSION,
			settings: { tokenCounter: false, wideMode: 'wide', __proto__: { polluted: true } },
			folders: {
				folders: [
					{ id: 'fld_ok', name: 'Work', pinned: true, expanded: false, chats: [{ id: '0123456789abcdef', title: 'Hi', href: '/app/0123456789abcdef' }, { id: 'bad-id', title: 'Drop' }] },
					{ id: '../bad', name: 'Nope', chats: [] }
				]
			},
			snippets: {
				items: [
					{ id: 'snp_ok', title: 'T1', body: 'Hello {{}}', tags: ['a', 'A', 'b'], pinned: true, folderId: 'fld_ok' },
					{ id: 'snp_empty', title: 'Empty', body: '   ' }
				]
			}
		}));
		t('validateBackupPayload sanitizes valid payload and drops invalid IDs/empty entries',
			ok.ok === true &&
			ok.data.settings.tokenCounter === false &&
			ok.data.settings.wideMode === 'wide' &&
			ok.data.folders.folders.length === 1 &&
			ok.data.folders.folders[0].chats.length === 1 &&
			ok.data.snippets.items.length === 1 &&
			ok.data.snippets.items[0].tags.length === 2,
			JSON.stringify(ok));
		t('validateBackupPayload rejects oversized, malformed JSON, and wrong schema',
			GC.validateBackupPayload('not json').error === 'invalid_json' &&
			GC.validateBackupPayload('{"schema":"other","version":1}').error === 'invalid_schema' &&
			GC.validateBackupPayload('x'.repeat(GC.BACKUP_MAX_BYTES + 10)).error === 'too_large');
	}

	section('sidebar local folders (mounted between Notebooks & All, drag-drop & batch archive)');
	{
		const chrome = fakeChrome();
		let dom;
		const ctx = loadWith({
			chrome,
			pathname: '/u/1/app/aaaaaaaaaaaaaaaa',
			setup: (c) => { dom = makeSidebarDom(c); }
		}, 'src/content/constants.js', 'src/content/i18n.js', 'src/content/folders.js');
		const GC = ctx.GeminiCounter;
		const folders = new GC.folders.OrbitFolders({
			getCurrentChat: () => ({ id: 'aaaaaaaaaaaaaaaa', title: 'Architecture Plan', href: '/u/1/app/aaaaaaaaaaaaaaaa' })
		});
		folders.initialize();
		await flush();
		folders.attach();

		t('mounts Folders section directly between Notebooks and All (chats-expandable-section)',
			dom.scroller.children[0] === dom.notebooks &&
			dom.scroller.children[1] === folders.sectionEl &&
			dom.scroller.children[2] === dom.chats &&
			!folders.sectionEl.classList.contains('gc-hidden'));

		// Clicking "+ New folder" keeps the button in place and opens the naming input right underneath it.
		const newBtnBefore = folders.sectionEl.querySelector('.gc-folders__newRow');
		newBtnBefore.click();
		t('clicking + New folder keeps button visible and places inline form directly below it',
			folders.bodyEl.children[0].classList.contains('gc-folders__newRow') &&
			folders.bodyEl.children[1].classList.contains('gc-folders__inlineForm'));
		folders.creatingNew = false;

		const created = folders.createFolder('Engineering');
		t('creates a folder, persists to gc:folders, and renders row with + New folder above it',
			Boolean(created) &&
			chrome._store['gc:folders']?.folders?.length === 1 &&
			Boolean(folders.sectionEl.querySelector('.gc-folders__newRow')) &&
			folders.sectionEl.textContent.includes('Engineering'));

		const geminiHeader = folders.sectionEl.querySelector('.gc-folders__header');
		t('Gemini Folders header includes hover-revealed chevron and toggles collapsed class',
			Boolean(geminiHeader?.querySelector('.gc-folders__chevron')) &&
			!geminiHeader.classList.contains('gc-folders__header--collapsed'));
		geminiHeader.click();
		t('clicking Gemini Folders header marks chevron collapsed and hides body',
			geminiHeader.classList.contains('gc-folders__header--collapsed') &&
			folders.bodyEl.classList.contains('gc-hidden'));
		geminiHeader.click();

		// Drag chatB from native All list and drop onto the folder row.
		const folderRow = folders.sectionEl.querySelectorAll('.gc-folders__row').find((el) => Boolean(el.dataset?.folderId));
		ctx.document.fire('dragstart', { target: dom.chatB, dataTransfer: { setData() {} } });
		folderRow.fire('drop', { preventDefault() {}, stopPropagation() {} });
		t('dragging a native chat onto a folder row archives it with stripped relative href',
			chrome._store['gc:folders'].folders[0].chats.length === 1 &&
			chrome._store['gc:folders'].folders[0].chats[0].id === 'bbbbbbbbbbbbbbbb' &&
			chrome._store['gc:folders'].folders[0].chats[0].href === '/app/bbbbbbbbbbbbbbbb');

		// Open ⋮ menu -> Batch archive chats -> check chatA and save.
		const moreBtn = folders.sectionEl.querySelector('.gc-folders__moreBtn');
		moreBtn.click();
		t('clicking ⋮ opens folder action menu', !folders.menuEl.classList.contains('gc-hidden'));
		folders.menuEl.children[0].click();
		t('clicking Batch archive opens frosted selection modal listing sidebar chats',
			!folders.batchBackdrop.classList.contains('gc-hidden') &&
			folders.batchModal.querySelectorAll('.gc-folders__checkBox').length === 2);
		// Scrolling batch modal list to the bottom pushes the underlying sidebar scroller down to load older chats.
		dom.scroller.scrollHeight = 1600;
		dom.scroller.clientHeight = 600;
		dom.scroller.scrollTop = 0;
		let sidebarScrolledDown = false;
		dom.scroller.scrollTo = (opts) => {
			if (opts?.top >= 1500) {
				sidebarScrolledDown = true;
				const chatC = new El('a').answers('a[href*="/app/"]', 'a[href*="/gem/"]', 'a[href*="/app/"], a[href*="/gem/"]');
				chatC.setAttribute('href', '/u/1/app/cccccccccccccccc');
				chatC.textContent = 'Older History Chat';
				dom.chats.append(chatC);
			}
		};
		const modalList = folders.batchModal.querySelector('.gc-folders__modalList');
		modalList.scrollHeight = 500;
		modalList.clientHeight = 200;
		modalList.scrollTop = 280;
		modalList.fire('scroll');
		// Trigger timer/completion check.
		await new Promise((r) => setTimeout(r, 1150));
		t('scrolling batch modal to bottom triggers underlying sidebar scroller and appends newly loaded chats',
			sidebarScrolledDown &&
			folders.batchModal.querySelectorAll('.gc-folders__checkBox').length === 3 &&
			folders.batchModal.textContent.includes('Older History Chat'),
			`scrolled=${sidebarScrolledDown}, boxes=${folders.batchModal.querySelectorAll('.gc-folders__checkBox').length}`);

		const boxes = folders.batchModal.querySelectorAll('.gc-folders__checkBox');
		for (const box of boxes) {
			if (!box.checked) {
				box.checked = true;
				box.fire('change');
			}
		}
		folders.batchModal.querySelector('.gc-folders__modalBtn--primary').click();
		t('saving batch archive updates folder chats cleanly',
			chrome._store['gc:folders'].folders[0].chats.length === 3 &&
			folders.batchBackdrop.classList.contains('gc-hidden'));

		// Account-preserving navigation URL builder keeps `/u/1`.
		t('buildAccountHref preserves active /u/1 account prefix',
			GC.folders.buildAccountHref('/app/bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb') === '/u/1/app/bbbbbbbbbbbbbbbb');

		// Pinning, renaming, delete confirmation modal, and disabling work cleanly.
		folders.togglePinFolder(created.id);
		t('pinning folder shows pin indicator icon', Boolean(folders.sectionEl.querySelector('.gc-folders__pin')));
		folders.renameFolder(created.id, 'Core Systems');
		t('renaming folder updates display and storage', chrome._store['gc:folders'].folders[0].name === 'Core Systems');

		// Clicking Delete folder from ⋮ menu opens confirmation modal before deleting.
		const delMoreBtn = folders.sectionEl.querySelector('.gc-folders__moreBtn');
		delMoreBtn.click();
		const delMenuItem = folders.menuEl.querySelector('.gc-folders__menuItem--danger');
		delMenuItem.click();
		t('clicking Delete folder opens centered confirmation modal without deleting yet',
			!folders.batchBackdrop.classList.contains('gc-hidden') &&
			folders.batchModal.classList.contains('gc-folders__modal--confirm') &&
			chrome._store['gc:folders'].folders.length === 1);
		// Clicking Cancel closes modal and keeps folder intact.
		const cancelDelBtn = folders.batchModal.querySelectorAll('.gc-folders__modalBtn')[0];
		cancelDelBtn.click();
		t('canceling delete confirmation keeps folder intact',
			folders.batchBackdrop.classList.contains('gc-hidden') &&
			chrome._store['gc:folders'].folders.length === 1);
		// Confirming deletes the folder and closes modal.
		delMoreBtn.click();
		folders.menuEl.querySelector('.gc-folders__menuItem--danger').click();
		folders.batchModal.querySelector('.gc-folders__modalBtn--danger').click();
		t('confirming delete removes folder and closes confirmation modal',
			folders.batchBackdrop.classList.contains('gc-hidden') &&
			chrome._store['gc:folders'].folders.length === 0);

		folders.applySettings({ localFolders: false });
		t('turning off localFolders hides the sidebar section', folders.sectionEl.classList.contains('gc-hidden'));
	}

	section('switchable snippets library (left pill, / trigger, {{}} cursor & folder boost)');
	{
		const chrome = fakeChrome();
		let dom;
		let mountedTrigger = null;
		let draftNotified = 0;
		const ctx = loadWith({
			chrome,
			pathname: '/u/1/app/aaaaaaaaaaaaaaaa',
			setup: (c) => { dom = makeSidebarDom(c); }
		}, 'src/content/constants.js', 'src/content/i18n.js', 'src/content/snippets.js');
		const GC = ctx.GeminiCounter;

		// Cursor placeholder helper tests.
		const emptyPh = GC.snippets.resolveTemplateCursor('Explain {{}} in detail');
		const hintPh = GC.snippets.resolveTemplateCursor('Review {{topic}} carefully');
		t('resolveTemplateCursor handles empty {{}} and selects {{hint}} text',
			emptyPh.text === 'Explain  in detail' && emptyPh.selStart === 8 && emptyPh.selEnd === 8 &&
			hintPh.text === 'Review topic carefully' && hintPh.selStart === 7 && hintPh.selEnd === 12);

		let activeFolderIds = new Set(['fld_eng']);
		const snippets = new GC.snippets.OrbitSnippets({
			onDraftChange: () => { draftNotified++; },
			getFolders: () => [{ id: 'fld_eng', name: 'Engineering' }],
			getActiveFolderIds: () => activeFolderIds,
			mountTrigger: (el) => { mountedTrigger = el; }
		});
		snippets.initialize();
		await flush();

		t('mounts compact Prompts pill into left dock slot when enabled',
			Boolean(mountedTrigger) && mountedTrigger.classList.contains('gc-snippetsPill'));

		snippets.saveSnippet({ title: 'General Pinned', body: 'Summary: {{}}', tags: ['notes'], pinned: true });
		const engPrompt = snippets.saveSnippet({ title: 'Eng Folder Prompt', body: 'Audit {{module}}', tags: ['dev'], folderId: 'fld_eng', pinned: false });
		const recentGeneral = snippets.saveSnippet({ title: 'Recent General', body: 'Quick note', tags: ['notes'], pinned: false });
		// Ensure recentGeneral has a strictly newer updatedAt so folder-boost vs normal order is unambiguous.
		engPrompt.updatedAt = 1000;
		recentGeneral.updatedAt = 2000;

		// Typing `/` in empty composer opens the palette: Pinned stays first, then folder-linked below it, then general.
		dom.editor.value = '/';
		ctx.document.fire('input', { target: dom.editor });
		t('typing / in empty composer opens frosted snippets palette',
			snippets.isOpen && !snippets.panel.classList.contains('gc-hidden'));
		const renderedTitles = snippets.panel.querySelectorAll('.gc-snippets__itemTitle').map((n) => n.textContent);
		t('when chat is in a folder, pinned stays on top and folder-linked snippets appear right beneath pinned',
			renderedTitles[0] === 'General Pinned' &&
			renderedTitles[1] === 'Eng Folder Prompt' &&
			renderedTitles[2] === 'Recent General',
			JSON.stringify(renderedTitles));

		// Pressing ArrowDown then Enter inserts the folder-linked snippet, strips leading `/`, and selects `module`.
		ctx.document.fire('keydown', { key: 'ArrowDown', preventDefault() {}, stopImmediatePropagation() {} });
		ctx.document.fire('keydown', { key: 'Enter', preventDefault() {}, stopImmediatePropagation() {} });
		t('pressing Enter inserts selected snippet, strips leading /, selects {{hint}}, and updates draft',
			!snippets.isOpen &&
			dom.editor.value === 'Audit module' &&
			dom.editor.selectionStart === 6 &&
			dom.editor.selectionEnd === 12 &&
			draftNotified === 1,
			`val="${dom.editor.value}" sel=${dom.editor.selectionStart}-${dom.editor.selectionEnd}`);

		// When chat is NOT in any folder, pinned stays first and remaining snippets use normal recency order.
		activeFolderIds = new Set();
		snippets.open();
		const fallbackTitles = snippets.panel.querySelectorAll('.gc-snippets__itemTitle').map((n) => n.textContent);
		t('outside any folder, snippets stay intact with pinned first followed by normal recency order',
			fallbackTitles.length === 3 &&
			fallbackTitles[0] === 'General Pinned' &&
			fallbackTitles[1] === 'Recent General' &&
			fallbackTitles[2] === 'Eng Folder Prompt',
			JSON.stringify(fallbackTitles));

		// Disabling snippetLibrary removes trigger pill and prevents `/` from opening.
		snippets.applySettings({ snippetLibrary: false });
		dom.editor.value = '/';
		ctx.document.fire('input', { target: dom.editor });
		t('disabling snippetLibrary unmounts left pill and disables / trigger',
			mountedTrigger === null && !snippets.isOpen);
	}

	section('synced sidebar mount, direct SPA folder navigation & native delete sync');
	{
		// 1. Synced mount + initial scroll-to-top guard.
		const chrome = fakeChrome();
		let dom;
		const ctx = loadWith({
			chrome,
			pathname: '/u/1/app/aaaaaaaaaaaaaaaa',
			setup: (c) => {
				const sideNav = new El('bard-sidenav').answers('bard-sidenav');
				sideNav.classList.add('sidenav-open');
				const scroller = new El('infinite-scroller').answers(
					'div[data-test-id="overflow-container"] infinite-scroller',
					'.sidenav-with-history-container infinite-scroller'
				);
				scroller.scrollTop = 180;
				const chats = new El('expandable-section').answers('expandable-section[data-test-id="chats-expandable-section"]');
				scroller.append(chats);
				sideNav.append(scroller);
				c.document.body.append(sideNav);
				dom = { sideNav, scroller, chats };
			}
		}, 'src/content/constants.js', 'src/content/i18n.js', 'src/content/folders.js');
		const GC = ctx.GeminiCounter;
		const folders = new GC.folders.OrbitFolders({
			getCurrentChat: () => ({ id: 'aaaaaaaaaaaaaaaa', title: 'Current', href: '/u/1/app/aaaaaaaaaaaaaaaa' }),
			mountFailsafeMs: 3500
		});
		folders.initialize();
		await flush();
		t('holds off showing Folders while Gemini sidebar has not hydrated yet',
			folders.attach() === false && folders.sectionEl.classList.contains('gc-hidden'));

		const hydratedChat = new El('a').answers('a[href*="/app/"]', 'a[href*="/gem/"]', 'a[href*="/app/"], a[href*="/gem/"]');
		hydratedChat.setAttribute('href', '/u/1/app/aaaaaaaaaaaaaaaa');
		hydratedChat.textContent = 'Hydrated Chat';
		dom.chats.append(hydratedChat);

		t('reveals Folders once sidebar hydrates and resets stray initial scrollTop back to 0',
			folders.attach() === true &&
			!folders.sectionEl.classList.contains('gc-hidden') &&
			dom.scroller.scrollTop === 0);

		dom.scroller.fire('wheel', { isTrusted: true });
		dom.scroller.scrollTop = 240;
		folders.attach();
		t('does not override sidebar scrollTop after the user manually scrolls',
			dom.scroller.scrollTop === 240);
	}

	{
		// 2. Direct SPA navigation (Tier 1 native anchor -> Tier 2 instant SPA pushState/popstate -> Tier 3 hard fallback + not-found toast).
		const chrome = fakeChrome();
		const sessionMap = new Map();
		let dom;
		let assignedUrl = '';
		const ctx = loadWith({
			chrome,
			pathname: '/u/1/app/aaaaaaaaaaaaaaaa',
			setup: (c) => {
				dom = makeSidebarDom(c);
				c.sessionStorage = {
					getItem: (k) => (sessionMap.has(k) ? sessionMap.get(k) : null),
					setItem: (k, v) => { sessionMap.set(k, String(v)); },
					removeItem: (k) => { sessionMap.delete(k); }
				};
				c.Event = class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
				c.PopStateEvent = c.Event;
				c.window.history = {
					state: null,
					pushState: (_s, _t, url) => {
						c.window.location.pathname = url;
						c.window.location.href = `https://gemini.google.com${url}`;
					},
					replaceState: (_s, _t, url) => {
						c.window.location.pathname = url;
						c.window.location.href = `https://gemini.google.com${url}`;
					}
				};
				c.window.dispatchEvent = (evt) => {
					for (const fn of (c.window._handlers && c.window._handlers[evt.type]) || []) fn(evt);
					return true;
				};
				c.window.location.assign = (url) => { assignedUrl = url; };
			}
		}, 'src/content/constants.js', 'src/content/i18n.js', 'src/content/folders.js');
		const GC = ctx.GeminiCounter;
		const folders = new GC.folders.OrbitFolders({
			getCurrentChat: () => ({ id: 'aaaaaaaaaaaaaaaa', title: 'Architecture Plan', href: '/u/1/app/aaaaaaaaaaaaaaaa' }),
			navSpaSettleMs: 35,
			navSpaVerifyMs: 45,
			deleteVerifyMs: 350
		});
		folders.initialize();
		await flush();
		folders.attach();

		const fld = folders.createFolder('Archive');
		folders.addChatToFolder(fld.id, { id: 'dddddddddddddddd', title: 'Direct SPA Chat', href: '/app/dddddddddddddddd' });
		folders.addChatToFolder(fld.id, { id: 'eeeeeeeeeeeeeeee', title: 'Deleted SPA Chat', href: '/app/eeeeeeeeeeeeeeee' });
		folders.addChatToFolder(fld.id, { id: 'ffffffffffffffff', title: 'Hard Fallback Chat', href: '/app/ffffffffffffffff' });

		// Tier 2: unmounted chat immediately jumps via pushState + popstate without scrolling the sidebar.
		let sidebarScrolled = false;
		dom.scroller.scrollTo = () => { sidebarScrolled = true; };
		let popstateCount = 0;
		ctx.window.addEventListener('popstate', () => {
			popstateCount++;
			if (ctx.window.location.pathname.includes('dddddddddddddddd')) {
				ctx.document.title = 'Direct SPA Chat - Google Gemini';
			} else if (ctx.window.location.pathname.includes('eeeeeeeeeeeeeeee')) {
				// Simulate Gemini rejecting deleted chat and bouncing back to /u/1/app.
				ctx.window.location.pathname = '/u/1/app';
			}
		});

		folders._navigateToChat({ id: 'dddddddddddddddd', title: 'Direct SPA Chat', href: '/app/dddddddddddddddd' }, fld.id);
		await new Promise((r) => setTimeout(r, 95));
		t('unmounted chat navigates directly via SPA popstate with zero sidebar lazy-load and zero reload',
			popstateCount === 1 && !sidebarScrolled && assignedUrl === '' && ctx.window.location.pathname === '/u/1/app/dddddddddddddddd',
			`popstate=${popstateCount} scrolled=${sidebarScrolled} assigned=${assignedUrl} path=${ctx.window.location.pathname}`);

		// Deleted chat bounced to /app shows not-found toast with Remove button.
		folders._navigateToChat({ id: 'eeeeeeeeeeeeeeee', title: 'Deleted SPA Chat', href: '/app/eeeeeeeeeeeeeeee' }, fld.id);
		await new Promise((r) => setTimeout(r, 80));
		const removeToastBtn = folders._toastEl?.querySelector?.('.gc-toast__btn');
		t('SPA jump detects /app bounce for deleted chat and shows not-found toast with Remove action',
			assignedUrl === '' && Boolean(folders._toastEl) && Boolean(removeToastBtn),
			`assigned=${assignedUrl} toast=${folders._toastEl?.textContent}`);
		removeToastBtn.click();
		t('clicking Remove on not-found toast removes the missing chat from the folder',
			!folders.state.folders[0].chats.some((c) => c.id === 'eeeeeeeeeeeeeeee'));

		// Tier 3: when router ignores popstate, restores history and falls back to location.assign + sessionStorage marker.
		ctx.window.location.pathname = '/u/1/app/aaaaaaaaaaaaaaaa';
		folders._navigateToChat({ id: 'ffffffffffffffff', title: 'Hard Fallback Chat', href: '/app/ffffffffffffffff' }, fld.id);
		await new Promise((r) => setTimeout(r, 80));
		t('hard fallback restores history, saves pending nav marker, and calls location.assign when SPA ignores popstate',
			assignedUrl === '/u/1/app/ffffffffffffffff' &&
			ctx.window.location.pathname === '/u/1/app/aaaaaaaaaaaaaaaa' &&
			sessionMap.has('gc:pendingFolderNav'),
			`assigned=${assignedUrl} path=${ctx.window.location.pathname}`);

		// 3. Auto-remove on native 3-step chat deletion (with cancel safety check).
		const chatItemWrap = new El('div');
		const sidebarChat = new El('a').answers('a[href*="/app/"]', 'a[href*="/gem/"]', 'a[href*="/app/"], a[href*="/gem/"]');
		sidebarChat.setAttribute('href', '/u/1/app/9999999999999999');
		sidebarChat.textContent = 'To Delete Chat';
		const menuTrigger = new El('button').answers('button', '[role="button"]', 'button, [role="button"]');
		chatItemWrap.append(sidebarChat, menuTrigger);
		dom.chats.append(chatItemWrap);
		folders.addChatToFolder(fld.id, { id: '9999999999999999', title: 'To Delete Chat', href: '/app/9999999999999999' });

		const dialog = new El('mat-dialog-container').answers(
			'mat-dialog-container',
			'[role="dialog"]',
			'[role="dialog"], [role="alertdialog"], mat-dialog-container, .mdc-dialog'
		);
		const cancelBtn = new El('button').answers('button', '[role="button"]', 'button, [role="button"]');
		cancelBtn.textContent = 'Cancel';
		const confirmBtn = new El('button').answers('button', '[role="button"]', 'button, [role="button"]');
		confirmBtn.setAttribute('data-test-id', 'confirm-button');
		confirmBtn.textContent = 'Delete';
		dialog.append(cancelBtn, confirmBtn);
		ctx.document.body.append(dialog);

		// Clicking Cancel never removes the chat.
		ctx.document.fire('click', { target: menuTrigger });
		ctx.document.fire('click', { target: cancelBtn });
		await new Promise((r) => setTimeout(r, 180));
		t('clicking Cancel in native delete dialog leaves folder chat untouched',
			folders.state.folders[0].chats.some((c) => c.id === '9999999999999999'));

		// Clicking Confirm Delete + sidebar item disappearing automatically removes it from folders.
		ctx.document.fire('click', { target: menuTrigger });
		ctx.document.fire('click', { target: confirmBtn });
		chatItemWrap.remove();
		for (const fn of [...ctx.__observers]) fn([]);
		await new Promise((r) => setTimeout(r, 180));
		t('confirming native chat deletion auto-removes the deleted chat from local folders',
			!folders.state.folders[0].chats.some((c) => c.id === '9999999999999999') &&
			Boolean(folders._toastEl?.textContent?.includes('Removed')),
			`remaining=${folders.state.folders[0].chats.map((c) => c.id).join(',')} toast=${folders._toastEl?.textContent}`);
	}

	process.exit(report('workflow'));
})();
