// Tests for v1.3.0 Google Drive cloud backup (dual-zone + 3-version rolling history),
// local-only status check, failure-to-expired transitions, and multi-account folder buckets.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { section, t, report } = require('./harness');

const ROOT = path.join(__dirname, '..');

function loadEnv({ hostGranted = true, ua = 'Chrome/132.0.0.0', clientId = '12345.apps.googleusercontent.com', platform = 'gemini' } = {}) {
	const store = {};
	const storage = {
		get(keys) {
			if (keys == null) return Promise.resolve({ ...store });
			const list = Array.isArray(keys) ? keys : [keys];
			const out = {};
			for (const k of list) {
				if (Object.prototype.hasOwnProperty.call(store, k)) out[k] = store[k];
			}
			return Promise.resolve(out);
		},
		set(obj) {
			Object.assign(store, obj);
			return Promise.resolve();
		},
		remove(keys) {
			for (const k of Array.isArray(keys) ? keys : [keys]) delete store[k];
			return Promise.resolve();
		}
	};

	let permsGranted = hostGranted;
	const chromeMock = {
		storage: { local: storage },
		runtime: {
			getManifest: () => ({ oauth2: { client_id: clientId } })
		},
		permissions: {
			contains: (_q, cb) => {
				if (cb) cb(permsGranted);
				return Promise.resolve(permsGranted);
			},
			request: (_q, cb) => {
				if (cb) cb(permsGranted);
				return Promise.resolve(permsGranted);
			}
		},
		identity: {
			getAuthToken: (_opts, cb) => {
				if (cb) cb('mock-token-1');
				return Promise.resolve({ token: 'mock-token-1' });
			},
			removeCachedAuthToken: (_opts, cb) => {
				if (cb) cb();
				return Promise.resolve();
			},
			getRedirectURL: (suffix) => `https://ext.chromiumapp.org/${suffix || ''}`,
			launchWebAuthFlow: (_opts, cb) => {
				const url = 'https://ext.chromiumapp.org/google-drive#access_token=web-tok-1&expires_in=3600';
				if (cb) cb(url);
				return Promise.resolve(url);
			}
		}
	};

	const ctx = {
		console,
		URL,
		URLSearchParams,
		TextEncoder,
		TextDecoder,
		AbortController: globalThis.AbortController,
		setTimeout,
		clearTimeout,
		navigator: { userAgent: ua },
		chrome: chromeMock,
		window: null,
		globalThis: null
	};
	ctx.window = ctx;
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	if (platform === 'grok') {
		vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/platforms/grok/platform.js'), 'utf8'), ctx);
	}
	vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/content/constants.js'), 'utf8'), ctx);
	vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/sync/drive-sync.js'), 'utf8'), ctx);

	return {
		GC: ctx.GeminiCounter,
		store,
		setHostGranted: (v) => { permsGranted = v; },
		chromeMock
	};
}

async function run() {
	section('multi-account folder buckets & snippet folderBindings');
	{
		const { GC } = loadEnv();
		const keyA = GC.accountBucketKey('Alice@Example.com');
		const keyB = GC.accountBucketKey('bob@example.com');
		t('accountBucketKey produces deterministic hashed keys without plaintext email',
			/^a_[a-f0-9]{12}$/.test(keyA) && keyA === GC.accountBucketKey('alice@example.com') && keyA !== keyB && !keyA.includes('alice'));
		t('accountBucketKey falls back to default when email is missing',
			GC.accountBucketKey('') === 'default' && GC.accountBucketKey(null) === 'default');

		// Legacy v1.2.0 flat folders migrate smoothly to active account A while keeping account B isolated.
		const legacyStore = {
			collapsedSection: false,
			showAll: false,
			folders: [{ id: 'fld_work', name: 'Work', pinned: true, expanded: false, createdAt: 1, chats: [] }]
		};
		const adoptedA = GC.getFoldersForBucket(legacyStore, keyA);
		t('legacy flat folders are adopted on first account access', adoptedA.folders.length === 1 && adoptedA.folders[0].id === 'fld_work');

		const savedA = GC.setFoldersForBucket(legacyStore, keyA, adoptedA);
		const emptyB = GC.getFoldersForBucket(savedA, keyB);
		t('second account starts with isolated empty folder list', emptyB.folders.length === 0);

		const savedBoth = GC.setFoldersForBucket(savedA, keyB, {
			collapsedSection: false,
			showAll: false,
			folders: [{ id: 'fld_personal', name: 'Personal', pinned: false, expanded: false, createdAt: 2, chats: [] }]
		});
		t('countTotalFolders sums across all account buckets', GC.countTotalFolders(savedBoth) === 2);
		t('account A folders stay intact after writing account B', GC.getFoldersForBucket(savedBoth, keyA).folders[0].name === 'Work');
		t('account B folders read back cleanly', GC.getFoldersForBucket(savedBoth, keyB).folders[0].name === 'Personal');

		// Per-account snippet folderBindings do not clobber sibling accounts.
		const sn = { id: 'snp_1', title: 'Review', body: 'Check {{code}}', tags: [], pinned: false, folderId: '', updatedAt: 1 };
		GC.setSnippetFolderId(sn, keyA, 'fld_work');
		GC.setSnippetFolderId(sn, keyB, 'fld_personal');
		t('snippet binds independently per account',
			GC.getSnippetFolderId(sn, keyA) === 'fld_work' && GC.getSnippetFolderId(sn, keyB) === 'fld_personal');
		GC.setSnippetFolderId(sn, keyB, '');
		t('clearing account B binding preserves account A binding',
			GC.getSnippetFolderId(sn, keyA) === 'fld_work' && GC.getSnippetFolderId(sn, keyB) === '');

		// Backup validation accepts both v1 (v1.2.0) and v2 (v1.3.0) schemas.
		const v2Payload = JSON.stringify({
			schema: GC.BACKUP_SCHEMA,
			version: 2,
			settings: GC.SETTINGS_DEFAULTS,
			folders: savedBoth,
			snippets: { items: [sn] }
		});
		const check = GC.validateBackupPayload(v2Payload);
		t('validateBackupPayload accepts v2 multi-account backups and preserves folderBindings',
			check.ok && GC.countTotalFolders(check.data.folders) === 2 && check.data.snippets.items[0].folderBindings[keyA] === 'fld_work');
	}

	section('DriveSync local-only status check (Step 1 only)');
	{
		const { GC, store, setHostGranted } = loadEnv({ hostGranted: true });
		const s0 = await GC.DriveSync.getLocalStatus();
		t('disconnected by default when never connected', s0.state === 'disconnected');

		store[GC.DRIVE_AUTH_KEY] = { connected: true, expired: false, accessToken: 't', expiresAt: 1, lastBackupAt: 1700000000000 };
		const s1 = await GC.DriveSync.getLocalStatus();
		t('connected when local flag & host permission present (does not check token expiry)',
			s1.state === 'connected' && s1.lastBackupAt === 1700000000000);

		store[GC.DRIVE_AUTH_KEY].expired = true;
		const s2 = await GC.DriveSync.getLocalStatus();
		t('returns expired (yellow state) when expired flag is set', s2.state === 'expired');

		setHostGranted(false);
		const s3 = await GC.DriveSync.getLocalStatus();
		t('resets to disconnected when user revokes googleapis host permission', s3.state === 'disconnected');
	}

	section('DriveSync dual-zone upload & 3-version rolling history');
	{
		const { GC, store } = loadEnv({ hostGranted: true });
		store[GC.DRIVE_AUTH_KEY] = { connected: true, expired: false, accessToken: 'tok-live', expiresAt: Date.now() + 3600_000, lastBackupAt: 0 };

		const deletedIds = [];
		const uploadedCalls = [];
		const hiddenFiles = [
			{ id: 'hidden_new_0004', name: 'exslr-orbit-backup-20261204-173000.json', createdTime: '2026-12-04T17:30:00Z', appProperties: { folderCount: '2', snippetCount: '1' } },
			{ id: 'hidden_old_0003', name: 'exslr-orbit-backup-20261203-100000.json', createdTime: '2026-12-03T10:00:00Z', appProperties: { folderCount: '1', snippetCount: '1' } },
			{ id: 'hidden_old_0002', name: 'exslr-orbit-backup-20261202-100000.json', createdTime: '2026-12-02T10:00:00Z', appProperties: { folderCount: '1', snippetCount: '0' } },
			{ id: 'hidden_old_0001', name: 'exslr-orbit-backup-20261201-100000.json', createdTime: '2026-12-01T10:00:00Z', appProperties: { folderCount: '0', snippetCount: '0' } }
		];

		const mockFetch = async (url, init = {}) => {
			const method = init.method || 'GET';
			if (method === 'POST' && url.includes('/upload/drive/v3/files')) {
				uploadedCalls.push({ method, url, body: init.body });
				return { ok: true, status: 200, json: async () => ({ id: 'hidden_new_0004', name: 'exslr-orbit-backup-20261204-173000.json' }) };
			}
			if (method === 'PATCH' && url.includes('/upload/drive/v3/files/visible_file_01')) {
				uploadedCalls.push({ method, url, body: init.body });
				return { ok: true, status: 200, json: async () => ({ id: 'visible_file_01' }) };
			}
			if (method === 'GET' && url.includes('spaces=appDataFolder')) {
				return { ok: true, status: 200, json: async () => ({ files: hiddenFiles }) };
			}
			if (method === 'GET' && url.includes('mimeType') && url.includes('Exslr+Orbit')) {
				return { ok: true, status: 200, json: async () => ({ files: [{ id: 'visible_root_01', name: 'Exslr Orbit' }] }) };
			}
			if (method === 'GET' && url.includes('mimeType') && url.includes('Gemini')) {
				return { ok: true, status: 200, json: async () => ({ files: [{ id: 'visible_gemini_01', name: 'Gemini' }] }) };
			}
			if (method === 'GET' && url.includes('exslr-orbit-latest.json') && url.includes('visible_gemini_01')) {
				return {
					ok: true,
					status: 200,
					json: async () => ({ files: [{ id: 'visible_file_01', name: 'exslr-orbit-latest.json' }, { id: 'visible_dup_02', name: 'exslr-orbit-latest.json' }] })
				};
			}
			if (method === 'DELETE') {
				deletedIds.push(url.split('/').pop());
				return { ok: true, status: 204, json: async () => ({}) };
			}
			return { ok: false, status: 500, json: async () => ({}) };
		};

		const payload = {
			schema: GC.BACKUP_SCHEMA,
			version: 2,
			exportedAt: '2026-12-04T17:30:00.000Z',
			settings: GC.SETTINGS_DEFAULTS,
			folders: { collapsedSection: false, showAll: false, folders: [{ id: 'f1', name: 'Work', pinned: false, expanded: false, createdAt: 1, chats: [] }] },
			snippets: { items: [{ id: 's1', title: 'T1', body: 'Hello', tags: [], pinned: false, folderId: '', updatedAt: 1 }] }
		};

		const res = await GC.DriveSync.uploadBackup(payload, { fetchImpl: mockFetch, now: new Date('2026-12-04T17:30:00Z') });
		t('uploadBackup succeeds and keeps 3 hidden versions', res.ok && res.keptCount === 3 && res.visibleSynced === true);
		t('rotates out 4th oldest hidden backup and deduplicates visible latest copy',
			deletedIds.includes('hidden_old_0001') && deletedIds.includes('visible_dup_02') && !deletedIds.includes('hidden_old_0002'));
		t('updates visible Exslr Orbit/Gemini/exslr-orbit-latest.json via PATCH',
			uploadedCalls.some((c) => c.method === 'PATCH' && c.url.includes('visible_file_01')));

		// List backups returns max 3 versions with counts.
		const listed = await GC.DriveSync.listBackups({ fetchImpl: mockFetch });
		t('listBackups returns latest 3 versions with metadata counts',
			listed.ok && listed.items.length === 3 && listed.items[0].id === 'hidden_new_0004' && listed.items[0].folderCount === 2);

		// Download & validate selected backup version.
		const dlFetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(payload) });
		const dl = await GC.DriveSync.downloadBackup('hidden_old_0003', { fetchImpl: dlFetch });
		t('downloadBackup fetches and validates backup payload', dl.ok && dl.data.folders.folders[0].name === 'Work');
	}

	section('failure transitions status to expired (yellow) & disconnect');
	{
		const { GC, store } = loadEnv({ hostGranted: true });
		store[GC.DRIVE_AUTH_KEY] = { connected: true, expired: false, accessToken: 'tok-bad', expiresAt: Date.now() + 3600_000, lastBackupAt: 123 };

		const failingFetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
		const upFail = await GC.DriveSync.uploadBackup({
			schema: GC.BACKUP_SCHEMA,
			version: 2,
			settings: GC.SETTINGS_DEFAULTS,
			folders: { collapsedSection: false, showAll: false, folders: [] },
			snippets: { items: [] }
		}, { fetchImpl: failingFetch, tokenOverride: 'tok-bad' });
		const stAfterFail = await GC.DriveSync.getLocalStatus();
		t('failed upload marks local status as expired (yellow)', !upFail.ok && stAfterFail.state === 'expired');

		store[GC.DRIVE_AUTH_KEY].expired = false;
		const dlFail = await GC.DriveSync.downloadBackup('hidden_old_0003', { fetchImpl: failingFetch, tokenOverride: 'tok-bad' });
		const stAfterDlFail = await GC.DriveSync.getLocalStatus();
		t('failed download marks local status as expired (yellow)', !dlFail.ok && stAfterDlFail.state === 'expired');

		await GC.DriveSync.disconnect();
		const stAfterDisc = await GC.DriveSync.getLocalStatus();
		t('disconnect resets status back to disconnected (no badge)', stAfterDisc.state === 'disconnected');
	}

	section('OAuth web-flow fallback & Firefox client ID fallback');
	{
		const { GC, store, chromeMock } = loadEnv({ hostGranted: true });
		chromeMock.identity.getAuthToken = (_opts, cb) => {
			if (cb) cb('');
			return Promise.resolve('');
		};
		let seenRedirect = '';
		chromeMock.identity.launchWebAuthFlow = (opts, cb) => {
			seenRedirect = new URL(opts.url).searchParams.get('redirect_uri') || '';
			const url = `${seenRedirect}#access_token=web-fallback-tok&expires_in=3600`;
			if (cb) cb(url);
			return Promise.resolve(url);
		};
		const res = await GC.DriveSync.authorizeInteractive();
		t('Chrome falls back to launchWebAuthFlow when getAuthToken rejects Web Application Client ID',
			res.ok && store[GC.DRIVE_AUTH_KEY].authMethod === 'web' && seenRedirect === 'https://ext.chromiumapp.org/');

		// Firefox manifest has no oauth2 key and falls back to bundled Client ID.
		const ff = loadEnv({ hostGranted: true, ua: 'Firefox/134.0' });
		ff.chromeMock.runtime.getManifest = () => ({ manifest_version: 3 });
		let ffClientId = '';
		ff.chromeMock.identity.launchWebAuthFlow = (opts, cb) => {
			ffClientId = new URL(opts.url).searchParams.get('client_id') || '';
			const url = 'https://ext.allizom.org/#access_token=ff-tok&expires_in=3600';
			if (cb) cb(url);
			return Promise.resolve(url);
		};
		const ffRes = await ff.GC.DriveSync.authorizeInteractive();
		t('Firefox uses bundled OAuth Client ID when manifest omits oauth2',
			ffRes.ok && ffClientId.endsWith('.apps.googleusercontent.com'));

		// Firefox Grok build uses platform-specific oauthClientId when manifest omits oauth2.
		ff.GC.PLATFORM = { oauthClientId: '822673589159-g0ugg64qjeuinqa3jrmlrlc2ooa4fqn3.apps.googleusercontent.com' };
		t('Firefox prefers GC.PLATFORM.oauthClientId when set',
			ff.GC.DriveSync.getOAuthClientId() === '822673589159-g0ugg64qjeuinqa3jrmlrlc2ooa4fqn3.apps.googleusercontent.com');
	}

	section('Grok and Gemini Drive backups are strictly isolated');
	{
		const gem = loadEnv({ hostGranted: true, platform: 'gemini' });
		const grk = loadEnv({ hostGranted: true, platform: 'grok' });
		t('Grok and Gemini use non-overlapping hidden appDataFolder prefixes',
			gem.GC.DriveSync.HIDDEN_PREFIX === 'exslr-orbit-backup-' &&
			grk.GC.DriveSync.HIDDEN_PREFIX === 'exslr-orbit-grok-backup-' &&
			!grk.GC.DriveSync.HIDDEN_PREFIX.includes(gem.GC.DriveSync.HIDDEN_PREFIX));

		grk.store[grk.GC.DRIVE_AUTH_KEY] = { connected: true, expired: false, accessToken: 'tok-grok', expiresAt: Date.now() + 3600_000, lastBackupAt: 0 };

		// Shared appDataFolder contains both Gemini and Grok hidden files; Grok must only see & rotate its own.
		const mixedHidden = [
			{ id: 'grok_hid_0004', name: 'exslr-orbit-grok-backup-20261211-020000.json', createdTime: '2026-12-11T02:00:00Z', appProperties: { folderCount: '1', snippetCount: '2' } },
			{ id: 'gem_hid_0009', name: 'exslr-orbit-backup-20261210-180000.json', createdTime: '2026-12-10T18:00:00Z', appProperties: { folderCount: '9', snippetCount: '9' } },
			{ id: 'grok_hid_0003', name: 'exslr-orbit-grok-backup-20261210-120000.json', createdTime: '2026-12-10T12:00:00Z', appProperties: { folderCount: '1', snippetCount: '1' } },
			{ id: 'grok_hid_0002', name: 'exslr-orbit-grok-backup-20261209-120000.json', createdTime: '2026-12-09T12:00:00Z', appProperties: { folderCount: '1', snippetCount: '0' } },
			{ id: 'grok_hid_0001', name: 'exslr-orbit-grok-backup-20261208-120000.json', createdTime: '2026-12-08T12:00:00Z', appProperties: { folderCount: '0', snippetCount: '0' } }
		];
		const deletedInGrok = [];
		const uploadedBodies = [];
		let queriedPrefix = '';

		const grokFetch = async (url, init = {}) => {
			const method = init.method || 'GET';
			if (method === 'POST' && url.includes('/upload/drive/v3/files')) {
				uploadedBodies.push(String(init.body || ''));
				return { ok: true, status: 200, json: async () => ({ id: 'grok_hid_0004', name: 'exslr-orbit-grok-backup-20261211-020000.json' }) };
			}
			if (method === 'GET' && url.includes('spaces=appDataFolder')) {
				queriedPrefix = decodeURIComponent(url);
				return { ok: true, status: 200, json: async () => ({ files: mixedHidden }) };
			}
			if (method === 'GET' && url.includes('mimeType') && url.includes('Exslr+Orbit')) {
				return { ok: true, status: 200, json: async () => ({ files: [{ id: 'visible_root_01', name: 'Exslr Orbit' }] }) };
			}
			if (method === 'GET' && url.includes('mimeType') && url.includes('Grok')) {
				return { ok: true, status: 200, json: async () => ({ files: [{ id: 'visible_grok_01', name: 'Grok' }] }) };
			}
			if (method === 'GET' && url.includes('exslr-orbit-latest.json') && url.includes('visible_grok_01')) {
				return { ok: true, status: 200, json: async () => ({ files: [] }) };
			}
			if (method === 'DELETE') {
				deletedInGrok.push(url.split('/').pop());
				return { ok: true, status: 204, json: async () => ({}) };
			}
			return { ok: false, status: 500, json: async () => ({}) };
		};

		const grokPayload = {
			schema: grk.GC.BACKUP_SCHEMA,
			version: 2,
			settings: grk.GC.SETTINGS_DEFAULTS,
			folders: { collapsedSection: false, showAll: false, folders: [] },
			snippets: { items: [] }
		};
		const grokUp = await grk.GC.DriveSync.uploadBackup(grokPayload, { fetchImpl: grokFetch, now: new Date('2026-12-11T02:00:00Z') });
		t('Grok upload writes exslr-orbit-grok-backup-* with orbitProduct=grok',
			grokUp.ok &&
			uploadedBodies.some((b) => b.includes('exslr-orbit-grok-backup-') && b.includes('"orbitProduct":"grok"')));
		t('Grok rotation deletes only oldest Grok snapshot and never touches Gemini snapshots',
			deletedInGrok.includes('grok_hid_0001') && !deletedInGrok.includes('gem_hid_0009'));

		const grokList = await grk.GC.DriveSync.listBackups({ fetchImpl: grokFetch });
		t('Grok listBackups queries Grok prefix and excludes Gemini backups',
			grokList.ok &&
			queriedPrefix.includes('exslr-orbit-grok-backup-') &&
			grokList.items.length === 3 &&
			grokList.items.every((item) => item.id.startsWith('grok_hid_')));

		// Visible fallback returns empty when only Exslr Orbit/Gemini exists (never reads Gemini's visible file).
		const onlyGeminiVisibleFetch = async (url) => {
			if (url.includes('spaces=appDataFolder')) return { ok: true, status: 200, json: async () => ({ files: [] }) };
			if (url.includes('mimeType') && url.includes('Exslr+Orbit')) {
				return { ok: true, status: 200, json: async () => ({ files: [{ id: 'visible_root_01', name: 'Exslr Orbit' }] }) };
			}
			if (url.includes('mimeType') && url.includes('Grok')) {
				return { ok: true, status: 200, json: async () => ({ files: [] }) };
			}
			return { ok: false, status: 500, json: async () => ({}) };
		};
		const emptyFallback = await grk.GC.DriveSync.listBackups({ fetchImpl: onlyGeminiVisibleFetch });
		t('Grok visible fallback returns empty when Exslr Orbit/Grok does not exist yet',
			emptyFallback.ok && emptyFallback.items.length === 0);
	}

	process.exit(report('drive'));
}

run();
