// 素材分析：尺寸、透明区域、主体位置、主色，用来告诉 Agent「画面是怎么构造的」
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {appNodeModules, IMAGE_EXT, AUDIO_EXT, VIDEO_EXT, readJson, writeJson, walk, rel} from './paths.mjs';

const require = createRequire(import.meta.url);
const sharp = require(path.join(appNodeModules, 'sharp'));

const cacheFile = (project) => path.join(project, '.mandong', 'assets.json');

const analyzeImage = async (file) => {
	const meta = await sharp(file).metadata();
	const width = meta.width ?? 0;
	const height = meta.height ?? 0;
	const hasAlpha = !!meta.hasAlpha;
	const out = {
		width,
		height,
		aspect: height ? Number((width / height).toFixed(3)) : 0,
		format: meta.format,
		hasAlpha,
	};

	// 缩小到 256 宽做像素统计
	const W = Math.min(256, width || 1);
	const H = Math.max(1, Math.round((height / (width || 1)) * W));
	const {data, info} = await sharp(file)
		.resize(W, H, {fit: 'fill'})
		.ensureAlpha()
		.raw()
		.toBuffer({resolveWithObject: true});

	let minX = info.width;
	let minY = info.height;
	let maxX = -1;
	let maxY = -1;
	let opaque = 0;
	let sumR = 0;
	let sumG = 0;
	let sumB = 0;
	let lum = 0;
	const px = info.width * info.height;

	for (let y = 0; y < info.height; y++) {
		for (let x = 0; x < info.width; x++) {
			const i = (y * info.width + x) * 4;
			const a = data[i + 3];
			if (a > 24) {
				opaque++;
				sumR += data[i];
				sumG += data[i + 1];
				sumB += data[i + 2];
				lum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
				if (x < minX) minX = x;
				if (y < minY) minY = y;
				if (x > maxX) maxX = x;
				if (y > maxY) maxY = y;
			}
		}
	}

	out.coverage = Number((opaque / px).toFixed(3));
	if (opaque > 0) {
		out.avgColor = `#${[sumR, sumG, sumB]
			.map((v) => Math.round(v / opaque).toString(16).padStart(2, '0'))
			.join('')}`;
		out.brightness = Number((lum / opaque / 255).toFixed(3));
	}
	if (hasAlpha && maxX >= 0) {
		out.alphaBox = {
			left: Number((minX / info.width).toFixed(3)),
			top: Number((minY / info.height).toFixed(3)),
			right: Number(((maxX + 1) / info.width).toFixed(3)),
			bottom: Number(((maxY + 1) / info.height).toFixed(3)),
		};
		out.touchesBottom = out.alphaBox.bottom > 0.985;
		out.subjectCenter = [
			Number(((out.alphaBox.left + out.alphaBox.right) / 2).toFixed(3)),
			Number(((out.alphaBox.top + out.alphaBox.bottom) / 2).toFixed(3)),
		];
	}

	// 角色猜测：竖图 + 有透明底
	const looksLikeChar = hasAlpha && out.coverage < 0.92 && height >= width * 0.9;
	const looksLikeBg = !hasAlpha || out.coverage > 0.98;
	out.suggestedRole = looksLikeChar ? 'char' : looksLikeBg ? 'bg' : 'prop';
	return out;
};

const analyzeAudio = async (file) => {
	const stat = fs.statSync(file);
	const buf = fs.readFileSync(file);
	if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WAVE') {
		const byteRate = buf.readUInt32LE(28);
		const dataIdx = buf.indexOf('data');
		const dataLen = dataIdx >= 0 ? buf.readUInt32LE(dataIdx + 4) : stat.size;
		return {durationSec: byteRate ? Number((dataLen / byteRate).toFixed(3)) : 0};
	}
	return {durationSec: null, bytes: stat.size};
};

/**
 * 扫描工程 public/ 下的素材并分析，结果缓存到 .mandong/assets.json
 */
export const analyzeProject = async (project, {force = false} = {}) => {
	const publicDir = path.join(project, 'public');
	const cache = force ? {} : readJson(cacheFile(project), {}) ?? {};
	const next = {};
	const files = walk(publicDir, (f) => {
		const ext = path.extname(f).toLowerCase();
		return IMAGE_EXT.has(ext) || AUDIO_EXT.has(ext) || VIDEO_EXT.has(ext);
	});

	for (const file of files) {
		const r = rel(project, file);
		const stat = fs.statSync(file);
		const key = `${r}:${stat.size}:${Math.round(stat.mtimeMs)}`;
		if (cache[key]) {
			next[r] = cache[key];
			continue;
		}
		const ext = path.extname(file).toLowerCase();
		let info = {};
		try {
			if (IMAGE_EXT.has(ext)) {
				info = await analyzeImage(file);
			} else if (AUDIO_EXT.has(ext)) {
				info = await analyzeAudio(file);
			} else {
				info = {bytes: stat.size};
			}
		} catch (err) {
			info = {error: String(err?.message ?? err)};
		}
		next[r] = {path: r, bytes: stat.size, ...info};
	}

	writeJson(cacheFile(project), next);
	return next;
};

/** 把分析结果整理成给 Agent 看的文字 */
export const describeAssets = (assets) => {
	const lines = [];
	const list = Object.values(assets).sort((a, b) => a.path.localeCompare(b.path));
	if (!list.length) {
		return '（工程里还没有素材，请先让用户在素材面板上传背景图与角色立绘）';
	}
	for (const a of list) {
		const parts = [a.path];
		if (a.width) {
			parts.push(`${a.width}x${a.height}`);
			parts.push(`宽高比 ${a.aspect}`);
		}
		if (a.hasAlpha !== undefined) {
			parts.push(a.hasAlpha ? '透明底' : '不透明');
		}
		if (a.alphaBox) {
			const b = a.alphaBox;
			parts.push(
				`主体范围 x:${b.left}~${b.right} y:${b.top}~${b.bottom}`,
			);
			parts.push(`主体中心 (${a.subjectCenter.join(', ')})`);
			if (a.touchesBottom) {
				parts.push('底部贴边(脚踩底边)');
			}
		}
		if (a.coverage !== undefined) {
			parts.push(`覆盖率 ${a.coverage}`);
		}
		if (a.avgColor) {
			parts.push(`主色 ${a.avgColor}`);
		}
		if (a.brightness !== undefined) {
			parts.push(`亮度 ${a.brightness}`);
		}
		if (a.durationSec) {
			parts.push(`时长 ${a.durationSec}s`);
		}
		if (a.suggestedRole) {
			parts.push(`建议用途 ${a.suggestedRole}`);
		}
		lines.push('- ' + parts.join(' | '));
	}
	return lines.join('\n');
};

/** 生成素材联系表（带文件名标注），给 Agent 看图用 */
export const buildContactSheet = async (project, assets, outFile, {max = 12, cell = 420} = {}) => {
	const images = Object.values(assets)
		.filter((a) => a.width)
		.slice(0, max);
	if (!images.length) {
		return null;
	}
	const cols = Math.min(4, images.length);
	const rows = Math.ceil(images.length / cols);
	const pad = 12;
	const labelH = 34;
	const W = cols * (cell + pad) + pad;
	const H = rows * (cell + labelH + pad) + pad;
	const composites = [];
	for (let i = 0; i < images.length; i++) {
		const a = images[i];
		const col = i % cols;
		const row = Math.floor(i / cols);
		const x = pad + col * (cell + pad);
		const y = pad + row * (cell + labelH + pad);
		const file = path.join(project, a.path);
		const resized = await sharp(file)
			.resize(cell, cell, {fit: 'contain', background: {r: 40, g: 44, b: 52, alpha: 1}})
			.png()
			.toBuffer();
		composites.push({input: resized, left: x, top: y});
		const label = `${a.path}  ${a.width}x${a.height}${a.hasAlpha ? ' 透明' : ''}`;
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${labelH}">
			<rect width="100%" height="100%" fill="#1b1e24"/>
			<text x="8" y="22" font-family="Consolas, monospace" font-size="15" fill="#e6e6e6">${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>
		</svg>`;
		composites.push({input: Buffer.from(svg), left: x, top: y + cell});
	}
	fs.mkdirSync(path.dirname(outFile), {recursive: true});
	await sharp({
		create: {width: W, height: H, channels: 4, background: {r: 27, g: 30, b: 36, alpha: 1}},
	})
		.composite(composites)
		.png()
		.toFile(outFile);
	return outFile;
};
