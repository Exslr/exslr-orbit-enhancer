// Derives the Firefox MV3 manifest from manifest.json so Chrome and Firefox
// always ship from the same codebase and version without a separate branch.
const fs = require('fs');
const path = require('path');

const FIREFOX_GECKO_SETTINGS = Object.freeze({
	id: 'orbit-gemini@exslr.com',
	strict_min_version: '128.0',
	data_collection_permissions: {
		required: ['none']
	}
});

function buildFirefoxManifest(chromeManifest, opts = {}) {
	const out = JSON.parse(JSON.stringify(chromeManifest));
	delete out.minimum_chrome_version;
	delete out.oauth2;
	if (Array.isArray(out.optional_permissions) && out.optional_permissions.includes('identity')) {
		const perms = Array.isArray(out.permissions) ? out.permissions : [];
		if (!perms.includes('identity')) perms.push('identity');
		out.permissions = perms;
		out.optional_permissions = out.optional_permissions.filter((p) => p !== 'identity');
		if (out.optional_permissions.length === 0) delete out.optional_permissions;
	}
	const gecko = JSON.parse(JSON.stringify(FIREFOX_GECKO_SETTINGS));
	if (opts && typeof opts.geckoId === 'string' && opts.geckoId) {
		gecko.id = opts.geckoId;
	}
	out.browser_specific_settings = { gecko };
	return out;
}

if (require.main === module) {
	const root = path.join(__dirname, '..');
	const source = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
	const outPath = process.argv[2];
	const rendered = JSON.stringify(buildFirefoxManifest(source), null, 2) + '\n';
	if (outPath) {
		fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
		fs.writeFileSync(outPath, rendered, 'utf8');
	} else {
		process.stdout.write(rendered);
	}
}

module.exports = { buildFirefoxManifest, FIREFOX_GECKO_SETTINGS };
