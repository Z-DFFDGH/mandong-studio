// 新建工程：从 templates/project 复制骨架，并生成时间轴
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {appNodeModules, ensureDir, exists, readJson, templatesDir, writeJson} from './paths.mjs';
import {buildManifest, DEFAULT_VOICE_CONFIG} from './manifest.mjs';

const copyDir = (from, to) => {
	fs.mkdirSync(to, {recursive: true});
	for (const entry of fs.readdirSync(from, {withFileTypes: true})) {
		const src = path.join(from, entry.name);
		const dst = path.join(to, entry.name);
		if (entry.isDirectory()) {
			copyDir(src, dst);
		} else if (!fs.existsSync(dst)) {
			fs.copyFileSync(src, dst);
		}
	}
};

/** 在 userData 下建一个指向 app/node_modules 的目录联接，让工程代码能解析到 remotion / sdk */
export const linkNodeModules = (userDataDir) => {
	const link = path.join(userDataDir, 'node_modules');
	// 已存在且指向有效（能解析到 remotion）就直接复用；失效的旧联接（例如软件换了安装位置）先清掉再重建
	const valid = () => {
		try {
			return fs.existsSync(link) && fs.existsSync(path.join(link, 'remotion')) && fs.existsSync(path.join(link, '@mandong', 'sdk'));
		} catch {
			return false;
		}
	};
	if (valid()) return link;
	if (fs.existsSync(link) || fs.lstatSync(link, {throwIfNoEntry: false})) {
		try {
			if (process.platform === 'win32') {
				// 用 rmdir 只删除联接本身，不会动到真实目标目录
				execFileSync('cmd', ['/c', 'rmdir', link], {stdio: 'pipe'});
			} else {
				fs.unlinkSync(link);
			}
		} catch {
			/* ignore */
		}
	}
	fs.mkdirSync(userDataDir, {recursive: true});
	if (process.platform === 'win32') {
		execFileSync('cmd', ['/c', 'mklink', '/J', link, appNodeModules], {stdio: 'pipe'});
	} else {
		fs.symlinkSync(appNodeModules, link, 'dir');
	}
	return link;
};

export const createProject = (projectDir, {id, name, mjPath}) => {
	ensureDir(projectDir);
	copyDir(path.join(templatesDir, 'project'), projectDir);
	for (const d of ['public/bg', 'public/char', 'public/sfx', 'public/bgm', 'public/voice', 'src/scenes', '.mandong', 'out']) {
		ensureDir(path.join(projectDir, d));
	}
	if (!exists(path.join(projectDir, 'voice.json'))) {
		writeJson(path.join(projectDir, 'voice.json'), DEFAULT_VOICE_CONFIG);
	}
	const meta = readJson(path.join(projectDir, 'project.json'), null) ?? {};
	writeJson(path.join(projectDir, 'project.json'), {
		id: id ?? meta.id ?? path.basename(projectDir),
		name: name ?? meta.name ?? '未命名工程',
		createdAt: meta.createdAt ?? Date.now(),
		...meta,
	});

	// AGENTS.md 里的命令路径替换成绝对路径
	const agents = path.join(projectDir, 'AGENTS.md');
	if (fs.existsSync(agents)) {
		const mj = mjPath ?? path.join(path.dirname(appNodeModules), 'tools', 'mj.mjs');
		let text = fs.readFileSync(agents, 'utf8');
		text = text.replaceAll('{{MJ_PATH}}', mj.replace(/\\/g, '/'));
		text = text.replaceAll('{{MJ}}', `node "${mj.replace(/\\/g, '/')}"`);
		fs.writeFileSync(agents, text, 'utf8');
	}

	buildManifest(projectDir);
	return projectDir;
};
