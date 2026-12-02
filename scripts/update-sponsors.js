// Zero-dependency GitHub Sponsors wall generator for README.md & README.zh-CN.md.
// Queries GitHub's GraphQL API (sponsorshipsAsMaintainer) with a read:user PAT,
// filters strictly to public active monthly ($10+) and permanent one-time ($25+)
// tiers, inlines avatars/custom logos as Base64 data URIs, and renders an
// adaptive light/dark SVG to docs/assets/sponsors.svg.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEFAULT_OUT = path.join(ROOT, 'docs', 'assets', 'sponsors.svg');
const DEFAULT_OVERRIDES = path.join(ROOT, 'docs', 'sponsors.overrides.json');
const DEFAULT_LOGO_DIR = path.join(ROOT, 'docs', 'assets', 'sponsors');

const MIN_MONTHLY_DOLLARS = 10;
const MIN_ONETIME_DOLLARS = 25;
const MAX_GRAPHQL_PAGES = 20;
const SVG_WIDTH = 840;

const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';
const SPONSORSHIPS_QUERY = `
query($login: String!, $after: String) {
  user(login: $login) {
    sponsorshipsAsMaintainer(first: 100, after: $after, activeOnly: false, includePrivate: false) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        isActive
        privacyLevel
        createdAt
        tier {
          monthlyPriceInDollars
          isOneTime
        }
        sponsorEntity {
          __typename
          ... on User {
            login
            name
            avatarUrl(size: 128)
          }
          ... on Organization {
            login
            name
            avatarUrl(size: 128)
          }
        }
      }
    }
  }
}
`;

const ALLOWED_AVATAR_HOSTS = new Set([
	'avatars.githubusercontent.com',
	'github.com'
]);

const MIME_BY_EXT = Object.freeze({
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.webp': 'image/webp'
});

function escapeXml(str) {
	return String(str ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function truncateLabel(str, maxChars) {
	const text = String(str ?? '').trim();
	if (text.length <= maxChars) return text;
	return text.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '\u2026';
}

function sanitizeColor(color) {
	if (typeof color !== 'string') return null;
	const trimmed = color.trim();
	if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
	return null;
}

function loadOverrides(overridesPath = DEFAULT_OVERRIDES) {
	if (!fs.existsSync(overridesPath)) return {};
	const parsed = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));
	const raw = parsed && typeof parsed.overrides === 'object' && parsed.overrides !== null ? parsed.overrides : {};
	const normalized = {};
	for (const [key, val] of Object.entries(raw)) {
		if (!val || typeof val !== 'object') continue;
		normalized[key.toLowerCase()] = val;
	}
	return normalized;
}

function readLocalLogoDataUri(logoFile, logoDir = DEFAULT_LOGO_DIR) {
	if (typeof logoFile !== 'string' || !logoFile.trim()) return null;
	const clean = logoFile.trim();
	// Reject any path separator or traversal segment; logos live flat inside docs/assets/sponsors/.
	if (clean.includes('/') || clean.includes('\\') || clean.includes('..') || path.basename(clean) !== clean) {
		return null;
	}
	const ext = path.extname(clean).toLowerCase();
	const mime = MIME_BY_EXT[ext];
	if (!mime) return null;
	const resolvedDir = path.resolve(logoDir);
	const fullPath = path.resolve(resolvedDir, clean);
	if (!fullPath.startsWith(resolvedDir + path.sep)) return null;
	if (!fs.existsSync(fullPath)) return null;
	const bytes = fs.readFileSync(fullPath);
	return `data:${mime};base64,${bytes.toString('base64')}`;
}

function normalizeSponsorships(nodes, overrides = {}, logoDir = DEFAULT_LOGO_DIR) {
	const byLogin = new Map();

	for (const node of Array.isArray(nodes) ? nodes : []) {
		if (!node || node.privacyLevel !== 'PUBLIC') continue;
		const entity = node.sponsorEntity;
		const tier = node.tier;
		if (!entity || !entity.login || !tier) continue;

		const amount = Number(tier.monthlyPriceInDollars) || 0;
		const isOneTime = Boolean(tier.isOneTime);
		const isActive = Boolean(node.isActive);

		let kind = null;
		if (!isOneTime && isActive && amount >= MIN_MONTHLY_DOLLARS) {
			kind = 'monthly';
		} else if (isOneTime && amount >= MIN_ONETIME_DOLLARS) {
			// GitHub marks completed one-time sponsorships as isActive: false; keep permanently.
			kind = 'onetime';
		} else {
			continue;
		}

		const loginKey = String(entity.login).toLowerCase();
		const createdAt = typeof node.createdAt === 'string' ? node.createdAt : '';
		const override = overrides[loginKey] || null;
		const logoDataUri = override && override.logoFile ? readLocalLogoDataUri(override.logoFile, logoDir) : null;
		const displayName = (override && typeof override.name === 'string' && override.name.trim())
			? override.name.trim()
			: ((entity.name && String(entity.name).trim()) || String(entity.login));

		const candidate = {
			login: String(entity.login),
			name: displayName,
			avatarUrl: typeof entity.avatarUrl === 'string' ? entity.avatarUrl : '',
			kind,
			amount,
			createdAt,
			logoDataUri,
			logoBg: override ? sanitizeColor(override.bg) : null,
			hideName: Boolean(override && override.hideName)
		};

		const existing = byLogin.get(loginKey);
		if (!existing) {
			byLogin.set(loginKey, candidate);
			continue;
		}

		// Monthly takes precedence over one-time; within the same kind keep highest amount & earliest date.
		const rank = (entry) => (entry.kind === 'monthly' ? 2 : 1);
		if (rank(candidate) > rank(existing)) {
			byLogin.set(loginKey, {
				...candidate,
				createdAt: earlierDate(existing.createdAt, candidate.createdAt)
			});
		} else if (rank(candidate) === rank(existing)) {
			byLogin.set(loginKey, {
				...existing,
				amount: Math.max(existing.amount, candidate.amount),
				createdAt: earlierDate(existing.createdAt, candidate.createdAt)
			});
		}
	}

	const sorter = (a, b) => {
		if (b.amount !== a.amount) return b.amount - a.amount;
		if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
		return a.login.toLowerCase().localeCompare(b.login.toLowerCase());
	};

	const monthly = [];
	const onetime = [];
	for (const entry of byLogin.values()) {
		if (entry.kind === 'monthly') monthly.push(entry);
		else onetime.push(entry);
	}
	monthly.sort(sorter);
	onetime.sort(sorter);
	return { monthly, onetime };
}

function earlierDate(a, b) {
	if (!a) return b || '';
	if (!b) return a;
	return a < b ? a : b;
}

async function fetchSponsorshipNodes(login, token, fetchImpl = fetch) {
	const nodes = [];
	let after = null;

	for (let page = 0; page < MAX_GRAPHQL_PAGES; page += 1) {
		const res = await fetchImpl(GRAPHQL_ENDPOINT, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/json',
				'User-Agent': 'exslr-orbit-sponsors-sync'
			},
			body: JSON.stringify({
				query: SPONSORSHIPS_QUERY,
				variables: { login, after }
			})
		});

		if (!res.ok) {
			throw new Error(`GitHub GraphQL HTTP ${res.status}`);
		}

		const json = await res.json();
		if (Array.isArray(json.errors) && json.errors.length > 0) {
			throw new Error(`GitHub GraphQL error: ${json.errors.map((e) => e.message).join('; ')}`);
		}

		const conn = json.data && json.data.user && json.data.user.sponsorshipsAsMaintainer;
		if (!conn) {
			throw new Error(`Unexpected GraphQL response for user "${login}"`);
		}

		if (Array.isArray(conn.nodes)) {
			nodes.push(...conn.nodes);
		}

		if (!conn.pageInfo || !conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) {
			break;
		}
		after = conn.pageInfo.endCursor;
	}

	return nodes;
}

async function fetchAvatarDataUri(avatarUrl, fetchImpl = fetch) {
	if (typeof avatarUrl !== 'string' || !avatarUrl) return null;
	let parsed;
	try {
		parsed = new URL(avatarUrl);
	} catch {
		return null;
	}
	if (parsed.protocol !== 'https:' || !ALLOWED_AVATAR_HOSTS.has(parsed.hostname)) {
		return null;
	}
	try {
		const res = await fetchImpl(parsed.toString(), {
			headers: { 'User-Agent': 'exslr-orbit-sponsors-sync' }
		});
		if (!res.ok) return null;
		const contentType = (res.headers && res.headers.get('content-type')) || 'image/png';
		const mime = contentType.split(';')[0].trim().toLowerCase();
		if (!mime.startsWith('image/')) return null;
		const buf = Buffer.from(await res.arrayBuffer());
		return `data:${mime};base64,${buf.toString('base64')}`;
	} catch {
		return null;
	}
}

async function hydrateAvatars(groups, fetchImpl = fetch) {
	const all = [...groups.monthly, ...groups.onetime];
	for (const item of all) {
		if (item.logoDataUri) continue;
		item.avatarDataUri = await fetchAvatarDataUri(item.avatarUrl, fetchImpl);
	}
	return groups;
}

function getInitials(name, login) {
	const src = String(name || login || '?').trim();
	const parts = src.split(/\s+/).filter(Boolean);
	if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
	return src.slice(0, 2).toUpperCase();
}

function renderEmptySvg() {
	const width = SVG_WIDTH;
	const height = 132;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Exslr Orbit Sponsors Wall">`,
		'  <defs>',
		'    <linearGradient id="orbitAccent" x1="0%" y1="0%" x2="100%" y2="0%">',
		'      <stop offset="0%" stop-color="#0ea5e9" />',
		'      <stop offset="50%" stop-color="#6366f1" />',
		'      <stop offset="100%" stop-color="#ec4899" />',
		'    </linearGradient>',
		'    <linearGradient id="ctaGrad" x1="0%" y1="0%" x2="100%" y2="0%">',
		'      <stop offset="0%" stop-color="#0ea5e9" />',
		'      <stop offset="100%" stop-color="#6366f1" />',
		'    </linearGradient>',
		'  </defs>',
		'  <style>',
		'    .card { fill: rgba(148, 163, 184, 0.08); stroke: rgba(148, 163, 184, 0.28); }',
		'    .title { fill: #1e293b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 16px; font-weight: 700; }',
		'    .sub { fill: #64748b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 12.5px; font-weight: 500; }',
		'    .cta-text { fill: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 12.5px; font-weight: 600; }',
		'    @media (prefers-color-scheme: dark) {',
		'      .card { fill: rgba(148, 163, 184, 0.09); stroke: rgba(148, 163, 184, 0.26); }',
		'      .title { fill: #f1f5f9; }',
		'      .sub { fill: #94a3b8; }',
		'    }',
		'  </style>',
		`  <rect class="card" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" stroke-width="1.2" />`,
		`  <rect x="260" y="1" width="320" height="2.5" rx="1.25" fill="url(#orbitAccent)" />`,
		`  <text class="title" x="${width / 2}" y="42" text-anchor="middle">Sponsors &amp; Backers</text>`,
		`  <text class="sub" x="${width / 2}" y="66" text-anchor="middle">Monthly $10+ or One-Time $25+ — Your avatar or logo appears here automatically</text>`,
		`  <rect x="${(width - 196) / 2}" y="82" width="196" height="32" rx="16" fill="url(#ctaGrad)" />`,
		`  <text class="cta-text" x="${width / 2}" y="102.5" text-anchor="middle">&#9829;  Become the First Sponsor</text>`,
		'</svg>',
		''
	].join('\n');
}

function renderSection(items, title, startY, clipDefs, bodyParts, clipCounter) {
	const width = SVG_WIDTH;
	let y = startY;

	bodyParts.push(`  <text class="section-title" x="${width / 2}" y="${y}" text-anchor="middle">${escapeXml(title)}</text>`);
	y += 20;

	const logos = items.filter((item) => Boolean(item.logoDataUri));
	const avatars = items.filter((item) => !item.logoDataUri);

	// 1. Custom logo tiles (4 per row, centered)
	if (logos.length > 0) {
		const tileW = 176;
		const tileH = 64;
		const gapX = 16;
		const gapY = 16;
		const perRow = 4;

		for (let i = 0; i < logos.length; i += perRow) {
			const row = logos.slice(i, i + perRow);
			const rowW = row.length * tileW + (row.length - 1) * gapX;
			const startX = (width - rowW) / 2;

			for (let j = 0; j < row.length; j += 1) {
				const item = row[j];
				const x = Math.round(startX + j * (tileW + gapX));
				const tileFill = item.logoBg ? ` fill="${escapeXml(item.logoBg)}"` : ' class="logo-tile"';
				const labelH = item.hideName ? 0 : 14;
				const imgPadX = 14;
				const imgPadY = item.hideName ? 10 : 8;
				const imgW = tileW - imgPadX * 2;
				const imgH = tileH - imgPadY * 2 - labelH;

				bodyParts.push(`  <g>`);
				bodyParts.push(`    <title>${escapeXml(item.name)} (@${escapeXml(item.login)})</title>`);
				bodyParts.push(`    <rect${tileFill} x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="12" stroke="rgba(148, 163, 184, 0.30)" stroke-width="1" />`);
				bodyParts.push(`    <image href="${item.logoDataUri}" x="${x + imgPadX}" y="${y + imgPadY}" width="${imgW}" height="${imgH}" preserveAspectRatio="xMidYMid meet" />`);
				if (!item.hideName) {
					bodyParts.push(`    <text class="tile-name" x="${x + tileW / 2}" y="${y + tileH - 7}" text-anchor="middle">${escapeXml(truncateLabel(item.name, 20))}</text>`);
				}
				bodyParts.push(`  </g>`);
			}
			y += tileH + gapY;
		}
		if (avatars.length > 0) y += 6;
	}

	// 2. Circular avatar grid (7 per row, centered)
	if (avatars.length > 0) {
		const cellW = 104;
		const avatarSize = 56;
		const radius = avatarSize / 2;
		const gapX = 10;
		const rowStepY = 92;
		const perRow = 7;

		for (let i = 0; i < avatars.length; i += perRow) {
			const row = avatars.slice(i, i + perRow);
			const rowW = row.length * cellW + (row.length - 1) * gapX;
			const startX = (width - rowW) / 2;

			for (let j = 0; j < row.length; j += 1) {
				const item = row[j];
				const cx = Math.round(startX + j * (cellW + gapX) + cellW / 2);
				const cy = y + radius;
				const imgX = cx - radius;
				const imgY = y;

				bodyParts.push(`  <g>`);
				bodyParts.push(`    <title>${escapeXml(item.name)} (@${escapeXml(item.login)})</title>`);
				bodyParts.push(`    <circle cx="${cx}" cy="${cy}" r="${radius + 2.5}" fill="none" stroke="url(#orbitAccent)" stroke-width="1.6" stroke-opacity="0.72" />`);
				if (item.avatarDataUri) {
					clipCounter.n += 1;
					const clipId = `av-${clipCounter.n}`;
					clipDefs.push(`    <clipPath id="${clipId}"><circle cx="${cx}" cy="${cy}" r="${radius}" /></clipPath>`);
					bodyParts.push(`    <image href="${item.avatarDataUri}" x="${imgX}" y="${imgY}" width="${avatarSize}" height="${avatarSize}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice" />`);
				} else {
					bodyParts.push(`    <circle class="fallback-circle" cx="${cx}" cy="${cy}" r="${radius}" />`);
					bodyParts.push(`    <text class="fallback-text" x="${cx}" y="${cy + 5}" text-anchor="middle">${escapeXml(getInitials(item.name, item.login))}</text>`);
				}
				bodyParts.push(`    <text class="avatar-name" x="${cx}" y="${y + avatarSize + 17}" text-anchor="middle">${escapeXml(truncateLabel(item.name, 14))}</text>`);
				bodyParts.push(`  </g>`);
			}
			y += rowStepY;
		}
	}

	return y;
}

function renderSponsorsSvg(groups) {
	const monthly = Array.isArray(groups && groups.monthly) ? groups.monthly : [];
	const onetime = Array.isArray(groups && groups.onetime) ? groups.onetime : [];

	if (monthly.length === 0 && onetime.length === 0) {
		return renderEmptySvg();
	}

	const width = SVG_WIDTH;
	const clipDefs = [];
	const bodyParts = [];
	const clipCounter = { n: 0 };

	let y = 38;
	if (monthly.length > 0) {
		y = renderSection(monthly, 'MONTHLY SPONSORS ($10+/MO)', y, clipDefs, bodyParts, clipCounter);
		if (onetime.length > 0) {
			y += 14;
		}
	}
	if (onetime.length > 0) {
		y = renderSection(onetime, 'ONE-TIME BACKERS ($25+)', y, clipDefs, bodyParts, clipCounter);
	}

	const footerY = y + 12;
	const height = footerY + 22;

	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Exslr Orbit Sponsors Wall">`,
		'  <defs>',
		'    <linearGradient id="orbitAccent" x1="0%" y1="0%" x2="100%" y2="0%">',
		'      <stop offset="0%" stop-color="#0ea5e9" />',
		'      <stop offset="50%" stop-color="#6366f1" />',
		'      <stop offset="100%" stop-color="#ec4899" />',
		'    </linearGradient>',
		...clipDefs,
		'  </defs>',
		'  <style>',
		'    .card { fill: rgba(148, 163, 184, 0.06); stroke: rgba(148, 163, 184, 0.24); }',
		'    .logo-tile { fill: rgba(255, 255, 255, 0.85); }',
		'    .section-title { fill: #475569; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 11.5px; font-weight: 700; letter-spacing: 1.3px; }',
		'    .avatar-name { fill: #1e293b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 11.5px; font-weight: 600; }',
		'    .tile-name { fill: #475569; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 10px; font-weight: 600; }',
		'    .fallback-circle { fill: rgba(14, 165, 233, 0.16); }',
		'    .fallback-text { fill: #0284c7; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 15px; font-weight: 700; }',
		'    .footer-note { fill: #64748b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 11.5px; font-weight: 500; }',
		'    @media (prefers-color-scheme: dark) {',
		'      .card { fill: rgba(148, 163, 184, 0.08); stroke: rgba(148, 163, 184, 0.24); }',
		'      .logo-tile { fill: rgba(30, 41, 59, 0.72); }',
		'      .section-title { fill: #94a3b8; }',
		'      .avatar-name { fill: #e2e8f0; }',
		'      .tile-name { fill: #cbd5e1; }',
		'      .fallback-circle { fill: rgba(56, 189, 248, 0.18); }',
		'      .fallback-text { fill: #38bdf8; }',
		'      .footer-note { fill: #94a3b8; }',
		'    }',
		'  </style>',
		`  <rect class="card" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" stroke-width="1.2" />`,
		`  <rect x="260" y="1" width="320" height="2.5" rx="1.25" fill="url(#orbitAccent)" />`,
		...bodyParts,
		`  <text class="footer-note" x="${width / 2}" y="${footerY}" text-anchor="middle">Thank you to every sponsor supporting Exslr Orbit &#9829;  &#183;  Click to sponsor on GitHub</text>`,
		'</svg>',
		''
	].join('\n');
}

async function main() {
	const args = process.argv.slice(2);
	const placeholderOnly = args.includes('--placeholder');
	const outIdx = args.indexOf('--out');
	const outPath = outIdx >= 0 && args[outIdx + 1] ? path.resolve(args[outIdx + 1]) : DEFAULT_OUT;
	const login = (process.env.SPONSORS_LOGIN || 'Exslr').trim();
	const token = (process.env.SPONSORS_TOKEN || '').trim();

	if (placeholderOnly) {
		fs.mkdirSync(path.dirname(outPath), { recursive: true });
		fs.writeFileSync(outPath, renderSponsorsSvg({ monthly: [], onetime: [] }), 'utf8');
		console.log(`Wrote placeholder sponsors wall to ${path.relative(ROOT, outPath)}`);
		return;
	}

	if (!token) {
		console.log('SPONSORS_TOKEN is not set; skipping live GitHub Sponsors sync.');
		if (!fs.existsSync(outPath)) {
			fs.mkdirSync(path.dirname(outPath), { recursive: true });
			fs.writeFileSync(outPath, renderSponsorsSvg({ monthly: [], onetime: [] }), 'utf8');
			console.log(`Initialized placeholder sponsors wall at ${path.relative(ROOT, outPath)}`);
		}
		return;
	}

	const overrides = loadOverrides();
	const nodes = await fetchSponsorshipNodes(login, token);
	const groups = normalizeSponsorships(nodes, overrides, DEFAULT_LOGO_DIR);
	await hydrateAvatars(groups);
	const svg = renderSponsorsSvg(groups);

	fs.mkdirSync(path.dirname(outPath), { recursive: true });
	fs.writeFileSync(outPath, svg, 'utf8');
	console.log(`Updated ${path.relative(ROOT, outPath)} (${groups.monthly.length} monthly, ${groups.onetime.length} one-time)`);
}

if (require.main === module) {
	main().catch((err) => {
		console.error(err && err.message ? err.message : err);
		process.exit(1);
	});
}

module.exports = {
	MIN_MONTHLY_DOLLARS,
	MIN_ONETIME_DOLLARS,
	escapeXml,
	loadOverrides,
	readLocalLogoDataUri,
	normalizeSponsorships,
	fetchSponsorshipNodes,
	fetchAvatarDataUri,
	hydrateAvatars,
	renderSponsorsSvg
};
