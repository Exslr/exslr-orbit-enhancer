(() => {
	'use strict';

	// Shared with the content script: constants.js is loaded first by popup.html.
	const GC = globalThis.GeminiCounter;
	const PLATFORM = GC.PLATFORM || {};
	const REPO_URL = PLATFORM.repoUrl || 'https://github.com/Exslr/exslr-orbit-enhancer';
	const ISSUES_URL = PLATFORM.issuesUrl || `${REPO_URL}/issues/new?template=gemini-bug.md`;
	const DOCS_CHANGELOG_URL = GC.DOCS_CHANGELOG_URL || PLATFORM.docsChangelogUrl || 'https://orbit.exslr.com/docs#changelog';
	const RELEASE_NOTES = Array.isArray(GC.RELEASE_NOTES) ? GC.RELEASE_NOTES : [];
	const SPONSOR_URL = 'https://github.com/sponsors/Exslr';
	const STORE_REVIEW_URLS = Object.freeze(PLATFORM.storeReviewUrls || {
		chrome: 'https://chromewebstore.google.com/detail/jfpimokgjcihbgegenmpdpnpnciplmnb/reviews',
		edge: 'https://microsoftedge.microsoft.com/addons/detail/kjegolikkeajbkbmlhmiddgbkkokbmmh',
		firefox: 'https://addons.mozilla.org/firefox/addon/exslr-orbit-gemini-enhancer/reviews/'
	});
	const DRAFT_KEY = 'gc:feedbackDraft';
	const THEME_CACHE_KEY = 'exslr_orbit_popup_theme';
	const LANG_CACHE_KEY = 'exslr_orbit_popup_lang';
	const MAX_ISSUE_URL = 7000;
	const GEMINI_ORIGIN = 'https://gemini.google.com';
	const TARGET_ORIGIN = PLATFORM.origin || GEMINI_ORIGIN;
	const FORGET_ACCOUNT_MS = 30 * 24 * 60 * 60 * 1000;
	const SUPPORT_NUDGE_MS = (GC.SUPPORT_NUDGE_DAYS || 7) * 24 * 60 * 60 * 1000;

	const tr = (key, fallback, vars) => {
		if (typeof GC.t === 'function') return GC.t(key, vars);
		let out = fallback;
		if (vars && typeof vars === 'object') {
			for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v ?? ''));
		}
		return out;
	};

	const darkQuery = typeof window.matchMedia === 'function'
		? window.matchMedia('(prefers-color-scheme: dark)')
		: null;
	let currentPopupTheme = 'device';
	let currentLanguage = 'auto';
	let redrawBackdrop = null;
	let whatsNewIsUpgrade = false;
	let refreshWhatsNewContent = null;

	const normalizePopupTheme = (raw) => (GC.normalizePopupTheme ? GC.normalizePopupTheme(raw) : (raw === 'light' || raw === 'dark' ? raw : 'device'));
	const normalizeLanguage = (raw) => (GC.normalizeLanguage ? GC.normalizeLanguage(raw) : (raw === 'en' || raw === 'zh' ? raw : 'auto'));
	const normalizePasteThreshold = (raw) => (GC.normalizePasteThreshold ? GC.normalizePasteThreshold(raw) : 0);
	const normalizeWideMode = (raw) => (GC.normalizeWideMode ? GC.normalizeWideMode(raw) : 'off');
	const normalizeContextEstimateMode = (raw) => (GC.normalizeContextEstimateMode ? GC.normalizeContextEstimateMode(raw) : (raw === 'exact' ? 'exact' : 'weighted'));
	const isMacPlatform = () => /Mac|iPhone|iPad|iPod/i.test(String(navigator?.platform || navigator?.userAgent || ''));

	function fillKeycaps(el, keys) {
		if (!el || typeof document.createElement !== 'function') return;
		el.replaceChildren(...keys.map((label) => {
			const k = document.createElement('kbd');
			k.textContent = label;
			return k;
		}));
	}

	function applyPlatformHints() {
		const mac = isMacPlatform();
		const pasteKeys = mac ? ['\u21e7', '\u2325', '\u2318', 'V'] : ['Shift', 'Ctrl', 'V'];
		const sendKeys = mac ? ['\u2318', 'Enter'] : ['Ctrl', 'Enter'];
		fillKeycaps(document.getElementById('pasteBypassKbd'), pasteKeys);
		fillKeycaps(document.getElementById('guidePasteKbd'), pasteKeys);
		fillKeycaps(document.getElementById('guideSendKbd'), sendKeys);
		const swapDesc = document.getElementById('swapEnterDesc');
		if (swapDesc) {
			swapDesc.textContent = mac
				? tr('optSwapEnterDescMac', 'Enter for newline \u00b7 \u2318+Enter to send')
				: tr('optSwapEnterDescWin', 'Enter for newline \u00b7 Ctrl+Enter to send');
		}
	}

	function applyStaticI18n() {
		if (typeof document.querySelectorAll !== 'function') return;
		for (const el of document.querySelectorAll('[data-i18n]')) {
			const key = el.dataset?.i18n || el.getAttribute?.('data-i18n');
			if (key) el.textContent = tr(key, el.textContent);
		}
		for (const el of document.querySelectorAll('[data-i18n-tip]')) {
			const key = el.dataset?.i18nTip || el.getAttribute?.('data-i18n-tip');
			if (key) el.setAttribute('data-tip', tr(key, el.getAttribute?.('data-tip') || ''));
		}
		for (const el of document.querySelectorAll('[data-i18n-aria]')) {
			const key = el.dataset?.i18nAria || el.getAttribute?.('data-i18n-aria');
			if (key) el.setAttribute('aria-label', tr(key, el.getAttribute?.('aria-label') || ''));
		}
		for (const el of document.querySelectorAll('[data-i18n-title]')) {
			const key = el.dataset?.i18nTitle || el.getAttribute?.('data-i18n-title');
			if (key) el.setAttribute('title', tr(key, el.getAttribute?.('title') || ''));
		}
		for (const el of document.querySelectorAll('[data-i18n-placeholder]')) {
			const key = el.dataset?.i18nPlaceholder || el.getAttribute?.('data-i18n-placeholder');
			if (key) el.setAttribute('placeholder', tr(key, el.getAttribute?.('placeholder') || ''));
		}
	}

	function applyPopupLanguage(mode, { cache = true } = {}) {
		currentLanguage = normalizeLanguage(mode);
		const resolved = typeof GC.resolveLocale === 'function'
			? GC.resolveLocale(currentLanguage, { pageLang: false })
			: (currentLanguage === 'zh' ? 'zh' : 'en');
		GC.setLocale?.(resolved);
		if (document.documentElement) {
			document.documentElement.lang = resolved === 'zh' ? 'zh-CN' : 'en';
		}
		if (typeof document.title === 'string') {
			document.title = tr('extTitle', 'Exslr Orbit - Enhancer for Gemini');
		}
		applyStaticI18n();
		applyPlatformHints();
		refreshWhatsNewContent?.();
		if (cache) {
			try {
				globalThis.localStorage?.setItem(LANG_CACHE_KEY, currentLanguage);
			} catch {
				// Ignore storage errors in restricted contexts.
			}
		}
	}

	function isPopupDark() {
		if (currentPopupTheme === 'dark') return true;
		if (currentPopupTheme === 'light') return false;
		return !!darkQuery?.matches;
	}

	function applyPopupTheme(mode, { cache = true } = {}) {
		currentPopupTheme = normalizePopupTheme(mode);
		const root = document.documentElement;
		if (root?.dataset) {
			if (currentPopupTheme === 'device') delete root.dataset.theme;
			else root.dataset.theme = currentPopupTheme;
		}
		redrawBackdrop?.();
		if (cache) {
			try {
				globalThis.localStorage?.setItem(THEME_CACHE_KEY, currentPopupTheme);
			} catch {
				// Ignore storage errors in restricted contexts.
			}
		}
	}

	// Apply cached popup theme and language synchronously before first paint.
	try {
		const cachedTheme = globalThis.localStorage?.getItem(THEME_CACHE_KEY);
		if (cachedTheme) applyPopupTheme(cachedTheme, { cache: false });
		const cachedLang = globalThis.localStorage?.getItem(LANG_CACHE_KEY);
		applyPopupLanguage(cachedLang || 'auto', { cache: false });
	} catch {
		applyPopupLanguage('auto', { cache: false });
	}

	// SVG horseshoe arc geometry: radius 44, circumference 276.46, 240-deg sweep 184.31
	const ARC_CIRC = 2 * Math.PI * 44;
	const ARC_SWEEP = ARC_CIRC * (240 / 360);

	const sameDay = (a, b) => a.toDateString() === b.toDateString();
	const dateLocale = () => (GC.getLocale?.() === 'zh' ? 'zh-CN' : undefined);
	const clock = (d) => d.toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' });
	const day = (d) => d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' });

	function formatReset(iso) {
		const ms = Date.parse(iso);
		if (!Number.isFinite(ms)) return '';
		const d = new Date(ms);
		return sameDay(d, new Date())
			? tr('resetsAt', 'Resets at {time}', { time: clock(d) })
			: tr('resetsDayAt', 'Resets {day} at {time}', { day: day(d), time: clock(d) });
	}

	function formatStamp(ms) {
		const minutes = Math.floor((Date.now() - ms) / 60000);
		if (minutes < 1) return tr('updatedJustNow', 'Updated just now');
		if (minutes < 60) return tr('updatedMinAgo', 'Updated {n} min ago', { n: minutes });
		const d = new Date(ms);
		return sameDay(d, new Date())
			? tr('updatedAt', 'Updated at {time}', { time: clock(d) })
			: tr('updatedDayAt', 'Updated {day} at {time}', { day: day(d), time: clock(d) });
	}

	/** Live 3D geodesic astrolabe backdrop matching orbit.exslr.com; respects reduced motion. */
	function initOrbitBackdrop() {
		const canvas = document.getElementById('popupOrbitBg');
		if (!canvas || typeof canvas.getContext !== 'function') return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const reduced = typeof window.matchMedia === 'function'
			&& window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		const palettes = PLATFORM.backdropPalettes || {
			light: { p1: [0, 184, 212], p2: [56, 232, 255], p3: [96, 100, 112], core: [72, 74, 82] },
			dark: { p1: [0, 232, 226], p2: [120, 252, 248], p3: [215, 242, 248], core: [242, 254, 255] }
		};

		// Fibonacci geodesic sphere core (64 vertices for crisp 60fps inside 356px popup).
		const spherePts = [];
		const golden = Math.PI * (3 - Math.sqrt(5));
		const ptCount = 64;
		for (let i = 0; i < ptCount; i++) {
			const y = 1 - (i / (ptCount - 1)) * 2;
			const rad = Math.sqrt(Math.max(0, 1 - y * y));
			const th = golden * i;
			spherePts.push({ x: Math.cos(th) * rad, y, z: Math.sin(th) * rad });
		}
		const sphereEdges = [];
		for (let i = 0; i < spherePts.length; i++) {
			for (let j = i + 1; j < spherePts.length; j++) {
				if (Math.hypot(spherePts[i].x - spherePts[j].x, spherePts[i].y - spherePts[j].y, spherePts[i].z - spherePts[j].z) < 0.56) {
					sphereEdges.push([i, j]);
				}
			}
		}

		// 3 tilted soft-luminous astrolabe rings with comet satellites.
		const rings = [
			{ r: 1.46, tx: 0.92, tz: 0.34, sp: 0.011, n: 72, sats: 2, ci: 0 },
			{ r: 1.88, tx: -0.82, tz: -0.50, sp: -0.008, n: 80, sats: 2, ci: 1 },
			{ r: 2.32, tx: 1.22, tz: -0.22, sp: 0.006, n: 88, sats: 3, ci: 2 }
		];

		// Drifting ambient constellation particles.
		const field = Array.from({ length: 28 }, (_, idx) => {
			const seed = (idx + 1) * 1.6180339;
			const frac = (v) => v - Math.floor(v);
			return {
				x: (frac(Math.sin(seed * 12.9898) * 43758.5453) - 0.5) * 2.1,
				y: (frac(Math.sin(seed * 78.233) * 19341.123) - 0.5) * 2.1,
				z: 0.45 + frac(Math.sin(seed * 37.719) * 9182.31) * 1.2,
				vx: (frac(Math.sin(seed * 51.13) * 12345.67) - 0.5) * 0.0007,
				vy: (frac(Math.sin(seed * 93.71) * 54321.12) - 0.5) * 0.0007,
				r: 1.0 + frac(Math.sin(seed * 23.41) * 7711.9) * 1.2
			};
		});

		let width = 356;
		let height = 420;
		const resize = () => {
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			width = Math.max(window.innerWidth || 356, 320);
			height = Math.max(document.documentElement?.scrollHeight || window.innerHeight || 420, 300);
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		resize();

		if (typeof globalThis.ResizeObserver === 'function' && document.body) {
			try {
				new globalThis.ResizeObserver(resize).observe(document.body);
			} catch {
				// Ignore observer errors in non-browser harnesses.
			}
		}

		let mx = 0;
		let my = 0;
		let tmx = 0;
		let tmy = 0;
		let pointerX = width * 0.5;
		let pointerY = height * 0.5;
		let smoothPX = width * 0.5;
		let smoothPY = height * 0.5;
		let cursorActive = false;
		let cursorAlpha = 0;
		let rotY = 0;
		let tm = 0;
		let lastTs = 0;

		window.addEventListener?.('pointermove', (e) => {
			pointerX = e.clientX;
			pointerY = e.clientY;
			cursorActive = true;
			tmx = (e.clientX / Math.max(width, 1) - 0.5) * 2;
			tmy = (e.clientY / Math.max(height, 1) - 0.5) * 2;
		}, { passive: true });
		window.addEventListener?.('pointerleave', () => {
			cursorActive = false;
			tmx = 0;
			tmy = 0;
		});

		const rot3 = (x, y, z, ax, ay, az) => {
			const x1 = x * Math.cos(ay) + z * Math.sin(ay);
			const z1 = -x * Math.sin(ay) + z * Math.cos(ay);
			const y2 = y * Math.cos(ax) - z1 * Math.sin(ax);
			const z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
			if (az) {
				const x3 = x1 * Math.cos(az) - y2 * Math.sin(az);
				const y3 = x1 * Math.sin(az) + y2 * Math.cos(az);
				return [x3, y3, z2];
			}
			return [x1, y2, z2];
		};

		const draw = (ts) => {
			const now = typeof ts === 'number' ? ts : 0;
			const dt = lastTs && now > lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : 1 / 60;
			lastTs = now;
			const dt60 = dt * 60;
			const speedMul = reduced ? 0.15 : 1;

			tm += 0.85 * dt * speedMul;
			rotY += 0.30 * dt * speedMul;
			const dampMouse = 1 - Math.exp(-6.0 * dt);
			const dampCursor = 1 - Math.exp(-8.0 * dt);
			mx += (tmx - mx) * dampMouse;
			my += (tmy - my) * dampMouse;
			smoothPX += (pointerX - smoothPX) * dampCursor;
			smoothPY += (pointerY - smoothPY) * dampCursor;
			cursorAlpha += ((cursorActive ? 1 : 0) - cursorAlpha) * (1 - Math.exp(-4.5 * dt));

			const isDark = isPopupDark();
			const pal = isDark ? palettes.dark : palettes.light;
			const cols = [pal.p1, pal.p2, pal.p3];
			const [rc, gc, bc] = pal.core;

			ctx.clearRect(0, 0, width, height);
			ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

			const cx = width * 0.56 + mx * 14;
			const cy = height * 0.44 + my * 10;
			const minDim = Math.min(width, height);
			const sc = minDim * 0.255;
			const alpha = isDark ? 0.88 : 0.76;
			const fov = Math.max(460, minDim * 1.35);
			const camDist = Math.max(fov * 1.18, sc * 3.2);
			const viewRotY = rotY + mx * 0.42;
			const camX = 0.30 + my * 0.32;

			// Ambient particles + lightweight magnetic lines near pointer.
			for (let i = 0; i < field.length; i++) {
				const f = field[i];
				f.x += f.vx * dt60 * speedMul;
				f.y += f.vy * dt60 * speedMul;
				if (f.x > 1.1) f.x = -1.1;
				if (f.x < -1.1) f.x = 1.1;
				if (f.y > 1.1) f.y = -1.1;
				if (f.y < -1.1) f.y = 1.1;
				let fx = width * 0.5 + (f.x + mx * 0.08 * f.z) * width * 0.5;
				let fy = height * 0.5 + (f.y + my * 0.08 * f.z) * height * 0.5;
				const dist = cursorAlpha > 0.02 ? Math.hypot(smoothPX - fx, smoothPY - fy) : 9999;
				let dotR = f.r;
				let dotAlpha = (isDark ? 0.42 : 0.32) * alpha;
				if (dist < 110) {
					const pull = (1 - dist / 110) * cursorAlpha;
					fx += (smoothPX - fx) * pull * 0.14;
					fy += (smoothPY - fy) * pull * 0.14;
					dotR = f.r * (1 + pull * 0.8);
					dotAlpha = Math.min(0.88, dotAlpha + pull * 0.38);
					ctx.strokeStyle = `rgba(${cols[0][0]},${cols[0][1]},${cols[0][2]},${(pull * (isDark ? 0.38 : 0.28)).toFixed(3)})`;
					ctx.lineWidth = 0.7 + pull * 0.6;
					ctx.beginPath();
					ctx.moveTo(fx, fy);
					ctx.lineTo(smoothPX, smoothPY);
					ctx.stroke();
				}
				ctx.fillStyle = `rgba(${cols[0][0]},${cols[0][1]},${cols[0][2]},${dotAlpha.toFixed(3)})`;
				ctx.beginPath();
				ctx.arc(fx, fy, dotR, 0, Math.PI * 2);
				ctx.fill();
			}

			// 3D Geodesic Core.
			const proj = new Array(spherePts.length);
			for (let i = 0; i < spherePts.length; i++) {
				const sp = spherePts[i];
				const wv = 1 + Math.sin(tm * 2.0 + sp.y * 4.5 + sp.x * 3) * 0.045;
				const [x, y, z] = rot3(sp.x * wv, sp.y * wv, sp.z * wv, camX, viewRotY, 0);
				const ps = fov / Math.max(80, camDist + z * sc);
				const d = Math.max(0.18, Math.min(1, (1 - z) * 0.55 + 0.25));
				proj[i] = { x: cx + x * sc * ps, y: cy + y * sc * ps, d, ps, z };
			}
			ctx.lineWidth = 0.75;
			for (let e = 0; e < sphereEdges.length; e++) {
				const a = proj[sphereEdges[e][0]];
				const b = proj[sphereEdges[e][1]];
				if (a.z > 0.55 && b.z > 0.55) continue;
				const ec = e % 3 === 0 ? cols[0] : e % 3 === 1 ? cols[1] : [rc, gc, bc];
				ctx.strokeStyle = `rgba(${ec[0]},${ec[1]},${ec[2]},${((a.d + b.d) * 0.5 * (isDark ? 0.28 : 0.24) * alpha).toFixed(3)})`;
				ctx.beginPath();
				ctx.moveTo(a.x, a.y);
				ctx.lineTo(b.x, b.y);
				ctx.stroke();
			}
			for (let i = 0; i < proj.length; i++) {
				const p = proj[i];
				ctx.fillStyle = `rgba(${rc},${gc},${bc},${(p.d * (isDark ? 0.72 : 0.55) * alpha).toFixed(3)})`;
				ctx.beginPath();
				ctx.arc(p.x, p.y, (1.15 + p.d * 1.1) * p.ps, 0, Math.PI * 2);
				ctx.fill();
			}

			// 3 Soft-Luminous Astrolabe Rings + Comet Satellites.
			for (let idx = 0; idx < rings.length; idx++) {
				const rg = rings[idx];
				const R = rg.r;
				const spin = tm * rg.sp * 50;
				const col = cols[rg.ci];

				ctx.beginPath();
				for (let i = 0; i <= rg.n; i++) {
					const a = (i / rg.n) * Math.PI * 2 + spin;
					const [tx, ty, tz] = rot3(Math.cos(a) * R, 0, Math.sin(a) * R, rg.tx, 0, rg.tz);
					const [x, y, z] = rot3(tx, ty, tz, camX, viewRotY * 0.65, 0);
					const ps = fov / Math.max(80, camDist + z * sc);
					const px = cx + x * sc * ps;
					const py = cy + y * sc * ps;
					if (i === 0) ctx.moveTo(px, py);
					else ctx.lineTo(px, py);
				}
				ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${((isDark ? 0.20 : 0.14) * alpha).toFixed(3)})`;
				ctx.lineWidth = 4.6;
				ctx.stroke();

				ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${((isDark ? 0.62 : 0.50) * alpha).toFixed(3)})`;
				ctx.lineWidth = idx === 0 ? 1.5 : 1.1;
				ctx.stroke();

				for (let s = 0; s < rg.sats; s++) {
					const headA = (s / rg.sats) * Math.PI * 2 + spin * 1.65 + idx * 1.1;
					const dir = rg.sp >= 0 ? -1 : 1;
					for (let seg = 8; seg >= 1; seg--) {
						const a1 = headA + dir * seg * 0.048;
						const a2 = headA + dir * (seg - 1) * 0.048;
						const [u1x, u1y, u1z] = rot3(Math.cos(a1) * R, 0, Math.sin(a1) * R, rg.tx, 0, rg.tz);
						const [u2x, u2y, u2z] = rot3(Math.cos(a2) * R, 0, Math.sin(a2) * R, rg.tx, 0, rg.tz);
						const [x1, y1, z1] = rot3(u1x, u1y, u1z, camX, viewRotY * 0.65, 0);
						const [x2, y2, z2] = rot3(u2x, u2y, u2z, camX, viewRotY * 0.65, 0);
						const p1 = fov / Math.max(80, camDist + z1 * sc);
						const p2 = fov / Math.max(80, camDist + z2 * sc);
						ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(((9 - seg) / 9) * (isDark ? 0.70 : 0.56) * alpha).toFixed(3)})`;
						ctx.lineWidth = (9 - seg) * 0.30;
						ctx.beginPath();
						ctx.moveTo(cx + x1 * sc * p1, cy + y1 * sc * p1);
						ctx.lineTo(cx + x2 * sc * p2, cy + y2 * sc * p2);
						ctx.stroke();
					}
					const [tx, ty, tz] = rot3(Math.cos(headA) * R, 0, Math.sin(headA) * R, rg.tx, 0, rg.tz);
					const [x, y, z] = rot3(tx, ty, tz, camX, viewRotY * 0.65, 0);
					const ps = fov / Math.max(80, camDist + z * sc);
					const px = cx + x * sc * ps;
					const py = cy + y * sc * ps;
					const r = Math.max(0.8, (2.1 + (1 - z) * 0.85) * ps);
					ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${((isDark ? 0.30 : 0.18) * alpha).toFixed(3)})`;
					ctx.beginPath();
					ctx.arc(px, py, r * 2.2, 0, Math.PI * 2);
					ctx.fill();
					ctx.fillStyle = `rgba(${rc},${gc},${bc},${((isDark ? 0.88 : 0.62) * alpha).toFixed(3)})`;
					ctx.beginPath();
					ctx.arc(px, py, r, 0, Math.PI * 2);
					ctx.fill();
				}
			}

			ctx.globalCompositeOperation = 'source-over';
		};

		draw(0);
		redrawBackdrop = () => {
			if (reduced) draw(0);
		};
		darkQuery?.addEventListener?.('change', () => {
			if (reduced) draw(0);
		});
		if (reduced || typeof window.requestAnimationFrame !== 'function') return;

		let rafId = 0;
		const loop = (ts) => {
			try {
				draw(ts);
			} catch {
				return;
			}
			rafId = window.requestAnimationFrame(loop);
		};
		rafId = window.requestAnimationFrame(loop);
		window.addEventListener?.('unload', () => {
			if (rafId && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(rafId);
		});
	}

	/** Place the elapsed-time marker dot along the 240-deg horseshoe arc (-120deg..+120deg). */
	function placeMarker(el, resetMs, key) {
		if (!el) return;
		const at = GC.windowElapsed(resetMs, key);
		el.hidden = typeof at?.pct !== 'number';
		if (!el.hidden) {
			const deg = -120 + (at.pct / 100) * 240;
			el.style.transform = `rotate(${deg.toFixed(1)}deg)`;
		}
	}

	/** Render one orbital arc gauge; true if a reading was available. */
	function renderWindow(win, key) {
		const row = document.getElementById(`${key}Row`);
		const pctEl = document.getElementById(`${key}Pct`);
		const valueEl = document.getElementById(`${key}Value`);
		const fillEl = document.getElementById(`${key}Fill`);
		const resetEl = document.getElementById(`${key}Reset`);
		const markerEl = document.getElementById(`${key}Marker`);
		const blank = (sub) => {
			if (pctEl) pctEl.textContent = '\u2014';
			valueEl.textContent = '\u2014';
			resetEl.textContent = sub;
			fillEl.style.strokeDasharray = `0 ${ARC_CIRC.toFixed(2)}`;
			fillEl.classList.remove('caution', 'warn');
			row.classList.add('item--stale');
			markerEl.hidden = true;
		};
		if (!win || typeof win.utilization !== 'number') {
			blank(tr('notReportedYet', 'Not reported yet'));
			return false;
		}
		win = GC.currentWindow(win, key);
		const pct = Math.max(0, Math.min(100, win.utilization));
		const rounded = Math.round(pct);
		row.classList.remove('item--stale');
		if (pctEl) pctEl.textContent = `${rounded}%`;
		valueEl.textContent = tr('pctUsedSr', '{pct}% used', { pct: rounded });
		resetEl.textContent = formatReset(win.resets_at);
		const filledLen = pct > 0 ? Math.max((pct / 100) * ARC_SWEEP, 5) : 0;
		fillEl.style.strokeDasharray = `${filledLen.toFixed(2)} ${ARC_CIRC.toFixed(2)}`;
		const level = GC.usageLevel(pct);
		fillEl.classList.toggle('caution', level === 'caution');
		fillEl.classList.toggle('warn', level === 'warn');
		placeMarker(markerEl, Date.parse(win.resets_at), key);
		return true;
	}

	const accountName = (snap) => snap?.email || tr('accountFallback', 'Account {n}', { n: Number(snap?.account || 0) + 1 });

	// --- account picker ---------------------------------------------------------

	const menu = () => document.getElementById('accountMenu');
	const menuButton = () => document.getElementById('accountBtn');
	const picking = () => Object.keys(accounts).length > 1;

	function renderPicker() {
		const chip = document.getElementById('plan');
		chip.textContent = current?.plan || '';
		chip.title = current?.plan || '';
		chip.hidden = !current?.plan;
		const row = document.getElementById('accountRow');
		row.hidden = !current;
		row.classList.toggle('account--single', !picking());
		if (picking()) {
			menuButton().setAttribute('aria-haspopup', 'menu');
			menuButton().setAttribute('aria-expanded', String(!menu().hidden));
		} else {
			menuButton().removeAttribute('aria-haspopup');
			menuButton().removeAttribute('aria-expanded');
		}
		if (row.hidden || !picking()) closeMenu(false);
		if (row.hidden) return;
		document.getElementById('accountName').textContent = accountName(current);
		const list = Object.values(accounts).sort((a, b) => Number(a.account) - Number(b.account));
		menu().replaceChildren(...list.map((snap) => {
			const item = document.createElement('button');
			item.type = 'button';
			item.className = 'menu__item';
			item.setAttribute('role', 'menuitemradio');
			item.setAttribute('aria-checked', String(snap.account === current?.account));
			item.dataset.account = snap.account;
			const name = document.createElement('span');
			name.className = 'menu__name';
			name.textContent = accountName(snap);
			const plan = document.createElement('span');
			plan.className = 'menu__plan';
			plan.textContent = snap.plan || '';
			item.append(name, plan);
			return item;
		}));
	}

	function openMenu() {
		menu().hidden = false;
		menuButton().setAttribute('aria-expanded', 'true');
		(menu().querySelector('[aria-checked="true"]') || menu().firstElementChild)?.focus();
	}

	function closeMenu(refocus) {
		if (menu().hidden) return;
		menu().hidden = true;
		menuButton().setAttribute('aria-expanded', 'false');
		if (refocus) menuButton().focus();
	}

	function pickAccount(account) {
		if (!accounts[account]) return;
		current = accounts[account];
		Promise.resolve(storage.set({ [GC.POPUP_ACCOUNT_KEY]: account })).catch(() => {});
		closeMenu(true);
		if (panel === 'usage') render();
		else renderPicker();
	}

	function wirePicker() {
		menuButton().addEventListener('click', () => {
			if (!picking()) return;
			if (menu().hidden) openMenu();
			else closeMenu(true);
		});
		menu().addEventListener('click', (e) => {
			const item = e.target.closest('.menu__item');
			if (item) pickAccount(item.dataset.account);
		});
		menu().addEventListener('keydown', (e) => {
			if (e.key === 'Tab') {
				e.preventDefault();
				closeMenu(true);
				return;
			}
			if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
			e.preventDefault();
			const items = [...menu().children];
			const at = items.indexOf(document.activeElement);
			items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
		});
		document.addEventListener('click', (e) => {
			if (!document.getElementById('accountRow').contains(e.target)) closeMenu(false);
		});
	}

	function setStatus(problem) {
		const el = document.getElementById('stamp');
		const parts = [];
		if (problem) parts.push(problem);
		if (current?.updatedAt) parts.push(formatStamp(current.updatedAt));
		el.textContent = parts.join('. ');
		el.classList.toggle('status--problem', Boolean(problem));
		el.title = current?.account && current.account !== '0' ? `gemini.google.com/u/${current.account}` : '';
	}

	function render() {
		const empty = document.getElementById('empty');
		const content = document.getElementById('content');
		renderPicker();
		const showEmpty = () => {
			empty.hidden = false;
			content.hidden = true;
			setStatus('');
		};
		if (!current) return showEmpty();

		const hasSession = PLATFORM.supportsSessionPool === false
			? false
			: renderWindow(current.session, 'session');
		if (PLATFORM.supportsSessionPool === false) {
			const sRow = document.getElementById('sessionRow');
			if (sRow) sRow.hidden = true;
		}
		const hasWeekly = renderWindow(current.weekly, 'weekly');
		if (!hasSession && !hasWeekly) return showEmpty();

		setStatus('');
		empty.hidden = true;
		content.hidden = false;
		syncSupportNudge();
	}

	// --- refresh ----------------------------------------------------------------

	async function requestHostAccess() {
		try {
			return !!(await GC.extApi()?.permissions?.request?.({ origins: [`${TARGET_ORIGIN}/*`] }));
		} catch {
			return false;
		}
	}

	async function fetchUsage(account) {
		const prefix = account && account !== '0' ? `/u/${account}` : '';
		const page = await fetch(`${GEMINI_ORIGIN}${prefix}/app`, { credentials: 'include' });
		if (!page.ok) throw new Error(String(page.status));
		if (prefix && page.url && !new URL(page.url).pathname.startsWith(`${prefix}/`)) return { signedOut: true };
		const html = await page.text();
		const field = (name) => (html.match(new RegExp(`"${name}":"([^"]+)"`)) || [])[1] || '';
		const at = field('SNlM0e');
		if (!at) return { signedOut: true };
		const query = new URLSearchParams({ rpcids: 'jSf9Qc', 'source-path': `${prefix}/usage`, bl: field('cfb2h'), 'f.sid': field('FdrFJe'), hl: 'en', rt: 'c' });
		const res = await fetch(`${GEMINI_ORIGIN}${prefix}/_/BardChatUi/data/batchexecute?${query}`, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
			body: new URLSearchParams({ 'f.req': JSON.stringify([[['jSf9Qc', '[]', null, 'generic']]]), at }).toString()
		});
		if (!res.ok) throw new Error(String(res.status));
		return { data: GC.batchAnswer(await res.text(), 'jSf9Qc'), email: GC.pageEmail(html) };
	}

	async function refresh() {
		const button = document.getElementById('refresh');
		if (button.getAttribute('aria-disabled') === 'true') return;
		button.classList.add('icon--busy');
		button.setAttribute('aria-disabled', 'true');
		document.getElementById('content').setAttribute('aria-busy', 'true');
		const account = /^\d{1,2}$/.test(current?.account) ? current.account : '0';
		const say = (problem) => {
			if (!current || current.account === account) setStatus(problem);
		};
		try {
			if (!(await requestHostAccess())) {
				say(tr('errNeedAccess', 'Refreshing needs access to Gemini'));
				return;
			}
			const customFetch = typeof PLATFORM.fetchUsage === 'function';
			const res = customFetch ? await PLATFORM.fetchUsage(account) : await fetchUsage(account);
			if (res?.signedOut) {
				say(tr('errSignIn', 'Sign in to Gemini to refresh'));
				return;
			}
			const parsed = res?.parsed || GC.parseUsage(res?.data);
			if (!parsed) throw new Error('no usage');
			const fresh = {
				...accounts[account],
				account,
				email: res.email || '',
				plan: res?.plan || accounts[account]?.plan || '',
				session: parsed.session,
				weekly: parsed.weekly,
				updatedAt: Date.now()
			};
			await storage.set({ [GC.snapshotKey(account)]: fresh });
			accounts[account] = fresh;
			if (!current || current.account === account) current = fresh;
			if (panel === 'usage') render();
			else renderPicker();
		} catch {
			say(tr('errRefreshFailed', "Couldn't refresh"));
		} finally {
			button.classList.remove('icon--busy');
			button.removeAttribute('aria-disabled');
			document.getElementById('content').removeAttribute('aria-busy');
		}
	}

	// --- panels -----------------------------------------------------------------

	const PANELS = {
		usage: { titleKey: 'panelCockpit', titleFallback: 'Orbit Cockpit', tab: 'tabUsage' },
		enhance: { titleKey: 'panelEnhance', titleFallback: 'Enhancements', panel: 'enhance', tab: 'tabEnhance' },
		settings: { titleKey: 'panelSettings', titleFallback: 'Workspace Settings', panel: 'settings', tab: 'tabSettings' },
		feedback: { titleKey: 'panelFeedback', titleFallback: 'Send feedback', panel: 'feedback', button: 'feedbackBtn' }
	};

	let panel = 'usage';

	function showPanel(name) {
		const from = panel;
		panel = PANELS[name] ? name : 'usage';
		if (document.body?.dataset) document.body.dataset.panel = panel;
		for (const [key, spec] of Object.entries(PANELS)) {
			if (spec.panel) {
				const panelEl = document.getElementById(spec.panel);
				if (panelEl) panelEl.hidden = key !== panel;
			}
			if (spec.button) {
				document.getElementById(spec.button)?.setAttribute('aria-expanded', String(key === panel));
			}
			if (spec.tab) {
				document.getElementById(spec.tab)?.setAttribute('aria-selected', String(key === panel));
			}
		}
		document.getElementById('title').textContent = tr(PANELS[panel].titleKey, PANELS[panel].titleFallback);
		const onUsage = panel === 'usage';
		const onFeedback = panel === 'feedback';
		const navTabs = document.getElementById('navTabs');
		if (navTabs) navTabs.hidden = onFeedback;
		const viewHead = document.getElementById('viewHead');
		if (viewHead) viewHead.hidden = !onFeedback;
		document.getElementById('back').hidden = !onFeedback;
		const cockpit = document.getElementById('cockpit');
		if (cockpit) cockpit.hidden = !onUsage;
		document.getElementById('stamp').hidden = !onUsage;
		if (onUsage) {
			render();
			if (from !== 'usage') {
				const returnTarget = PANELS[from]?.button || PANELS[from]?.tab;
				if (returnTarget) document.getElementById(returnTarget)?.focus?.();
			}
		} else {
			document.getElementById('content').hidden = true;
			document.getElementById('empty').hidden = true;
			renderPicker();
			const focusSel = panel === 'feedback'
				? '#feedbackText'
				: panel === 'enhance'
					? '#enhance button, #enhance input'
					: '#settings input';
			document.querySelector(focusSel)?.focus?.();
		}
	}

	const togglePanel = (name) => showPanel(panel === name ? 'usage' : name);

	async function describeBrowser() {
		const ua = navigator.userAgent;
		let name = 'Unknown browser';
		try {
			if (navigator.brave && (await navigator.brave.isBrave())) name = 'Brave';
		} catch {
			// not Brave
		}
		if (name === 'Unknown browser') {
			if (/\bFirefox\//.test(ua)) name = 'Firefox';
			else if (/\bEdgA?\//.test(ua)) name = 'Edge';
			else if (/\bOPR\//.test(ua)) name = 'Opera';
			else if (/\bVivaldi\//.test(ua)) name = 'Vivaldi';
			else if (/\bChrome\//.test(ua)) name = 'Chrome';
		}
		const version = (ua.match(/(?:Firefox|Edg|OPR|Vivaldi|Chrome)\/(\d+)/) || [])[1];
		const platforms = { Mac: 'macOS', Win: 'Windows', Linux: 'Linux', Android: 'Android', CrOS: 'ChromeOS' };
		const key = (/(Mac|Win|Linux|Android|CrOS)/.exec(ua) || [])[1];
		return [name, version, platforms[key] && `on ${platforms[key]}`].filter(Boolean).join(' ');
	}

	function runtimeVersion() {
		try {
			return GC.extApi()?.runtime?.getManifest?.().version || 'unknown';
		} catch {
			return 'unknown';
		}
	}

	const yn = (v) => (v ? 'yes' : 'no');

	function diagLines(d) {
		if (!d || typeof d !== 'object') return [];
		const buildHost = PLATFORM.brandLabel || 'Gemini';
		const lines = [
			`${buildHost} build: ${d.build || 'unknown'}, theme ${d.theme || 'unknown'}`,
			`Layout: chip=${d.chip || 'none'}, export=${d.export || d.header || 'none'}, composer=${d.composer || 'none'}`,
			`Shown: tokens=${yn(d.tokens)} usageRow=${yn(d.usageRow)} export=${yn(d.exportBtn)}`,
			`Usage from: ${d.usageFrom || 'unknown'}`
		];
		if (Array.isArray(d.floating) && d.floating.length) lines.push(`Floating, no place found: ${d.floating.join(', ')}`);
		if (Array.isArray(d.disabled) && d.disabled.length) lines.push(`Turned off in settings: ${d.disabled.join(', ')}`);
		if (Array.isArray(d.errors) && d.errors.length) lines.push(`Errors: ${d.errors.join('; ')}`);
		return lines;
	}

	async function openIssue() {
		const description = document.getElementById('feedbackText').value.trim();
		if (!description) return;
		const diag = (await GC.storageGet(GC.DIAG_KEY))?.[GC.DIAG_KEY];
		const hostLabel = PLATFORM.hostLabel || 'gemini.google.com';
		const brandLabel = PLATFORM.brandLabel || 'Gemini';
		const facts = [
			`Extension: ${runtimeVersion()}`,
			`Browser: ${await describeBrowser()}`,
			`Plan: ${current?.plan || diag?.plan || 'unknown'}`,
			...(diag || current ? [] : [`Seen on ${hostLabel}: no (no ${brandLabel} tab has reported since install or reload)`]),
			...diagLines(diag)
		];
		const cut = (text, n) => Array.from(text).slice(0, n).join('');
		const sep = ISSUES_URL.includes('?') ? '&' : '?';
		const build = (text) => `${ISSUES_URL}${sep}title=${encodeURIComponent(cut(description.split('\n')[0], 70))}&body=${encodeURIComponent(`${text}\n\n---\n${facts.join('\n')}\n`)}`;
		let sent = description;
		let url = build(sent);
		while (url.length > MAX_ISSUE_URL && sent.length > 1) {
			sent = cut(sent, Math.floor(Array.from(sent).length * 0.9));
			url = build(`${sent}\n\n[cut to fit the link; paste the rest from the extension's feedback box]`);
		}
		window.open(url, '_blank', 'noopener');
		if (sent === description) {
			document.getElementById('feedbackText').value = '';
			storage.remove(DRAFT_KEY);
		}
		showPanel('usage');
	}

	function wireFeedback() {
		const text = document.getElementById('feedbackText');
		const send = document.getElementById('feedbackSend');
		const sync = () => {
			send.disabled = !text.value.trim();
		};
		GC.storageGet(DRAFT_KEY).then((items) => {
			const draft = items?.[DRAFT_KEY];
			if (typeof draft === 'string' && draft && !text.value) text.value = draft;
			sync();
		});
		let saveTimer = null;
		text.addEventListener('input', () => {
			sync();
			clearTimeout(saveTimer);
			saveTimer = setTimeout(() => Promise.resolve(storage.set({ [DRAFT_KEY]: text.value })).catch(() => {}), 250);
		});
		sync();
		send.addEventListener('click', openIssue);
		document.getElementById('feedbackCancel').addEventListener('click', () => showPanel('usage'));
		document.getElementById('feedbackBtn').addEventListener('click', () => togglePanel('feedback'));
	}

	// --- Direct Model & Thinking Level Deck + Workspace Settings ----------------

	const CUSTOM_MODEL = '__custom__';

	function wireSettings() {
		const boxes = [...document.querySelectorAll('.opt input[data-key]')];
		const modelListEl = document.getElementById('modelList');
		const customEl = document.getElementById('defaultModelCustom');
		const hintEl = document.getElementById('modelHint');
		const thinkingGroupEl = document.getElementById('thinkingGroup');
		const themeGroupEl = document.getElementById('themeGroup');
		const langGroupEl = document.getElementById('langGroup');
		const pasteThresholdGroupEl = document.getElementById('pasteThresholdGroup');
		const pasteThresholdBadgeEl = document.getElementById('pasteThresholdBadge');
		const wideModeGroupEl = document.getElementById('wideModeGroup');
		const contextModeGroupEl = document.getElementById('contextModeGroup');
		const navTabsEl = document.getElementById('navTabs');
		const savePillEl = document.getElementById('savePill');
		const scanBtnEl = document.getElementById('scanModelsBtn');
		let savedDefaultModel = '';
		let savedThinkingLevel = '';
		let savedPopupTheme = currentPopupTheme;
		let savedLanguage = currentLanguage;
		let savedPasteThreshold = normalizePasteThreshold(GC.SETTINGS_DEFAULTS?.pasteAsFileThreshold);
		let savedWideMode = normalizeWideMode(GC.SETTINGS_DEFAULTS?.wideMode);
		let savedContextEstimateMode = normalizeContextEstimateMode(GC.SETTINGS_DEFAULTS?.contextEstimateMode);
		let knownModels = [];
		let customMode = false;
		let savePillTimer = null;
		let scanTimer = null;
		let activeScanReq = 0;

		const flashPill = (label) => {
			if (!savePillEl) return;
			savePillEl.textContent = label;
			savePillEl.classList.add('is-saved');
			clearTimeout(savePillTimer);
			savePillTimer = setTimeout(() => {
				savePillEl.textContent = tr('autoSaveLabel', 'Auto-save');
				savePillEl.classList.remove('is-saved');
			}, 1400);
		};

		const flashSaved = () => flashPill(tr('savedLabel', 'Saved'));

		const finishScanUi = (synced = false) => {
			clearTimeout(scanTimer);
			scanTimer = null;
			activeScanReq = 0;
			scanBtnEl?.classList.remove('is-scanning');
			if (synced) flashPill(tr('syncedLabel', 'Synced'));
		};

		const buildNextSettings = (overrides = {}) => {
			const next = {};
			for (const other of boxes) next[other.dataset.key] = other.checked;
			next.defaultModel = typeof overrides.defaultModel === 'string' ? overrides.defaultModel : savedDefaultModel;
			next.defaultThinkingLevel = typeof overrides.defaultThinkingLevel === 'string' ? overrides.defaultThinkingLevel : savedThinkingLevel;
			next.popupTheme = normalizePopupTheme(overrides.popupTheme !== undefined ? overrides.popupTheme : savedPopupTheme);
			next.language = normalizeLanguage(overrides.language !== undefined ? overrides.language : savedLanguage);
			next.pasteAsFileThreshold = normalizePasteThreshold(overrides.pasteAsFileThreshold !== undefined ? overrides.pasteAsFileThreshold : savedPasteThreshold);
			next.wideMode = normalizeWideMode(overrides.wideMode !== undefined ? overrides.wideMode : savedWideMode);
			next.contextEstimateMode = normalizeContextEstimateMode(overrides.contextEstimateMode !== undefined ? overrides.contextEstimateMode : savedContextEstimateMode);
			return next;
		};

		const renderPasteThreshold = () => {
			if (pasteThresholdGroupEl) {
				for (const btn of [...pasteThresholdGroupEl.children]) {
					const val = normalizePasteThreshold(btn.dataset?.threshold);
					btn.setAttribute('aria-checked', String(val === savedPasteThreshold));
				}
			}
			if (pasteThresholdBadgeEl) {
				const off = savedPasteThreshold === 0;
				pasteThresholdBadgeEl.classList.toggle('is-off', off);
				const shortNum = savedPasteThreshold >= 1000 ? `${Math.round(savedPasteThreshold / 1000)}K` : String(savedPasteThreshold);
				pasteThresholdBadgeEl.textContent = off
					? tr('pasteFileBadgeOff', 'Off')
					: tr('pasteFileBadgeChars', '{n} chars', { n: shortNum });
			}
		};

		const renderWideModeButtons = () => {
			if (!wideModeGroupEl) return;
			for (const btn of [...wideModeGroupEl.children]) {
				const mode = normalizeWideMode(btn.dataset?.wide);
				btn.setAttribute('aria-checked', String(mode === savedWideMode));
			}
		};

		const renderContextModeButtons = () => {
			if (!contextModeGroupEl) return;
			for (const btn of [...contextModeGroupEl.children]) {
				const mode = normalizeContextEstimateMode(btn.dataset?.contextMode);
				btn.setAttribute('aria-checked', String(mode === savedContextEstimateMode));
			}
		};

		const renderThemeButtons = () => {
			if (!themeGroupEl) return;
			for (const btn of [...themeGroupEl.children]) {
				const mode = normalizePopupTheme(btn.dataset?.theme);
				btn.setAttribute('aria-checked', String(mode === savedPopupTheme));
			}
		};

		const renderLangButtons = () => {
			if (!langGroupEl) return;
			for (const btn of [...langGroupEl.children]) {
				const mode = normalizeLanguage(btn.dataset?.lang);
				btn.setAttribute('aria-checked', String(mode === savedLanguage));
			}
		};

		const renderThinkingButtons = () => {
			if (!thinkingGroupEl) return;
			const buttons = [...thinkingGroupEl.children];
			for (const btn of buttons) {
				const lvl = btn.dataset?.level || '';
				const active = !savedThinkingLevel
					? lvl === ''
					: (GC.matchThinkingLevel ? GC.matchThinkingLevel(lvl, savedThinkingLevel) : lvl === savedThinkingLevel);
				btn.setAttribute('aria-checked', String(active));
			}
		};

		const renderModelDeck = () => {
			if (!modelListEl) return;
			const matchedKnown = savedDefaultModel
				? knownModels.find((m) => m.toLowerCase() === savedDefaultModel.toLowerCase())
				: '';
			const isCustomActive = customMode || (Boolean(savedDefaultModel) && !matchedKnown);

			const entries = [
				{ value: '', label: tr('modelOff', 'Off') },
				...knownModels.map((name) => ({ value: name, label: name })),
				{ value: CUSTOM_MODEL, label: tr('modelCustom', 'Custom\u2026') }
			];

			modelListEl.replaceChildren(...entries.map((entry) => {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = 'model-pill';
				btn.setAttribute('role', 'radio');
				btn.dataset.model = entry.value;
				const checked = entry.value === CUSTOM_MODEL
					? isCustomActive
					: !isCustomActive && entry.value.toLowerCase() === (matchedKnown || '').toLowerCase();
				btn.setAttribute('aria-checked', String(checked));

				const orb = document.createElement('span');
				orb.className = 'model-pill__orb';
				orb.setAttribute('aria-hidden', 'true');
				const label = document.createElement('span');
				label.className = 'model-pill__label';
				label.textContent = entry.label;
				label.title = entry.label;
				btn.append(orb, label);
				return btn;
			}));

			if (customEl) {
				customEl.hidden = !isCustomActive;
				if (isCustomActive && savedDefaultModel && !matchedKnown && customEl.value !== savedDefaultModel) {
					customEl.value = savedDefaultModel;
				}
			}
			if (hintEl) hintEl.hidden = knownModels.length >= 2;
		};

		const persistDefaultModel = (value) => {
			const cleaned = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 48);
			const prev = savedDefaultModel;
			savedDefaultModel = cleaned;
			return Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings({ defaultModel: cleaned }) }))
				.then(() => { flashSaved(); })
				.catch(() => {
					savedDefaultModel = prev;
					renderModelDeck();
				});
		};

		const persistThinkingLevel = (value) => {
			const parsed = value && GC.parseThinkingLevel ? GC.parseThinkingLevel(value)?.canonical || '' : '';
			const prev = savedThinkingLevel;
			savedThinkingLevel = parsed;
			renderThinkingButtons();
			return Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings({ defaultThinkingLevel: parsed }) }))
				.then(() => { flashSaved(); })
				.catch(() => {
					savedThinkingLevel = prev;
					renderThinkingButtons();
				});
		};

		const persistPopupTheme = (value) => {
			const normalized = normalizePopupTheme(value);
			const prev = savedPopupTheme;
			savedPopupTheme = normalized;
			applyPopupTheme(normalized);
			renderThemeButtons();
			return Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings({ popupTheme: normalized }) }))
				.catch(() => {
					savedPopupTheme = prev;
					applyPopupTheme(prev);
					renderThemeButtons();
				});
		};

		const persistPasteThreshold = (value) => {
			const normalized = normalizePasteThreshold(value);
			const prev = savedPasteThreshold;
			savedPasteThreshold = normalized;
			renderPasteThreshold();
			return Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings({ pasteAsFileThreshold: normalized }) }))
				.catch(() => {
					savedPasteThreshold = prev;
					renderPasteThreshold();
				});
		};

		const persistWideMode = (value) => {
			const normalized = normalizeWideMode(value);
			const prev = savedWideMode;
			savedWideMode = normalized;
			renderWideModeButtons();
			return Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings({ wideMode: normalized }) }))
				.catch(() => {
					savedWideMode = prev;
					renderWideModeButtons();
				});
		};

		const persistContextEstimateMode = (value) => {
			const normalized = normalizeContextEstimateMode(value);
			const prev = savedContextEstimateMode;
			savedContextEstimateMode = normalized;
			renderContextModeButtons();
			return Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings({ contextEstimateMode: normalized }) }))
				.catch(() => {
					savedContextEstimateMode = prev;
					renderContextModeButtons();
				});
		};

		const persistLanguage = (value) => {
			const normalized = normalizeLanguage(value);
			const prev = savedLanguage;
			savedLanguage = normalized;
			applyPopupLanguage(normalized);
			renderLangButtons();
			renderModelDeck();
			renderThinkingButtons();
			renderPasteThreshold();
			renderWideModeButtons();
			renderContextModeButtons();
			if (panel === 'usage') render();
			else {
				document.getElementById('title').textContent = tr(PANELS[panel].titleKey, PANELS[panel].titleFallback);
				renderPicker();
			}
			return Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings({ language: normalized }) }))
				.catch(() => {
					savedLanguage = prev;
					applyPopupLanguage(prev);
					renderLangButtons();
					renderModelDeck();
					renderPasteThreshold();
					renderWideModeButtons();
					renderContextModeButtons();
				});
		};

		const loadSettingsUi = (raw) => {
			const merged = { ...GC.SETTINGS_DEFAULTS, ...(raw || {}) };
			for (const box of boxes) box.checked = merged[box.dataset.key] !== false;
			savedDefaultModel = typeof merged.defaultModel === 'string' ? merged.defaultModel.trim() : '';
			savedThinkingLevel = typeof merged.defaultThinkingLevel === 'string' && GC.parseThinkingLevel
				? GC.parseThinkingLevel(merged.defaultThinkingLevel)?.canonical || ''
				: '';
			savedPopupTheme = normalizePopupTheme(merged.popupTheme);
			applyPopupTheme(savedPopupTheme);
			savedLanguage = normalizeLanguage(merged.language);
			applyPopupLanguage(savedLanguage);
			savedPasteThreshold = normalizePasteThreshold(merged.pasteAsFileThreshold);
			savedWideMode = normalizeWideMode(merged.wideMode);
			savedContextEstimateMode = normalizeContextEstimateMode(merged.contextEstimateMode);
			renderModelDeck();
			renderThinkingButtons();
			renderThemeButtons();
			renderLangButtons();
			renderPasteThreshold();
			renderWideModeButtons();
			renderContextModeButtons();
		};

		Promise.all([
			GC.storageGet(GC.SETTINGS_KEY),
			GC.KNOWN_MODELS_KEY ? GC.storageGet(GC.KNOWN_MODELS_KEY) : Promise.resolve(null)
		]).then(([settingsItems, modelItems]) => {
			const rawModels = GC.KNOWN_MODELS_KEY ? modelItems?.[GC.KNOWN_MODELS_KEY] : null;
			if (Array.isArray(rawModels)) {
				knownModels = GC.cleanModelList ? GC.cleanModelList(rawModels) : rawModels.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim());
				// Self-heal polluted legacy storage entries from older builds immediately.
				if (knownModels.length !== rawModels.length || knownModels.some((v, i) => v !== rawModels[i])) {
					Promise.resolve(storage.set({ [GC.KNOWN_MODELS_KEY]: knownModels })).catch(() => {});
				}
			}
			loadSettingsUi(settingsItems?.[GC.SETTINGS_KEY]);
			if (panel === 'usage' && current) render();
			else if (panel !== 'usage') document.getElementById('title').textContent = tr(PANELS[panel].titleKey, PANELS[panel].titleFallback);
		});

		GC.extApi()?.storage?.onChanged?.addListener?.((changes, area) => {
			if (area !== 'local') return;
			if (changes[GC.SETTINGS_KEY]?.newValue) {
				loadSettingsUi(changes[GC.SETTINGS_KEY].newValue);
			}
			if (GC.KNOWN_MODELS_KEY && changes[GC.KNOWN_MODELS_KEY]) {
				const raw = changes[GC.KNOWN_MODELS_KEY].newValue;
				if (Array.isArray(raw)) {
					knownModels = GC.cleanModelList ? GC.cleanModelList(raw) : raw.filter((m) => typeof m === 'string' && m.trim());
					renderModelDeck();
					if (activeScanReq) finishScanUi(true);
				}
			}
			if (GC.MODEL_SCAN_KEY && changes[GC.MODEL_SCAN_KEY]) {
				const scan = changes[GC.MODEL_SCAN_KEY].newValue;
				if (activeScanReq && scan?.req === activeScanReq && scan.done) {
					finishScanUi(true);
				}
			}
		});

		if (scanBtnEl && GC.MODEL_SCAN_KEY) {
			scanBtnEl.addEventListener('click', () => {
				const req = Date.now();
				activeScanReq = req;
				scanBtnEl.classList.add('is-scanning');
				if (savePillEl) {
					clearTimeout(savePillTimer);
					savePillEl.textContent = tr('scanningLabel', 'Scanning\u2026');
					savePillEl.classList.add('is-saved');
				}
				clearTimeout(scanTimer);
				scanTimer = setTimeout(() => {
					finishScanUi(false);
					if (savePillEl) {
						savePillEl.textContent = tr('autoSaveLabel', 'Auto-save');
						savePillEl.classList.remove('is-saved');
					}
				}, 1800);
				Promise.resolve(storage.set({ [GC.MODEL_SCAN_KEY]: { req, done: 0 } })).catch(() => {
					finishScanUi(false);
				});
			});
		}

		for (const box of boxes) {
			box.addEventListener('change', () => {
				Promise.resolve(storage.set({ [GC.SETTINGS_KEY]: buildNextSettings() })).catch(() => { box.checked = !box.checked; });
			});
		}

		if (modelListEl) {
			modelListEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.model-pill') : e.target;
				if (!btn || !('model' in (btn.dataset || {}))) return;
				const chosen = btn.dataset.model;
				if (chosen === CUSTOM_MODEL) {
					customMode = true;
					renderModelDeck();
					if (customEl) {
						customEl.focus?.();
						if (customEl.value?.trim()) persistDefaultModel(customEl.value);
					}
				} else {
					customMode = false;
					if (customEl) customEl.value = '';
					savedDefaultModel = chosen;
					renderModelDeck();
					persistDefaultModel(chosen);
				}
			});
		}

		if (customEl) {
			let customTimer = null;
			customEl.addEventListener('input', () => {
				clearTimeout(customTimer);
				customTimer = setTimeout(() => persistDefaultModel(customEl.value), 250);
			});
			customEl.addEventListener('change', () => {
				clearTimeout(customTimer);
				persistDefaultModel(customEl.value);
			});
		}

		if (thinkingGroupEl && PLATFORM.supportsThinkingLevel === false) {
			thinkingGroupEl.hidden = true;
			const headEl = thinkingGroupEl.previousElementSibling;
			if (headEl) headEl.hidden = true;
			const divEl = headEl?.previousElementSibling;
			if (divEl?.classList?.contains('card-divider')) divEl.hidden = true;
		}
		if (thinkingGroupEl) {
			thinkingGroupEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.seg-btn') : e.target;
				if (!btn || !('level' in (btn.dataset || {}))) return;
				persistThinkingLevel(btn.dataset.level);
			});
		}

		if (themeGroupEl) {
			themeGroupEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.seg-btn') : e.target;
				if (!btn || !('theme' in (btn.dataset || {}))) return;
				persistPopupTheme(btn.dataset.theme);
			});
		}

		if (langGroupEl) {
			langGroupEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.seg-btn') : e.target;
				if (!btn || !('lang' in (btn.dataset || {}))) return;
				persistLanguage(btn.dataset.lang);
			});
		}

		if (pasteThresholdGroupEl) {
			pasteThresholdGroupEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.seg-btn') : e.target;
				if (!btn || !('threshold' in (btn.dataset || {}))) return;
				persistPasteThreshold(btn.dataset.threshold);
			});
		}

		if (wideModeGroupEl) {
			wideModeGroupEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.seg-btn') : e.target;
				if (!btn || !('wide' in (btn.dataset || {}))) return;
				persistWideMode(btn.dataset.wide);
			});
		}

		if (contextModeGroupEl) {
			contextModeGroupEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.seg-btn') : e.target;
				if (!btn || !('contextMode' in (btn.dataset || {}))) return;
				persistContextEstimateMode(btn.dataset.contextMode);
			});
		}

		if (navTabsEl) {
			navTabsEl.addEventListener('click', (e) => {
				const btn = e.target?.closest ? e.target.closest('.nav-tab') : e.target;
				if (!btn || !btn.dataset?.tab) return;
				showPanel(btn.dataset.tab);
			});
		}

		// Shared payload builder for both local JSON and Google Drive backups.
		const buildBackupPayload = async () => {
			const [sItems, fItems, snItems] = await Promise.all([
				GC.storageGet(GC.SETTINGS_KEY),
				GC.FOLDERS_KEY ? GC.storageGet(GC.FOLDERS_KEY) : Promise.resolve(null),
				GC.SNIPPETS_KEY ? GC.storageGet(GC.SNIPPETS_KEY) : Promise.resolve(null)
			]);
			return {
				schema: GC.BACKUP_SCHEMA || 'exslr-orbit-backup',
				version: GC.BACKUP_VERSION || 2,
				exportedAt: new Date().toISOString(),
				settings: GC.sanitizeSettings ? GC.sanitizeSettings(sItems?.[GC.SETTINGS_KEY]) : buildNextSettings(),
				folders: GC.sanitizeFoldersStore ? GC.sanitizeFoldersStore(fItems?.[GC.FOLDERS_KEY]) : { collapsedSection: false, showAll: false, folders: [] },
				snippets: GC.sanitizeSnippetsStore ? GC.sanitizeSnippetsStore(snItems?.[GC.SNIPPETS_KEY]) : { items: [] }
			};
		};

		const applyRestoredData = async (data) => {
			const updates = {};
			if (data.settings) updates[GC.SETTINGS_KEY] = data.settings;
			if (data.folders && GC.FOLDERS_KEY) updates[GC.FOLDERS_KEY] = data.folders;
			if (data.snippets && GC.SNIPPETS_KEY) updates[GC.SNIPPETS_KEY] = data.snippets;
			await storage.set(updates);
			if (data.settings) loadSettingsUi(data.settings);
			const fCount = typeof GC.countTotalFolders === 'function'
				? GC.countTotalFolders(data.folders)
				: (data.folders?.folders?.length || 0);
			const sCount = data.snippets?.items?.length || 0;
			return { fCount, sCount };
		};

		// Google Drive cloud backup & 3-version restore (top section of backup card).
		const driveMetaEl = document.getElementById('driveMeta');
		const driveStatusBadge = document.getElementById('driveStatusBadge');
		const driveStatusText = document.getElementById('driveStatusText');
		const driveDisconnectBtn = document.getElementById('driveDisconnectBtn');
		const driveDescEl = document.getElementById('driveDesc');
		const driveLastBackupEl = document.getElementById('driveLastBackup');
		const driveConnectWrap = document.getElementById('driveConnectWrap');
		const driveConnectBtn = document.getElementById('driveConnectBtn');
		const driveConnectLabel = document.getElementById('driveConnectLabel');
		const driveActionsEl = document.getElementById('driveActions');
		const driveUploadBtn = document.getElementById('driveUploadBtn');
		const driveUploadLabel = document.getElementById('driveUploadLabel');
		const driveRestoreBtn = document.getElementById('driveRestoreBtn');
		const driveRestoreLabel = document.getElementById('driveRestoreLabel');
		const driveListEl = document.getElementById('driveBackupList');
		const driveStatusMsgEl = document.getElementById('driveStatusMsg');

		let driveState = { state: 'disconnected', lastBackupAt: 0 };
		let driveListOpen = false;
		let driveItems = [];
		let driveConfirmId = '';
		let driveBusy = false;

		const setDriveStatusMsg = (msg, isError = false) => {
			if (!driveStatusMsgEl) return;
			driveStatusMsgEl.textContent = msg || '';
			driveStatusMsgEl.hidden = !msg;
			driveStatusMsgEl.classList.toggle('backup-status--error', isError);
		};

		const formatDriveTime = (raw) => {
			const ts = typeof raw === 'number' ? raw : Date.parse(raw || '');
			if (!Number.isFinite(ts) || ts <= 0) return '';
			const d = new Date(ts);
			const pad = (n) => String(n).padStart(2, '0');
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
		};

		const renderDriveUi = () => {
			const st = driveState.state;
			const connected = st === 'connected';
			const expired = st === 'expired';
			const disconnected = !connected && !expired;

			if (driveMetaEl) driveMetaEl.hidden = disconnected;
			if (driveStatusBadge) driveStatusBadge.classList.toggle('is-expired', expired);
			if (driveStatusText) {
				driveStatusText.textContent = expired
					? tr('driveExpiredBadge', 'Authorization expired')
					: tr('driveConnectedBadge', 'Connected');
			}
			if (driveDescEl) driveDescEl.hidden = connected;
			if (driveLastBackupEl) {
				const formatted = formatDriveTime(driveState.lastBackupAt);
				driveLastBackupEl.hidden = disconnected || !formatted;
				driveLastBackupEl.textContent = formatted ? tr('driveLastBackup', 'Last backup: {time}', { time: formatted }) : '';
			}
			if (driveConnectWrap) driveConnectWrap.hidden = connected;
			if (driveConnectLabel) {
				driveConnectLabel.textContent = expired
					? tr('driveReconnectBtn', 'Reconnect Google Drive')
					: tr('driveConnectBtn', 'Connect Google Drive');
			}
			if (driveActionsEl) driveActionsEl.hidden = !connected;
			if (driveRestoreLabel) {
				driveRestoreLabel.textContent = driveListOpen
					? tr('driveRestoreCloseBtn', 'Hide list')
					: tr('driveRestoreBtn', 'Restore');
			}
			if (!connected) {
				driveListOpen = false;
				driveConfirmId = '';
				if (driveListEl) driveListEl.hidden = true;
			}
		};

		const renderDriveList = () => {
			if (!driveListEl) return;
			driveListEl.hidden = !driveListOpen || driveItems.length === 0;
			if (driveListEl.hidden) {
				driveListEl.replaceChildren();
				return;
			}
			const rows = driveItems.map((item, idx) => {
				const row = document.createElement('div');
				row.className = 'drive-item';

				if (driveConfirmId === item.id) {
					const ask = document.createElement('span');
					ask.className = 'drive-confirm-text';
					ask.textContent = tr('driveConfirmText', 'Overwrite local data with this backup?');

					const act = document.createElement('div');
					act.className = 'drive-item__actions';

					const cancelBtn = document.createElement('button');
					cancelBtn.type = 'button';
					cancelBtn.className = 'drive-mini-btn';
					cancelBtn.textContent = tr('driveConfirmCancel', 'Cancel');
					cancelBtn.disabled = driveBusy;
					cancelBtn.addEventListener('click', () => {
						driveConfirmId = '';
						renderDriveList();
					});

					const okBtn = document.createElement('button');
					okBtn.type = 'button';
					okBtn.className = 'drive-mini-btn drive-mini-btn--primary';
					okBtn.textContent = tr('driveConfirmOk', 'Confirm');
					okBtn.disabled = driveBusy;
					okBtn.addEventListener('click', async () => {
						if (driveBusy || !GC.DriveSync) return;
						driveBusy = true;
						if (driveUploadBtn) driveUploadBtn.disabled = true;
						if (driveRestoreBtn) driveRestoreBtn.disabled = true;
						setDriveStatusMsg(tr('driveRestoringMsg', 'Restoring backup\u2026'), false);
						renderDriveList();
						try {
							const dl = await GC.DriveSync.downloadBackup(item.id);
							if (!dl?.ok) {
								driveListOpen = false;
								driveConfirmId = '';
								await refreshDriveStatus();
								setDriveStatusMsg(tr('driveExpiredMsg', 'Google Drive authorization expired. Please reconnect and try again.'), true);
								return;
							}
							const { fCount, sCount } = await applyRestoredData(dl.data);
							driveListOpen = false;
							driveConfirmId = '';
							setDriveStatusMsg(tr('backupRestoredMsg', 'Restored settings, {folders} folders, {items} templates', {
								folders: fCount,
								items: sCount
							}), false);
						} catch {
							await GC.DriveSync.markExpired?.();
							driveListOpen = false;
							driveConfirmId = '';
							await refreshDriveStatus();
							setDriveStatusMsg(tr('driveExpiredMsg', 'Google Drive authorization expired. Please reconnect and try again.'), true);
						} finally {
							driveBusy = false;
							if (driveUploadBtn) driveUploadBtn.disabled = false;
							if (driveRestoreBtn) driveRestoreBtn.disabled = false;
							renderDriveUi();
							renderDriveList();
						}
					});

					act.append(cancelBtn, okBtn);
					row.append(ask, act);
					return row;
				}

				const info = document.createElement('div');
				info.className = 'drive-item__info';
				const timeRow = document.createElement('div');
				timeRow.className = 'drive-item__time';
				const timeText = document.createElement('span');
				timeText.textContent = formatDriveTime(item.createdTime) || item.name;
				timeRow.appendChild(timeText);
				if (idx === 0) {
					const tag = document.createElement('span');
					tag.className = 'drive-item__tag';
					tag.textContent = tr('driveLatestTag', 'Latest');
					timeRow.appendChild(tag);
				}
				const meta = document.createElement('span');
				meta.className = 'drive-item__meta';
				meta.textContent = tr('driveVersionMeta', '{folders} folders \u00b7 {items} templates', {
					folders: item.folderCount || 0,
					items: item.snippetCount || 0
				});
				info.append(timeRow, meta);

				const act = document.createElement('div');
				act.className = 'drive-item__actions';
				const restoreItemBtn = document.createElement('button');
				restoreItemBtn.type = 'button';
				restoreItemBtn.className = 'drive-mini-btn drive-mini-btn--primary';
				restoreItemBtn.textContent = tr('driveItemRestoreBtn', 'Restore');
				restoreItemBtn.disabled = driveBusy;
				restoreItemBtn.addEventListener('click', () => {
					driveConfirmId = item.id;
					renderDriveList();
				});
				act.appendChild(restoreItemBtn);

				row.append(info, act);
				return row;
			});
			driveListEl.replaceChildren(...rows);
		};

		const refreshDriveStatus = async () => {
			if (!GC.DriveSync?.getLocalStatus) return;
			try {
				driveState = await GC.DriveSync.getLocalStatus();
			} catch {
				driveState = { state: 'disconnected', lastBackupAt: 0 };
			}
			renderDriveUi();
		};

		driveConnectBtn?.addEventListener('click', () => {
			const api = GC.extApi?.();
			const authUrl = api?.runtime?.getURL ? api.runtime.getURL('src/sync/drive-auth.html') : 'src/sync/drive-auth.html';
			const width = 480;
			const height = 540;
			const left = Math.max(0, Math.round(((globalThis.screen?.availWidth || 1280) - width) / 2));
			const top = Math.max(0, Math.round(((globalThis.screen?.availHeight || 800) - height) / 2));
			if (api?.windows && typeof api.windows.create === 'function') {
				try {
					api.windows.create({ url: authUrl, type: 'popup', width, height, left, top, focused: true });
					return;
				} catch {
					// Fallback below.
				}
			}
			const opened = window.open(authUrl, 'exslr-orbit-drive-auth', `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
			if (!opened && api?.tabs && typeof api.tabs.create === 'function') {
				try {
					api.tabs.create({ url: authUrl });
				} catch {
					// Ignore fallback failure.
				}
			}
		});

		driveDisconnectBtn?.addEventListener('click', async () => {
			if (!GC.DriveSync?.disconnect || driveBusy) return;
			await GC.DriveSync.disconnect();
			driveListOpen = false;
			driveItems = [];
			driveConfirmId = '';
			await refreshDriveStatus();
			renderDriveList();
			setDriveStatusMsg(tr('driveDisconnectedMsg', 'Disconnected from Google Drive'), false);
		});

		driveUploadBtn?.addEventListener('click', async () => {
			if (!GC.DriveSync?.uploadBackup || driveBusy) return;
			driveBusy = true;
			driveListOpen = false;
			driveConfirmId = '';
			driveUploadBtn.disabled = true;
			if (driveRestoreBtn) driveRestoreBtn.disabled = true;
			if (driveUploadLabel) driveUploadLabel.textContent = tr('driveUploadingBtn', 'Backing up\u2026');
			setDriveStatusMsg('', false);
			renderDriveList();
			try {
				const payload = await buildBackupPayload();
				const res = await GC.DriveSync.uploadBackup(payload);
				await refreshDriveStatus();
				if (!res?.ok) {
					setDriveStatusMsg(tr('driveExpiredMsg', 'Google Drive authorization expired. Please reconnect and try again.'), true);
					return;
				}
				setDriveStatusMsg(tr('driveUploadedMsg', 'Backed up to Google Drive (kept {n} versions)', {
					n: res.keptCount || 1
				}), false);
			} catch {
				await GC.DriveSync.markExpired?.();
				await refreshDriveStatus();
				setDriveStatusMsg(tr('driveExpiredMsg', 'Google Drive authorization expired. Please reconnect and try again.'), true);
			} finally {
				driveBusy = false;
				driveUploadBtn.disabled = false;
				if (driveRestoreBtn) driveRestoreBtn.disabled = false;
				if (driveUploadLabel) driveUploadLabel.textContent = tr('driveUploadBtn', 'Back up now');
				renderDriveUi();
				renderDriveList();
			}
		});

		driveRestoreBtn?.addEventListener('click', async () => {
			if (!GC.DriveSync?.listBackups || driveBusy) return;
			if (driveListOpen) {
				driveListOpen = false;
				driveConfirmId = '';
				renderDriveUi();
				renderDriveList();
				return;
			}
			driveBusy = true;
			driveRestoreBtn.disabled = true;
			if (driveUploadBtn) driveUploadBtn.disabled = true;
			setDriveStatusMsg(tr('driveLoadingList', 'Loading backups\u2026'), false);
			try {
				const res = await GC.DriveSync.listBackups();
				if (!res?.ok) {
					await refreshDriveStatus();
					setDriveStatusMsg(tr('driveExpiredMsg', 'Google Drive authorization expired. Please reconnect and try again.'), true);
					return;
				}
				driveItems = res.items || [];
				if (driveItems.length === 0) {
					driveListOpen = false;
					setDriveStatusMsg(tr('driveEmptyList', 'No backups found in Google Drive yet'), false);
					return;
				}
				driveListOpen = true;
				driveConfirmId = '';
				setDriveStatusMsg('', false);
			} catch {
				await GC.DriveSync.markExpired?.();
				await refreshDriveStatus();
				setDriveStatusMsg(tr('driveExpiredMsg', 'Google Drive authorization expired. Please reconnect and try again.'), true);
			} finally {
				driveBusy = false;
				driveRestoreBtn.disabled = false;
				if (driveUploadBtn) driveUploadBtn.disabled = false;
				renderDriveUi();
				renderDriveList();
			}
		});

		const storageEvents = GC.extApi?.()?.storage?.onChanged;
		if (storageEvents && typeof storageEvents.addListener === 'function') {
			storageEvents.addListener((changes, area) => {
				if (area === 'local' && GC.DRIVE_AUTH_KEY && changes?.[GC.DRIVE_AUTH_KEY]) {
					refreshDriveStatus();
				}
			});
		}

		refreshDriveStatus();

		// Local single-file JSON backup & restore (settings, folders, snippets).
		const exportBtn = document.getElementById('backupExportBtn');
		const importBtn = document.getElementById('backupImportBtn');
		const fileInput = document.getElementById('backupFileInput');
		const statusEl = document.getElementById('backupStatus');
		const setBackupStatus = (msg, isError = false) => {
			if (!statusEl) return;
			statusEl.textContent = msg || '';
			statusEl.hidden = !msg;
			statusEl.classList.toggle('backup-status--error', isError);
		};

		exportBtn?.addEventListener('click', async () => {
			try {
				const payload = await buildBackupPayload();
				const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
				const url = URL.createObjectURL(blob);
				const a = document.createElement('a');
				const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
				a.href = url;
				a.download = `exslr-orbit-backup-${stamp}.json`;
				document.body?.appendChild?.(a);
				a.click();
				a.remove?.();
				URL.revokeObjectURL(url);
				setBackupStatus(tr('backupExportedMsg', 'Backup downloaded'), false);
			} catch {
				setBackupStatus(tr('backupErrFailed', 'Could not complete backup'), true);
			}
		});

		importBtn?.addEventListener('click', () => {
			if (fileInput) {
				fileInput.value = '';
				fileInput.click();
			}
		});

		fileInput?.addEventListener('change', async () => {
			const file = fileInput.files?.[0];
			if (!file) return;
			const maxBytes = GC.BACKUP_MAX_BYTES || 2 * 1024 * 1024;
			if (typeof file.size === 'number' && file.size > maxBytes) {
				setBackupStatus(tr('backupErrTooLarge', 'File exceeds 2 MiB limit'), true);
				return;
			}
			try {
				const rawText = typeof file.text === 'function' ? await file.text() : '';
				const check = GC.validateBackupPayload ? GC.validateBackupPayload(rawText) : { ok: false, error: 'invalid_schema' };
				if (!check.ok) {
					const errMsg = check.error === 'too_large'
						? tr('backupErrTooLarge', 'File exceeds 2 MiB limit')
						: tr('backupErrInvalid', 'Invalid backup file format');
					setBackupStatus(errMsg, true);
					return;
				}
				const { fCount, sCount } = await applyRestoredData(check.data);
				setBackupStatus(tr('backupRestoredMsg', 'Restored settings, {folders} folders, {items} templates', {
					folders: fCount,
					items: sCount
				}), false);
			} catch {
				setBackupStatus(tr('backupErrFailed', 'Could not complete backup'), true);
			}
		});
	}

	// --- Gentle 7-Day Review & GitHub Sponsor Support ---------------------------

	let nudgeState = null;

	function storeReviewUrl() {
		const ua = String(navigator?.userAgent || '');
		if (/\bFirefox\//.test(ua)) return STORE_REVIEW_URLS.firefox || '';
		if (/\bEdg(?:A|iOS)?\//.test(ua)) return STORE_REVIEW_URLS.edge || '';
		return STORE_REVIEW_URLS.chrome || '';
	}

	function syncSupportNudge() {
		const el = document.getElementById('supportNudge');
		if (!el) return;
		const hasReading = Boolean(current && (current.session || current.weekly));
		const eligible = panel === 'usage' &&
			hasReading &&
			Boolean(nudgeState) &&
			!nudgeState.dismissed &&
			typeof nudgeState.firstSeenAt === 'number' &&
			(Date.now() - nudgeState.firstSeenAt) >= SUPPORT_NUDGE_MS;
		el.hidden = !eligible;
		const nudgeRateBtn = document.getElementById('nudgeRateBtn');
		if (nudgeRateBtn) nudgeRateBtn.hidden = !storeReviewUrl();
	}

	function dismissSupportNudge() {
		const next = {
			firstSeenAt: typeof nudgeState?.firstSeenAt === 'number' ? nudgeState.firstSeenAt : Date.now(),
			dismissed: true
		};
		nudgeState = next;
		syncSupportNudge();
		if (GC.SUPPORT_NUDGE_KEY) {
			Promise.resolve(storage.set({ [GC.SUPPORT_NUDGE_KEY]: next })).catch(() => {});
		}
	}

	function wireSupport() {
		const reviewHref = storeReviewUrl();
		const rateBtn = document.getElementById('rateStoreBtn');
		if (rateBtn && !reviewHref) rateBtn.hidden = true;
		const openReview = () => {
			if (!reviewHref) return;
			dismissSupportNudge();
			window.open(reviewHref, '_blank', 'noopener,noreferrer');
		};
		const openSponsor = () => {
			dismissSupportNudge();
			window.open(SPONSOR_URL, '_blank', 'noopener,noreferrer');
		};
		const openRepo = () => {
			window.open(REPO_URL, '_blank', 'noopener,noreferrer');
		};
		document.getElementById('rateStoreBtn')?.addEventListener('click', openReview);
		document.getElementById('sponsorBtn')?.addEventListener('click', openSponsor);
		document.getElementById('starGithubBtn')?.addEventListener('click', openRepo);
		document.getElementById('nudgeRateBtn')?.addEventListener('click', openReview);
		document.getElementById('nudgeSponsorBtn')?.addEventListener('click', openSponsor);
		document.getElementById('nudgeDismissBtn')?.addEventListener('click', dismissSupportNudge);
	}

	// --- Settings Version Display & Centered What's New Modal ------------------

	function getManifestVersion() {
		try {
			return String(GC.extApi?.()?.runtime?.getManifest?.()?.version || '').trim();
		} catch {
			return '';
		}
	}

	function getDisplayVersion() {
		return getManifestVersion() || String(RELEASE_NOTES[0]?.version || '').trim();
	}

	function isWhatsNewOpen() {
		const modal = document.getElementById('whatsNewModal');
		return Boolean(modal && !modal.hidden);
	}

	function renderWhatsNew({ isUpgrade = false } = {}) {
		const list = document.getElementById('whatsNewList');
		const eyebrow = document.getElementById('whatsNewEyebrow');
		const titleEl = document.getElementById('whatsNewTitle');
		const displayVer = getDisplayVersion();
		const lang = GC.getLocale?.() === 'zh' ? 'zh' : 'en';

		if (eyebrow) {
			eyebrow.textContent = isUpgrade && displayVer
				? tr('whatsNewUpgradeEyebrow', 'UPDATED TO V{version}', { version: displayVer })
				: tr('whatsNewEyebrow', 'RELEASE HISTORY');
		}
		if (titleEl) {
			titleEl.textContent = tr('whatsNewTitle', 'What\'s new in Orbit');
		}
		if (!list || typeof document.createElement !== 'function') return;

		const nodes = [];
		const matchedIdx = RELEASE_NOTES.findIndex((entry) => entry?.version === displayVer);
		const highlightIdx = matchedIdx >= 0 ? matchedIdx : 0;

		for (let idx = 0; idx < RELEASE_NOTES.length; idx++) {
			const entry = RELEASE_NOTES[idx];
			if (!entry || typeof entry !== 'object') continue;
			const loc = entry[lang] || entry.en;
			if (!loc) continue;

			const card = document.createElement('article');
			card.className = idx === highlightIdx ? 'release-item release-item--current' : 'release-item';

			const head = document.createElement('div');
			head.className = 'release-item__head';

			const verGroup = document.createElement('div');
			verGroup.className = 'release-item__verGroup';

			const verEl = document.createElement('span');
			verEl.className = 'release-ver';
			verEl.textContent = `v${entry.version}`;
			verGroup.appendChild(verEl);

			if (idx === highlightIdx) {
				const badgeEl = document.createElement('span');
				badgeEl.className = 'release-badge';
				badgeEl.textContent = tr('whatsNewLatestBadge', 'Latest');
				verGroup.appendChild(badgeEl);
			}
			head.appendChild(verGroup);

			if (entry.date) {
				const dateEl = document.createElement('span');
				dateEl.className = 'release-date';
				dateEl.textContent = entry.date;
				head.appendChild(dateEl);
			}
			card.appendChild(head);

			if (loc.title) {
				const sub = document.createElement('div');
				sub.className = 'release-title';
				sub.textContent = loc.title;
				card.appendChild(sub);
			}

			if (Array.isArray(loc.items) && loc.items.length > 0) {
				const ul = document.createElement('ul');
				ul.className = 'release-list';
				for (const bulletText of loc.items) {
					const li = document.createElement('li');
					li.className = 'release-list__item';
					li.textContent = bulletText;
					ul.appendChild(li);
				}
				card.appendChild(ul);
			}

			nodes.push(card);
		}
		list.replaceChildren(...nodes);
	}

	function persistSeenVersion(ver) {
		if (!ver || !GC.LAST_SEEN_VERSION_KEY || !storage) return;
		Promise.resolve(storage.set({ [GC.LAST_SEEN_VERSION_KEY]: ver })).catch(() => {});
	}

	function openWhatsNew({ isUpgrade = false } = {}) {
		const modal = document.getElementById('whatsNewModal');
		if (!modal) return;
		whatsNewIsUpgrade = Boolean(isUpgrade);
		renderWhatsNew({ isUpgrade: whatsNewIsUpgrade });
		modal.hidden = false;
		document.body?.classList?.add?.('has-modal');
		const list = document.getElementById('whatsNewList');
		if (list) list.scrollTop = 0;
	}

	function closeWhatsNew({ persistSeen = true } = {}) {
		const modal = document.getElementById('whatsNewModal');
		if (!modal || modal.hidden) return;
		modal.hidden = true;
		document.body?.classList?.remove?.('has-modal');
		if (persistSeen) {
			const manifestVer = getManifestVersion();
			if (manifestVer) persistSeenVersion(manifestVer);
		}
	}

	function checkUpgradeWhatsNew(storedItems) {
		const manifestVer = getManifestVersion();
		if (!manifestVer || !GC.LAST_SEEN_VERSION_KEY) return;
		const lastSeen = typeof storedItems?.[GC.LAST_SEEN_VERSION_KEY] === 'string'
			? storedItems[GC.LAST_SEEN_VERSION_KEY].trim()
			: '';
		if (lastSeen === manifestVer) return;

		const hasExistingData = Object.keys(storedItems || {}).some(
			(storageKey) => storageKey.startsWith('gc:') && storageKey !== GC.LAST_SEEN_VERSION_KEY
		);
		const hasReleaseEntry = RELEASE_NOTES.some((entry) => entry?.version === manifestVer);

		if (!lastSeen && !hasExistingData) {
			// Brand-new install: record version silently without popping a changelog.
			persistSeenVersion(manifestVer);
			return;
		}
		if (hasReleaseEntry) {
			openWhatsNew({ isUpgrade: true });
		} else {
			persistSeenVersion(manifestVer);
		}
	}

	function wireWhatsNew() {
		const verText = document.getElementById('versionText');
		const verBtn = document.getElementById('versionBtn');
		const displayVer = getDisplayVersion();
		if (verText && displayVer) verText.textContent = `v${displayVer}`;
		if (verBtn && !displayVer) verBtn.hidden = true;

		refreshWhatsNewContent = () => {
			if (isWhatsNewOpen()) renderWhatsNew({ isUpgrade: whatsNewIsUpgrade });
		};

		verBtn?.addEventListener('click', () => openWhatsNew({ isUpgrade: false }));
		document.getElementById('whatsNewClose')?.addEventListener('click', () => closeWhatsNew());
		document.getElementById('whatsNewDone')?.addEventListener('click', () => closeWhatsNew());
		document.getElementById('whatsNewModal')?.addEventListener('click', (ev) => {
			if (ev.target === document.getElementById('whatsNewModal')) closeWhatsNew();
		});
		document.getElementById('whatsNewFullLink')?.addEventListener('click', () => {
			window.open(DOCS_CHANGELOG_URL, '_blank', 'noopener,noreferrer');
		});
	}

	const storage = GC.getStorage();
	let current = null;
	const accounts = {};
	if (PLATFORM.supportsSessionPool === false) {
		document.body?.setAttribute?.('data-single-pool', 'true');
		const sRow = document.getElementById('sessionRow');
		if (sRow) sRow.hidden = true;
		const sToggle = document.querySelector?.('input[data-key="sessionBar"]')?.closest?.('label');
		if (sToggle) sToggle.hidden = true;
	}
	initOrbitBackdrop();
	if (!storage) {
		render();
		return;
	}

	Promise.resolve(storage.get(null))
		.then((items) => {
			const forgotten = [];
			for (const [key, snap] of Object.entries(items || {})) {
				if (!key.startsWith(`${GC.SNAPSHOT_KEY}:`) || !/^\d{1,2}$/.test(snap?.account)) continue;
				if (!(Date.now() - (snap.updatedAt || 0) < FORGET_ACCOUNT_MS)) forgotten.push(key);
				else accounts[snap.account] = snap;
			}
			if (forgotten.length) Promise.resolve(storage.remove(forgotten)).catch(() => {});
			const rawNudge = GC.SUPPORT_NUDGE_KEY ? items?.[GC.SUPPORT_NUDGE_KEY] : null;
			if (rawNudge && typeof rawNudge === 'object' && typeof rawNudge.firstSeenAt === 'number') {
				nudgeState = { firstSeenAt: rawNudge.firstSeenAt, dismissed: rawNudge.dismissed === true };
			} else {
				nudgeState = { firstSeenAt: Date.now(), dismissed: false };
				if (GC.SUPPORT_NUDGE_KEY) {
					Promise.resolve(storage.set({ [GC.SUPPORT_NUDGE_KEY]: nudgeState })).catch(() => {});
				}
			}
			current = accounts[items?.[GC.POPUP_ACCOUNT_KEY]]
				|| Object.values(accounts).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]
				|| null;
			render();
			checkUpgradeWhatsNew(items);
		})
		.catch(() => {
			render();
			setStatus(tr('errReadUsage', "Couldn't read saved usage"));
		});

	document.getElementById('back').addEventListener('click', () => showPanel('usage'));
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && isWhatsNewOpen()) {
			e.preventDefault();
			closeWhatsNew();
		} else if (e.key === 'Escape' && !menu().hidden) {
			e.preventDefault();
			closeMenu(true);
		} else if (e.key === 'Escape' && panel !== 'usage') {
			e.preventDefault();
			showPanel('usage');
		}
	});
	document.getElementById('refresh').addEventListener('click', () => {
		if (panel !== 'usage') showPanel('usage');
		refresh();
	});
	wirePicker();
	wireSettings();
	wireFeedback();
	wireSupport();
	wireWhatsNew();
})();
