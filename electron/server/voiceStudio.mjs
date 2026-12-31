// 内置配音引擎托管（VoiceStudio 内核）
// 优先直接启动 VoiceStudio 的 Python 后端（无窗口、完全由本软件托管）；
// 若运行环境不可用，再回退为拉起 VoiceStudio.exe 桌面程序。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';

const exeName = process.platform === 'win32' ? 'VoiceStudio.exe' : 'VoiceStudio';

const voiceBase = () => (process.env.VOICESTUDIO_URL || 'http://127.0.0.1:3900').replace(/\/$/, '');
const voicePort = () => {
	try {
		const u = new URL(voiceBase());
		return Number(u.port) || 80;
	} catch {
		return 3900;
	}
};

/** 在常见安装位置里找 VoiceStudio 可执行文件（回退方案用） */
export const findVoiceStudioExe = (extraDirs = []) => {
	const home = os.homedir();
	const candidates = [];
	if (process.env.VOICESTUDIO_EXE) candidates.push(process.env.VOICESTUDIO_EXE);

	// 用户目录下 Codex 产物（本机实际安装位置）
	const codexDocs = path.join(home, 'Documents', 'Codex');
	try {
		if (fs.existsSync(codexDocs)) {
			for (const a of fs.readdirSync(codexDocs, {withFileTypes: true})) {
				if (!a.isDirectory()) continue;
				const dirA = path.join(codexDocs, a.name);
				let subs = [];
				try {
					subs = fs.readdirSync(dirA, {withFileTypes: true}).filter((d) => d.isDirectory());
				} catch {
					continue;
				}
				for (const b of subs) {
					candidates.push(path.join(dirA, b.name, 'outputs', 'VoiceStudio', exeName));
				}
			}
		}
	} catch {
		/* ignore */
	}

	const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
	candidates.push(
		path.join(local, 'Programs', 'VoiceStudio', exeName),
		path.join(local, 'VoiceStudio', exeName),
		path.join(local, 'Programs', 'voicestudio', exeName),
	);
	for (const d of extraDirs) {
		if (!d) continue;
		candidates.push(path.join(d, exeName), d);
	}

	for (const c of candidates) {
		try {
			if (c && fs.existsSync(c) && fs.statSync(c).isFile()) return c;
		} catch {
			/* ignore */
		}
	}
	return null;
};

// 当前数据目录（由 startServer 注入）：用于优先查找漫动自己复制出来的独立运行时
let dataDirRef = null;
export const setVoiceDataDir = (dir) => {
	dataDirRef = dir || null;
};

/** 找 VoiceStudio 的运行时工程目录（Python 虚拟环境 + 后端源码） */
export const findRuntimeProject = () => {
	const home = os.homedir();
	const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
	const candidates = [
		process.env.VOICESTUDIO_RUNTIME,
		// 漫动自己数据目录里的独立运行时（复制后完全脱离 VoiceStudio）
		dataDirRef ? path.join(dataDirRef, 'runtime', 'voicestudio', 'project') : null,
		path.join(appData, 'mandong-studio', 'runtime', 'voicestudio', 'project'),
		// 回退：VoiceStudio 自带的运行时
		path.join(appData, 'VoiceStudio', 'runtime', 'project'),
		path.join(home, 'AppData', 'Roaming', 'VoiceStudio', 'runtime', 'project'),
		path.join(home, 'Library', 'Application Support', 'VoiceStudio', 'runtime', 'project'),
		path.join(home, '.local', 'share', 'VoiceStudio', 'runtime', 'project'),
	].filter(Boolean);

	for (const project of candidates) {
		try {
			const py =
				process.platform === 'win32'
					? path.join(project, '.venv', 'Scripts', 'python.exe')
					: path.join(project, '.venv', 'bin', 'python');
			if (fs.existsSync(py) && fs.existsSync(path.join(project, 'backend', 'main.py'))) {
				return {project, python: py};
			}
		} catch {
			/* ignore */
		}
	}
	return null;
};

/** 读取当前配音服务健康状态 */
export const voiceHealth = async () => {
	try {
		const r = await fetch(voiceBase() + '/health', {signal: AbortSignal.timeout(3000)});
		if (!r.ok) throw new Error(`HTTP ${r.status}`);
		const j = await r.json().catch(() => ({}));
		return {ok: true, url: voiceBase(), ...j};
	} catch (e) {
		return {ok: false, url: voiceBase(), error: String(e?.message ?? e)};
	}
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 给子进程准备一份干净的环境：
 * - 去掉 ELECTRON_RUN_AS_NODE（否则 Electron 应用会被当成纯 Node 启动后立刻退出）
 * - 去掉超长环境变量（Windows 环境块上限 32KB，某些工具注入的大变量会让
 *   Python 后端的 uv trampoline spawn 失败，报 os error 87）
 */
const childEnv = () => {
	const env = {...process.env};
	delete env.ELECTRON_RUN_AS_NODE;
	delete env.ELECTRON_NO_ATTACH_CONSOLE;
	delete env.PYTHONHOME;
	delete env.PYTHONPATH;
	const keep = new Set([
		'PATH',
		'Path',
		'PATHEXT',
		'SYSTEMROOT',
		'WINDIR',
		'COMSPEC',
		'USERPROFILE',
		'HOMEDRIVE',
		'HOMEPATH',
		'APPDATA',
		'LOCALAPPDATA',
		'TEMP',
		'TMP',
		'PROGRAMFILES',
		'PROGRAMFILES(X86)',
		'PROGRAMDATA',
		'NUMBER_OF_PROCESSORS',
		'PROCESSOR_ARCHITECTURE',
		'OS',
		'COMPUTERNAME',
		'USERNAME',
		'USERDOMAIN',
		'CUDA_PATH',
		'CUDA_VISIBLE_DEVICES',
	]);
	for (const [k, v] of Object.entries(env)) {
		if (!keep.has(k) && typeof v === 'string' && v.length > 1024) delete env[k];
	}
	return env;
};

/** 结束我们启动的进程树（Windows 用 taskkill，其他平台按进程组） */
const killTree = (pid) => {
	if (!pid) return;
	try {
		if (process.platform === 'win32') {
			spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {stdio: 'ignore', windowsHide: true});
		} else {
			try {
				process.kill(-pid, 'SIGKILL');
			} catch {
				process.kill(pid, 'SIGKILL');
			}
		}
	} catch {
		/* ignore */
	}
};

const waitHealthy = async (ms) => {
	const start = Date.now();
	while (Date.now() - start < ms) {
		await sleep(800);
		const h = await voiceHealth();
		if (h.ok) return h;
	}
	return null;
};

/** 直接启动 VoiceStudio 的 Python 后端（不弹任何窗口） */
const spawnBackend = (runtime) => {
	const env = childEnv();
	env.PYTHONUNBUFFERED = '1';
	env.PYTHONUTF8 = '1';
	env.OMNIVOICE_PORT = String(voicePort());
	env.TORCHDYNAMO_DISABLE = '1';
	env.HF_HUB_DISABLE_SYMLINKS = '1';
	env.HF_HUB_DISABLE_SYMLINKS_WARNING = '1';
	env.FOR_DISABLE_CONSOLE_CTRL_HANDLER = '1';
	const args = [
		'-m',
		'uvicorn',
		'main:app',
		'--app-dir',
		'backend',
		'--host',
		'127.0.0.1',
		'--port',
		String(voicePort()),
	];
	const child = spawn(runtime.python, args, {
		cwd: runtime.project,
		env,
		detached: true,
		stdio: 'ignore',
		windowsHide: true,
	});
	child.on('error', () => {});
	child.unref();
	return child;
};

const spawnVoiceStudioApp = (exe) => {
	const child = spawn(exe, [], {
		cwd: path.dirname(exe),
		env: childEnv(),
		detached: true,
		stdio: 'ignore',
		windowsHide: false,
	});
	child.on('error', () => {});
	child.unref();
	return child;
};

// 当前由本软件托管启动的引擎进程
let managed = null;

export const managedInfo = () => (managed ? {...managed} : null);

/** 结束本软件启动的配音引擎（软件退出时调用） */
export const stopManagedEngine = () => {
	if (managed?.pid) {
		killTree(managed.pid);
	}
	managed = null;
};

/**
 * 确保配音引擎在线：已在线直接返回；否则自动拉起并等待就绪。
 * 多次并发调用会复用同一个启动 Promise。
 *
 * 1) 首选：直接启动 VoiceStudio 的 Python 后端（无窗口，软件完全托管）
 * 2) 回退：拉起 VoiceStudio.exe（含一次自动重试，规避其首次自检超时）
 */
let launching = null;

export const ensureVoiceEngine = async ({timeoutMs = 150000, exePath} = {}) => {
	const cur = await voiceHealth();
	if (cur.ok) return {...cur, launched: false, mode: cur.launched ? 'embedded' : 'external'};

	if (launching) return launching;

	launching = (async () => {
		const deadline = Date.now() + timeoutMs;

		// —— 方案 A：直接启动 Python 后端（无窗口） ——
		const runtime = findRuntimeProject();
		if (runtime) {
			for (let attempt = 1; attempt <= 2; attempt++) {
				if (Date.now() > deadline - 3000) break;
				const again = await voiceHealth();
				if (again.ok) return {...again, launched: true, mode: 'embedded'};

				const child = spawnBackend(runtime);
				managed = {pid: child.pid ?? null, kind: 'backend', startedAt: Date.now()};
				const h = await waitHealthy(Math.min(attempt === 1 ? 60000 : 45000, deadline - Date.now()));
				if (h) return {...h, launched: true, mode: 'embedded'};
				killTree(child.pid);
				managed = null;
				await sleep(1500);
			}
		}

		// —— 方案 B：回退到 VoiceStudio 桌面程序 ——
		const exe = exePath || findVoiceStudioExe();
		if (!exe) {
			return {
				ok: false,
				url: voiceBase(),
				error: '未找到配音引擎：VoiceStudio 运行环境与程序均不可用',
				exe: null,
				runtime: runtime?.project ?? null,
			};
		}
		for (let attempt = 1; attempt <= 2; attempt++) {
			const remaining = deadline - Date.now();
			if (remaining <= 5000) break;
			const again = await voiceHealth();
			if (again.ok) return {...again, launched: true, mode: 'voiceStudio', exe};

			const child = spawnVoiceStudioApp(exe);
			managed = {pid: child.pid ?? null, kind: 'voiceStudio', startedAt: Date.now(), exe};
			const h = await waitHealthy(Math.min(attempt === 1 ? 55000 : remaining, remaining));
			if (h) return {...h, launched: true, mode: 'voiceStudio', exe, attempts: attempt};

			killTree(child.pid);
			managed = null;
			await sleep(2500);
		}

		return {
			ok: false,
			url: voiceBase(),
			error: '配音引擎启动超时，请稍后重试',
			launched: true,
			exe,
		};
	})();

	try {
		return await launching;
	} finally {
		launching = null;
	}
};
