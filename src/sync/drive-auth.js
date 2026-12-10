(() => {
	'use strict';

	const GC = globalThis.GeminiCounter || {};
	const DRIVE_FOLDER_DISPLAY = (GC.DriveSync?.VISIBLE_FOLDER_PATH || 'Exslr Orbit/Gemini').replace('/', ' / ');

	const COPY = {
		en: {
			title: 'Connect Google Drive',
			desc: 'Back up and restore your Exslr Orbit settings, folders, and saved templates directly with your own Google Drive.',
			pt1: 'Keeps the latest 3 recovery backups safely in Google Drive.',
			pt2: `Also saves a latest copy in your "${DRIVE_FOLDER_DISPLAY}" Drive folder.`,
			pt3: 'Only accesses Exslr Orbit backup files — never other Drive files or chat bodies.',
			btn: 'Authorize Google Drive',
			connecting: 'Connecting to Google Drive…',
			ok: 'Connected! You can close this tab and return to Exslr Orbit.',
			missingClient: 'Google OAuth Client ID is not configured in manifest.json yet.',
			denied: 'Authorization was cancelled or permission was denied.',
			failed: 'Could not authorize Google Drive. Please check your network and try again.'
		},
		zh: {
			title: '连接 Google Drive',
			desc: '直接将你的 Exslr Orbit 设置、文件夹与提示词库备份到个人 Google Drive，随时按版本恢复。',
			pt1: '安全保留最近 3 个历史恢复版本，随时按时间回滚。',
			pt2: `同时在你的网盘「${DRIVE_FOLDER_DISPLAY}」文件夹保存最新 1 份备份。`,
			pt3: '仅访问 Exslr Orbit 自己的备份文件，无法查看你网盘其他任何文件。',
			btn: '授权连接 Google Drive',
			connecting: '正在连接 Google Drive…',
			ok: '连接成功！现在可以关闭此页面，回到 Exslr Orbit 弹窗操作。',
			missingClient: 'manifest.json 中尚未配置 Google OAuth Client ID。',
			denied: '已取消授权或未授予访问权限。',
			failed: 'Google Drive 授权失败，请检查网络后重试。'
		}
	};

	function setText(id, val) {
		const el = document.getElementById(id);
		if (el) el.textContent = val;
	}

	async function init() {
		const settings = (await GC.storageGet?.(GC.SETTINGS_KEY))?.[GC.SETTINGS_KEY] || {};
		const lang = typeof GC.resolveLocale === 'function' ? GC.resolveLocale(settings.language || 'auto', { pageLang: false }) : 'en';
		const c = COPY[lang === 'zh' ? 'zh' : 'en'];
		document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';

		const theme = settings.popupTheme || 'device';
		const dark = theme === 'dark' || (theme === 'device' && globalThis.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';

		setText('authTitle', c.title);
		setText('authDesc', c.desc);
		setText('pt1', c.pt1);
		setText('pt2', c.pt2);
		setText('pt3', c.pt3);
		setText('connectBtnLabel', c.btn);

		const btn = document.getElementById('connectBtn');
		const statusEl = document.getElementById('authStatus');
		const setStatus = (msg, cls = '') => {
			if (!statusEl) return;
			statusEl.textContent = msg;
			statusEl.className = cls ? `status ${cls}` : 'status';
		};

		btn?.addEventListener('click', async () => {
			btn.disabled = true;
			setStatus(c.connecting);
			try {
				const res = await GC.DriveSync?.authorizeInteractive?.();
				if (res?.ok) {
					setStatus(c.ok, 'is-ok');
					setTimeout(() => {
						try {
							globalThis.window?.close?.();
						} catch {
							// Ignore if browser blocks script-initiated tab close.
						}
					}, 1400);
					return;
				}
				if (res?.error === 'missing_client_id') setStatus(c.missingClient, 'is-err');
				else if (res?.error === 'permission_denied') setStatus(c.denied, 'is-err');
				else setStatus(c.failed, 'is-err');
			} catch {
				setStatus(c.failed, 'is-err');
			} finally {
				btn.disabled = false;
			}
		});
	}

	init();
})();
