// 内置配音运行时部署：把安装目录里随包分发的 voicestudio-runtime.7z
// 解压部署到漫动自己的数据目录（<dataDir>/runtime/voicestudio），
// 并把构建期写死的路径改写到部署位置，随后即被 voiceStudio.mjs 自动托管。
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {
	ownRuntimeRoot,
	ownProjectDir,
	patchRuntimePaths,
	verifyOwnRuntime,
	dirSize,
} from './voiceRuntime.mjs';

// —— 构建期路径常量（.pth 可编辑安装记录里写死的路径，部署后需改写） ——
// 运行时根 = 构建时 project 目录的父目录；.venv 里的记录指向 <root>/project
const BUILD_ROOT = 'C:\\Users\\LENOVO\\WorkBuddy\\2026-12-31-21-07-35\\vs-build';
const BUILD_ROOT_POSIX = BUILD_ROOT.replace(/\\/g, '/');

const isProjectValid = (project) => {
	try {
		const py =
			process.platform === 'win32'
				? path.join(project, '.venv', 'Scripts', 'python.exe')
				: path.join(project, '.venv', 'bin', 'python');
		return fs.existsSync(py) && fs.existsSync(path.join(project, 'backend', 'main.py'));
	} catch {
		return false;
	}
};

/** 定位随包分发的运行时压缩包与 7za 解压器 */
export const findBundledRuntime = () => {
	// electron/server/voiceBundle.mjs → 仓库根 = ../../
	const serverDir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
	const repoRoot = path.resolve(serverDir, '..', '..');
	const resourcesDir = process.resourcesPath || repoRoot;
	const candidates = [
		path.join(resourcesDir, 'voicestudio-runtime.7z'),
		path.join(repoRoot, 'bundle', 'voicestudio-runtime.7z'),
	];
	const archive = candidates.find((c) => {
		try {
			return fs.existsSync(c) && fs.statSync(c).size > 1024 * 1024;
		} catch {
			return false;
		}
	});
	const seven = [
		path.join(resourcesDir, '7za.exe'),
		path.join(repoRoot, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe'),
	].find((c) => {
		try {
			return fs.existsSync(c);
		} catch {
			return false;
		}
	});
	return {archive: archive ?? null, seven: seven ?? null};
};

/** 内置运行时状态：压缩包是否随包 / 是否已部署 */
export const bundleStatus = (dataDir) => {
	const {archive} = findBundledRuntime();
	const project = ownProjectDir(dataDir);
	return {
		available: !!archive,
		deployed: isProjectValid(project),
		project,
		root: ownRuntimeRoot(dataDir),
		archive,
	};
};

// —— 部署任务状态（与 runtimeCopyJob 同形，前端可复用） ——
let job = {
	status: 'idle', // idle | extracting | patching | done | error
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

export const bundleDeployJob = () => ({...job});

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

/** 用 7za 列出压缩包内容，统计解压后总字节数与文件数（进度用） */
const archiveInfo = async (seven, archive) => {
	return new Promise((resolve) => {
		let total = 0;
		let files = 0;
		let buf = '';
		const child = spawn(seven, ['l', '-slt', archive], {windowsHide: true});
		child.stdout.on('data', (d) => {
			buf += String(d);
			let i;
			while ((i = buf.indexOf('Size = ')) !== -1) {
				const end = buf.indexOf('\n', i);
				if (end === -1) break;
				total += Number(buf.slice(i + 7, end).trim()) || 0;
				files++;
				buf = buf.slice(end);
			}
		});
		child.on('close', () => resolve({bytes: total, files}));
		child.on('error', () => resolve({bytes: 0, files: 0}));
	});
};

/** 改写 pyvenv.cfg：home 等指向构建期解释器的路径 → 部署后的 .python */
const patchPyvenvHome = async (root) => {
	const cfg = path.join(root, 'project', '.venv', 'pyvenv.cfg');
	let text;
	try {
		text = await fsp.readFile(cfg, 'utf8');
	} catch {
		return false;
	}
	const m = text.match(/^home\s*=\s*(.+)$/m);
	if (!m) return false;
	const oldHome = m[1].trim();
	const baseName = path.basename(oldHome);
	const pyDir = path.join(root, '.python');
	// 目标解释器目录：payload .python 下与 home 同名的子目录；找不到就取第一个
	let inner = baseName;
	try {
		if (!fs.existsSync(path.join(pyDir, baseName))) {
			inner = (await fsp.readdir(pyDir))[0];
		}
	} catch {
		return false;
	}
	const newHome = path.join(pyDir, inner);
	const variants = (p) => {
		const win = p.replace(/\//g, '\\');
		const posix = p.replace(/\\/g, '/');
		return [win, posix, win.toLowerCase(), posix.toLowerCase()];
	};
	const oldVariants = variants(oldHome);
	const replaceVariants = (s) => {
		for (let i = 0; i < oldVariants.length; i++) {
			s = s.replaceAll(oldVariants[i], i < 2 ? variants(newHome)[i % 2] : variants(newHome)[i % 2].toLowerCase());
		}
		return s;
	};
	await fsp.writeFile(cfg, replaceVariants(text), 'utf8');
	return true;
};

const run7za = (seven, args, onLine) =>
	new Promise((resolve) => {
		const child = spawn(seven, args, {windowsHide: true});
		let err = '';
		let buf = '';
		child.stdout.on('data', (d) => {
			buf += String(d);
			// 7za 的 "Extracting  file..." 行以 \r 或 \n 分隔
			let i;
			while ((i = buf.search(/[\r\n]/)) !== -1) {
				const line = buf.slice(0, i).trim();
				buf = buf.slice(i + 1);
				if (onLine && line) onLine(line);
			}
		});
		child.stderr.on('data', (d) => {
			err += String(d);
		});
		child.on('close', (code) => resolve({code, err}));
		child.on('error', (e) => resolve({code: -1, err: String(e)}));
	});

/**
 * 部署内置运行时到 <dataDir>/runtime/voicestudio。
 * 返回任务快照；完成后 job.status = 'done'。已部署则直接返回 already。
 */
export const startBundleDeploy = async (dataDir) => {
	const ownRoot = path.resolve(ownRuntimeRoot(dataDir));
	if (isProjectValid(ownProjectDir(dataDir))) {
		resetJob({status: 'done', pct: 100, message: '内置运行时已部署'});
		return bundleDeployJob();
	}
	const {archive, seven} = findBundledRuntime();
	if (!archive || !seven) {
		resetJob({status: 'error', error: '未找到随包分发的配音运行时（voicestudio-runtime.7z / 7za.exe）'});
		return bundleDeployJob();
	}
	if (job.status === 'extracting' || job.status === 'patching') return bundleDeployJob();
	resetJob({status: 'extracting', message: '正在统计运行时体积…', startedAt: Date.now()});

	const run = async () => {
		try {
			const info = await archiveInfo(seven, archive);
			job.totalBytes = info.bytes;
			job.totalFiles = info.files;
			job.message = '正在解压运行时（首次约需几分钟）…';

			// 清掉旧的不完整副本
			await fsp.rm(ownRoot, {recursive: true, force: true}).catch(() => {});

			const {code, err} = await run7za(
				seven,
				['x', '-y', '-snld', archive, `-o${ownRoot}`],
				(line) => {
					// 7za 逐行输出 "Extracting  file..."，按文件数推进进度
					if (line.startsWith('Extracting')) {
						job.copiedFiles++;
						job.copiedBytes = job.totalBytes
							? Math.round((job.copiedFiles / Math.max(1, job.totalFiles)) * job.totalBytes)
							: 0;
						job.pct = Math.min(69, Math.floor((job.copiedFiles / Math.max(1, job.totalFiles)) * 69));
					}
				},
			);
			if (code !== 0) {
				throw new Error(`解压失败(${code}): ${err.slice(0, 300)}`);
			}
			job.pct = 70;
			job.copiedBytes = info.bytes;
			job.copiedFiles = 0;
			job.totalFiles = 0;

			job.status = 'patching';
			job.message = '正在改写运行时路径…';
			// 1) .pth 可编辑安装记录：构建期 project 路径 → 部署后路径；顺带修 venv 启动器
			await patchRuntimePaths(BUILD_ROOT, ownRoot);
			await patchRuntimePaths(BUILD_ROOT_POSIX, ownRoot);
			// 2) pyvenv.cfg：home 指向部署后的 .python
			await patchPyvenvHome(ownRoot);
			if (!isProjectValid(ownProjectDir(dataDir))) {
				throw new Error('部署完成但校验失败：缺少 Python 解释器或后端入口');
			}
			if (!verifyOwnRuntime(dataDir)) {
				throw new Error('运行时路径改写失败：Python 解释器仍指向构建目录');
			}
			job.status = 'done';
			job.pct = 100;
			job.message = '内置配音引擎已就绪';
			job.finishedAt = Date.now();
		} catch (e) {
			job.status = 'error';
			job.error = String(e?.message ?? e);
			job.message = '部署失败';
			job.finishedAt = Date.now();
		}
	};
	run().catch(() => {});
	return bundleDeployJob();
};
