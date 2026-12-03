(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const DICT = Object.freeze({
		en: Object.freeze({
			// On-page token chip & context popover
			tokenCounterSr: 'Token Counter: ',
			tokensUnit: 'tokens',
			draftLabel: 'Draft',
			contextWindowTitle: 'Context window',
			contextWindowEyebrow: 'CONTEXT WINDOW',
			currentChat: 'Current chat',
			tokenBreakdown: 'Token breakdown',
			visibleExactSection: 'Visible text (exact)',
			hiddenOverheadSection: 'Attachments & hidden overhead (est.)',
			hiddenOverheadExcluded: 'Attachments & overhead (not counted in Exact mode)',
			promptsLabel: 'Prompts',
			repliesLabel: 'Replies',
			canvasDocsLabel: 'Canvas / Docs',
			draftUnsentLabel: 'Draft (unsent)',
			thinkingSummaryLabel: 'Thinking summary',
			notResentSuffix: '{count} (not resent)',
			imagesLabel: 'Images',
			richDocsLabel: 'PDFs / Rich docs',
			textFilesLabel: 'Text / Code files',
			pastedFilesLabel: 'Smart-pasted .txt (exact)',
			systemOverheadLabel: 'System & turn framing',
			reasoningOverheadLabel: 'Hidden reasoning',
			attachmentsLabel: 'Attachments',
			imageSingular: 'image',
			imagePlural: 'images',
			fileSingular: 'file',
			filePlural: 'files',
			estSuffix: '~{count} est.',
			notCountedSuffix: 'not counted',
			redlineTitle: 'Optimal attention redline \u00b7 {pct}% ({tokens})',
			redlineOverBadge: 'Over redline',
			redlineNearBadge: 'Near redline',
			redlineDesc: 'Web-app recall often fades past {pct}% context, so the arc turns red early while % stays true to your full window.',
			modelAndThinking: 'Model & thinking',
			primaryModel: 'Primary model',
			turnSingular: 'turn',
			turnPlural: 'turns',
			thinkingBadge: 'Thinking: {level}',
			planWindow: 'Plan window',
			popoverFooterNote: 'Estimated locally with o200k_base. Uploaded file contents, system prompts, and tool calls are not included.',
			popoverFooterNoteWeighted: 'Visible text is counted locally with o200k_base; attachments, system framing, and hidden reasoning are local estimates.',
			chipTipModel: 'Model: {model}.',
			chipTipBase: 'Local o200k_base estimate of prompts, replies, and documents.',
			chipTipWeighted: 'Weighted estimate: exact visible text plus estimated attachments, framing, and hidden reasoning.',
			chipTipExact: 'Exact mode: local o200k_base count of visible prompts, replies, and documents only.',
			chipTipOverRedline: 'Past the {pct}% optimal attention redline \u2014 consider a fresh chat for sharper recall.',
			chipTipAttachments: '{count} attachment{plural} estimated locally.',
			clickForDetails: 'Click for details',

			// On-page usage dock & export
			hourlyLabel: 'Hourly',
			weeklyLabel: 'Weekly',
			resetsIn: 'resets in {time}',
			refreshUsageLabel: 'Refresh usage',
			exportConversationLabel: 'Export conversation',
			exportTip: 'Export as Markdown or plain text',
			exportMarkdown: 'Markdown (.md)',
			exportPlainText: 'Plain text (.txt)',
			sessionWindowTip: '5-hour session window. The pace line shows how far through it you are.',
			weeklyWindowTip: '7-day usage window. The pace line shows how far through it you are.',
			usageTipDetail: '{pct}% used ({rem}% remaining{reset}).',
			usageTipNoData: 'No reading yet.',
			staleUsageSuffix: ' Could not refresh: these figures are from {ago}.',
			agoJustNow: 'just now',
			agoMinutes: '{n} minute{plural} ago',
			agoHours: '{n} hour{plural} ago',

			// Chat Timeline Navigator
			outlineAriaLabel: 'Chat Timeline Navigator',
			outlineAttachment: 'Attachment',
			outlineMessage: 'Message {n}',
			outlineCounter: '{current} of {total}',
			outlineJumpTop: 'Jump to first turn',
			outlineUnmountedHint: 'Earlier turn \u00b7 click to load',
			outlineLoadingTurn: 'Loading turn {n}\u2026 ({loaded}/{total})',
			outlineCancelLoad: 'Cancel',
			scrollToBottomLabel: 'Scroll to bottom',

			// Popup header & panels
			extTitle: 'Exslr Orbit - Enhancer for Gemini',
			brandSub: 'Enhancer for Gemini',
			panelCockpit: 'Orbit Cockpit',
			panelEnhance: 'Enhancements',
			panelSettings: 'Workspace Settings',
			panelFeedback: 'Send feedback',
			navCockpit: 'Cockpit',
			navEnhance: 'Enhance',
			navSettings: 'Settings',
			tipRefresh: 'Refresh',
			tipSettings: 'Settings',
			tipFeedback: 'Feedback',
			backToCockpit: 'Back to Orbit cockpit',
			accountsAria: 'Accounts',
			accountFallback: 'Account {n}',

			// Popup gauges & status
			window5hTag: '5H WINDOW',
			windowWeeklyTag: 'WEEKLY',
			usedUnit: 'USED',
			pctUsedSr: '{pct}% used',
			notReportedYet: 'Not reported yet',
			resetsAt: 'Resets at {time}',
			resetsDayAt: 'Resets {day} at {time}',
			updatedJustNow: 'Updated just now',
			updatedMinAgo: 'Updated {n} min ago',
			updatedAt: 'Updated at {time}',
			updatedDayAt: 'Updated {day} at {time}',
			emptyUsageText: 'No usage reading yet. Click refresh or open Gemini to sync.',
			errReadUsage: "Couldn't read saved usage",
			errNeedAccess: 'Refreshing needs access to Gemini',
			errSignIn: 'Sign in to Gemini to refresh',
			errRefreshFailed: "Couldn't refresh",

			// Popup model & thinking deck
			defaultModelLabel: 'Default model',
			scanBtnLabel: 'Scan',
			scanBtnTitle: 'Scan available models from open Gemini tab',
			autoSaveLabel: 'Auto-save',
			savedLabel: 'Saved',
			syncedLabel: 'Synced',
			scanningLabel: 'Scanning\u2026',
			modelOff: 'Off',
			modelCustom: 'Custom\u2026',
			customModelPlaceholder: 'Custom model name (e.g. 4 Neon, Pro)',
			modelHintText: 'Open gemini.google.com and click Scan to load all available models.',
			thinkingLevelLabel: 'Thinking level',
			thinkingAuto: 'Off',
			thinkingLow: 'Low',
			thinkingMedium: 'Medium',
			thinkingHigh: 'High',

			// Popup workspace settings
			chatWorkspaceEyebrow: 'Chat workspace',
			optTokenTitle: 'Token counter',
			optTokenDesc: 'Top-left context pill',
			optOutlineTitle: 'Chat Timeline',
			optOutlineDesc: 'Right-side timeline navigator',
			optExportTitle: 'Export button',
			optExportDesc: 'Markdown & text download',
			contextModeEyebrow: 'Context counting',
			contextModeNote: 'Top-left pill',
			contextModeWeighted: 'Weighted (~est.)',
			contextModeExact: 'Exact text',
			contextModeHint: 'Weighted adds local estimates for attachments, framing, and hidden reasoning.',
			usageDockEyebrow: 'Usage dock',
			usageDockNote: 'Below composer',
			dockHourly: 'Hourly',
			dockWeekly: 'Weekly',
			dockRefresh: 'Refresh',
			appearanceEyebrow: 'Appearance',
			appearanceNote: 'Popup theme',
			themeDevice: 'Device',
			themeLight: 'Light',
			themeDark: 'Dark',
			languageEyebrow: 'Language',
			languageNote: 'Interface language',
			langAuto: 'Auto',
			langEnglish: 'English',
			langChinese: '\u4e2d\u6587',

			// Popup enhancements page
			pasteFileEyebrow: 'Smart paste to .txt',
			pasteFileBadgeOff: 'Off',
			pasteFileBadgeChars: '{n} chars',
			pasteOff: 'Off',
			paste3k: '3K',
			paste5k: '5K',
			paste10k: '10K',
			pasteGuideLead: 'Auto-attaches long pasted text as a .txt file (uploaded files are excluded from local token counts). Press',
			pasteGuideTail: 'to paste plain text inline anytime.',
			composerEnhanceEyebrow: 'Composer & reading',
			optSwapEnterTitle: 'Swap Enter to send',
			optSwapEnterDescWin: 'Enter for newline \u00b7 Ctrl+Enter to send',
			optSwapEnterDescMac: 'Enter for newline \u00b7 \u2318+Enter to send',
			wideModeEyebrow: 'Reading width',
			wideModeNote: 'Chat column',
			wideOff: 'Standard',
			wideWide: 'Wide',
			wideFull: 'Max',
			wideModeHint: 'Wider reading canvas for wide tables and long code blocks.',
			shortcutsGuideEyebrow: 'Quick guide',
			shortcutsGuidePaste: 'Force plain text paste (bypass .txt)',
			shortcutsGuideSend: 'Send message when Enter is swapped',

			// On-page enhancements (toast)
			pasteToastConverted: 'Converted {chars} chars to {file}',
			pasteToastUndo: 'Paste as text',
			pasteToastFallback: 'Upload unavailable \u2014 pasted as plain text',
			pastePromptMsg: 'Pasted {chars} chars \u2014 auto-attach as .txt next time?',
			pastePromptEnable: 'Enable (5K)',
			pastePromptDismiss: 'Not now',

			// Popup feedback & support
			feedbackPlaceholder: 'Describe what happened or what could be better',
			feedbackNote: 'Opens a prefilled GitHub issue for you to review first. Adds extension version, browser, plan and layout diagnostics \u2014 never chat text.',
			btnCancel: 'Cancel',
			btnOpenIssue: 'Open issue',
			supportEyebrow: 'Support this project',
			supportNote: 'Free & MIT open source',
			supportDesc: 'Enjoying Exslr Orbit? Leaving a review on the store or sponsoring on GitHub helps keep it maintained.',
			btnRateStore: 'Leave a review',
			btnSponsor: 'Sponsor on GitHub',
			nudgeText: 'Enjoying Exslr Orbit?',
			nudgeRate: 'Review',
			nudgeSponsor: 'Sponsor',
			nudgeDismissAria: 'Dismiss reminder'
		}),
		zh: Object.freeze({
			// On-page token chip & context popover
			tokenCounterSr: 'Token \u8ba1\u6570\uff1a',
			tokensUnit: 'tokens',
			draftLabel: '\u8349\u7a3f',
			contextWindowTitle: '\u4e0a\u4e0b\u6587\u7a97\u53e3',
			contextWindowEyebrow: '\u4e0a\u4e0b\u6587\u5360\u7528',
			currentChat: '\u5f53\u524d\u5bf9\u8bdd',
			tokenBreakdown: 'Token \u660e\u7ec6',
			visibleExactSection: '\u53ef\u89c1\u6587\u672c\uff08\u7cbe\u786e\uff09',
			hiddenOverheadSection: '\u9644\u4ef6\u4e0e\u9690\u6027\u5f00\u9500\uff08\u4f30\u7b97\uff09',
			hiddenOverheadExcluded: '\u9644\u4ef6\u4e0e\u9690\u6027\u5f00\u9500\uff08\u7cbe\u786e\u6a21\u5f0f\u672a\u8ba1\u5165\uff09',
			promptsLabel: '\u63d0\u95ee',
			repliesLabel: '\u56de\u590d',
			canvasDocsLabel: 'Canvas / \u6587\u6863',
			draftUnsentLabel: '\u8349\u7a3f\uff08\u672a\u53d1\u9001\uff09',
			thinkingSummaryLabel: '\u601d\u8003\u6458\u8981',
			notResentSuffix: '{count}\uff08\u4e0d\u91cd\u53d1\uff09',
			imagesLabel: '\u56fe\u7247',
			richDocsLabel: 'PDF / \u5bcc\u6587\u6863',
			textFilesLabel: '\u6587\u672c / \u4ee3\u7801\u6587\u4ef6',
			pastedFilesLabel: '\u667a\u80fd\u7c98\u8d34 .txt\uff08\u7cbe\u786e\uff09',
			systemOverheadLabel: '\u7cfb\u7edf\u4e0e\u8f6e\u6b21\u5e27\u5f00\u9500',
			reasoningOverheadLabel: '\u9690\u85cf\u63a8\u7406\u5f00\u9500',
			attachmentsLabel: '\u9644\u4ef6',
			imageSingular: '\u5f20\u56fe\u7247',
			imagePlural: '\u5f20\u56fe\u7247',
			fileSingular: '\u4e2a\u6587\u4ef6',
			filePlural: '\u4e2a\u6587\u4ef6',
			estSuffix: '\u7ea6 {count} \u4f30\u7b97',
			notCountedSuffix: '\u672a\u8ba1\u5165',
			redlineTitle: '\u6700\u4f73\u6ce8\u610f\u529b\u7ea2\u7ebf \u00b7 {pct}%\uff08{tokens}\uff09',
			redlineOverBadge: '\u5df2\u8fc7\u7ea2\u7ebf',
			redlineNearBadge: '\u63a5\u8fd1\u7ea2\u7ebf',
			redlineDesc: '\u7f51\u9875\u7aef\u957f\u4e0a\u4e0b\u6587\u8d85\u8fc7 {pct}% \u540e\u6ce8\u610f\u529b\u6613\u8870\u51cf\uff0c\u5706\u73af\u5c06\u63d0\u524d\u8f6c\u7ea2\u63d0\u9192\uff1b\u767e\u5206\u6bd4\u4ecd\u6309\u771f\u5b9e\u5957\u9910\u7a97\u53e3\u8ba1\u7b97\u3002',
			modelAndThinking: '\u6a21\u578b\u4e0e\u601d\u8003\u6df1\u5ea6',
			primaryModel: '\u4e3b\u8981\u6a21\u578b',
			turnSingular: '\u8f6e',
			turnPlural: '\u8f6e',
			thinkingBadge: '\u601d\u8003\uff1a{level}',
			planWindow: '\u5957\u9910\u7a97\u53e3\u4e0a\u9650',
			popoverFooterNote: '\u4f7f\u7528\u672c\u5730 o200k_base \u4f30\u7b97\uff0c\u4e0d\u5305\u542b\u4e0a\u4f20\u6587\u4ef6\u5185\u5bb9\u3001\u7cfb\u7edf\u63d0\u793a\u8bcd\u4e0e\u5de5\u5177\u8c03\u7528\u3002',
			popoverFooterNoteWeighted: '\u53ef\u89c1\u6587\u672c\u7531\u672c\u5730 o200k_base \u7cbe\u786e\u7edf\u8ba1\uff1b\u9644\u4ef6\u3001\u7cfb\u7edf\u5e27\u4e0e\u9690\u85cf\u63a8\u7406\u4e3a\u672c\u5730\u7ecf\u9a8c\u4f30\u7b97\u3002',
			chipTipModel: '\u6a21\u578b\uff1a{model}\u3002',
			chipTipBase: '\u4f7f\u7528\u672c\u5730 o200k_base \u4f30\u7b97\u63d0\u95ee\u3001\u56de\u590d\u4e0e\u6587\u6863 Token\u3002',
			chipTipWeighted: '\u52a0\u6743\u4f30\u7b97\uff1a\u7cbe\u786e\u53ef\u89c1\u6587\u672c + \u9644\u4ef6\u3001\u7cfb\u7edf\u5e27\u4e0e\u9690\u85cf\u63a8\u7406\u4f30\u7b97\u3002',
			chipTipExact: '\u7cbe\u786e\u6a21\u5f0f\uff1a\u4ec5\u7edf\u8ba1\u53ef\u89c1\u63d0\u95ee\u3001\u56de\u590d\u4e0e\u6587\u6863\u7684\u672c\u5730 o200k_base \u8bcd\u5143\u3002',
			chipTipOverRedline: '\u5df2\u8d85\u8fc7 {pct}% \u6700\u4f73\u6ce8\u610f\u529b\u7ea2\u7ebf\uff0c\u5efa\u8bae\u9002\u65f6\u5f00\u542f\u65b0\u5bf9\u8bdd\u4ee5\u4fdd\u6301\u56de\u7b54\u8d28\u91cf\u3002',
			chipTipAttachments: '\u5df2\u5bf9 {count} \u4e2a\u9644\u4ef6\u8fdb\u884c\u672c\u5730\u8bcd\u5143\u4f30\u7b97\u3002',
			clickForDetails: '\u70b9\u51fb\u67e5\u770b\u660e\u7ec6',

			// On-page usage dock & export
			hourlyLabel: '5\u5c0f\u65f6',
			weeklyLabel: '\u672c\u5468',
			resetsIn: '{time} \u540e\u91cd\u7f6e',
			refreshUsageLabel: '\u5237\u65b0\u989d\u5ea6',
			exportConversationLabel: '\u5bfc\u51fa\u5bf9\u8bdd',
			exportTip: '\u5bfc\u51fa\u4e3a Markdown \u6216\u7eaf\u6587\u672c',
			exportMarkdown: 'Markdown (.md)',
			exportPlainText: '\u7eaf\u6587\u672c (.txt)',
			sessionWindowTip: '5 \u5c0f\u65f6\u989d\u5ea6\u5468\u671f\uff0c\u7ad6\u7ebf\u8868\u793a\u5f53\u524d\u65f6\u95f4\u8fdb\u5ea6\u3002',
			weeklyWindowTip: '7 \u5929\u989d\u5ea6\u5468\u671f\uff0c\u7ad6\u7ebf\u8868\u793a\u5f53\u524d\u65f6\u95f4\u8fdb\u5ea6\u3002',
			usageTipDetail: '\u5df2\u7528 {pct}%\uff08\u5269\u4f59 {rem}%{reset}\uff09\u3002',
			usageTipNoData: '\u6682\u65e0\u8bfb\u6570\u3002',
			staleUsageSuffix: ' \u5237\u65b0\u5931\u8d25\uff1a\u5f53\u524d\u663e\u793a\u7684\u662f {ago} \u7684\u6570\u636e\u3002',
			agoJustNow: '\u521a\u521a',
			agoMinutes: '{n} \u5206\u949f\u524d',
			agoHours: '{n} \u5c0f\u65f6\u524d',

			// Chat Timeline Navigator
			outlineAriaLabel: '\u53f3\u4fa7\u65f6\u95f4\u7ebf\u5bfc\u822a\u680f',
			outlineAttachment: '\u9644\u4ef6',
			outlineMessage: '\u6d88\u606f {n}',
			outlineCounter: '\u7b2c {current} / {total} \u8f6e',
			outlineJumpTop: '\u76f4\u8fbe\u7b2c 1 \u8f6e',
			outlineUnmountedHint: '\u66f4\u65e9\u8f6e\u6b21 \u00b7 \u70b9\u51fb\u52a0\u8f7d',
			outlineLoadingTurn: '\u6b63\u5728\u52a0\u8f7d\u7b2c {n} \u8f6e\u2026\uff08{loaded}/{total}\uff09',
			outlineCancelLoad: '\u53d6\u6d88',
			scrollToBottomLabel: '\u56de\u5230\u5e95\u90e8',

			// Popup header & panels
			extTitle: 'Exslr Orbit - Gemini \u589e\u5f3a\u52a9\u624b',
			brandSub: 'Gemini \u589e\u5f3a\u52a9\u624b',
			panelCockpit: 'Orbit \u4eea\u8868\u76d8',
			panelEnhance: '\u4ea4\u4e92\u589e\u5f3a',
			panelSettings: '\u5de5\u4f5c\u533a\u8bbe\u7f6e',
			panelFeedback: '\u53d1\u9001\u53cd\u9988',
			navCockpit: '\u4eea\u8868\u76d8',
			navEnhance: '\u589e\u5f3a',
			navSettings: '\u8bbe\u7f6e',
			tipRefresh: '\u5237\u65b0',
			tipSettings: '\u8bbe\u7f6e',
			tipFeedback: '\u53cd\u9988',
			backToCockpit: '\u8fd4\u56de\u4eea\u8868\u76d8',
			accountsAria: '\u8d26\u53f7\u5217\u8868',
			accountFallback: '\u8d26\u53f7 {n}',

			// Popup gauges & status
			window5hTag: '5 \u5c0f\u65f6\u989d\u5ea6',
			windowWeeklyTag: '\u6bcf\u5468\u989d\u5ea6',
			usedUnit: '\u5df2\u7528',
			pctUsedSr: '\u5df2\u7528 {pct}%',
			notReportedYet: '\u6682\u65e0\u6570\u636e',
			resetsAt: '{time} \u91cd\u7f6e',
			resetsDayAt: '{day} {time} \u91cd\u7f6e',
			updatedJustNow: '\u521a\u521a\u66f4\u65b0',
			updatedMinAgo: '{n} \u5206\u949f\u524d\u66f4\u65b0',
			updatedAt: '{time} \u66f4\u65b0',
			updatedDayAt: '{day} {time} \u66f4\u65b0',
			emptyUsageText: '\u6682\u65e0\u989d\u5ea6\u8bfb\u6570\uff0c\u70b9\u51fb\u5237\u65b0\u6216\u6253\u5f00 Gemini \u9875\u9762\u5373\u53ef\u540c\u6b65\u3002',
			errReadUsage: '\u65e0\u6cd5\u8bfb\u53d6\u5df2\u4fdd\u5b58\u7684\u989d\u5ea6',
			errNeedAccess: '\u5237\u65b0\u9700\u8981\u6388\u6743\u8bbf\u95ee Gemini',
			errSignIn: '\u8bf7\u5148\u767b\u5f55 Gemini \u540e\u518d\u5237\u65b0',
			errRefreshFailed: '\u5237\u65b0\u5931\u8d25',

			// Popup model & thinking deck
			defaultModelLabel: '\u9ed8\u8ba4\u6a21\u578b',
			scanBtnLabel: '\u626b\u63cf',
			scanBtnTitle: '\u4ece\u5df2\u6253\u5f00\u7684 Gemini \u6807\u7b7e\u9875\u91cd\u65b0\u626b\u63cf\u53ef\u7528\u6a21\u578b',
			autoSaveLabel: '\u81ea\u52a8\u4fdd\u5b58',
			savedLabel: '\u5df2\u4fdd\u5b58',
			syncedLabel: '\u5df2\u540c\u6b65',
			scanningLabel: '\u626b\u63cf\u4e2d\u2026',
			modelOff: '\u5173\u95ed',
			modelCustom: '\u81ea\u5b9a\u4e49\u2026',
			customModelPlaceholder: '\u81ea\u5b9a\u4e49\u6a21\u578b\u540d\uff08\u5982 4 Neon\u3001Pro\uff09',
			modelHintText: '\u6253\u5f00 gemini.google.com \u5e76\u70b9\u51fb\u201c\u626b\u63cf\u201d\u5373\u53ef\u52a0\u8f7d\u5168\u90e8\u53ef\u7528\u6a21\u578b\u3002',
			thinkingLevelLabel: '\u601d\u8003\u6df1\u5ea6',
			thinkingAuto: '\u5173\u95ed',
			thinkingLow: '\u4f4e',
			thinkingMedium: '\u4e2d',
			thinkingHigh: '\u9ad8',

			// Popup workspace settings
			chatWorkspaceEyebrow: '\u5bf9\u8bdd\u5de5\u4f5c\u533a',
			optTokenTitle: 'Token \u8ba1\u6570\u5668',
			optTokenDesc: '\u5de6\u4e0a\u89d2\u4e0a\u4e0b\u6587\u80f6\u56ca',
			optOutlineTitle: '\u5bf9\u8bdd\u65f6\u95f4\u7ebf',
			optOutlineDesc: '\u53f3\u4fa7\u65f6\u95f4\u7ebf\u5bfc\u822a\u680f',
			optExportTitle: '\u5bfc\u51fa\u6309\u94ae',
			optExportDesc: 'Markdown \u4e0e\u7eaf\u6587\u672c\u5907\u4efd',
			contextModeEyebrow: '\u4e0a\u4e0b\u6587\u8ba1\u6570\u6a21\u5f0f',
			contextModeNote: '\u5de6\u4e0a\u89d2\u80f6\u56ca',
			contextModeWeighted: '\u52a0\u6743\u4f30\u7b97',
			contextModeExact: '\u4ec5\u53ef\u89c1\u6587\u672c',
			contextModeHint: '\u52a0\u6743\u6a21\u5f0f\u5728\u7cbe\u786e\u8bcd\u5143\u57fa\u7840\u4e0a\u4f30\u7b97\u9644\u4ef6\u3001\u7cfb\u7edf\u5e27\u4e0e\u9690\u85cf\u63a8\u7406\u5f00\u9500\u3002',
			usageDockEyebrow: '\u989d\u5ea6\u5e95\u680f',
			usageDockNote: '\u8f93\u5165\u6846\u4e0b\u65b9',
			dockHourly: '5\u5c0f\u65f6',
			dockWeekly: '\u672c\u5468',
			dockRefresh: '\u5237\u65b0',
			appearanceEyebrow: '\u5916\u89c2\u4e3b\u9898',
			appearanceNote: '\u5f39\u7a97\u914d\u8272',
			themeDevice: '\u8ddf\u968f\u8bbe\u5907',
			themeLight: '\u6d45\u8272',
			themeDark: '\u6df1\u8272',
			languageEyebrow: '\u754c\u9762\u8bed\u8a00',
			languageNote: '\u663e\u793a\u8bed\u8a00',
			langAuto: '\u81ea\u52a8',
			langEnglish: 'English',
			langChinese: '\u4e2d\u6587',

			// Popup enhancements page
			pasteFileEyebrow: '\u8d85\u957f\u7c98\u8d34\u8f6c .txt',
			pasteFileBadgeOff: '\u5df2\u5173\u95ed',
			pasteFileBadgeChars: '{n} \u5b57\u7b26',
			pasteOff: '\u5173\u95ed',
			paste3k: '3\u5343\u5b57',
			paste5k: '5\u5343\u5b57',
			paste10k: '1\u4e07\u5b57',
			pasteGuideLead: '\u8d85\u8fc7\u9608\u503c\u65f6\u81ea\u52a8\u8f6c\u4e3a .txt \u9644\u4ef6\uff08\u9644\u4ef6\u5185\u5bb9\u4e0d\u8ba1\u5165\u672c\u5730 Token \u4f30\u7b97\uff09\u3002\u968f\u65f6\u6309',
			pasteGuideTail: '\u53ef\u5355\u6b21\u5f3a\u5236\u7eaf\u6587\u672c\u7c98\u8d34\u3002',
			composerEnhanceEyebrow: '\u8f93\u5165\u4e0e\u9605\u8bfb\u589e\u5f3a',
			optSwapEnterTitle: '\u5feb\u6377\u952e\u53cd\u8f6c',
			optSwapEnterDescWin: 'Enter \u6362\u884c \u00b7 Ctrl+Enter \u53d1\u9001',
			optSwapEnterDescMac: 'Enter \u6362\u884c \u00b7 \u2318+Enter \u53d1\u9001',
			wideModeEyebrow: '\u5bbd\u5c4f\u9605\u8bfb\u6a21\u5f0f',
			wideModeNote: '\u5bf9\u8bdd\u4e3b\u680f',
			wideOff: '\u6807\u51c6',
			wideWide: '\u5bbd\u5c4f',
			wideFull: '\u94fa\u6ee1',
			wideModeHint: '\u5c55\u5bbd\u9605\u8bfb\u533a\u57df\uff0c\u66f4\u9002\u5408\u67e5\u770b\u5bbd\u8868\u683c\u4e0e\u957f\u4ee3\u7801\u5757\u3002',
			shortcutsGuideEyebrow: '\u5feb\u6377\u6307\u5357',
			shortcutsGuidePaste: '\u5355\u6b21\u5f3a\u5236\u7eaf\u6587\u672c\u7c98\u8d34\uff08\u8df3\u8fc7\u8f6c .txt\uff09',
			shortcutsGuideSend: '\u5f00\u542f\u6362\u884c\u53cd\u8f6c\u540e\u53d1\u9001\u6d88\u606f',

			// On-page enhancements (toast)
			pasteToastConverted: '\u5df2\u5c06 {chars} \u5b57\u7b26\u8f6c\u4e3a {file}',
			pasteToastUndo: '\u6539\u4e3a\u7eaf\u6587\u672c',
			pasteToastFallback: '\u5f53\u524d\u65e0\u6cd5\u4e0a\u4f20\u9644\u4ef6\uff0c\u5df2\u6539\u4e3a\u7eaf\u6587\u672c\u7c98\u8d34',
			pastePromptMsg: '\u5df2\u7c98\u8d34 {chars} \u5b57\uff0c\u4e0b\u6b21\u8d77\u81ea\u52a8\u8f6c\u4e3a .txt \u9644\u4ef6\uff1f',
			pastePromptEnable: '\u5f00\u542f (5K)',
			pastePromptDismiss: '\u4e0d\u7528\u4e86',

			// Popup feedback & support
			feedbackPlaceholder: '\u63cf\u8ff0\u9047\u5230\u7684\u95ee\u9898\u6216\u6539\u8fdb\u5efa\u8bae',
			feedbackNote: '\u5c06\u6253\u5f00\u9884\u586b\u597d\u7684 GitHub Issue \u9875\u9762\u4f9b\u4f60\u5148\u68c0\u67e5\uff0c\u4ec5\u9644\u5e26\u6269\u5c55\u7248\u672c\u3001\u6d4f\u89c8\u5668\u3001\u5957\u9910\u4e0e\u5e03\u5c40\u8bca\u65ad\u2014\u2014\u7edd\u4e0d\u5305\u542b\u5bf9\u8bdd\u5185\u5bb9\u3002',
			btnCancel: '\u53d6\u6d88',
			btnOpenIssue: '\u6253\u5f00 Issue',
			supportEyebrow: '\u652f\u6301\u672c\u9879\u76ee',
			supportNote: '\u514d\u8d39\u4e14 MIT \u5f00\u6e90',
			supportDesc: '\u89c9\u5f97\u597d\u7528\uff1f\u6b22\u8fce\u53bb\u6269\u5c55\u5546\u5e97\u7559\u6761\u8bc4\u4ef7\uff0c\u6216\u5728 GitHub \u8d5e\u52a9\u652f\u6301\u6301\u7eed\u7ef4\u62a4\u3002',
			btnRateStore: '\u53bb\u5546\u5e97\u8bc4\u4ef7',
			btnSponsor: 'GitHub \u8d5e\u52a9',
			nudgeText: '\u7528\u7740\u8fd8\u987a\u624b\u5417\uff1f',
			nudgeRate: '\u8bc4\u4ef7',
			nudgeSponsor: '\u8d5e\u52a9',
			nudgeDismissAria: '\u4e0d\u518d\u63d0\u793a'
		})
	});

	let activeLocale = 'en';

	const isChineseTag = (tag) => /^zh(?:$|[-_])/i.test(String(tag || '').trim());

	GC.normalizeLanguage = (raw) => (raw === 'en' || raw === 'zh' ? raw : 'auto');

	GC.detectBrowserLocale = () => {
		try {
			const extLang = GC.extApi?.()?.i18n?.getUILanguage?.();
			if (extLang) return isChineseTag(extLang) ? 'zh' : 'en';
		} catch {
			// Fall back to navigator.language.
		}
		const navLang = typeof navigator !== 'undefined' ? (navigator.language || navigator.languages?.[0] || '') : '';
		return isChineseTag(navLang) ? 'zh' : 'en';
	};

	GC.resolveLocale = (pref = 'auto', { pageLang = false } = {}) => {
		const normalized = GC.normalizeLanguage(pref);
		if (normalized === 'en' || normalized === 'zh') return normalized;
		if (pageLang) {
			const htmlLang = typeof document !== 'undefined' ? (document.documentElement?.lang || document.documentElement?.getAttribute?.('lang') || '') : '';
			if (htmlLang) return isChineseTag(htmlLang) ? 'zh' : 'en';
		}
		return GC.detectBrowserLocale();
	};

	GC.setLocale = (locale) => {
		activeLocale = locale === 'zh' ? 'zh' : 'en';
		return activeLocale;
	};

	GC.getLocale = () => activeLocale;

	GC.t = (key, vars) => {
		const table = DICT[activeLocale] || DICT.en;
		let text = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : (DICT.en[key] ?? key);
		if (vars && typeof vars === 'object') {
			for (const [k, v] of Object.entries(vars)) {
				text = text.replaceAll(`{${k}}`, String(v ?? ''));
			}
		}
		return text;
	};

	GC.formatThinkingLabel = (canonical) => {
		const low = String(canonical || '').trim().toLowerCase();
		if (low === 'low') return GC.t('thinkingLow');
		if (low === 'medium') return GC.t('thinkingMedium');
		if (low === 'high') return GC.t('thinkingHigh');
		return canonical || '';
	};
})();
