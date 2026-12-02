// Unit tests for scripts/update-sponsors.js: eligibility thresholds ($10+ active
// monthly, $25+ permanent one-time), privacy filtering, deduplication, custom
// logo override safety, GraphQL pagination, and SVG rendering.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { section, t, report } = require('./harness');
const {
	MIN_MONTHLY_DOLLARS,
	MIN_ONETIME_DOLLARS,
	escapeXml,
	readLocalLogoDataUri,
	normalizeSponsorships,
	fetchSponsorshipNodes,
	renderSponsorsSvg
} = require('../scripts/update-sponsors');

function makeNode({
	login,
	name = null,
	amount = 10,
	isOneTime = false,
	isActive = true,
	privacyLevel = 'PUBLIC',
	createdAt = '2026-01-01T00:00:00Z',
	avatarUrl = 'https://avatars.githubusercontent.com/u/1?v=4'
}) {
	return {
		isActive,
		privacyLevel,
		createdAt,
		tier: {
			monthlyPriceInDollars: amount,
			isOneTime
		},
		sponsorEntity: login ? { __typename: 'User', login, name, avatarUrl } : null
	};
}

async function run() {
	section('tier eligibility & privacy guards');
	t('thresholds match $10 monthly and $25 one-time', MIN_MONTHLY_DOLLARS === 10 && MIN_ONETIME_DOLLARS === 25);

	const sample = [
		makeNode({ login: 'alice', name: 'Alice', amount: 10, isOneTime: false, isActive: true, createdAt: '2026-02-01T00:00:00Z' }),
		makeNode({ login: 'belowMonthly', amount: 9, isOneTime: false, isActive: true }),
		makeNode({ login: 'cancelledMonthly', amount: 25, isOneTime: false, isActive: false }),
		makeNode({ login: 'bob', name: 'Bob', amount: 25, isOneTime: true, isActive: false, createdAt: '2026-01-10T00:00:00Z' }),
		makeNode({ login: 'belowOneTime', amount: 24, isOneTime: true, isActive: false }),
		makeNode({ login: 'secretSponsor', amount: 100, isOneTime: false, isActive: true, privacyLevel: 'PRIVATE' }),
		makeNode({ login: 'secretOneTime', amount: 100, isOneTime: true, isActive: false, privacyLevel: 'PRIVATE' }),
		makeNode({ login: null, amount: 50, isOneTime: false, isActive: true })
	];
	const res = normalizeSponsorships(sample);
	t('includes active $10+ monthly and excludes $9 / cancelled / private',
		JSON.stringify(res.monthly.map((s) => s.login)) === '["alice"]');
	t('keeps permanent $25+ one-time even when isActive=false, excludes $24 and private',
		JSON.stringify(res.onetime.map((s) => s.login)) === '["bob"]');

	section('deduplication & deterministic sorting');
	const dupes = [
		makeNode({ login: 'Caro', amount: 25, isOneTime: true, isActive: false, createdAt: '2026-01-05T00:00:00Z' }),
		makeNode({ login: 'caro', amount: 10, isOneTime: false, isActive: true, createdAt: '2026-03-01T00:00:00Z' }),
		makeNode({ login: 'whale', amount: 50, isOneTime: false, isActive: true, createdAt: '2026-04-01T00:00:00Z' }),
		makeNode({ login: 'dan', amount: 25, isOneTime: true, isActive: false, createdAt: '2026-01-01T00:00:00Z' }),
		makeNode({ login: 'dan', amount: 50, isOneTime: true, isActive: false, createdAt: '2026-02-01T00:00:00Z' }),
		makeNode({ login: 'eva', amount: 50, isOneTime: true, isActive: false, createdAt: '2026-01-02T00:00:00Z' })
	];
	const deduped = normalizeSponsorships(dupes);
	t('monthly sponsor with prior one-time appears once under monthly',
		JSON.stringify(deduped.monthly.map((s) => s.login)) === '["whale","caro"]');
	t('multiple one-time donations dedupe to highest amount and sort deterministically',
		JSON.stringify(deduped.onetime.map((s) => `${s.login}:${s.amount}`)) === '["dan:50","eva:50"]');

	section('custom logo overrides & path traversal guard');
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-sponsors-'));
	try {
		fs.writeFileSync(path.join(tmpDir, 'acme.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>', 'utf8');
		const okUri = readLocalLogoDataUri('acme.svg', tmpDir);
		t('loads valid local logo inside logoDir as data URI', Boolean(okUri && okUri.startsWith('data:image/svg+xml;base64,')));
		t('blocks parent directory traversal (../manifest.json)', readLocalLogoDataUri('../manifest.json', tmpDir) === null);
		t('blocks nested slash paths (sub/acme.svg)', readLocalLogoDataUri('sub/acme.svg', tmpDir) === null);
		t('blocks unsupported extensions (.js)', readLocalLogoDataUri('evil.js', tmpDir) === null);

		const withOverride = normalizeSponsorships(
			[makeNode({ login: 'Acme', name: 'Acme Org', amount: 25, isOneTime: false, isActive: true })],
			{ acme: { name: 'Acme & Co <Lab>', logoFile: 'acme.svg', bg: '#ffffff' } },
			tmpDir
		);
		t('applies display name, custom logo data URI, and sanitized bg color',
			withOverride.monthly.length === 1 &&
			withOverride.monthly[0].name === 'Acme & Co <Lab>' &&
			Boolean(withOverride.monthly[0].logoDataUri) &&
			withOverride.monthly[0].logoBg === '#ffffff');

		section('SVG rendering & XML escaping');
		const emptySvg = renderSponsorsSvg({ monthly: [], onetime: [] });
		t('empty state renders valid placeholder SVG', emptySvg.startsWith('<svg ') && emptySvg.includes('Become the First Sponsor') && emptySvg.trim().endsWith('</svg>'));

		const popSvg = renderSponsorsSvg({
			monthly: withOverride.monthly,
			onetime: [{
				login: 'bob',
				name: 'Bob "Builder"',
				avatarDataUri: null,
				logoDataUri: null,
				kind: 'onetime',
				amount: 25
			}]
		});
		t('populated SVG includes both Monthly and One-Time headings',
			popSvg.includes('MONTHLY SPONSORS ($10+/MO)') && popSvg.includes('ONE-TIME BACKERS ($25+)'));
		t('XML-escapes special characters in sponsor names',
			popSvg.includes('Acme &amp; Co &lt;Lab&gt;') && popSvg.includes('Bob &quot;Builder&quot;') && !popSvg.includes('<Lab>'));
		t('escapeXml handles &, <, >, ", single quote',
			escapeXml(`a&b<c>d"e'f`) === 'a&amp;b&lt;c&gt;d&quot;e&#39;f');
	} finally {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	}

	section('GraphQL cursor pagination');
	let calls = 0;
	const paged = await fetchSponsorshipNodes('Exslr', 'dummy-token', async (_url, opts) => {
		calls += 1;
		const body = JSON.parse(opts.body);
		if (calls === 1) {
			t('page 1 sends after: null', body.variables.after === null);
			return {
				ok: true,
				json: async () => ({
					data: {
						user: {
							sponsorshipsAsMaintainer: {
								pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
								nodes: [makeNode({ login: 'p1', amount: 10 })]
							}
						}
					}
				})
			};
		}
		t('page 2 forwards cursor-1', body.variables.after === 'cursor-1');
		return {
			ok: true,
			json: async () => ({
				data: {
					user: {
						sponsorshipsAsMaintainer: {
							pageInfo: { hasNextPage: false, endCursor: null },
							nodes: [makeNode({ login: 'p2', amount: 25, isOneTime: true, isActive: false })]
						}
					}
				}
			})
		};
	});
	t('collects nodes across all pages', paged.length === 2 && calls === 2);

	section('checked-in sponsors SVG artifact');
	const svgPath = path.join(__dirname, '..', 'docs', 'assets', 'sponsors.svg');
	const diskSvg = fs.existsSync(svgPath) ? fs.readFileSync(svgPath, 'utf8') : '';
	t('docs/assets/sponsors.svg exists and is valid SVG', diskSvg.startsWith('<svg ') && diskSvg.trim().endsWith('</svg>'));

	process.exit(report('sponsors'));
}

run().catch((err) => {
	console.error(err);
	process.exit(1);
});
