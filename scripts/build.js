// Dual-package builder for Exslr Orbit monorepo.
// Produces completely isolated, least-privilege Chrome/Edge and Firefox builds
// under dist/<platform>-<browser>/ without bundling cross-platform scripts.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { buildFirefoxManifest } = require('./firefox-manifest');

const CRC32_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let i = 0; i < 256; i++) {
		let c = i;
		for (let k = 0; k < 8; k++) {
			c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
		}
		table[i] = c >>> 0;
	}
	return table;
})();

function crc32(buf) {
	let crc = 0xffffffff;
	for (let i = 0; i < buf.length; i++) {
		crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function collectFilesSorted(dir, relPrefix = '') {
	const out = [];
	const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
	for (const entry of entries) {
		const full = path.join(dir, entry.name);
		const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			out.push(...collectFilesSorted(full, rel));
		} else if (entry.isFile()) {
			out.push({ full, rel });
		}
	}
	return out;
}

function writeZipFromDir(sourceDir, zipPath) {
	const files = collectFilesSorted(sourceDir);
	const localParts = [];
	const centralParts = [];
	let offset = 0;

	for (const file of files) {
		const raw = fs.readFileSync(file.full);
		const deflated = zlib.deflateRawSync(raw, { level: 9 });
		const useDeflate = deflated.length < raw.length;
		const payload = useDeflate ? deflated : raw;
		const method = useDeflate ? 8 : 0;
		const crc = crc32(raw);
		const nameBuf = Buffer.from(file.rel, 'utf8');

		const localHeader = Buffer.alloc(30);
		localHeader.writeUInt32LE(0x04034b50, 0);
		localHeader.writeUInt16LE(20, 4);
		localHeader.writeUInt16LE(0x0800, 6);
		localHeader.writeUInt16LE(method, 8);
		localHeader.writeUInt16LE(0, 10);
		localHeader.writeUInt16LE(0x5421, 12);
		localHeader.writeUInt32LE(crc, 14);
		localHeader.writeUInt32LE(payload.length, 18);
		localHeader.writeUInt32LE(raw.length, 22);
		localHeader.writeUInt16LE(nameBuf.length, 26);
		localHeader.writeUInt16LE(0, 28);

		localParts.push(localHeader, nameBuf, payload);

		const centralHeader = Buffer.alloc(46);
		centralHeader.writeUInt32LE(0x02014b50, 0);
		centralHeader.writeUInt16LE(20, 4);
		centralHeader.writeUInt16LE(20, 6);
		centralHeader.writeUInt16LE(0x0800, 8);
		centralHeader.writeUInt16LE(method, 10);
		centralHeader.writeUInt16LE(0, 12);
		centralHeader.writeUInt16LE(0x5421, 14);
		centralHeader.writeUInt32LE(crc, 16);
		centralHeader.writeUInt32LE(payload.length, 20);
		centralHeader.writeUInt32LE(raw.length, 24);
		centralHeader.writeUInt16LE(nameBuf.length, 28);
		centralHeader.writeUInt16LE(0, 30);
		centralHeader.writeUInt16LE(0, 32);
		centralHeader.writeUInt16LE(0, 34);
		centralHeader.writeUInt16LE(0, 36);
		centralHeader.writeUInt32LE(0, 38);
		centralHeader.writeUInt32LE(offset, 42);

		centralParts.push(centralHeader, nameBuf);
		offset += localHeader.length + nameBuf.length + payload.length;
	}

	const centralDir = Buffer.concat(centralParts);
	const eocd = Buffer.alloc(22);
	eocd.writeUInt32LE(0x06054b50, 0);
	eocd.writeUInt16LE(0, 4);
	eocd.writeUInt16LE(0, 6);
	eocd.writeUInt16LE(files.length, 8);
	eocd.writeUInt16LE(files.length, 10);
	eocd.writeUInt32LE(centralDir.length, 12);
	eocd.writeUInt32LE(offset, 16);
	eocd.writeUInt16LE(0, 20);

	fs.mkdirSync(path.dirname(zipPath), { recursive: true });
	fs.writeFileSync(zipPath, Buffer.concat([...localParts, centralDir, eocd]));
	return zipPath;
}

function zipNameFor(platformId, browserTarget, version) {
	return platformId === 'gemini'
		? `exslr-orbit-${browserTarget}-v${version}.zip`
		: `exslr-orbit-${platformId}-${browserTarget}-v${version}.zip`;
}

const ROOT = path.join(__dirname, '..');

const PLATFORM_SPECS = {
	gemini: {
		id: 'gemini',
		geckoId: 'orbit@exslr.com',
		manifestPath: 'manifest.json',
		localesDir: '_locales',
		iconsDir: 'icons',
		excludedSrcPrefixes: ['platforms/grok']
	},
	grok: {
		id: 'grok',
		geckoId: 'orbit-grok@exslr.com',
		manifestPath: 'platforms/grok/manifest.json',
		localesDir: 'platforms/grok/_locales',
		iconsDir: 'platforms/grok/icons',
		excludedSrcPrefixes: [
			'injected/bridge.js',
			'content/bridge-client.js',
			'content/conversation.js',
			'content/folders.js',
			'content/main.js'
		],
		patchHtml(relPath, html) {
			if (relPath === 'src/popup/popup.html') {
				let out = html.replace(
					'<link rel="stylesheet" href="popup.css" />',
					'<link rel="stylesheet" href="popup.css" />\n\t<link rel="stylesheet" href="../platforms/grok/theme.css" />'
				);
				out = out.replace(
					'<script src="../content/constants.js"></script>',
					'<script src="../platforms/grok/platform.js"></script>\n\t<script src="../content/constants.js"></script>'
				);
				out = out.replace(
					'<title>Exslr Orbit - Enhancer for Gemini</title>',
					'<title>Exslr Orbit - Enhancer for Grok</title>'
				);
				out = out.replace(
					'data-i18n="brandSub">Enhancer for Gemini</span>',
					'data-i18n="brandSub">Enhancer for Grok</span>'
				);
				return out;
			}
			if (relPath === 'src/sync/drive-auth.html') {
				return html.replace(
					'<script src="../content/constants.js"></script>',
					'<script src="../platforms/grok/platform.js"></script>\n\t<script src="../content/constants.js"></script>'
				);
			}
			return html;
		}
	}
};

function copyFilteredSrc(srcRoot, dstRoot, excludedPrefixes, patchHtml, relBase = 'src') {
	fs.mkdirSync(dstRoot, { recursive: true });
	for (const entry of fs.readdirSync(srcRoot, { withFileTypes: true })) {
		const relFromSrc = relBase === 'src' ? entry.name : `${relBase.slice(4)}/${entry.name}`;
		if (excludedPrefixes.some((p) => relFromSrc === p || relFromSrc.startsWith(`${p}/`))) {
			continue;
		}
		const srcPath = path.join(srcRoot, entry.name);
		const dstPath = path.join(dstRoot, entry.name);
		if (entry.isDirectory()) {
			copyFilteredSrc(srcPath, dstPath, excludedPrefixes, patchHtml, `${relBase}/${entry.name}`);
		} else if (patchHtml && entry.name.endsWith('.html')) {
			const raw = fs.readFileSync(srcPath, 'utf8');
			fs.writeFileSync(dstPath, patchHtml(`${relBase}/${entry.name}`, raw), 'utf8');
		} else {
			fs.copyFileSync(srcPath, dstPath);
		}
	}
}

function copyDir(src, dst) {
	fs.mkdirSync(dst, { recursive: true });
	for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
		const s = path.join(src, entry.name);
		const d = path.join(dst, entry.name);
		if (entry.isDirectory()) copyDir(s, d);
		else fs.copyFileSync(s, d);
	}
}

function validateBuiltPackage(outDir, manifest) {
	const files = [
		...(manifest.content_scripts || []).flatMap((c) => [...(c.js || []), ...(c.css || [])]),
		manifest.action?.default_popup,
		...Object.values(manifest.icons || {}),
		...Object.values(manifest.action?.default_icon || {})
	].filter(Boolean);
	for (const f of [...new Set(files)]) {
		if (!fs.existsSync(path.join(outDir, f))) {
			throw new Error(`Missing declared file in ${outDir}: ${f}`);
		}
	}
}

function buildTarget(platformId, browserTarget) {
	const spec = PLATFORM_SPECS[platformId];
	if (!spec) throw new Error(`Unknown platform: ${platformId}`);
	const outDir = path.join(ROOT, 'dist', `${platformId}-${browserTarget}`);
	fs.rmSync(outDir, { recursive: true, force: true });
	fs.mkdirSync(outDir, { recursive: true });

	copyFilteredSrc(
		path.join(ROOT, 'src'),
		path.join(outDir, 'src'),
		spec.excludedSrcPrefixes,
		spec.patchHtml
	);
	copyDir(path.join(ROOT, spec.localesDir), path.join(outDir, '_locales'));
	copyDir(path.join(ROOT, spec.iconsDir), path.join(outDir, 'icons'));

	for (const docFile of ['LICENSE', 'README.md', 'README.zh-CN.md', 'PRIVACY.md', 'THIRD_PARTY_NOTICES.md']) {
		const p = path.join(ROOT, docFile);
		if (fs.existsSync(p)) fs.copyFileSync(p, path.join(outDir, docFile));
	}

	const chromeManifest = JSON.parse(fs.readFileSync(path.join(ROOT, spec.manifestPath), 'utf8'));
	const outManifest = browserTarget === 'firefox'
		? buildFirefoxManifest(chromeManifest, { geckoId: spec.geckoId })
		: chromeManifest;
	fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(outManifest, null, 2) + '\n', 'utf8');
	validateBuiltPackage(outDir, outManifest);
	const zipPath = path.join(ROOT, 'dist', zipNameFor(platformId, browserTarget, outManifest.version));
	writeZipFromDir(outDir, zipPath);
	return outDir;
}

function buildAll(scope = 'all', browser = 'all') {
	const validScopes = ['all', 'gemini', 'grok'];
	const validBrowsers = ['all', 'chrome', 'firefox'];
	if (!validScopes.includes(scope)) {
		throw new Error(`Unknown platform scope "${scope}". Expected one of: ${validScopes.join(', ')}`);
	}
	if (!validBrowsers.includes(browser)) {
		throw new Error(`Unknown browser target "${browser}". Expected one of: ${validBrowsers.join(', ')}`);
	}
	const targets = scope === 'all' ? ['gemini', 'grok'] : [scope];
	const browsers = browser === 'all' ? ['chrome', 'firefox'] : [browser];
	const built = [];
	for (const plat of targets) {
		for (const br of browsers) {
			built.push(buildTarget(plat, br));
		}
	}
	return built;
}

if (require.main === module) {
	const platformArg = (process.argv[2] || 'all').toLowerCase();
	const browserArg = (process.argv[3] || 'all').toLowerCase();
	const built = buildAll(platformArg, browserArg);
	for (const dir of built) {
		const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
		const base = path.basename(dir);
		const [plat, br] = base.split('-');
		const zipRel = path.join('dist', zipNameFor(plat, br, m.version));
		console.log(`built ${path.relative(ROOT, dir)} (+ ${zipRel})`);
	}
}

module.exports = { buildTarget, buildAll, writeZipFromDir, zipNameFor, PLATFORM_SPECS };
