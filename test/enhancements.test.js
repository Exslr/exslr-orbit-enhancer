// Unit tests for Gemini web enhancements: opt-in paste-to-.txt with one-time
// contextual prompt, Shift+Ctrl/Option+Cmd+V bypass & fallback, Enter/Ctrl+Enter
// swap with IME & overlay guards, widescreen mode, and collapsible user queries.
const { El, loadWith, flush, section, t, report } = require('./harness');

function makeEnhancementsEnv({ bridgeAttach, initialSettings } = {}) {
	let draftUpdates = 0;
	const enabledThresholds = [];
	const attachCalls = [];
	const sendClicks = [];

	const ctx = loadWith({
		setup(c) {
			const inputArea = new El('input-area-v2').answers('input-area-v2', '.input-area-container');
			const rich = new El('rich-textarea').answers('rich-textarea');
			const editor = new El('div').answers('[contenteditable="true"]', '[contenteditable="true"], textarea');
			editor.textContent = 'Summarize this: ';
			rich.append(editor);

			const sendBtn = new El('button').answers('button.send-button', 'button[data-test-id="send-button"]', '.send-button-container button', 'button[aria-label*="Send" i]', 'button[aria-label*="发送"]');
			sendBtn.addEventListener('click', () => sendClicks.push(Date.now()));
			inputArea.append(rich, sendBtn);
			c.document.body.append(inputArea);

			c.__editor = editor;
			c.__rich = rich;
			c.__inputArea = inputArea;
			c.__sendBtn = sendBtn;
		}
	}, 'src/content/constants.js', 'src/content/i18n.js', 'src/content/enhancements.js');

	ctx.GeminiCounter.bridge = {
		attachTextFile: async (text, filename) => {
			attachCalls.push({ text, filename });
			return bridgeAttach ? bridgeAttach(text, filename) : { attached: true, method: 'paste' };
		}
	};

	const enh = new ctx.GeminiCounter.OrbitEnhancements({
		onDraftChange: () => { draftUpdates += 1; },
		onEnablePasteAsFile: (threshold) => { enabledThresholds.push(threshold); }
	});
	enh.start();
	enh.applySettings(initialSettings || ctx.GeminiCounter.SETTINGS_DEFAULTS);

	return { ctx, enh, attachCalls, sendClicks, enabledThresholds, getDraftUpdates: () => draftUpdates };
}

(async () => {
	section('opt-in default (0) + one-time contextual prompt');
	{
		const { ctx, attachCalls, enabledThresholds } = makeEnhancementsEnv();
		const longText = 'p'.repeat(5500);
		let preventedFirst = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() { preventedFirst = true; },
			stopImmediatePropagation() {}
		});
		await flush();
		const toast = ctx.document.querySelector('.gc-toast');
		const btns = toast ? toast.querySelectorAll('.gc-toast__btn') : [];
		t('by default (threshold=0), first 5K+ paste is NOT intercepted and shows one-time offer toast',
			!preventedFirst && attachCalls.length === 0 && Boolean(toast) && btns.length === 2);

		// Click Enable (5K) inside the one-time prompt toast.
		btns[0].click();
		await flush();
		t('clicking Enable (5K) persists 5000 threshold and dismisses toast',
			enabledThresholds.length === 1 && enabledThresholds[0] === 5000 && !ctx.document.querySelector('.gc-toast'));

		// Subsequent 5K+ paste now converts automatically.
		let preventedSecond = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() { preventedSecond = true; },
			stopImmediatePropagation() {}
		});
		await flush();
		await flush();
		t('subsequent 5K+ paste auto-converts after enabling from toast',
			preventedSecond && attachCalls.length === 1);
	}
	{
		// Dismissing the one-time prompt prevents it from reappearing on later pastes.
		const { ctx, enabledThresholds } = makeEnhancementsEnv();
		const longText = 'q'.repeat(5500);
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() {},
			stopImmediatePropagation() {}
		});
		const toast = ctx.document.querySelector('.gc-toast');
		const dismissBtn = toast?.querySelector('.gc-toast__btn--ghost');
		dismissBtn?.click();
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() {},
			stopImmediatePropagation() {}
		});
		t('dismissing one-time prompt suppresses it on subsequent 5K+ pastes',
			enabledThresholds.length === 0 && !ctx.document.querySelector('.gc-toast'));
	}

	section('auto paste-to-.txt attachment when enabled');
	{
		const { ctx, enh, attachCalls } = makeEnhancementsEnv({
			initialSettings: { pasteAsFileThreshold: 5000 }
		});
		const shortText = 'a'.repeat(200);
		let preventedShort = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => shortText },
			preventDefault() { preventedShort = true; },
			stopImmediatePropagation() {}
		});
		await flush();
		t('short paste under threshold passes through untouched', !preventedShort && attachCalls.length === 0);

		const longText = 'x'.repeat(5200);
		let preventedLong = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() { preventedLong = true; },
			stopImmediatePropagation() {}
		});
		await flush();
		await flush();
		t('long paste >= 5000 chars is intercepted and sent to bridge as .txt',
			preventedLong && attachCalls.length === 1 && attachCalls[0].text === longText && /^pasted-text-\d{6}\.txt$/.test(attachCalls[0].filename));
		t('existing composer text is preserved when pasting as file',
			ctx.__editor.textContent === 'Summarize this: ');
		const toast = ctx.document.querySelector('.gc-toast');
		t('shows conversion toast with Paste as text undo button',
			Boolean(toast) && Boolean(toast.querySelector('.gc-toast__btn')));

		// Click undo to restore plain text inline.
		toast.querySelector('.gc-toast__btn').click();
		t('clicking undo inserts the original plain text into the composer',
			ctx.__editor.textContent.endsWith(longText) && !ctx.document.querySelector('.gc-toast'));

		// Shift+Ctrl+V bypasses auto-conversion once.
		ctx.document.fire('keydown', { key: 'V', code: 'KeyV', shiftKey: true, ctrlKey: true, target: ctx.__editor });
		let preventedBypass = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() { preventedBypass = true; },
			stopImmediatePropagation() {}
		});
		await flush();
		t('Shift+Ctrl+V forces plain text paste and bypasses .txt conversion',
			!preventedBypass && attachCalls.length === 1);

		// macOS Option+Shift+Cmd+V emits e.key='√' with code='KeyV' and still bypasses cleanly.
		ctx.document.fire('keydown', { key: '\u221a', code: 'KeyV', shiftKey: true, altKey: true, metaKey: true, target: ctx.__editor });
		let preventedMacBypass = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() { preventedMacBypass = true; },
			stopImmediatePropagation() {}
		});
		await flush();
		t('macOS Option+Shift+Cmd+V (e.code=KeyV) bypasses .txt conversion',
			!preventedMacBypass && attachCalls.length === 1);

		// File/image paste is never hijacked.
		let preventedFile = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [{ name: 'shot.png' }], getData: () => longText },
			preventDefault() { preventedFile = true; },
			stopImmediatePropagation() {}
		});
		t('pasting an image or file is never intercepted', !preventedFile && attachCalls.length === 1);

		// Lower threshold (3000) triggers on 3500-char paste; 0 disables completely.
		enh.applySettings({ pasteAsFileThreshold: 3000 });
		let prevented3k = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => 'y'.repeat(3500) },
			preventDefault() { prevented3k = true; },
			stopImmediatePropagation() {}
		});
		await flush();
		t('3K threshold intercepts 3500-char paste', prevented3k && attachCalls.length === 2);

		enh.applySettings({ pasteAsFileThreshold: 0 });
		let preventedOff = false;
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => 'z'.repeat(12000) },
			preventDefault() { preventedOff = true; },
			stopImmediatePropagation() {}
		});
		t('threshold=0 disables auto-conversion completely', !preventedOff && attachCalls.length === 2);
	}
	{
		// Upload failure safely falls back to inserting the plain text so nothing is lost.
		const { ctx } = makeEnhancementsEnv({
			initialSettings: { pasteAsFileThreshold: 5000 },
			bridgeAttach: async () => ({ attached: false, method: 'none' })
		});
		const longText = 'fallback-body-'.repeat(400);
		ctx.document.fire('paste', {
			isTrusted: true,
			target: ctx.__editor,
			clipboardData: { files: [], getData: () => longText },
			preventDefault() {},
			stopImmediatePropagation() {}
		});
		await flush();
		await flush();
		t('when upload is unavailable, original text is automatically pasted inline',
			ctx.__editor.textContent.includes(longText));
	}

	section('swap Enter to send + IME & overlay guards');
	{
		const { ctx, enh, sendClicks, getDraftUpdates } = makeEnhancementsEnv();
		// Disabled by default.
		let preventedDefault = false;
		ctx.document.fire('keydown', { key: 'Enter', target: ctx.__editor, preventDefault() { preventedDefault = true; } });
		t('when disabled, plain Enter is untouched', !preventedDefault && sendClicks.length === 0);

		enh.applySettings({ swapEnterToSend: true });
		let preventedNewline = false;
		ctx.document.fire('keydown', {
			key: 'Enter',
			target: ctx.__editor,
			preventDefault() { preventedNewline = true; },
			stopImmediatePropagation() {}
		});
		t('when enabled, plain Enter inserts newline and does not send',
			preventedNewline && ctx.__editor.textContent.endsWith('\n') && sendClicks.length === 0 && getDraftUpdates() === 1);

		let preventedIme = false;
		ctx.document.fire('keydown', {
			key: 'Enter',
			isComposing: true,
			target: ctx.__editor,
			preventDefault() { preventedIme = true; }
		});
		t('IME composing Enter is never intercepted', !preventedIme && sendClicks.length === 0);

		// Open overlay menu (e.g. @mention or model picker) lets Enter confirm menu item.
		const menu = new El('gem-menu').answers('gem-menu[data-visible="true"]', '.cdk-overlay-pane [role="menu"]', '.cdk-overlay-pane [role="listbox"]', '[role="listbox"]:not([hidden])');
		menu.getBoundingClientRect = () => ({ width: 220, height: 140, top: 0, left: 0, right: 220, bottom: 140 });
		ctx.document.body.append(menu);
		let preventedMenu = false;
		ctx.document.fire('keydown', {
			key: 'Enter',
			target: ctx.__editor,
			preventDefault() { preventedMenu = true; }
		});
		t('open overlay menu prevents swapEnterToSend from hijacking Enter', !preventedMenu && sendClicks.length === 0);
		menu.remove();

		let preventedSend = false;
		ctx.document.fire('keydown', {
			key: 'Enter',
			ctrlKey: true,
			target: ctx.__editor,
			preventDefault() { preventedSend = true; },
			stopImmediatePropagation() {}
		});
		t('Ctrl+Enter clicks Gemini Send button', preventedSend && sendClicks.length === 1);

		ctx.document.fire('keydown', {
			key: 'Enter',
			metaKey: true,
			target: ctx.__editor,
			preventDefault() {},
			stopImmediatePropagation() {}
		});
		t('Cmd+Enter also clicks Gemini Send button', sendClicks.length === 2);
	}

	section('widescreen reading mode');
	{
		const { ctx, enh } = makeEnhancementsEnv();
		t('defaults to no data-gc-wide attribute', !ctx.document.documentElement.dataset.gcWide);
		enh.applySettings({ wideMode: 'wide' });
		t('wide mode sets data-gc-wide="wide"', ctx.document.documentElement.dataset.gcWide === 'wide');
		enh.applySettings({ wideMode: 'full' });
		t('full mode sets data-gc-wide="full"', ctx.document.documentElement.dataset.gcWide === 'full');
		enh.applySettings({ wideMode: 'off' });
		t('off clears data-gc-wide', !ctx.document.documentElement.dataset.gcWide);
	}

	section('collapsible long user query bubbles');
	{
		const { ctx, enh } = makeEnhancementsEnv();
		const shortTurn = new El('user-query').answers('user-query', '[data-test-id="user-query"]');
		const shortBody = new El('div').answers('.query-text');
		shortBody.textContent = 'Short question';
		shortTurn.append(shortBody);

		const longTurn = new El('user-query').answers('user-query', '[data-test-id="user-query"]');
		const longBody = new El('div').answers('.query-text');
		longBody.textContent = Array.from({ length: 14 }, (_, i) => `Line ${i + 1}: ` + 'detail '.repeat(8)).join('\n');
		longTurn.append(longBody);

		ctx.document.body.append(shortTurn, longTurn);

		enh.applySettings({ collapseLongMessages: true });
		t('short user query is not collapsed', !shortBody.classList.contains('gc-query-collapsed') && !shortTurn.querySelector('.gc-query-toggle'));
		const toggleBtn = longTurn.querySelector('.gc-query-toggle');
		t('long user query is collapsed with a toggle pill',
			longBody.classList.contains('gc-query-collapsed') && Boolean(toggleBtn) && toggleBtn.getAttribute('aria-expanded') === 'false');

		toggleBtn.click();
		t('clicking toggle expands the long query and persists expanded state across syncs',
			!longBody.classList.contains('gc-query-collapsed') && toggleBtn.getAttribute('aria-expanded') === 'true');
		enh.syncCollapsibleQueries();
		t('manual expanded state survives subsequent DOM syncs', !longBody.classList.contains('gc-query-collapsed'));

		enh.applySettings({ collapseLongMessages: false });
		t('disabling collapseLongMessages restores all bubbles and removes toggle buttons',
			!longBody.classList.contains('gc-query-collapsed') && !longTurn.querySelector('.gc-query-toggle'));
	}

	process.exit(report('enhancements'));
})();
