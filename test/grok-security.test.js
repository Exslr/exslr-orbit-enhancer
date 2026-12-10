// Security guards for the built Grok package (`dist/grok-chrome`).
const fs = require('fs');
const path = require('path');
const { section, t, report } = require('./harness');
const { buildTarget } = require('../scripts/build');

const builtDir = buildTarget('grok', 'chrome');
const read = (p) => fs.readFileSync(path.join(builtDir, p), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

const popupScripts = [...read('src/popup/popup.html').matchAll(/<script src="([^"]+)"/g)]
	.map((m) => path.posix.join('src/popup', m[1]));
const syncScripts = [...read('src/sync/drive-auth.html').matchAll(/<script src="([^"]+)"/g)]
	.map((m) => path.posix.join('src/sync', m[1]));
const SHIPPED = [...new Set([...manifest.content_scripts.flatMap((c) => c.js), ...popupScripts, ...syncScripts])]
	.filter((f) => !f.startsWith('src/vendor/'));
const CONTENT_SHIPPED = [...new Set(manifest.content_scripts.flatMap((c) => c.js))]
	.filter((f) => !f.startsWith('src/vendor/'));
const code = SHIPPED.map(read).join('\n');
const contentCode = CONTENT_SHIPPED.map(read).join('\n');

section('grok no code execution primitives');
t('no eval', !/\beval\s*\(/.test(code));
t('no new Function', !/new\s+Function\s*\(/.test(code));
t('no innerHTML / outerHTML / insertAdjacentHTML', !/(inner|outer)HTML|insertAdjacentHTML/.test(code));
t('no document.write', !/document\.write/.test(code));

section('grok least privilege & site isolation');
t('storage is the only install-time permission', JSON.stringify(manifest.permissions) === '["storage"]');
t('optional_permissions is identity only', JSON.stringify(manifest.optional_permissions) === '["identity"]');
t('optional host access is grok.com and www.googleapis.com only',
	JSON.stringify(manifest.optional_host_permissions) === '["https://grok.com/*","https://www.googleapis.com/*"]');
t('content scripts run on grok.com only',
	manifest.content_scripts.every((c) => JSON.stringify(c.matches) === '["https://grok.com/*"]'));
t('no Gemini bridge shipped inside grok build', !fs.existsSync(path.join(builtDir, 'src/injected/bridge.js')));

section('grok bridge channel & ids');
const bridge = read('src/platforms/grok/bridge.js');
const client = read('src/platforms/grok/bridge-client.js');
t('bridge never posts to "*"', !/postMessage\([^)]*,\s*['"]\*['"]/.test(bridge) && !/postMessage\([^)]*,\s*['"]\*['"]/.test(client));
t('bridge only accepts same-window same-origin messages',
	bridge.includes('event.source !== window || event.origin !== TARGET_ORIGIN'));
t('client checks grok.com sender origin',
	client.includes("ORIGIN = 'https://grok.com'") && client.includes('event.origin !== ORIGIN'));
const uuidRe = new RegExp(bridge.match(/UUID_RE = \/(.+?)\/i;/)[1], 'i');
t('UUID_RE accepts valid UUID and rejects traversal',
	uuidRe.test('11111111-2222-3333-4444-555555555555') && !uuidRe.test('../etc/passwd') && !uuidRe.test('not-a-uuid'));

section('grok host allowlist & zero telemetry');
const hosts = [...code.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]);
const allowed = new Set([
	'grok.com',
	'gemini.google.com', // only as inert default string in shared popup.js / constants fallback, never matched in grok manifest
	'github.com',
	'orbit.exslr.com',
	'www.w3.org',
	'chromewebstore.google.com',
	'microsoftedge.microsoft.com',
	'addons.mozilla.org',
	'www.googleapis.com',
	'accounts.google.com'
]);
t('only expected hosts appear: ' + [...new Set(hosts)].join(', '), hosts.every((h) => allowed.has(h)));
const grokContentHosts = [...contentCode.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]);
const grokContentAllowed = new Set([
	'grok.com',
	'github.com',
	'orbit.exslr.com',
	'www.w3.org',
	'chromewebstore.google.com',
	'microsoftedge.microsoft.com',
	'addons.mozilla.org'
]);
t('grok content scripts never call Drive or Gemini endpoints',
	grokContentHosts.every((h) => grokContentAllowed.has(h)));
t('no analytics or telemetry', !/analytics|telemetry|sentry|mixpanel|segment\.io/i.test(code));

process.exit(report('grok-security'));
