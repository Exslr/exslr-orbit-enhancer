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
		driveHiddenPrefix: 'exslr-orbit-grok-backup-',
		oauthClientId: '822673589159-g0ugg64qjeuinqa3jrmlrlc2ooa4fqn3.apps.googleusercontent.com',
		repoUrl: REPO_URL,
		issuesUrl: `${REPO_URL}/issues/new?template=grok-bug.md`,
		docsChangelogUrl: 'https://orbit.exslr.com/docs?product=grok#changelog',
		releaseNotes: Object.freeze([
			Object.freeze({
				version: '1.0.4',
				date: '2026-12',
				en: Object.freeze({
					title: 'Folder Delete Confirmation & Per-Chat Context Memory',
					items: Object.freeze([
						'Added a confirmation modal before deleting local sidebar folders so archived links are protected from accidental clicks.',
						'Calibrated attachment token estimates with real local file sizing and per-conversation context memory that auto-cleans after 15 days of inactivity.'
					])
				}),
				zh: Object.freeze({
					title: '\u6587\u4ef6\u5939\u5220\u9664\u786e\u8ba4\u4e0e\u5bf9\u8bdd\u7ea7\u4e0a\u4e0b\u6587\u8bb0\u5fc6',
					items: Object.freeze([
						'\u5220\u9664\u4fa7\u8fb9\u680f\u672c\u5730\u6587\u4ef6\u5939\u524d\u65b0\u589e\u5c45\u4e2d\u786e\u8ba4\u5f39\u7a97\uff0c\u6e05\u6670\u63d0\u793a\u5f52\u6863\u6761\u6570\u4e14\u4e0d\u5f71\u54cd\u539f\u59cb\u5bf9\u8bdd\uff0c\u907f\u514d\u8bef\u64cd\u4f5c\u3002',
						'\u4f18\u5316\u9644\u4ef6\u8bcd\u5143\u9884\u4f30\u5e76\u65b0\u589e\u5bf9\u8bdd\u7ea7\u4e0a\u4e0b\u6587\u8bb0\u5fc6\uff1a\u672c\u673a\u4e0a\u4f20\u6587\u4ef6\u6309\u771f\u5b9e\u5185\u5bb9\u6216\u4f53\u79ef\u6d4b\u7b97\uff0c\u5386\u53f2\u5bf9\u8bdd\u5207\u6362\u79d2\u51fa\u4e0a\u6b21\u7edf\u8ba1\uff0c15 \u5929\u65e0\u53d8\u5316\u7684\u8bb0\u5f55\u81ea\u52a8\u6e05\u7406\u3002'
					])
				})
			}),
			Object.freeze({
				version: '1.0.3',
				date: '2026-12',
				en: Object.freeze({
					title: 'Isolated Google Drive Backups & Auth Page Refresh',
					items: Object.freeze([
						'Isolated Grok\'s Google Drive recovery snapshots and folder lookup strictly under "Exslr Orbit / Grok" so Grok and Gemini backups never mix or overwrite each other.',
						'Updated the shared Google Drive connection page to Exslr Orbit\'s cyan-blue-violet theme in both light and dark modes.',
						'Fixed Chinese language display on the Google Drive authorization page.'
					])
				}),
				zh: Object.freeze({
					title: 'Google Drive \u5907\u4efd\u5f7b\u5e95\u9694\u79bb\u4e0e\u6388\u6743\u9875\u7115\u65b0',
					items: Object.freeze([
						'\u5f7b\u5e95\u9694\u79bb Grok \u4e0e Gemini \u5728 Google Drive \u4e2d\u7684\u9690\u85cf\u6062\u590d\u5feb\u7167\u4e0e\u515c\u5e95\u8bfb\u53d6\u8def\u5f84\uff08\u4e25\u683c\u9650\u5b9a\u5728\u300cExslr Orbit / Grok\u300d\u76ee\u5f55\uff09\uff0c\u4e24\u8fb9\u5907\u4efd\u4e92\u4e0d\u4e32\u6270\u3001\u4e92\u4e0d\u8986\u76d6\u3002',
						'\u5c06\u516c\u7528\u7684 Google Drive \u6388\u6743\u8fde\u63a5\u9875\u5347\u7ea7\u4e3a Exslr Orbit \u4e3b\u9875\u9752\u84dd\u7d2b\u4e09\u8272\u4e3b\u9898\uff0c\u540c\u6b65\u9002\u914d\u6d45\u8272\u4e0e\u6df1\u8272\u6a21\u5f0f\u3002',
						'\u4fee\u590d Google Drive \u6388\u6743\u9875\u5728\u4e2d\u6587\u754c\u9762\u4e0b\u672a\u80fd\u6b63\u786e\u663e\u793a\u4e2d\u6587\u7684\u95ee\u9898\u3002'
					])
				})
			}),
			Object.freeze({
				version: '1.0.2',
				date: '2026-12',
				en: Object.freeze({
					title: 'In-Popup Version & What\'s New History',
					items: Object.freeze([
						'Added current version display and a What\'s New modal at the bottom of Settings so you can check recent updates anytime.',
						'Automatically shows a one-time summary inside the popup on your first open after upgrading to a new version.',
						'Refined official store review links and Google Drive cloud backup readiness across Chrome, Edge, and Firefox.'
					])
				}),
				zh: Object.freeze({
					title: '\u7248\u672c\u53f7\u5c55\u793a\u4e0e\u7248\u672c\u66f4\u65b0\u5f39\u7a97',
					items: Object.freeze([
						'\u8bbe\u7f6e\u9875\u5e95\u90e8\u65b0\u589e\u5f53\u524d\u7248\u672c\u53f7\u4e0e\u7248\u672c\u66f4\u65b0\u5f39\u7a97\uff0c\u53ef\u968f\u65f6\u56de\u770b\u5f53\u524d\u53ca\u5386\u53f2\u7248\u672c\u66f4\u65b0\u5185\u5bb9\u3002',
						'\u63d2\u4ef6\u5347\u7ea7\u5230\u65b0\u7248\u672c\u540e\uff0c\u9996\u6b21\u70b9\u5f00\u6269\u5c55\u5f39\u7a97\u5c06\u81ea\u52a8\u5f39\u51fa\u4e00\u6b21\u5f53\u671f\u66f4\u65b0\u6458\u8981\uff0c\u5173\u95ed\u540e\u4e0d\u518d\u6253\u6270\u3002',
						'\u5b8c\u5584 Chrome\u3001Edge \u4e0e Firefox \u4e09\u7aef\u5546\u5e97\u8bc4\u4ef7\u5165\u53e3\u53ca Google Drive \u4e91\u7aef\u5907\u4efd\u4f53\u9a8c\u3002'
					])
				})
			}),
			Object.freeze({
				version: '1.0.1',
				date: '2026-12',
				en: Object.freeze({
					title: 'Native Monochrome UI & Tier-Aware Models',
					items: Object.freeze([
						'Refined the popup into a crisp monochrome light/dark layout with a full-width 7-day Weekly Pool usage card matching grok.com.',
						'Added plan-aware model filtering (Free, SuperGrok, Heavy) so unavailable models stay hidden.',
						'Aligned sidebar Folders cleanly below Projects with quick \u22ef menus for adding the current chat and batch archiving.'
					])
				}),
				zh: Object.freeze({
					title: '\u539f\u751f\u5355\u8272\u89c6\u89c9\u6253\u78e8\u4e0e\u5957\u9910\u6a21\u578b\u8fc7\u6ee4',
					items: Object.freeze([
						'\u4f18\u5316\u5f39\u7a97\u4e3a\u8d34\u5408 grok.com \u98ce\u683c\u7684\u6d45\u6df1\u5355\u8272\u5e03\u5c40\uff0c\u5e76\u5c06 7 \u5929\u5468\u5171\u4eab\u989d\u5ea6\u5361\u7247\u6269\u5c55\u4e3a\u5168\u5bbd\u5c55\u793a\u3002',
						'\u65b0\u589e\u6309\u5f53\u524d\u5957\u9910\u81ea\u52a8\u8fc7\u6ee4\u53ef\u7528\u6a21\u578b\uff08Free / SuperGrok / Heavy\uff09\uff0c\u9690\u85cf\u672a\u89e3\u9501\u9009\u9879\u3002',
						'\u5c06\u4fa7\u8fb9\u680f\u672c\u5730\u6587\u4ef6\u5939\u7cbe\u51c6\u5bf9\u9f50\u5728 Projects \u4e0b\u65b9\uff0c\u652f\u6301\u901a\u8fc7\u53f3\u4fa7 \u22ef \u83dc\u5355\u5feb\u901f\u6dfb\u52a0\u5f53\u524d\u5bf9\u8bdd\u6216\u6279\u91cf\u5f52\u6863\u3002'
					])
				})
			}),
			Object.freeze({
				version: '1.0.0',
				date: '2026-12',
				en: Object.freeze({
					title: 'Initial Release for Grok',
					items: Object.freeze([
						'Launched local context window & token counter (128K / 256K / 2M), 7-day weekly usage tracking, right-edge Chat Timeline, and default model switching for grok.com.',
						'Shipped sidebar local folders, / prompt library, Smart Paste to .txt, Swap Enter, Widescreen Reading Mode, Markdown/TXT export, and Google Drive / local JSON backup.'
					])
				}),
				zh: Object.freeze({
					title: 'Grok \u589e\u5f3a\u52a9\u624b\u9996\u4e2a\u6b63\u5f0f\u7248',
					items: Object.freeze([
						'\u9996\u53d1\u9762\u5411 grok.com \u7684\u7eaf\u672c\u5730\u4e0a\u4e0b\u6587\u7a97\u53e3\u76d1\u63a7\uff08128K / 256K / 2M\uff09\u30017 \u5929\u5468\u989d\u5ea6\u8ffd\u8e2a\u3001\u53f3\u4fa7\u804a\u5929\u65f6\u95f4\u7ebf\u4e0e\u9ed8\u8ba4\u6a21\u578b\u81ea\u52a8\u5207\u6362\u3002',
						'\u540c\u6b65\u652f\u6301\u4fa7\u8fb9\u680f\u672c\u5730\u6587\u4ef6\u5939\u3001/ \u63d0\u793a\u8bcd\u5e93\u3001\u8d85\u957f\u7c98\u8d34\u8f6c .txt\u3001\u56de\u8f66\u53d1\u9001\u53cd\u8f6c\u3001\u5bbd\u5c4f\u9605\u8bfb\u3001Markdown/\u7eaf\u6587\u672c\u5bfc\u51fa\uff0c\u4ee5\u53ca Google Drive \u4e0e\u672c\u5730 JSON \u5907\u4efd\u3002'
					])
				})
			})
		]),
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
