// Dual-package builder for Exslr Orbit monorepo.
// Produces completely isolated, least-privilege Chrome/Edge and Firefox builds
// under dist/<platform>-<browser>/ without bundling cross-platform scripts.
const fs = require('fs');
const path = require('path');
const { buildFirefoxManifest } = require('./firefox-manifest');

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
		console.log(`built ${path.relative(ROOT, dir)}`);
	}
}

module.exports = { buildTarget, buildAll, PLATFORM_SPECS };
