// Remotion 打包与渲染（静帧、联系表、成片）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {appNodeModules, readJson, walk, writeJson} from './paths.mjs';

const require = createRequire(import.meta.url);
const {bundle} = require(path.join(appNodeModules, '@remotion/bundler'));
const renderer = require(path.join(appNodeModules, '@remotion/renderer'));
const sharp = require(path.join(appNodeModules, 'sharp'));

const BUNDLE_DIR = (project) => path.join(project, '.mandong', 'bundle');
const BUNDLE_META = (project) => path.join(project, '.mandong', 'bundle.json');

/**
 * 找一个可用的完整 Chrome（renderMedia 做 h264 编码需要 chrome-for-testing，
 * 而 renderStill 用 headless-shell 就够）。按优先级返回：
 * 1. Remotion 已下载的完整 chrome（node_modules/.remotion/chrome/）
 * 2. puppeteer 缓存的完整 chrome（~/.cache/puppeteer/chrome/）
 * 3. 系统安装的 Chrome / Edge
 * 找不到返回 null（让 Remotion 自己下载 chrome-for-testing）
 */
import os from 'node:os';

export const findChromeExecutable = () => {
	const home = os.homedir();
	const candidates = [];

	// 1. Remotion 自己的完整 chrome
	const remotionChrome = path.join(appNodeModules, '.remotion', 'chrome');
	if (fs.existsSync(remotionChrome)) {
		walk(remotionChrome, (f) => f.endsWith('.exe'), candidates);
	}

	// 2. puppeteer 缓存
	const puppeteerChrome = path.join(home, '.cache', 'puppeteer', 'chrome');
	if (fs.existsSync(puppeteerChrome)) {
		walk(puppeteerChrome, (f) => f.endsWith('chrome.exe'), candidates);
	}

	// 3. 系统 Chrome / Edge（常见安装路径）
	const programFiles = process.env['PROGRAMFILES'] || 'C:\\Program Files';
	const programFiles86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
	const sysChrome = [
		path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
		path.join(programFiles86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
		path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
		path.join(programFiles86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
		path.join(home, 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
		path.join(home, 'AppData', 'Local', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
	];
	for (const c of sysChrome) {
		if (fs.existsSync(c)) candidates.push(c);
	}

	// 去重，返回第一个存在的
	const seen = new Set();
	for (const c of candidates) {
		if (c && !seen.has(c) && fs.existsSync(c)) {
			seen.add(c);
			return c;
		}
	}
	return null;
};

const signature = (project) => {
	const h = crypto.createHash('sha1');
	for (const dir of ['src', 'public']) {
		const files = walk(path.join(project, dir)).sort();
		for (const f of files) {
			const st = fs.statSync(f);
			h.update(`${f}:${st.size}:${Math.round(st.mtimeMs)}\n`);
		}
	}
	return h.digest('hex');
};

export const ensureBrowser = async () => {
	if (typeof renderer.ensureBrowser === 'function') {
		return renderer.ensureBrowser();
	}
	return null;
};

/** 打包工程（带缓存：源码与素材没变就复用上一次产物） */
export const bundleProject = async (project, {onProgress, force = false} = {}) => {
	const sig = signature(project);
	const meta = readJson(BUNDLE_META(project), null);
	const outDir = BUNDLE_DIR(project);
	if (!force && meta && meta.sig === sig && fs.existsSync(path.join(outDir, 'index.html'))) {
		onProgress?.(1);
		return outDir;
	}
	fs.rmSync(outDir, {recursive: true, force: true});
	const serveUrl = await bundle({
		entryPoint: path.join(project, 'src', 'index.tsx'),
		publicDir: path.join(project, 'public'),
		outDir,
		onProgress: (p) => onProgress?.(p),
		webpackOverride: (config) => ({
			...config,
			resolve: {
				...config.resolve,
				modules: [
					appNodeModules,
					...(Array.isArray(config.resolve?.modules) ? config.resolve.modules : ['node_modules']),
				],
			},
		}),
	});
	writeJson(BUNDLE_META(project), {sig, at: Date.now()});
	return serveUrl;
};

export const getComposition = async (project, {serveUrl} = {}) => {
	const url = serveUrl ?? (await bundleProject(project));
	const browser = findChromeExecutable();
	const composition = await renderer.selectComposition({
		serveUrl: url,
		id: 'Main',
		...(browser ? {browserExecutable: browser} : {}),
	});
	return {composition, serveUrl: url};
};

export const renderStillAt = async (project, frame, outFile, {scale = 1, serveUrl, composition} = {}) => {
	const comp = composition ?? (await getComposition(project, {serveUrl})).composition;
	const url = serveUrl ?? (await bundleProject(project));
	fs.mkdirSync(path.dirname(outFile), {recursive: true});
	const browser = findChromeExecutable();
	await renderer.renderStill({
		composition: comp,
		serveUrl: url,
		frame: Math.max(0, Math.min(comp.durationInFrames - 1, Math.round(frame))),
		output: outFile,
		scale,
		imageFormat: 'jpeg',
		jpegQuality: 88,
		overwrite: true,
		...(browser ? {browserExecutable: browser} : {}),
	});
	return outFile;
};

/** 抽 n 帧拼成联系表，供 Agent / 用户检查画面 */
export const renderSheet = async (
	project,
	{n = 8, out, frames, scale = 0.4, cols = 4, onProgress} = {},
) => {
	const {composition, serveUrl} = await getComposition(project);
	const total = composition.durationInFrames;
	const list =
		frames && frames.length
			? frames.map((f) => Math.max(0, Math.min(total - 1, Math.round(f))))
			: Array.from({length: n}, (_, i) =>
					Math.round(((i + 0.5) / n) * (total - 1)),
				);
	const dir = path.join(project, '.mandong', 'shots');
	fs.mkdirSync(dir, {recursive: true});
	const files = [];
	for (let i = 0; i < list.length; i++) {
		const f = path.join(dir, `f${String(list[i]).padStart(5, '0')}.jpg`);
		await renderStillAt(project, list[i], f, {scale, serveUrl, composition});
		files.push({frame: list[i], file: f});
		onProgress?.((i + 1) / list.length);
	}

	const cellW = Math.round(composition.width * scale);
	const cellH = Math.round(composition.height * scale);
	const pad = 10;
	const labelH = 30;
	const c = Math.min(cols, files.length);
	const rows = Math.ceil(files.length / c);
	const W = c * (cellW + pad) + pad;
	const H = rows * (cellH + labelH + pad) + pad;
	const composites = [];
	for (let i = 0; i < files.length; i++) {
		const col = i % c;
		const row = Math.floor(i / c);
		const x = pad + col * (cellW + pad);
		const y = pad + row * (cellH + labelH + pad);
		const buf = await sharp(files[i].file).resize(cellW, cellH).png().toBuffer();
		composites.push({input: buf, left: x, top: y});
		const sec = (files[i].frame / composition.fps).toFixed(2);
		const label = `帧 ${files[i].frame}  ·  ${sec}s`;
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cellW}" height="${labelH}">
			<rect width="100%" height="100%" fill="#16181d"/>
			<text x="8" y="21" font-family="Consolas, monospace" font-size="16" fill="#e8e8e8">${label}</text>
		</svg>`;
		composites.push({input: Buffer.from(svg), left: x, top: y + cellH});
	}
	const outFile = out ?? path.join(dir, 'sheet.jpg');
	await sharp({
		create: {width: W, height: H, channels: 3, background: {r: 22, g: 24, b: 29}},
	})
		.composite(composites)
		.jpeg({quality: 86})
		.toFile(outFile);
	return {outFile, frames: list, durationInFrames: total, fps: composition.fps};
};

/** 渲染成片 */
export const renderVideo = async (
	project,
	{out, scale = 1, codec = 'h264', crf = 18, frameRange, onProgress, concurrency} = {},
) => {
	const {composition, serveUrl} = await getComposition(project);
	const outFile = out ?? path.join(project, 'out', 'video.mp4');
	fs.mkdirSync(path.dirname(outFile), {recursive: true});
	let lastPct = -1;

	// renderMedia 需要完整 Chrome 做 h264 编码；优先用本机已有的，避免卡在下载
	const browserExecutable = findChromeExecutable();
	const renderOpts = {
		composition,
		serveUrl,
		codec,
		outputLocation: outFile,
		scale,
		crf,
		frameRange,
		concurrency,
		imageFormat: 'jpeg',
		jpegQuality: 90,
		overwrite: true,
		onProgress: ({progress, renderedFrames, encodedFrames}) => {
			const pct = Math.round(progress * 100);
			if (pct !== lastPct) {
				lastPct = pct;
				onProgress?.({progress, renderedFrames, encodedFrames, pct});
			}
		},
	};
	if (browserExecutable) {
		renderOpts.browserExecutable = browserExecutable;
	}

	await renderer.renderMedia(renderOpts);
	return {
		outFile,
		bytes: fs.statSync(outFile).size,
		durationInFrames: composition.durationInFrames,
		fps: composition.fps,
		width: composition.width,
		height: composition.height,
	};
};
