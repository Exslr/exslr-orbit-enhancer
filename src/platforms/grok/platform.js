(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const GROK_ORIGIN = 'https://grok.com';
	const REPO_URL = 'https://github.com/Exslr/exslr-orbit-enhancer';
	const WEEKLY_MS = 7 * 24 * 60 * 60 * 1000;

	function toIsoFromMs(raw) {
		const num = typeof raw === 'number' ? raw : Number(raw);
		if (!Number.isFinite(num) || num <= 0) return null;
		try {
			return new Date(num).toISOString();
		} catch {
			return null;
		}
	}

	function clampPct(v) {
		const n = Number(v);
		if (!Number.isFinite(n)) return null;
		return Math.max(0, Math.min(100, n));
	}

	/**
	 * Parse Grok's `/dashboard/api/dashboard/get-current-period-usage` response into
	 * Orbit's single-pool 7-day shared weekly usage snapshot (`weekly` only, `session: null`).
	 */
	function parseUsage(raw) {
		if (!raw || typeof raw !== 'object' || !raw.planUsage || typeof raw.planUsage !== 'object') return null;
		const totalPct = clampPct(raw.planUsage.totalPercentUsed) ?? clampPct(raw.planUsage.autoPercentUsed);
		if (totalPct === null) return null;

		const startMs = Number(raw.billingCycleStart);
		const endMs = Number(raw.billingCycleEnd);
		const resetsAt = toIsoFromMs(endMs) || new Date(Date.now() + WEEKLY_MS).toISOString();
		const cycleMs = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
			? (endMs - startMs)
			: WEEKLY_MS;

		const weekly = { utilization: totalPct, resets_at: resetsAt, windowMs: cycleMs };
		return { weekly, session: null, cycleMs };
	}

	async function fetchUsage() {
		const [usageResp, meResp] = await Promise.all([
			fetch(`${GROK_ORIGIN}/dashboard/api/dashboard/get-current-period-usage`, {
				method: 'POST',
				credentials: 'include',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			}),
			fetch(`${GROK_ORIGIN}/dashboard/api/auth/me`, { credentials: 'include' }).catch(() => null)
		]);
		if (usageResp.status === 401 || usageResp.status === 403) return { signedOut: true };
		if (!usageResp.ok) throw new Error(String(usageResp.status));
		const ct = String(usageResp.headers?.get?.('content-type') || '');
		if (ct && !ct.includes('json')) return { signedOut: true };

		const usageJson = await usageResp.json();
		const parsed = parseUsage(usageJson);
		if (!parsed) throw new Error('no usage');

		let email = '';
		if (meResp && meResp.ok) {
			try {
				const me = await meResp.json();
				if (typeof me?.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(me.email)) {
					email = me.email;
				}
			} catch {
				// Optional profile lookup failure is harmless.
			}
		}
		return { signedOut: false, parsed, email };
	}

	GC.PLATFORM = {
		id: 'grok',
		origin: GROK_ORIGIN,
		hostLabel: 'grok.com',
		brandLabel: 'Grok',
		driveFolderName: 'Grok',
		oauthClientId: '822673589159-g0ugg64qjeuinqa3jrmlrlc2ooa4fqn3.apps.googleusercontent.com',
		repoUrl: REPO_URL,
		issuesUrl: `${REPO_URL}/issues/new?template=grok-bug.md`,
		storeReviewUrls: Object.freeze({
			chrome: 'https://chromewebstore.google.com/detail/kjmaikaafakplhpmnepbdoblpoaidgdj/reviews',
			edge: 'https://microsoftedge.microsoft.com/addons/detail/ogcgokdaebokejdicpjghikffjekhgde',
			firefox: 'https://addons.mozilla.org/firefox/addon/orbit-grok@exslr.com/reviews/'
		}),
		supportsThinkingLevel: false,
		supportsSessionPool: false,
		chipMode: 'fixed-header',
		sortDomTurnsByRect: true,
		planOrder: ['FREE', 'SUPERGROK', 'HEAVY'],
		planLabels: { FREE: 'Free', SUPERGROK: 'SuperGrok', HEAVY: 'Heavy' },
		planWindows: { FREE: 128000, SUPERGROK: 256000, HEAVY: 2000000 },
		windowLengths: { session: WEEKLY_MS, weekly: WEEKLY_MS },
		usageLabels: {
			sessionKey: 'hourlyLabel',
			sessionFallback: 'Auto',
			weeklyKey: 'weeklyLabel',
			weeklyFallback: 'Weekly',
			sessionTipKey: 'sessionWindowTip',
			sessionTipFallback: '7-day Auto pool usage. The pace line shows how far through the cycle you are.',
			weeklyTipKey: 'weeklyWindowTip',
			weeklyTipFallback: '7-day shared weekly usage pool. The pace line shows how far through the cycle you are.'
		},
		dom: {
			CHAT_INPUT: '[data-query-bar-editor]',
			INPUT_AREA: 'form[data-composer]',
			INPUT_AREA_BODY: null,
			INPUT_CONTAINER: 'form[data-composer]',
			TOP_BAR: '[data-testid="chat-header"], header[data-chat-header]',
			TOP_BAR_RIGHT: '[data-testid="chat-header-actions"]',
			CHAT_COLUMN: '[data-testid="chat-transcript-scroller"]',
			CHAT_SCROLLER: '[data-testid="chat-transcript-scroller"]',
			SIDE_NAV_BUTTON: 'button[aria-label*="sidebar" i], button[aria-controls="app-sidebar"]',
			BUSY: '[data-testid="assistant-message"][aria-busy="true"], form[data-composer] button[aria-label*="Stop" i]',
			STOP_BUTTON: 'form[data-composer] button[aria-label*="Stop" i]',
			SEND_BUTTON: 'form[data-composer] button[type="submit"], form[data-composer] button[aria-label*="Send" i], form[data-composer] button[aria-label*="Submit" i]',
			MODEL_PICKER: '#model-select-trigger',
			MODE_MENU: '[role="menu"][aria-label="Model"]',
			MODEL_OPTION: '[role="menu"][aria-label="Model"] [role="menuitemcheckbox"]',
			MODEL_OPTION_TITLE: 'span:first-child',
			OVERLAY_CONTAINER: '[role="menu"][data-open]',
			TURN_CONTAINER: '[data-user-message-row]',
			USER_TURN: '[data-user-message-row]',
			MODEL_TURN: '[data-testid="assistant-message"]',
			ACCOUNT_INFO: 'button[data-account-trigger]',
			SIDE_NAV: 'aside#app-sidebar'
		},
		backdropPalettes: {
			light: { p1: [16, 19, 24], p2: [158, 166, 180], p3: [76, 84, 96], core: [11, 13, 17] },
			dark: { p1: [244, 246, 250], p2: [168, 176, 190], p3: [88, 96, 110], core: [255, 255, 255] }
		},
		parseUsage,
		fetchUsage,
		i18nOverrides: {
			en: {
				extTitle: 'Exslr Orbit - Enhancer for Grok',
				brandSub: 'Enhancer for Grok',
				window5hTag: 'AUTO POOL',
				windowWeeklyTag: 'WEEKLY POOL',
				hourlyLabel: 'Auto',
				weeklyLabel: 'Weekly',
				sessionWindowTip: '7-day Auto pool usage. The pace line shows how far through the cycle you are.',
				weeklyWindowTip: '7-day shared weekly usage pool. The pace line shows how far through the cycle you are.',
				emptyUsageText: 'No usage reading yet. Click refresh or open Grok to sync.',
				scanBtnTitle: 'Scan available models from open Grok tab',
				customModelPlaceholder: 'Custom model name (e.g. Fast, Expert, Heavy)',
				modelHintText: 'Open grok.com and click Scan to load all available models.',
				errNeedAccess: 'Refreshing needs access to Grok',
				errSignIn: 'Sign in to Grok to refresh',
				optUsageRefreshTitle: 'Refresh button on page',
				optUsageRefreshDesc: 'Re-read Grok usage in the bottom bar',
				optSessionBarTitle: 'Auto pool bar',
				optSessionBarDesc: '7-day Auto bucket pace below composer',
				optWeeklyBarTitle: 'Weekly pool bar',
				optWeeklyBarDesc: '7-day shared weekly pool below composer',
				optWideDesc: 'Widen the Grok column and keep the timeline clear',
				optCollapseQueriesDesc: 'Keep your long messages compact with an Expand toggle',
				optFoldersDesc: 'Local folders below Projects (add chats via \u22ef)',
				foldersEmptyChats: 'Use \u22ef to add or batch archive chats',
				foldersBatchEmpty: 'No sidebar chats found yet. Expand "Chats" in the left sidebar first.',
				driveDesc: 'Back up settings, folders, and saved templates to your own Google Drive ("Exslr Orbit / Grok"). Restorable up to 3 latest snapshots.',
				popoverFooterNote: 'Estimated locally with o200k_base. Uploaded file contents, system framing, and tool calls are not included.'
			},
			zh: {
				extTitle: 'Exslr Orbit - Grok 增强助手',
				brandSub: 'Grok 增强助手',
				window5hTag: 'Auto 额度',
				windowWeeklyTag: '周共享额度',
				hourlyLabel: 'Auto',
				weeklyLabel: '周额度',
				sessionWindowTip: '7 天 Auto 额度池进度，竖线标示当前周期已过时间。',
				weeklyWindowTip: '7 天共享总额度池进度，竖线标示当前周期已过时间。',
				emptyUsageText: '暂无用量记录，点击右上角刷新或打开 Grok 自动同步。',
				scanBtnTitle: '从已打开的 Grok 页面扫描可用模型',
				customModelPlaceholder: '自定义模型名称（如 Fast、Expert、Heavy）',
				modelHintText: '打开 grok.com 并点击「扫描」，即可自动识别当前账号可用模型。',
				errNeedAccess: '刷新用量需要先授权访问 Grok',
				errSignIn: '请先登录 Grok 后再刷新',
				optUsageRefreshTitle: '页内手动刷新按钮',
				optUsageRefreshDesc: '在输入框下方直接刷新 Grok 用量数据',
				optSessionBarTitle: 'Auto 额度进度条',
				optSessionBarDesc: '在输入框下方显示 7 天 Auto 池用量',
				optWeeklyBarTitle: '周共享额度进度条',
				optWeeklyBarDesc: '在输入框下方显示 7 天共享总额度用量',
				optWideDesc: '加宽 Grok 对话栏阅读宽度并避让右侧时间线',
				optCollapseQueriesDesc: '长消息默认收起并附带“展开”按钮',
				optFoldersDesc: '挂在 Projects 下方，通过右侧 \u22ef 添加对话',
				foldersEmptyChats: '点击右侧 \u22ef 添加或批量归档对话',
				foldersBatchEmpty: '暂未扫描到侧边栏聊天，请先展开左侧“Chats”列表。',
				driveDesc: '将设置、文件夹与提示词库备份到个人 Google Drive（Exslr Orbit / Grok），支持回滚最近 3 个历史版本。',
				popoverFooterNote: '使用本地 o200k_base 分词器估算；不包含系统框架、工具调用及未读取附件体积。'
			}
		}
	};
})();
