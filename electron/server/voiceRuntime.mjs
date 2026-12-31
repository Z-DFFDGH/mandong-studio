// 配音运行环境独立化：把 VoiceStudio 的 Python 运行时（.python + project + .venv）
// 完整复制到漫动 Studio 自己的数据目录，之后卸载/清理 VoiceStudio 都不会影响配音。
// 只读取源目录，绝不修改或删除 VoiceStudio 的任何文件。
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';

const PY_REL = process.platform === 'win32' ? path.join('Scripts', 'python.exe') : path.join('bin', 'python');
const SKIP_NAMES = new Set(['__pycache__', '.uv-cache', '.git', '.pytest_cache', '.mypy_cache']);

/** 漫动自己的运行时根目录：<dataDir>/runtime/voicestudio */
export const ownRuntimeRoot = (dataDir) => path.join(dataDir, 'runtime', 'voicestudio');
export const ownProjectDir = (dataDir) => path.join(ownRuntimeRoot(dataDir), 'project');

const isProject = (project) => {
	try {
		return (
			fs.existsSync(path.join(project, '.venv', PY_REL)) &&
			fs.existsSync(path.join(project, 'backend', 'main.py'))
		);
	} catch {
		return false;
	}
};

/** 源运行时根目录候选（含 .python 与 project） */
const externalRootCandidates = (hintProject) => {
	const home = os.homedir();
	const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
	const out = [];
	if (hintProject) out.push(path.dirname(path.resolve(hintProject)));
	out.push(
		path.join(appData, 'VoiceStudio', 'runtime'),
		path.join(home, 'AppData', 'Roaming', 'VoiceStudio', 'runtime'),
		path.join(home, 'Library', 'Application Support', 'VoiceStudio', 'runtime'),
		path.join(home, '.local', 'share', 'VoiceStudio', 'runtime'),
	);
	return out;
};

/** 找到可复制的源运行时根目录（必须有 .python，复制后才能完全独立） */
export const findSourceRuntime = (dataDir, hintProject) => {
	const ownRoot = path.resolve(ownRuntimeRoot(dataDir));
	const seen = new Set();
	for (const root of externalRootCandidates(hintProject)) {
		const abs = path.resolve(root);
		if (seen.has(abs) || abs.toLowerCase() === ownRoot.toLowerCase()) continue;
		seen.add(abs);
		const project = path.join(abs, 'project');
		if (!isProject(project)) continue;
		const py = path.join(abs, '.python');
		if (!fs.existsSync(py)) continue;
		return {root: abs, project, pythonDir: py};
	}
	return null;
};

/** 当前运行时状态：自有副本 / 外部 VoiceStudio */
export const runtimeInfo = (dataDir, hintProject, activeProject) => {
	const ownRoot = ownRuntimeRoot(dataDir);
	const ownProject = ownProjectDir(dataDir);
	const ownExists = isProject(ownProject);
	const source = ownExists ? null : findSourceRuntime(dataDir, hintProject);
	const active = activeProject
		? path.resolve(activeProject).toLowerCase() === path.resolve(ownProject).toLowerCase()
			? 'own'
			: 'external'
		: ownExists
			? 'own'
			: source
				? 'external'
				: null;
	return {
		own: {root: ownRoot, project: ownProject, exists: ownExists},
		external: source ? {root: source.root, project: source.project, exists: true} : null,
		active,
		activeProject: activeProject ?? null,
	};
};

/** 统计目录大小与文件数（跳过缓存目录），结果按目录缓存 */
const sizeCache = new Map();
/**
 * 遍历目录，收集待复制条目：
 * - file：普通文件（含符号链接文件，复制其内容）
 * - link：指向目录的符号链接 / Windows junction，在目标目录按相对位置重建
 */
const walkFiles = async (base) => {
	const out = [];
	const stack = [base];
	while (stack.length) {
		const dir = stack.pop();
		let entries;
		try {
			entries = await fsp.readdir(dir, {withFileTypes: true});
		} catch {
			continue;
		}
		for (const e of entries) {
			if (SKIP_NAMES.has(e.name)) continue;
			const p = path.join(dir, e.name);
			if (e.isSymbolicLink()) {
				let real = null;
				let st = null;
				try {
					real = await fsp.realpath(p);
					st = await fsp.stat(real);
				} catch {
					continue;
				}
				if (st.isDirectory()) {
					out.push({
						kind: 'link',
						rel: path.relative(base, p),
						targetRel: path.relative(base, real),
					});
				} else if (st.isFile()) {
					out.push({kind: 'file', abs: p, rel: path.relative(base, p), size: st.size});
				}
				continue;
			}
			if (e.isDirectory()) {
				stack.push(p);
			} else if (e.isFile()) {
				try {
					const st = await fsp.stat(p);
					out.push({kind: 'file', abs: p, rel: path.relative(base, p), size: st.size});
				} catch {
					/* ignore */
				}
			}
		}
	}
	return out;
};

export const dirSize = async (dir) => {
	const key = path.resolve(dir);
	if (sizeCache.has(key)) return sizeCache.get(key);
		try {
			const files = await walkFiles(dir);
			const total = files.reduce((s, f) => s + (f.size ?? 0), 0);
		const info = {bytes: total, files: files.length};
		sizeCache.set(key, info);
		return info;
	} catch {
		return {bytes: 0, files: 0};
	}
};

// —— 复制任务状态 ——
let job = {
	status: 'idle', // idle | copying | done | error
	pct: 0,
	copiedBytes: 0,
	totalBytes: 0,
	copiedFiles: 0,
	totalFiles: 0,
	message: '',
	error: '',
	startedAt: 0,
	finishedAt: 0,
};

export const runtimeCopyJob = () => ({...job});

const resetJob = (patch = {}) => {
	job = {
		status: 'idle',
		pct: 0,
		copiedBytes: 0,
		totalBytes: 0,
		copiedFiles: 0,
		totalFiles: 0,
		message: '',
		error: '',
		startedAt: 0,
		finishedAt: 0,
		...patch,
	};
};

/**
 * 替换虚拟环境的 Python 启动器：
 * uv 创建的 .venv/Scripts/python.exe 是内嵌「基础解释器绝对路径」的 trampoline，
 * 直接复制后仍会指向原 VoiceStudio 的 .python，卸载 VoiceStudio 后就会失效。
 * 这里改用 CPython 自带的 venvlauncher（只读 pyvenv.cfg，不写死路径）。
 */
const fixVenvLaunchers = async (destRoot) => {
	if (process.platform !== 'win32') return;
	const scripts = path.join(destRoot, 'project', '.venv', 'Scripts');
	const pyRoot = path.join(destRoot, '.python');
	let names = [];
	try {
		names = await fsp.readdir(pyRoot);
	} catch {
		return;
	}
	for (const n of names) {
		const launcherDir = path.join(pyRoot, n, 'Lib', 'venv', 'scripts', 'nt');
		for (const exe of ['python.exe', 'pythonw.exe']) {
			const src = path.join(launcherDir, exe);
			const dst = path.join(scripts, exe);
			try {
				if (!fs.existsSync(src)) continue;
				// 已经是 CPython 启动器（大小与原文件相同）就不用重复覆盖
				const a = await fsp.stat(src);
				const b = await fsp.stat(dst).catch(() => null);
				if (b && b.size === a.size) continue;
				await fsp.copyFile(src, dst);
			} catch {
				/* 文件被占用等情况忽略，下次启动再修 */
			}
		}
	}
};

/**
 * 把源运行时里写死的绝对路径改写成新目录：
 * - .venv/pyvenv.cfg 的 home（指向 .python）
 * - .venv/Scripts/python.exe 等 uv 启动器（改为 CPython venvlauncher）
 * - .venv/Lib/site-packages/*.pth（可编辑安装指向 project）
 */
export const patchRuntimePaths = async (sourceRoot, destRoot) => {
	const variantsOf = (p) => {
		const win = p.replace(/\//g, '\\');
		const posix = p.replace(/\\/g, '/');
		return Array.from(new Set([win, posix, win.toLowerCase(), posix.toLowerCase()]));
	};
	const srcVariants = variantsOf(path.resolve(sourceRoot));
	const destWin = path.resolve(destRoot).replace(/\//g, '\\');
	const destPosix = path.resolve(destRoot).replace(/\\/g, '/');
	const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const re = new RegExp(srcVariants.map(escapeRe).join('|'), 'gi');
	const patched = [];
	const patchFile = async (file) => {
		let text;
		try {
			text = await fsp.readFile(file, 'utf8');
		} catch {
			return;
		}
		if (!re.test(text)) return;
		re.lastIndex = 0;
		const next = text.replace(re, (m) => (m.includes('/') ? destPosix : destWin));
		if (next !== text) {
			await fsp.writeFile(file, next, 'utf8');
			patched.push(file);
		}
	};

	const project = path.join(destRoot, 'project');
	await patchFile(path.join(project, '.venv', 'pyvenv.cfg'));
	await fixVenvLaunchers(destRoot);

	// 所有 .pth 文件（可编辑安装 / 路径注入）
	const siteDirs = [
		path.join(project, '.venv', 'Lib', 'site-packages'),
		path.join(project, '.venv', 'lib', 'python3.11', 'site-packages'),
	];
	for (const dir of siteDirs) {
		let names = [];
		try {
			names = await fsp.readdir(dir);
		} catch {
			continue;
		}
		for (const n of names) {
			if (n.toLowerCase().endsWith('.pth')) await patchFile(path.join(dir, n));
		}
	}
	return patched;
};

/** 校验自有运行时的解释器是否真的解析到自有目录（不再依赖原 VoiceStudio） */
export const verifyOwnRuntime = (dataDir) => {
	const destRoot = ownRuntimeRoot(dataDir);
	const py = path.join(destRoot, 'project', '.venv', PY_REL);
	try {
		const r = spawnSync(py, ['-I', '-c', 'import sys;print(sys.base_prefix)'], {
			encoding: 'utf8',
			timeout: 15000,
			windowsHide: true,
		});
		const out = String(r.stdout || '').trim();
		if (!out) return false;
		return path.resolve(out).toLowerCase().startsWith(path.resolve(destRoot).toLowerCase());
	} catch {
		return false;
	}
};

/** 修复已存在的自有运行时（旧版本复制出的副本可能还带着指向原 VoiceStudio 的启动器） */
export const repairOwnRuntime = async (dataDir) => {
	const ownRoot = ownRuntimeRoot(dataDir);
	if (!isProject(ownProjectDir(dataDir))) return false;
	await fixVenvLaunchers(ownRoot);
	return true;
};

const copyWithProgress = async (files, destRoot, onProgress) => {
	const total = files.reduce((s, f) => s + (f.size ?? 0), 0);
	let copied = 0;
	let done = 0;
	onProgress({copiedBytes: 0, totalBytes: total, copiedFiles: 0, totalFiles: files.length});
	const CONCURRENCY = 6;
	let idx = 0;
	const worker = async () => {
		for (;;) {
			const i = idx++;
			if (i >= files.length) return;
			const f = files[i];
			const target = path.join(destRoot, f.rel);
			await fsp.mkdir(path.dirname(target), {recursive: true});
			if (f.kind === 'link') {
				// 目录链接（.python 下的版本别名）：在目标位置重建 junction
				try {
					await fsp.rm(target, {recursive: true, force: true});
				} catch {
					/* ignore */
				}
				await fsp.symlink(path.join(destRoot, f.targetRel), target, 'junction');
			} else {
				await fsp.copyFile(f.abs, target);
				copied += f.size ?? 0;
			}
			done++;
			if (done % 20 === 0 || done === files.length) {
				onProgress({copiedBytes: copied, totalBytes: total, copiedFiles: done, totalFiles: files.length});
			}
		}
	};
	await Promise.all(Array.from({length: Math.min(CONCURRENCY, files.length || 1)}, worker));
	onProgress({copiedBytes: copied, totalBytes: total, copiedFiles: done, totalFiles: files.length});
};

/**
 * 启动复制：返回当前任务快照。完成后 job.status = 'done'，并把自有运行时设为生效运行时。
 * 复制只读源目录；目标目录中已有的旧副本会被覆盖。
 */
export const startRuntimeCopy = async (dataDir, {hintProject} = {}) => {
	if (job.status === 'copying') return runtimeCopyJob();
	const ownRoot = ownRuntimeRoot(dataDir);
	if (isProject(ownProjectDir(dataDir))) {
		resetJob({status: 'done', pct: 100, message: '已存在独立运行环境'});
		return runtimeCopyJob();
	}
	const source = findSourceRuntime(dataDir, hintProject);
	if (!source) {
		resetJob({status: 'error', error: '未找到可复制的 VoiceStudio 运行环境（需要 .python 与 project 目录）'});
		return runtimeCopyJob();
	}
	resetJob({status: 'copying', message: '正在统计文件…', startedAt: Date.now()});

	const run = async () => {
		try {
			const files = await walkFiles(source.root);
			const totalBytes = files.reduce((s, f) => s + (f.size ?? 0), 0);
			job.totalBytes = totalBytes;
			job.totalFiles = files.length;
			job.message = '正在复制运行环境…';
			await copyWithProgress(files, ownRoot, (p) => {
				job.copiedBytes = p.copiedBytes;
				job.totalBytes = p.totalBytes || totalBytes;
				job.copiedFiles = p.copiedFiles;
				job.totalFiles = p.totalFiles || files.length;
				job.pct = p.totalBytes ? Math.min(99, Math.floor((p.copiedBytes / p.totalBytes) * 100)) : 0;
			});
			job.message = '正在修正运行环境路径…';
			await patchRuntimePaths(source.root, ownRoot);
			if (!isProject(ownProjectDir(dataDir))) {
				throw new Error('复制完成但校验失败：目标目录缺少 Python 解释器或后端入口');
			}
			if (!verifyOwnRuntime(dataDir)) {
				throw new Error('运行环境路径修正失败：Python 解释器仍指向原 VoiceStudio 目录');
			}
			job.status = 'done';
			job.pct = 100;
			job.message = '运行环境已独立，可以卸载 VoiceStudio 了';
			job.finishedAt = Date.now();
		} catch (e) {
			job.status = 'error';
			job.error = String(e?.message ?? e);
			job.message = '复制失败';
			job.finishedAt = Date.now();
		}
	};
	run().catch(() => {});
	return runtimeCopyJob();
};
