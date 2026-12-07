// Generates monochrome metallic slate PNG icons for Exslr Orbit for Grok
// from the original Exslr Orbit astrolabe artwork in icons/, preserving alpha
// and luminance shading with zero external image dependencies.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(buf) {
	let c = 0xffffffff;
	for (let i = 0; i < buf.length; i++) {
		c ^= buf[i];
		for (let k = 0; k < 8; k++) {
			c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
		}
	}
	return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
	const typeBuf = Buffer.from(type, 'ascii');
	const lenBuf = Buffer.alloc(4);
	lenBuf.writeUInt32BE(data.length, 0);
	const crcBuf = Buffer.alloc(4);
	crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
	return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paeth(a, b, c) {
	const p = a + b - c;
	const pa = Math.abs(p - a);
	const pb = Math.abs(p - b);
	const pc = Math.abs(p - c);
	if (pa <= pb && pa <= pc) return a;
	return pb <= pc ? b : c;
}

function recolorPngToSlate(srcBuf) {
	if (!srcBuf.subarray(0, 8).equals(PNG_SIG)) {
		throw new Error('Not a valid PNG');
	}
	let offset = 8;
	let ihdr = null;
	const idatParts = [];
	const passthrough = [];

	while (offset + 8 <= srcBuf.length) {
		const len = srcBuf.readUInt32BE(offset);
		const type = srcBuf.toString('ascii', offset + 4, offset + 8);
		const data = srcBuf.subarray(offset + 8, offset + 8 + len);
		offset += 12 + len;
		if (type === 'IHDR') ihdr = data;
		else if (type === 'IDAT') idatParts.push(data);
		else if (type === 'IEND') break;
		else if (type === 'sRGB' || type === 'gAMA' || type === 'pHYs') passthrough.push({ type, data });
	}

	const width = ihdr.readUInt32BE(0);
	const height = ihdr.readUInt32BE(4);
	const bitDepth = ihdr[8];
	const colorType = ihdr[9];
	if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
		throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
	}
	const bpp = colorType === 6 ? 4 : 3;
	const stride = width * bpp;
	const raw = zlib.inflateSync(Buffer.concat(idatParts));
	const decoded = Buffer.alloc(height * stride);

	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const rowIn = y * (stride + 1) + 1;
		const rowOut = y * stride;
		for (let x = 0; x < stride; x++) {
			const a = x >= bpp ? decoded[rowOut + x - bpp] : 0;
			const b = y > 0 ? decoded[rowOut - stride + x] : 0;
			const c = y > 0 && x >= bpp ? decoded[rowOut - stride + x - bpp] : 0;
			const val = raw[rowIn + x];
			let recon = val;
			if (filter === 1) recon = (val + a) & 0xff;
			else if (filter === 2) recon = (val + b) & 0xff;
			else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
			else if (filter === 4) recon = (val + paeth(a, b, c)) & 0xff;
			decoded[rowOut + x] = recon;
		}
	}

	// Map vivid cyan hues onto high-contrast metallic silver-black:
	// deep obsidian (#101318) on dark strokes, brushed gunmetal midtones,
	// and bright specular chrome silver (#EBF0F7) on highlights.
	for (let i = 0; i < decoded.length; i += bpp) {
		const r = decoded[i];
		const g = decoded[i + 1];
		const b = decoded[i + 2];
		const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const chroma = max - min;
		if (chroma > 18 && b >= r && g >= r) {
			const norm = Math.min(1, Math.max(0, (lum - 104) / 85));
			const shaped = norm < 0.52
				? 0.42 * Math.pow(norm / 0.52, 1.35)
				: 0.42 + 0.58 * Math.pow((norm - 0.52) / 0.48, 0.92);
			const tone = 14 + shaped * 230;
			decoded[i] = Math.round(tone * 0.955);
			decoded[i + 1] = Math.round(tone * 0.98);
			decoded[i + 2] = Math.min(255, Math.round(tone * 1.04));
		}
	}

	const filtered = Buffer.alloc(height * (stride + 1));
	for (let y = 0; y < height; y++) {
		filtered[y * (stride + 1)] = 0;
		decoded.copy(filtered, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
	}

	const compressed = zlib.deflateSync(filtered, { level: 9 });
	const chunks = [
		PNG_SIG,
		makeChunk('IHDR', ihdr),
		...passthrough.map((c) => makeChunk(c.type, c.data)),
		makeChunk('IDAT', compressed),
		makeChunk('IEND', Buffer.alloc(0))
	];
	return Buffer.concat(chunks);
}

function generateAll() {
	const root = path.join(__dirname, '..');
	const srcDir = path.join(root, 'icons');
	const dstDir = path.join(root, 'platforms', 'grok', 'icons');
	fs.mkdirSync(dstDir, { recursive: true });
	for (const file of fs.readdirSync(srcDir)) {
		if (!file.endsWith('.png')) continue;
		const out = recolorPngToSlate(fs.readFileSync(path.join(srcDir, file)));
		fs.writeFileSync(path.join(dstDir, file), out);
	}
}

if (require.main === module) {
	generateAll();
}

module.exports = { recolorPngToSlate, generateAll };
