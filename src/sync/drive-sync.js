(() => {
	'use strict';

	const GC = (globalThis.GeminiCounter = globalThis.GeminiCounter || {});

	const DRIVE_API_ORIGIN = 'https://www.googleapis.com';
	const DRIVE_FILES_URL = `${DRIVE_API_ORIGIN}/drive/v3/files`;
	const DRIVE_UPLOAD_URL = `${DRIVE_API_ORIGIN}/upload/drive/v3/files`;
	const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
	const FALLBACK_OAUTH_CLIENT_ID = '822673589159-loa48nk7li2ifbbhtlb58or27c124ucj.apps.googleusercontent.com';
	const DRIVE_SCOPES = [
		'https://www.googleapis.com/auth/drive.appdata',
		'https://www.googleapis.com/auth/drive.file'
	];
	const DRIVE_HOST_ORIGIN = 'https://www.googleapis.com/*';
	const REQUEST_TIMEOUT_MS = 12000;
	const KEEP_VERSIONS = GC.DRIVE_BACKUP_KEEP || 3;
	const PRODUCT_ID = GC.PLATFORM?.id === 'grok' ? 'grok' : 'gemini';
	const HIDDEN_PREFIX = GC.PLATFORM?.driveHiddenPrefix || (PRODUCT_ID === 'grok' ? 'exslr-orbit-grok-backup-' : 'exslr-orbit-backup-');
	const VISIBLE_ROOT_FOLDER_NAME = 'Exslr Orbit';
	const VISIBLE_PRODUCT_FOLDER_NAME = GC.PLATFORM?.driveFolderName || 'Gemini';
	const VISIBLE_FILE_NAME = 'exslr-orbit-latest.json';
	const SAFE_FILE_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

	const DEFAULT_AUTH = Object.freeze({
		connected: false,
		expired: false,
		authMethod: '',
		accessToken: '',
		expiresAt: 0,
		lastBackupAt: 0
	});

	function getExtApi() {
		return typeof GC.extApi === 'function' ? GC.extApi() : (globalThis.browser || globalThis.chrome || null);
	}

	function getOAuthClientId() {
		try {
			const manifest = getExtApi()?.runtime?.getManifest?.();
			if (manifest && Object.prototype.hasOwnProperty.call(manifest, 'oauth2')) {
				const cid = manifest.oauth2?.client_id;
				if (typeof cid === 'string' && cid.trim() && !cid.startsWith('EXSLR_ORBIT_GOOGLE_OAUTH_CLIENT_ID')) {
					return cid.trim();
				}
				return '';
			}
		} catch {
			// Ignore manifest lookup failures in test harness.
		}
		const platformClientId = GC.PLATFORM?.oauthClientId;
		if (typeof platformClientId === 'string' && platformClientId.trim()) {
			return platformClientId.trim();
		}
		return FALLBACK_OAUTH_CLIENT_ID;
	}

	function sanitizeAuthState(raw) {
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_AUTH };
		const authMethod = raw.authMethod === 'chrome' || raw.authMethod === 'web' ? raw.authMethod : '';
		return {
			connected: raw.connected === true,
			expired: raw.expired === true,
			authMethod,
			accessToken: typeof raw.accessToken === 'string' ? raw.accessToken.trim().slice(0, 4096) : '',
			expiresAt: typeof raw.expiresAt === 'number' && Number.isFinite(raw.expiresAt) ? raw.expiresAt : 0,
			lastBackupAt: typeof raw.lastBackupAt === 'number' && Number.isFinite(raw.lastBackupAt) ? raw.lastBackupAt : 0
		};
	}

	async function readAuthState() {
		const key = GC.DRIVE_AUTH_KEY || 'gc:driveAuth';
		const stored = typeof GC.storageGet === 'function' ? (await GC.storageGet(key))?.[key] : null;
		return sanitizeAuthState(stored);
	}

	async function writeAuthState(patch) {
		const key = GC.DRIVE_AUTH_KEY || 'gc:driveAuth';
		const current = await readAuthState();
		const next = sanitizeAuthState({ ...current, ...patch });
		const storage = GC.getStorage?.();
		if (storage) {
			await Promise.resolve(storage.set({ [key]: next }));
		}
		return next;
	}

	async function markExpired() {
		const cur = await readAuthState();
		if (!cur.connected) return cur;
		return writeAuthState({ expired: true, accessToken: '', expiresAt: 0 });
	}

	async function hasDriveHostPermission() {
		const api = getExtApi();
		const perms = api?.permissions;
		if (!perms || typeof perms.contains !== 'function') return false;
		try {
			return await new Promise((resolve) => {
				let settled = false;
				const done = (val) => {
					if (settled) return;
					settled = true;
					resolve(Boolean(val));
				};
				const res = perms.contains({ origins: [DRIVE_HOST_ORIGIN] }, done);
				if (res && typeof res.then === 'function') res.then(done, () => done(false));
			});
		} catch {
			return false;
		}
	}

	/**
	 * Local-only Step-1 status check (0 network requests, 0 token probing).
	 * Returns: { state: 'disconnected' | 'connected' | 'expired', lastBackupAt }
	 */
	async function getLocalStatus() {
		const auth = await readAuthState();
		if (!auth.connected) {
			return { state: 'disconnected', lastBackupAt: 0 };
		}
		const hasHost = await hasDriveHostPermission();
		if (!hasHost) {
			await writeAuthState({ connected: false, expired: false, accessToken: '', expiresAt: 0 });
			return { state: 'disconnected', lastBackupAt: 0 };
		}
		return {
			state: auth.expired ? 'expired' : 'connected',
			lastBackupAt: auth.lastBackupAt || 0
		};
	}

	function isChromeGetAuthTokenSupported() {
		const api = getExtApi();
		const ua = String(globalThis.navigator?.userAgent || '');
		if (/\bFirefox\/|\bEdg(?:A|iOS)?\//i.test(ua)) return false;
		return Boolean(api?.identity && typeof api.identity.getAuthToken === 'function' && getOAuthClientId());
	}

	function callGetAuthToken(interactive) {
		const identity = getExtApi()?.identity;
		if (!identity || typeof identity.getAuthToken !== 'function') {
			return Promise.resolve('');
		}
		return new Promise((resolve) => {
			let settled = false;
			const done = (res) => {
				if (settled) return;
				settled = true;
				const token = typeof res === 'string' ? res : (res && typeof res.token === 'string' ? res.token : '');
				resolve(token);
			};
			try {
				const maybePromise = identity.getAuthToken({ interactive: Boolean(interactive), scopes: DRIVE_SCOPES }, (tok) => {
					if (globalThis.chrome?.runtime?.lastError) {
						done('');
						return;
					}
					done(tok);
				});
				if (maybePromise && typeof maybePromise.then === 'function') {
					maybePromise.then(done, () => done(''));
				}
			} catch {
				done('');
			}
		});
	}

	function removeCachedChromeToken(token) {
		const identity = getExtApi()?.identity;
		if (!token || !identity || typeof identity.removeCachedAuthToken !== 'function') {
			return Promise.resolve();
		}
		return new Promise((resolve) => {
			let settled = false;
			const done = () => {
				if (settled) return;
				settled = true;
				resolve();
			};
			try {
				const maybe = identity.removeCachedAuthToken({ token }, done);
				if (maybe && typeof maybe.then === 'function') maybe.then(done, done);
			} catch {
				done();
			}
		});
	}

	function parseOAuthHash(redirectUrl) {
		try {
			const url = new URL(redirectUrl);
			const hash = (url.hash || '').replace(/^#/, '');
			const params = new URLSearchParams(hash);
			const token = params.get('access_token') || '';
			const expiresIn = parseInt(params.get('expires_in') || '3600', 10);
			return {
				token,
				expiresAt: token ? Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000 : 0
			};
		} catch {
			return { token: '', expiresAt: 0 };
		}
	}

	function callLaunchWebAuthFlow(interactive) {
		const identity = getExtApi()?.identity;
		const clientId = getOAuthClientId();
		if (!identity || typeof identity.launchWebAuthFlow !== 'function' || typeof identity.getRedirectURL !== 'function' || !clientId) {
			return Promise.resolve({ token: '', expiresAt: 0 });
		}
		const redirectUri = identity.getRedirectURL();
		const authUrl = new URL(OAUTH_AUTH_URL);
		authUrl.searchParams.set('client_id', clientId);
		authUrl.searchParams.set('response_type', 'token');
		authUrl.searchParams.set('redirect_uri', redirectUri);
		authUrl.searchParams.set('scope', DRIVE_SCOPES.join(' '));
		if (!interactive) authUrl.searchParams.set('prompt', 'none');

		return new Promise((resolve) => {
			let settled = false;
			const done = (val) => {
				if (settled) return;
				settled = true;
				resolve(val);
			};
			try {
				const maybe = identity.launchWebAuthFlow({ url: authUrl.toString(), interactive: Boolean(interactive) }, (respUrl) => {
					if (globalThis.chrome?.runtime?.lastError || !respUrl) {
						done({ token: '', expiresAt: 0 });
						return;
					}
					done(parseOAuthHash(respUrl));
				});
				if (maybe && typeof maybe.then === 'function') {
					maybe.then((respUrl) => done(respUrl ? parseOAuthHash(respUrl) : { token: '', expiresAt: 0 }), () => done({ token: '', expiresAt: 0 }));
				}
			} catch {
				done({ token: '', expiresAt: 0 });
			}
		});
	}

	async function requestOptionalPermissions() {
		const perms = getExtApi()?.permissions;
		if (!perms || typeof perms.request !== 'function') return false;
		const req = { origins: [DRIVE_HOST_ORIGIN] };
		const ua = String(globalThis.navigator?.userAgent || '');
		if (!/\bFirefox\//i.test(ua)) {
			req.permissions = ['identity'];
		}
		try {
			return await new Promise((resolve) => {
				let settled = false;
				const done = (val) => {
					if (settled) return;
					settled = true;
					resolve(Boolean(val));
				};
				const res = perms.request(req, (granted) => {
					if (globalThis.chrome?.runtime?.lastError) {
						done(false);
						return;
					}
					done(granted);
				});
				if (res && typeof res.then === 'function') res.then(done, () => done(false));
			});
		} catch {
			return false;
		}
	}

	/** Interactive authorization flow called from the lightweight auth page. */
	async function authorizeInteractive() {
		if (!getOAuthClientId()) {
			return { ok: false, error: 'missing_client_id' };
		}
		const granted = await requestOptionalPermissions();
		if (!granted) {
			return { ok: false, error: 'permission_denied' };
		}
		if (isChromeGetAuthTokenSupported()) {
			const token = await callGetAuthToken(true);
			if (token) {
				await writeAuthState({
					connected: true,
					expired: false,
					authMethod: 'chrome',
					accessToken: token,
					expiresAt: Date.now() + 55 * 60 * 1000
				});
				return { ok: true };
			}
		}
		const webAuth = await callLaunchWebAuthFlow(true);
		if (!webAuth.token) return { ok: false, error: 'auth_failed' };
		await writeAuthState({
			connected: true,
			expired: false,
			authMethod: 'web',
			accessToken: webAuth.token,
			expiresAt: webAuth.expiresAt
		});
		return { ok: true };
	}

	async function acquireTokenForAction() {
		const auth = await readAuthState();
		if (!auth.connected) return '';
		if (auth.authMethod !== 'web' && isChromeGetAuthTokenSupported()) {
			const token = await callGetAuthToken(false);
			if (token) {
				await writeAuthState({ authMethod: 'chrome', accessToken: token, expiresAt: Date.now() + 55 * 60 * 1000 });
				return token;
			}
		}
		if (auth.accessToken && auth.expiresAt > Date.now() + 60 * 1000) {
			return auth.accessToken;
		}
		const silent = await callLaunchWebAuthFlow(false);
		if (silent.token) {
			await writeAuthState({ authMethod: 'web', accessToken: silent.token, expiresAt: silent.expiresAt });
			return silent.token;
		}
		return '';
	}

	async function driveFetch(url, { method = 'GET', token, headers = {}, body } = {}, fetchImpl = globalThis.fetch) {
		if (typeof fetchImpl !== 'function') throw new Error('fetch_unavailable');
		const AbortCtor = globalThis.AbortController;
		const ctrl = AbortCtor ? new AbortCtor() : null;
		const timer = ctrl ? setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS) : null;
		try {
			const reqHeaders = { ...headers, Authorization: `Bearer ${token}` };
			const resp = await fetchImpl(url, {
				method,
				headers: reqHeaders,
				body,
				signal: ctrl ? ctrl.signal : undefined
			});
			return resp;
		} finally {
			if (timer) clearTimeout(timer);
		}
	}

	function formatTimestampForName(date = new Date()) {
		const pad = (n) => String(n).padStart(2, '0');
		return [
			date.getUTCFullYear(),
			pad(date.getUTCMonth() + 1),
			pad(date.getUTCDate()),
			'-',
			pad(date.getUTCHours()),
			pad(date.getUTCMinutes()),
			pad(date.getUTCSeconds())
		].join('');
	}

	function buildMultipartBody(metadata, jsonText) {
		const boundary = 'exslr_orbit_boundary_9f4c2a';
		const body =
			`--${boundary}\r\n` +
			'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
			`${JSON.stringify(metadata)}\r\n` +
			`--${boundary}\r\n` +
			'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
			`${jsonText}\r\n` +
			`--${boundary}--`;
		return {
			contentType: `multipart/related; boundary=${boundary}`,
			body
		};
	}

	async function listHiddenFiles(token, fetchImpl) {
		const q = `name contains '${HIDDEN_PREFIX}' and trashed = false`;
		const params = new URLSearchParams({
			spaces: 'appDataFolder',
			q,
			orderBy: 'createdTime desc',
			pageSize: '20',
			fields: 'files(id,name,createdTime,modifiedTime,appProperties)'
		});
		const resp = await driveFetch(`${DRIVE_FILES_URL}?${params.toString()}`, { token }, fetchImpl);
		if (!resp.ok) {
			const err = new Error(`drive_http_${resp.status}`);
			err.status = resp.status;
			throw err;
		}
		const data = await resp.json();
		const files = Array.isArray(data?.files) ? data.files : [];
		return files.filter((file) => String(file?.name || '').startsWith(HIDDEN_PREFIX));
	}

	async function deleteDriveFile(fileId, token, fetchImpl) {
		if (!SAFE_FILE_ID_RE.test(String(fileId || ''))) return;
		await driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}`, { method: 'DELETE', token }, fetchImpl);
	}

	async function findDriveFolder(name, parentId, token, fetchImpl) {
		const parentClause = parentId ? ` and '${parentId}' in parents` : '';
		const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${name}'${parentClause} and trashed = false`;
		const params = new URLSearchParams({
			spaces: 'drive',
			q,
			orderBy: 'createdTime asc',
			pageSize: '10',
			fields: 'files(id,name,createdTime)'
		});
		const resp = await driveFetch(`${DRIVE_FILES_URL}?${params.toString()}`, { token }, fetchImpl);
		if (!resp.ok) throw new Error(`drive_http_${resp.status}`);
		const data = await resp.json();
		const folders = Array.isArray(data?.files) ? data.files : [];
		return folders.length > 0 ? folders[0].id : '';
	}

	async function ensureDriveFolder(name, parentId, token, fetchImpl) {
		const existingId = await findDriveFolder(name, parentId, token, fetchImpl);
		if (existingId) return existingId;

		const meta = {
			name,
			mimeType: 'application/vnd.google-apps.folder'
		};
		if (parentId) meta.parents = [parentId];

		const createResp = await driveFetch(
			`${DRIVE_FILES_URL}?fields=id`,
			{
				method: 'POST',
				token,
				headers: { 'Content-Type': 'application/json; charset=UTF-8' },
				body: JSON.stringify(meta)
			},
			fetchImpl
		);
		if (!createResp.ok) throw new Error(`drive_http_${createResp.status}`);
		const created = await createResp.json();
		return created?.id || '';
	}

	async function ensureVisibleFolder(token, fetchImpl) {
		const rootId = await ensureDriveFolder(VISIBLE_ROOT_FOLDER_NAME, '', token, fetchImpl);
		if (!rootId) return '';
		return ensureDriveFolder(VISIBLE_PRODUCT_FOLDER_NAME, rootId, token, fetchImpl);
	}

	async function syncVisibleLatestCopy(jsonText, appProperties, token, fetchImpl) {
		const folderId = await ensureVisibleFolder(token, fetchImpl);
		if (!folderId) return;
		const q = `'${folderId}' in parents and name = '${VISIBLE_FILE_NAME}' and trashed = false`;
		const params = new URLSearchParams({
			spaces: 'drive',
			q,
			orderBy: 'createdTime asc',
			pageSize: '10',
			fields: 'files(id,name)'
		});
		const listResp = await driveFetch(`${DRIVE_FILES_URL}?${params.toString()}`, { token }, fetchImpl);
		if (!listResp.ok) throw new Error(`drive_http_${listResp.status}`);
		const listData = await listResp.json();
		const existing = Array.isArray(listData?.files) ? listData.files : [];

		if (existing.length > 0) {
			const primaryId = existing[0].id;
			const { contentType, body } = buildMultipartBody({ name: VISIBLE_FILE_NAME, appProperties }, jsonText);
			const patchResp = await driveFetch(
				`${DRIVE_UPLOAD_URL}/${encodeURIComponent(primaryId)}?uploadType=multipart&fields=id`,
				{ method: 'PATCH', token, headers: { 'Content-Type': contentType }, body },
				fetchImpl
			);
			if (!patchResp.ok) throw new Error(`drive_http_${patchResp.status}`);
			for (const dup of existing.slice(1)) {
				await deleteDriveFile(dup.id, token, fetchImpl).catch(() => {});
			}
			return;
		}

		const { contentType, body } = buildMultipartBody(
			{ name: VISIBLE_FILE_NAME, parents: [folderId], appProperties },
			jsonText
		);
		const createResp = await driveFetch(
			`${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id`,
			{ method: 'POST', token, headers: { 'Content-Type': contentType }, body },
			fetchImpl
		);
		if (!createResp.ok) throw new Error(`drive_http_${createResp.status}`);
	}

	async function findVisibleFallback(token, fetchImpl) {
		try {
			const rootId = await findDriveFolder(VISIBLE_ROOT_FOLDER_NAME, '', token, fetchImpl);
			if (!rootId) return [];
			const productFolderId = await findDriveFolder(VISIBLE_PRODUCT_FOLDER_NAME, rootId, token, fetchImpl);
			if (!productFolderId) return [];
			const q = `'${productFolderId}' in parents and name = '${VISIBLE_FILE_NAME}' and trashed = false`;
			const params = new URLSearchParams({
				spaces: 'drive',
				q,
				orderBy: 'modifiedTime desc',
				pageSize: '1',
				fields: 'files(id,name,createdTime,modifiedTime,appProperties)'
			});
			const resp = await driveFetch(`${DRIVE_FILES_URL}?${params.toString()}`, { token }, fetchImpl);
			if (!resp.ok) return [];
			const data = await resp.json();
			return Array.isArray(data?.files) ? data.files : [];
		} catch {
			return [];
		}
	}

	function mapFileToSummary(file) {
		const props = file?.appProperties || {};
		const fc = parseInt(props.folderCount || '0', 10);
		const sc = parseInt(props.snippetCount || '0', 10);
		return {
			id: String(file?.id || ''),
			name: String(file?.name || ''),
			createdTime: String(file?.createdTime || file?.modifiedTime || ''),
			folderCount: Number.isFinite(fc) && fc >= 0 ? fc : 0,
			snippetCount: Number.isFinite(sc) && sc >= 0 ? sc : 0
		};
	}

	async function runWithToken(fn, { fetchImpl = globalThis.fetch, tokenOverride = '' } = {}) {
		let token = tokenOverride || (await acquireTokenForAction());
		if (!token) {
			await markExpired();
			return { ok: false, error: 'auth_expired' };
		}
		try {
			return await fn(token, fetchImpl);
		} catch (err) {
			if (err && err.status === 401 && !tokenOverride && isChromeGetAuthTokenSupported()) {
				await removeCachedChromeToken(token);
				token = await callGetAuthToken(false);
				if (token) {
					try {
						return await fn(token, fetchImpl);
					} catch {
						// Fall through to markExpired.
					}
				}
			}
			await markExpired();
			return { ok: false, error: 'auth_expired' };
		}
	}

	/**
	 * Upload a validated backup payload:
	 * 1) Creates timestamped backup in hidden appDataFolder and rotates to keep latest 3.
	 * 2) Best-effort syncs single visible latest copy in `Exslr Orbit/Gemini/exslr-orbit-latest.json`.
	 */
	async function uploadBackup(payload, opts = {}) {
		const jsonText = JSON.stringify(payload, null, 2);
		const check = typeof GC.validateBackupPayload === 'function' ? GC.validateBackupPayload(jsonText) : { ok: true };
		if (!check.ok) return { ok: false, error: check.error || 'invalid_schema' };

		const folderCount = typeof GC.countTotalFolders === 'function'
			? GC.countTotalFolders(payload?.folders)
			: (payload?.folders?.folders?.length || 0);
		const snippetCount = Array.isArray(payload?.snippets?.items) ? payload.snippets.items.length : 0;
		const appProperties = {
			orbitSchema: GC.BACKUP_SCHEMA || 'exslr-orbit-backup',
			orbitProduct: PRODUCT_ID,
			folderCount: String(folderCount),
			snippetCount: String(snippetCount)
		};

		return runWithToken(async (token, fetchImpl) => {
			const now = opts.now instanceof Date ? opts.now : new Date();
			const fileName = `${HIDDEN_PREFIX}${formatTimestampForName(now)}.json`;
			const { contentType, body } = buildMultipartBody(
				{ name: fileName, parents: ['appDataFolder'], appProperties },
				jsonText
			);
			const resp = await driveFetch(
				`${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,createdTime`,
				{ method: 'POST', token, headers: { 'Content-Type': contentType }, body },
				fetchImpl
			);
			if (!resp.ok) {
				const err = new Error(`drive_http_${resp.status}`);
				err.status = resp.status;
				throw err;
			}
			const created = await resp.json();

			// Rotate hidden history only AFTER new upload succeeds: keep latest 3 versions.
			let keptCount = 1;
			try {
				const allHidden = await listHiddenFiles(token, fetchImpl);
				keptCount = Math.min(allHidden.length, KEEP_VERSIONS);
				const stale = allHidden.slice(KEEP_VERSIONS);
				for (const oldFile of stale) {
					await deleteDriveFile(oldFile.id, token, fetchImpl).catch(() => {});
				}
			} catch {
				// Rotation cleanup failure never invalidates the successful upload.
			}

			// Visible Drive folder copy (isolated so deleting visible folder never breaks hidden backup).
			let visibleSynced = true;
			try {
				await syncVisibleLatestCopy(jsonText, appProperties, token, fetchImpl);
			} catch {
				visibleSynced = false;
			}

			const ts = now.getTime();
			await writeAuthState({ connected: true, expired: false, lastBackupAt: ts });
			return {
				ok: true,
				fileId: created?.id || '',
				keptCount,
				visibleSynced,
				lastBackupAt: ts
			};
		}, opts);
	}

	/** List up to 3 latest backups from hidden appDataFolder (with visible fallback if empty). */
	async function listBackups(opts = {}) {
		return runWithToken(async (token, fetchImpl) => {
			const hidden = await listHiddenFiles(token, fetchImpl);
			let files = hidden.slice(0, KEEP_VERSIONS);
			if (files.length === 0) {
				files = await findVisibleFallback(token, fetchImpl);
			}
			return {
				ok: true,
				items: files.map(mapFileToSummary)
			};
		}, opts);
	}

	/** Download & strictly validate a specific backup version by Drive fileId. */
	async function downloadBackup(fileId, opts = {}) {
		if (!SAFE_FILE_ID_RE.test(String(fileId || ''))) {
			return { ok: false, error: 'invalid_id' };
		}
		return runWithToken(async (token, fetchImpl) => {
			const resp = await driveFetch(
				`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`,
				{ token },
				fetchImpl
			);
			if (!resp.ok) {
				const err = new Error(`drive_http_${resp.status}`);
				err.status = resp.status;
				throw err;
			}
			const rawText = await resp.text();
			const check = typeof GC.validateBackupPayload === 'function'
				? GC.validateBackupPayload(rawText)
				: { ok: false, error: 'invalid_schema' };
			if (!check.ok) {
				return { ok: false, error: check.error || 'invalid_schema' };
			}
			return { ok: true, data: check.data };
		}, opts);
	}

	/** Disconnect local Drive authorization state without touching user data or Drive files. */
	async function disconnect() {
		const auth = await readAuthState();
		if (auth.accessToken && isChromeGetAuthTokenSupported()) {
			await removeCachedChromeToken(auth.accessToken);
		}
		await writeAuthState({ ...DEFAULT_AUTH });
		return { ok: true };
	}

	GC.DriveSync = {
		DRIVE_SCOPES,
		DRIVE_HOST_ORIGIN,
		KEEP_VERSIONS,
		PRODUCT_ID,
		HIDDEN_PREFIX,
		VISIBLE_ROOT_FOLDER_NAME,
		VISIBLE_PRODUCT_FOLDER_NAME,
		VISIBLE_FOLDER_PATH: `${VISIBLE_ROOT_FOLDER_NAME}/${VISIBLE_PRODUCT_FOLDER_NAME}`,
		VISIBLE_FILE_NAME,
		getOAuthClientId,
		getLocalStatus,
		authorizeInteractive,
		uploadBackup,
		listBackups,
		downloadBackup,
		disconnect,
		markExpired,
		parseOAuthHash
	};
})();
