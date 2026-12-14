// The build is the repo: what the manifest names must exist, and the version must
// agree everywhere it is written.
const fs = require('fs');
const path = require('path');
const { section, t, report } = require('./harness');

const ROOT = path.join(__dirname, '..');
const json = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const manifest = json('manifest.json');
const pkg = json('package.json');
const lock = json('package-lock.json');

section('one version');
t('manifest and package.json agree', manifest.version === pkg.version, `${manifest.version} vs ${pkg.version}`);
t('package-lock agrees, top and root package', lock.version === pkg.version && lock.packages[''].version === pkg.version);
t('lockfile is for this package', lock.name === pkg.name && lock.packages[''].name === pkg.name);
t('lockfile has the same devDependencies', JSON.stringify(lock.packages[''].devDependencies) === JSON.stringify(pkg.devDependencies));

section('every declared file exists');
const declared = [
	...manifest.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])]),
	manifest.action.default_popup,
	...Object.values(manifest.icons),
	...Object.values(manifest.action.default_icon)
];
for (const f of [...new Set(declared)]) t(f, fs.existsSync(path.join(ROOT, f)));

section('load order');
const order = manifest.content_scripts.find((c) => !c.world).js;
const before = (a, b) => order.indexOf(a) >= 0 && order.indexOf(a) < order.indexOf(b);
t('constants first', order[0] === 'src/content/constants.js');
t('i18n right after constants', order[1] === 'src/content/i18n.js');
t('tokenizer before the counter', before('src/vendor/o200k_base.js', 'src/content/conversation.js'));
t('main last', order[order.length - 1] === 'src/content/main.js');

section('i18n _locales bundles');
t('manifest declares default_locale en', manifest.default_locale === 'en');
for (const loc of ['en', 'zh_CN']) {
	const msgPath = path.join(ROOT, '_locales', loc, 'messages.json');
	const exists = fs.existsSync(msgPath);
	const msgs = exists ? JSON.parse(fs.readFileSync(msgPath, 'utf8')) : null;
	t(`_locales/${loc}/messages.json defines extName and extDescription`,
		Boolean(msgs?.extName?.message && msgs?.extDescription?.message));
}

section('firefox manifest derivation');
const { buildFirefoxManifest } = require('../scripts/firefox-manifest');
const fx = buildFirefoxManifest(manifest);
t('firefox manifest shares the exact version', fx.version === manifest.version, `${fx.version} vs ${manifest.version}`);
t('firefox manifest drops minimum_chrome_version', !('minimum_chrome_version' in fx));
t('firefox manifest sets gecko id, min version 128+, and zero data collection',
	fx.browser_specific_settings?.gecko?.id === 'orbit-gemini@exslr.com' &&
	fx.browser_specific_settings?.gecko?.strict_min_version === '128.0' &&
	JSON.stringify(fx.browser_specific_settings?.gecko?.data_collection_permissions) === '{"required":["none"]}',
	JSON.stringify(fx.browser_specific_settings));
t('firefox manifest preserves least-privilege permissions and content scripts',
	JSON.stringify(fx.permissions) === '["storage","identity"]' &&
	!('optional_permissions' in fx) &&
	!('oauth2' in fx) &&
	JSON.stringify(fx.optional_host_permissions) === '["https://gemini.google.com/*","https://www.googleapis.com/*"]' &&
	JSON.stringify(fx.content_scripts) === JSON.stringify(manifest.content_scripts));

section('grok platform packaging & dual-package builder');
const grokManifest = json('platforms/grok/manifest.json');
t('grok manifest targets grok.com only with minimal permissions',
	grokManifest.manifest_version === 3 &&
	JSON.stringify(grokManifest.permissions) === '["storage"]' &&
	JSON.stringify(grokManifest.optional_host_permissions) === '["https://grok.com/*","https://www.googleapis.com/*"]' &&
	grokManifest.content_scripts.every((c) => JSON.stringify(c.matches) === '["https://grok.com/*"]'));
for (const loc of ['en', 'zh_CN']) {
	const msgs = json(`platforms/grok/_locales/${loc}/messages.json`);
	t(`platforms/grok/_locales/${loc}/messages.json defines extName and extDescription`,
		Boolean(msgs?.extName?.message && msgs?.extDescription?.message));
}
for (const f of [
	...grokManifest.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])]),
	grokManifest.action.default_popup
]) {
	t(`grok declared asset exists: ${f}`, fs.existsSync(path.join(ROOT, f)));
}
for (const f of [...new Set([...Object.values(grokManifest.icons), ...Object.values(grokManifest.action.default_icon)])]) {
	t(`grok icon exists: ${f}`, fs.existsSync(path.join(ROOT, 'platforms/grok', f)));
}
const grokFx = buildFirefoxManifest(grokManifest, { geckoId: 'orbit-grok@exslr.com' });
t('grok firefox manifest sets distinct gecko id and zero data collection',
	grokFx.browser_specific_settings?.gecko?.id === 'orbit-grok@exslr.com' &&
	JSON.stringify(grokFx.browser_specific_settings?.gecko?.data_collection_permissions) === '{"required":["none"]}');

const { buildAll } = require('../scripts/build');
const grokFxOnly = buildAll('grok', 'firefox');
t('dual-package builder supports single platform+browser filter (grok + firefox)',
	grokFxOnly.length === 1 && grokFxOnly[0].endsWith('grok-firefox'));
const geminiCrOnly = buildAll('gemini', 'chrome');
t('dual-package builder supports single platform+browser filter (gemini + chrome)',
	geminiCrOnly.length === 1 && geminiCrOnly[0].endsWith('gemini-chrome'));
const builtDirs = buildAll('all', 'all');
t('dual-package builder outputs 4 isolated packages', builtDirs.length === 4);
for (const locPath of [
	'_locales/en/messages.json',
	'_locales/zh_CN/messages.json',
	'platforms/grok/_locales/en/messages.json',
	'platforms/grok/_locales/zh_CN/messages.json'
]) {
	const msg = JSON.parse(fs.readFileSync(path.join(ROOT, locPath), 'utf8'));
	const len = String(msg?.extDescription?.message || '').length;
	t(`${locPath} extDescription fits Chrome Web Store 132-char limit (${len}/132)`, len > 0 && len <= 132);
}

for (const zipRel of [
	`dist/exslr-orbit-gemini-enhancer-chrome-v${manifest.version}.zip`,
	`dist/exslr-orbit-gemini-enhancer-firefox-v${manifest.version}.zip`,
	`dist/exslr-orbit-grok-enhancer-chrome-v${grokManifest.version}.zip`,
	`dist/exslr-orbit-grok-enhancer-firefox-v${grokManifest.version}.zip`
]) {
	const zp = path.join(ROOT, zipRel);
	const ok = fs.existsSync(zp) && fs.statSync(zp).size > 100 && fs.readFileSync(zp).subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
	t(`zip package built in dist: ${zipRel}`, ok);
}
t('grok build excludes Gemini bridge and injects Grok platform/theme into popup',
	!fs.existsSync(path.join(ROOT, 'dist/grok-chrome/src/injected/bridge.js')) &&
	fs.existsSync(path.join(ROOT, 'dist/grok-chrome/src/platforms/grok/bridge.js')) &&
	fs.readFileSync(path.join(ROOT, 'dist/grok-chrome/src/popup/popup.html'), 'utf8').includes('../platforms/grok/platform.js') &&
	!fs.existsSync(path.join(ROOT, 'dist/gemini-chrome/src/platforms/grok/bridge.js')));

t('grok and gemini use distinct dedicated Google OAuth Client IDs',
	manifest.oauth2?.client_id === '822673589159-loa48nk7li2ifbbhtlb58or27c124ucj.apps.googleusercontent.com' &&
	grokManifest.oauth2?.client_id === '822673589159-g0ugg64qjeuinqa3jrmlrlc2ooa4fqn3.apps.googleusercontent.com');

for (const wfName of ['ci.yml', 'release.yml']) {
	const wf = fs.readFileSync(path.join(ROOT, '.github/workflows', wfName), 'utf8');
	t(`${wfName} uses scripts/build.js and exposes workflow_dispatch dropdown choices`,
		wf.includes('scripts/build.js') &&
		wf.includes('workflow_dispatch:') &&
		wf.includes('type: choice'));
}

const releaseWf = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8');
t('release.yml uses gemini-v<ver> and grok-v<ver> tag naming and strips prefixes cleanly',
	releaseWf.includes('GEMINI_TAG="gemini-v${GEMINI_VER}"') &&
	releaseWf.includes('GROK_TAG="grok-v${GROK_VER}"') &&
	releaseWf.includes('TAG#gemini-v') &&
	releaseWf.includes('TAG#grok-v'));

process.exit(report('packaging'));
